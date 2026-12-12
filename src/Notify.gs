// ═══════════════════════════════════════════════════════
// FILE    : Notify.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 08
// DATE    : 12/12/2026 19:00
// AUTHOR  : tp
// SUMMARY : Admin alerts over the Telegram Bot API; user notices by LINE push
//           + email (notifyUser_). Every attempt (sent,
//           failed or skipped) writes one NOTIFY_LOG row. Never throws.
//           Report notices go through an outbox (docs/contracts/day5-interface):
//           queueNotices_ writes the rows with the status change, flushNotices_
//           sends them later, outside the lock. Tokens, QR links and EXEC_URL
//           never go into NOTIFY_LOG.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:11 | Initial creation: adminTelegram_
// Rev 02 | 07/12/2026 09:00 | T11: notifyUser_ (LINE push + email to one user)
// Rev 03 | 08/12/2026 09:00 | T24: notifyUser_ takes {log_text, link} and returns true when sent
// Rev 04 | 09/12/2026 09:00 | T30: outbox (queueNotices_, flushNotices_, notifyFlush), LINE retry
//        |                  | key, mail reserve for edit codes, PDF attachment
// Rev 05 | 09/12/2026 11:00 | Contract REV 03: stale checks by revision, sweep time budget,
//        |                  | EVENT_LOG notice_lost
// Rev 06 | 12/12/2026 10:00 | T40 (day6 A, B): notifyUser_ opt.line_first (mail only when LINE did not
//        |                  | send; SKIPPED_LINE_SENT row), opt.by result; mailFooter_() on every mail
// Rev 07 | 12/12/2026 14:00 | T46 (day6 E): adminTelegram_ also notifies every ACTIVE ADMIN (line_first);
//        |                  | mail_quota by LINE only (opt.line_only)
// Rev 08 | 12/12/2026 19:00 | T54 (day7 A, C): LINE bodies link with openExternalBrowser=1
//        |                  | (externalLink_); new mailFooter_() text
// ═══════════════════════════════════════════════════════

var NOTIFY_TAIL = 3000;              /* rows of NOTIFY_LOG the outbox looks at */
var NOTIFY_BATCH = 20;
var NOTIFY_RUN_MS = 240000;
var NOTIFY_STALE_MS = 600000;        /* a claim older than this was lost with its execution */
var NOTIFY_RETRY_MS = 172800000;     /* FAILED rows are retried for 48 h */
var NOTIFY_MAX_TRIES = 3;
var NOTIFY_TEXT_MAX = 3000;
var MAIL_RESERVE = 10;               /* recipients of the daily quota kept for edit codes */

/**
 * adminTelegram_(event, text) — send text to the admin chat.
 * Skips (SKIPPED_NO_CONFIG) when either Script Property is empty.
 * last_error holds the HTTP status or the error name only: a fetch error
 * message can contain the request URL, and the URL contains the token.
 */
function adminTelegram_(event, text) {
  var status = 'SKIPPED_NO_CONFIG', lastError = '';
  try {
    var token = prop_('TELEGRAM_BOT_TOKEN'), chat = prop_('TELEGRAM_ADMIN_CHAT_ID');
    if (token && chat) {
      var r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'post', payload: { chat_id: chat, text: String(text) }, muteHttpExceptions: true
      });
      var code = r.getResponseCode();
      status = code === 200 ? 'SENT' : 'FAILED';
      if (code !== 200) lastError = 'http ' + code;
    }
  } catch (e) {
    status = 'FAILED';
    lastError = (e && e.name) || 'Error';
  }
  logNotify_('telegram', 'admin', event, text, status, lastError);
  notifyAdmins_(event, text);
}

/**
 * Every ACTIVE, non-deleted ADMIN user gets the alert: LINE first, mail when LINE
 * fails. mail_quota is LINE only (a mail would use the quota it warns about).
 * Never throws.
 */
function notifyAdmins_(event, text) {
  try {
    var users = usersById_();
    for (var id in users) {
      if (!users.hasOwnProperty(id) || !isCandidate_(users[id], 'ADMIN')) continue;
      notifyUser_(users[id], event, 'Admin: ' + event, text, { line_first: true, line_only: event === 'mail_quota' });
    }
  } catch (e) {
    console.error('notifyAdmins_ failed: ' + event + ' ' + (e && e.name));
  }
}

/**
 * notifyUser_(user, event, subject, text, opt?) — user = USERS row object.
 * LINE push when line_friend, email when there is an address; one NOTIFY_LOG
 * row per channel. Never throws. Call outside the lock, after the save.
 * opt.log_text is stored instead of text (for text that must not be kept),
 * opt.link replaces EXEC_URL. The link goes on the message only, never into
 * NOTIFY_LOG. Returns true when at least one channel was SENT.
 * opt.line_first: LINE first; when it is SENT no email goes out and the email
 * row is SKIPPED_LINE_SENT (only for a user with an address). opt.by (set by
 * this function when given): 'line' | 'email' = the channel that got through.
 * opt.line_only: no email at all (no row).
 * The LINE body's link opens the phone's browser; the mail link is left as it is.
 */
function notifyUser_(user, event, subject, text, opt) {
  var sent = false;
  try {
    var o = opt || {}, kept = o.log_text === undefined ? text : o.log_text;
    var link = o.link || prop_('EXEC_URL');
    var body = String(text) + (link ? '\n' + link : '');
    var res = linePush_(user, String(text) + (link ? '\n' + externalLink_(link) : ''));
    var lineSent = res.status === 'SENT';
    sent = lineSent;
    if (lineSent) o.by = 'line';
    logNotify_('line', user.user_id, event, kept, res.status, res.error);
    var to = unq_(user.email);
    if (to && !o.line_only) {
      if (o.line_first && lineSent) {
        res = { status: 'SKIPPED_LINE_SENT', error: '' };
      } else {
        res = sendMail_(to, '[PhotoRpt] ' + subject, body);
        if (res.status === 'SENT') { sent = true; if (!lineSent) o.by = 'email'; }
      }
      logNotify_('email', user.user_id, event, kept, res.status, res.error);
    }
  } catch (e) {
    console.error('notifyUser_ failed: ' + event + ' ' + (e && e.name));
  }
  return sent;
}

/**
 * {status, error}. error = HTTP status or error name only. With retryKey (a
 * UUID) LINE accepts the same message once: 409 = it already has it.
 */
function linePush_(user, body, retryKey) {
  try {
    if (String(user.line_friend).toUpperCase() !== 'TRUE' || !user.line_user_id) return { status: 'SKIPPED_NOT_FRIEND', error: '' };
    var token = prop_('LINE_MSG_TOKEN');
    if (!token) return { status: 'SKIPPED_NO_CONFIG', error: '' };
    var headers = { Authorization: 'Bearer ' + token };
    if (retryKey) headers['X-Line-Retry-Key'] = String(retryKey);
    var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post', contentType: 'application/json', headers: headers,
      payload: JSON.stringify({ to: String(user.line_user_id), messages: [{ type: 'text', text: body }] }),
      muteHttpExceptions: true
    });
    var code = r.getResponseCode();
    return code === 200 || (retryKey && code === 409) ? { status: 'SENT', error: '' } : { status: 'FAILED', error: 'http ' + code };
  } catch (e) {
    return { status: 'FAILED', error: (e && e.name) || 'Error' };
  }
}

/** The link as sent in LINE: LINE then opens it in the phone's own browser. '' stays ''. */
function externalLink_(url) {
  var u = String(url || '');
  if (!u || /[?&]openExternalBrowser=1(&|$)/.test(u)) return u;
  return u + (u.indexOf('?') === -1 ? '?' : '&') + 'openExternalBrowser=1';
}

/** The last lines of every email (not LINE, not Telegram). */
function mailFooter_() {
  return 'If the link does not open when you tap it: copy the link into Safari or Chrome, or open PhotoRpt there and tap To sign.';
}

function sendMail_(to, subject, body) {
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return { status: 'QUOTA_DEFERRED', error: '' };
    MailApp.sendEmail(to, subject, body + '\n\n' + mailFooter_());
    return { status: 'SENT', error: '' };
  } catch (e) {
    return { status: 'FAILED', error: (e && e.name) || 'Error' };
  }
}

/** One NOTIFY_LOG row. Never throws. */
function logNotify_(channel, recipient, event, text, status, lastError) {
  try {
    var now = nowIso_();
    var row = rowFrom_('NOTIFY_LOG', {
      notify_id: uuid_(), event: event, channel: channel, recipient: recipient,
      payload: String(text).slice(0, 500), status: status, attempts: 1, last_error: lastError,
      created_at: now, sent_at: status === 'SENT' ? now : ''
    });
    withLock_(function () { appendRows_('NOTIFY_LOG', [row]); }, 5000);
  } catch (e) {
    console.error('logNotify_ failed: ' + event + ' ' + status + ' ' + (e && e.name));
  }
}

/* ======================= outbox: queue ======================= */

/**
 * queueNotices_(event, r, [{user, text, event?}]) — user = USERS row object.
 * One PENDING row per user and channel, all in one setValues. Call it under the
 * lock, right after the status write. Never throws: the change stands even when
 * the notice cannot be stored (then EVENT_LOG notice_lost).
 */
function queueNotices_(event, r, list) {
  try {
    var now = nowIso_(), rows = [];
    list.forEach(function (n) {
      var u = n.user, base = { event: n.event || event, recipient: u.user_id, report_id: r.report_id,
        payload: String(n.text).slice(0, NOTIFY_TEXT_MAX), attempts: 0, created_at: now };
      var friend = String(u.line_friend).toUpperCase() === 'TRUE' && !!u.line_user_id;
      var add = function (channel, status) {
        var o = { notify_id: uuid_(), channel: channel, status: status };
        for (var k in base) if (base.hasOwnProperty(k)) o[k] = base[k];
        rows.push(rowFrom_('NOTIFY_LOG', o));
      };
      add('line', friend ? 'PENDING' : 'SKIPPED_NOT_FRIEND');
      if (unq_(u.email)) add('email', 'PENDING');
    });
    appendRows_('NOTIFY_LOG', rows);
  } catch (e) {
    console.error('queueNotices_ failed: ' + event + ' ' + (r && r.report_id) + ' ' + (e && e.name));
    logEvent_('', 'notice_lost', 'REPORT', r && r.report_id, { event: event });
  }
}

/* ======================= outbox: send ======================= */

/** The last NOTIFY_TAIL data rows: values[k] is sheet row first + k. */
function notifyTail_() {
  var sh = sheet_('NOTIFY_LOG'), last = sh.getLastRow(), first = Math.max(2, last - NOTIFY_TAIL + 1);
  var values = last < first ? [] : sh.getRange(first, 1, last - first + 1, HEADERS.NOTIFY_LOG.length).getValues();
  return { sheet: sh, first: first, values: values };
}

/** One setValues over status..sent_at of the rows from the first to the last changed one. */
function writeNotify_(t, changed) {
  if (!changed.length) return;
  var C = COL_('NOTIFY_LOG'), lo = Math.min.apply(null, changed), hi = Math.max.apply(null, changed), block = [];
  for (var k = lo; k <= hi; k++) block.push(t.values[k].slice(C.status, C.sent_at + 1).map(cellSafe_));
  t.sheet.getRange(t.first + lo, C.status + 1, block.length, block[0].length).setValues(block);
}

function timeOf_(v) {
  return new Date(isoStr_(v)).getTime() || 0;
}

/** May this row be sent now? reportId = only the new rows of that report. */
function claimable_(n, reportId, nowMs) {
  if (n.channel !== 'line' && n.channel !== 'email') return false;
  if (n.event === 'edit_code' || n.event === 'pdf_email') return false;
  if (reportId) return n.status === 'PENDING' && String(n.report_id) === reportId;
  if (n.status === 'PENDING' || n.status === 'QUOTA_DEFERRED') return true;
  var tries = Number(n.attempts) || 0;
  if (n.status === 'FAILED') return tries < NOTIFY_MAX_TRIES && nowMs - timeOf_(n.created_at) < NOTIFY_RETRY_MS;
  return n.status === 'SENDING' && tries < NOTIFY_MAX_TRIES && nowMs - timeOf_(n.sent_at) > NOTIFY_STALE_MS;
}

/** Mark up to NOTIFY_BATCH rows SENDING and return them. seen = ids this run has already tried. */
function claimNotices_(reportId, seen) {
  return withLock_(function () {
    var t = notifyTail_(), C = COL_('NOTIFY_LOG'), changed = [], out = [], nowMs = Date.now(), now = nowIso_();
    for (var k = 0; k < t.values.length && out.length < NOTIFY_BATCH; k++) {
      var row = t.values[k], n = objFrom_('NOTIFY_LOG', row), id = String(n.notify_id);
      if (!id || seen[id]) continue;
      if (!reportId && n.status === 'SENDING' && (Number(n.attempts) || 0) >= NOTIFY_MAX_TRIES &&
        nowMs - timeOf_(n.sent_at) > NOTIFY_STALE_MS) {
        row[C.status] = 'FAILED'; row[C.last_error] = 'timeout'; row[C.sent_at] = '';
        changed.push(k);
      } else if (claimable_(n, reportId, nowMs)) {
        n.attempts = (Number(n.attempts) || 0) + 1;
        row[C.status] = 'SENDING'; row[C.attempts] = n.attempts; row[C.sent_at] = now;
        changed.push(k);
        out.push(n);
      }
    }
    writeNotify_(t, changed);
    return out;
  });
}

/** Write the results by notify_id. A deferred mail gives its attempt back. */
function saveResults_(results) {
  withLock_(function () {
    var t = notifyTail_(), C = COL_('NOTIFY_LOG'), changed = [], now = nowIso_();
    for (var k = 0; k < t.values.length; k++) {
      var row = t.values[k], res = results[String(row[C.notify_id])];
      if (!res) continue;
      row[C.status] = res.status;
      if (res.status === 'QUOTA_DEFERRED') row[C.attempts] = Math.max(0, (Number(row[C.attempts]) || 0) - 1);
      row[C.last_error] = res.error;
      row[C.sent_at] = res.status === 'SENT' ? now : '';
      changed.push(k);
    }
    writeNotify_(t, changed);
  }, 30000);
}

/** The sheets the send-time checks need, read once per batch. */
function sendContext_() {
  var t = readTab_('REPORTS'), reports = {};
  for (var i = 1; i < t.values.length; i++) {
    var r = objFrom_('REPORTS', t.values[i]);
    if (r.report_id) reports[String(r.report_id)] = r;
  }
  return { users: usersById_(), reports: reports, signers: readTab_('REPORT_SIGNERS').values };
}

/* Events about a completion: wrong once the report is not that completed revision. */
var COMPLETION_EVENTS = ['completed', 'pdf_ready', 'fyi_completed', 'fyi_pdf_ready'];

/**
 * Is the message still right for this person? A blank report_id is an account
 * notice. The first payload line says which revision the message is about.
 */
function stillDue_(n, u, r, ctx) {
  if (!u || isDeleted_(u)) return false;
  if (!String(n.report_id)) return true;
  if (!r || isDeleted_(r) || u.status !== 'ACTIVE' || !canSee_(u, r)) return false;
  var m = unq_(n.payload).split('\n')[0].match(/\bRev (\d+)\b/);
  var sameRev = !m || Number(m[1]) === (Number(r.rev) || 0);
  if (COMPLETION_EVENTS.indexOf(n.event) !== -1) return sameRev && String(r.status) === 'COMPLETED';
  if (n.event === 'fyi_await_sign') return sameRev;
  if (n.event !== 'await_sign') return true;
  var step = currentStep_(String(r.status));
  return sameRev && !!step && u.role === step[2] && signerRows_(ctx.signers, r.report_id).some(function (e) {
    return String(e.s.step) === step[1] && String(e.s.user_id) === String(u.user_id);
  });
}

/** The PDF for a completion notice that passed stillDue_, or null. */
function noticePdf_(n, r) {
  if (COMPLETION_EVENTS.indexOf(n.event) === -1 || !r) return null;
  var id = unq_(r.pdf_file_id);
  if (!id) return null;
  try { return DriveApp.getFileById(id).getBlob(); }
  catch (e) { console.error('noticePdf_ ' + r.report_id + ' ' + (e && e.name)); return null; }
}

/** Outbox mail: leaves MAIL_RESERVE of the quota; a failed attachment is dropped. */
function outboxMail_(to, subject, body, pdf) {
  try {
    body = body + '\n\n' + mailFooter_();
    if (MailApp.getRemainingDailyQuota() <= MAIL_RESERVE) return { status: 'QUOTA_DEFERRED', error: '' };
    if (pdf) {
      try { MailApp.sendEmail(to, subject, body, { attachments: [pdf] }); return { status: 'SENT', error: '' }; }
      catch (e1) { console.error('outboxMail_ attachment ' + (e1 && e1.name)); }
    }
    MailApp.sendEmail(to, subject, body);
    return { status: 'SENT', error: '' };
  } catch (e) {
    return { status: 'FAILED', error: (e && e.name) || 'Error' };
  }
}

/** Send one claimed row. Outside the lock. {status, error}. */
function deliver_(n, ctx) {
  try {
    var u = ctx.users[String(n.recipient)], r = ctx.reports[String(n.report_id)] || null;
    var stale = { status: 'SKIPPED_STALE', error: '' };
    if (!stillDue_(n, u, r, ctx)) return stale;
    var text = unq_(n.payload), link = String(n.report_id) ? qrUrl_(r) : prop_('EXEC_URL');
    if (n.channel === 'line') return linePush_(u, text + (link ? '\n' + externalLink_(link) : ''), n.notify_id);
    var body = text + (link ? '\n' + link : '');
    var to = unq_(u.email);
    if (!to) return stale;
    return outboxMail_(to, ('[PhotoRpt] ' + text.split('\n')[0]).slice(0, 150), body, noticePdf_(n, r));
  } catch (e) {
    return { status: 'FAILED', error: (e && e.name) || 'Error' };
  }
}

/** One Telegram notice a day when mails are being held back. */
function quotaAlert_() {
  try {
    var today = nowIso_().slice(0, 10);
    var first = withLock_(function () {
      if (PropertiesService.getScriptProperties().getProperty('QUOTA_NOTICE_DAY') === today) return false;
      setProp_('QUOTA_NOTICE_DAY', today);
      return true;
    });
    if (first) adminTelegram_('mail_quota', 'PhotoRpt: the daily email quota is nearly used up. Mails wait and are sent later.');
  } catch (e) {
    console.error('quotaAlert_ ' + (e && e.name));
  }
}

/**
 * flushNotices_(reportId | null, runMs?) → {sent, left}. Claim under the lock, send
 * outside it, write the results; again until nothing is left or runMs
 * (NOTIFY_RUN_MS) has passed. A row is tried at most once per run. null = the sweep, which also
 * retries FAILED, QUOTA_DEFERRED and lost SENDING rows. left = rows (of the
 * report) still PENDING or SENDING.
 */
function flushNotices_(reportId, runMs) {
  var id = reportId ? String(reportId) : '', seen = {}, sent = 0, start = Date.now();
  while (Date.now() - start < (runMs || NOTIFY_RUN_MS)) {
    var batch = claimNotices_(id, seen);
    if (!batch.length) break;
    var ctx = sendContext_(), results = {}, deferred = false;
    for (var i = 0; i < batch.length; i++) {
      var key = String(batch[i].notify_id), res = deliver_(batch[i], ctx);
      seen[key] = true;
      results[key] = res;
      if (res.status === 'SENT') sent++;
      if (res.status === 'QUOTA_DEFERRED') deferred = true;
    }
    saveResults_(results);
    if (deferred) quotaAlert_();
  }
  var t = notifyTail_(), left = 0;
  for (var k = 0; k < t.values.length; k++) {
    var n = objFrom_('NOTIFY_LOG', t.values[k]);
    if ((n.status === 'PENDING' || n.status === 'SENDING') && (!id || String(n.report_id) === id)) left++;
  }
  return { sent: sent, left: left };
}

/** notifyFlush(token, {report_id}) → {sent, left}: send that report's new notices now. */
function notifyFlush(token, data) {
  return api_(token, null, function (ctx) {
    return flushNotices_(findReport_(ctx.user, (data || {}).report_id).r.report_id);
  });
}
