// ═══════════════════════════════════════════════════════
// FILE    : Notices.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 02
// DATE    : 09/12/2026 11:00
// AUTHOR  : tp
// SUMMARY : Who gets which report notice, and its text
//           (docs/contracts/day5-interface). Every function here is called
//           under the lock, right after the status write, queues into the
//           outbox (queueNotices_) and never throws.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 09/12/2026 09:00 | T30: initial creation
// Rev 02 | 09/12/2026 11:00 | Contract REV 03: "Rev n" in the first line, fyi_<event>, creator
//        |                  | fallback, admin_alert, pdf_ready, cancelled-completion audience
// ═══════════════════════════════════════════════════════

var PARTY_LABEL = { SINOPEC: 'Sinopec', PTT: 'PTT / WTL' };

/* Telegram texts collected under the lock, sent by sendTelegramLater_ after it. */
var TELEGRAM_LATER_ = [];

function sendTelegramLater_() {
  while (TELEGRAM_LATER_.length) adminTelegram_('admin_alert', TELEGRAM_LATER_.shift());
}

/**
 * "Report <no> Rev <n> <headline>", "FYI (watcher)" for a watcher copy, the
 * report, then the extra lines. rev = the revision the message is about (the
 * report's own when left out).
 */
function noticeText_(r, headline, fyi, extra, rev) {
  var n = rev === undefined ? Number(r.rev) || 0 : rev;
  var lines = ['Report ' + unq_(r.report_no) + ' Rev ' + n + ' ' + headline];
  if (fyi) lines.push('FYI (watcher)');
  lines.push('Vendor: ' + unq_(r.vendor_name), 'Station / KP: ' + unq_(r.station_kp),
    'RFI: ' + (unq_(r.rfi_no) || '-'), 'Title: ' + unq_(r.title));
  return lines.concat(extra || []).join('\n');
}

/** User ids of the picked signers of a step who can still sign it. */
function stepSigners_(reportId, step, users) {
  var role = step === 'SINOPEC' ? SIGNER_STEPS[0][2] : SIGNER_STEPS[1][2];
  return signerRows_(readTab_('REPORT_SIGNERS').values, reportId).filter(function (e) {
    return String(e.s.step) === step && isCandidate_(users[String(e.s.user_id)], role);
  }).map(function (e) { return String(e.s.user_id); });
}

/** User of the newest signature of that party in any revision up to rev, voided ones included ('' = none). */
function signedBy_(reportId, party, rev) {
  var rows = signatureRows_(readTab_('SIGNATURES').values, reportId), best = '', at = -1;
  rows.forEach(function (e) {
    var of = Number(e.g.rev) || 0;
    if (String(e.g.party) === party && of <= rev && of >= at) { at = of; best = String(e.g.user_id); }
  });
  return best;
}

/** The vendor submitter, or the creator of a report never submitted. */
function submitter_(r, rev) {
  return signedBy_(String(r.report_id), 'VENDOR', rev) || String(r.created_by);
}

/** Everyone involved in a completion: submitter, active picked signers, everyone with a live signature. */
function completedIds_(r, users) {
  var id = String(r.report_id), rev = Number(r.rev) || 0;
  var ids = [submitter_(r, rev)].concat(stepSigners_(id, 'SINOPEC', users), stepSigners_(id, 'PTT', users));
  signatureRows_(readTab_('SIGNATURES').values, id).forEach(function (e) {
    if (isLiveSig_(e.g, rev)) ids.push(String(e.g.user_id));
  });
  return ids;
}

/** Every ADMIN (sendOnce_ keeps the ACTIVE ones). */
function adminIds_(users) {
  return Object.keys(users).filter(function (id) { return users[id].role === 'ADMIN'; });
}

/** Users watching this report. steps = the STEP values that count, null = any. */
function watcherIds_(r, steps) {
  var t = readTab_('WATCHERS'), out = [];
  for (var i = 1; i < t.values.length; i++) {
    var w = objFrom_('WATCHERS', t.values[i]);
    if (!w.watch_id || isDeleted_(w)) continue;
    var value = unq_(w.scope_value);
    if (w.scope_type === 'ALL' || (w.scope_type === 'COMPANY' && value === String(r.company_id)) ||
      (w.scope_type === 'STEP' && (!steps || steps.indexOf(value) !== -1))) out.push(String(w.user_id));
  }
  return out;
}

/**
 * Queue one message per person: the first entry of a user wins, so list the
 * direct ones first. Only ACTIVE users who may see the report; never the acting
 * user (actorId '' = nobody is acting).
 * list = [{ids: [user_id], event, text}]
 */
function sendOnce_(r, users, actorId, list) {
  var taken = {}, out = [];
  list.forEach(function (part) {
    part.ids.forEach(function (id) {
      var u = users[id];
      if (!id || taken[id] || id === String(actorId) || !u || isDeleted_(u) || u.status !== 'ACTIVE' || !canSee_(u, r)) return;
      taken[id] = true;
      out.push({ user: u, event: part.event, text: part.text });
    });
  });
  queueNotices_(list.length ? list[0].event : '', r, out);
}

/** Never let a notice stop the change it is about. */
function quietly_(name, fn) {
  try { fn(); }
  catch (e) { console.error(name + ' ' + (e && e.stack ? e.stack : e)); }
}

/** A notice that could not even be put together is lost: say so. */
function noticeSafe_(event, r, fn) {
  try { fn(); }
  catch (e) {
    console.error('notice ' + event + ' ' + r.report_id + ' ' + (e && e.stack ? e.stack : e));
    logEvent_('', 'notice_lost', 'REPORT', r.report_id, { event: event });
  }
}

/** After a submit (from DRAFT) or a Sinopec accept: r is now waiting for the next step. */
function noticeWaiting_(actorId, r, from) {
  noticeSafe_('await_sign', r, function () {
    var step = currentStep_(String(r.status));
    if (!step) return;
    var users = usersById_(), id = String(r.report_id), now = step[1];
    var signed = from === 'DRAFT' ? 'VENDOR' : 'SINOPEC';
    var waiting = stepSigners_(id, now, users);
    var parts = [{ ids: waiting, event: 'await_sign', text: noticeText_(r, 'is waiting for your signature') }];
    if (!waiting.length) {
      var alert = noticeText_(r, 'has no active signer for ' + PARTY_LABEL[now]);
      parts.push({ ids: adminIds_(users), event: 'admin_alert', text: alert });
      TELEGRAM_LATER_.push('PhotoRpt: ' + alert.split('\n')[0]);
    }
    if (signed === 'SINOPEC') {
      parts.push({ ids: [submitter_(r, Number(r.rev) || 0)].concat(stepSigners_(id, 'SINOPEC', users)),
        event: 'step_done', text: noticeText_(r, 'was accepted by Sinopec') });
    }
    parts.push({ ids: watcherIds_(r, [signed, now]), event: 'fyi_await_sign',
      text: noticeText_(r, 'is waiting for ' + PARTY_LABEL[now], true) });
    sendOnce_(r, users, actorId, parts);
  });
}

/** After a reject. r is already the next revision; g = the REJECT signature row. */
function noticeRejected_(actorId, r, g, from) {
  noticeSafe_('rejected', r, function () {
    var rev = Number(g.rev) || 0, by = PARTY_LABEL[currentStep_(from)[1]];
    var ids = [submitter_(r, rev)];
    if (from === 'PENDING_PTT') ids.push(signedBy_(String(r.report_id), 'SINOPEC', rev));
    var extra = ['Comment: ' + cellText_(g.comment)], head = 'was rejected by ' + by;
    sendOnce_(r, usersById_(), actorId, [
      { ids: ids, event: 'rejected', text: noticeText_(r, head, false, extra, rev) },
      { ids: watcherIds_(r, null), event: 'fyi_rejected', text: noticeText_(r, head, true, extra, rev) }]);
  });
}

/**
 * Who must hear about an ADMIN reopen / void. Call it before the change: the
 * submitter, or everyone involved and the watchers when the report was
 * COMPLETED (they hold its PDF). null when it cannot be worked out.
 */
function cancelAudience_(r) {
  var out = null;
  noticeSafe_('cancel', r, function () {
    var users = usersById_(), rev = Number(r.rev) || 0, completed = String(r.status) === 'COMPLETED';
    out = { users: users, rev: rev, completed: completed,
      ids: completed ? completedIds_(r, users) : [submitter_(r, rev)] };
  });
  return out;
}

/** event = 'reopened' | 'voided'; was = cancelAudience_ of the report before the change. */
function noticeAdmin_(event, actorId, r, was, reason) {
  if (!was) return;
  noticeSafe_(event, r, function () {
    var head = event === 'voided' ? 'was voided by the admin' : 'was reopened by the admin';
    var extra = ['Reason: ' + reason];
    if (was.completed) extra.push('The PDF of this report is no longer valid.');
    var parts = [{ ids: was.ids, event: event, text: noticeText_(r, head, false, extra, was.rev) }];
    if (was.completed) {
      parts.push({ ids: watcherIds_(r, null), event: 'fyi_cancelled', text: noticeText_(r, head, true, extra, was.rev) });
    }
    sendOnce_(r, was.users, actorId, parts);
  });
}

/** Signers added after submit: only those of the step now waiting. added = REPORT_SIGNERS objects. */
function noticeSigners_(actorId, r, added) {
  noticeSafe_('await_sign', r, function () {
    var step = currentStep_(String(r.status));
    if (!step) return;
    var ids = added.filter(function (s) { return s.step === step[1]; }).map(function (s) { return String(s.user_id); });
    if (!ids.length) return;
    sendOnce_(r, usersById_(), actorId, [{ ids: ids, event: 'await_sign', text: noticeText_(r, 'is waiting for your signature') }]);
  });
}

/** Has "completed" already been queued for this completion? */
function completedQueued_(r) {
  var id = String(r.report_id), since = timeOf_(r.completed_at);
  return notifyTail_().values.some(function (row) {
    var n = objFrom_('NOTIFY_LOG', row);
    return String(n.report_id) === id && (n.event === 'completed' || n.event === 'fyi_completed') &&
      timeOf_(n.created_at) >= since;
  });
}

/** event 'completed' | 'pdf_ready' to everyone involved, the watcher copy as fyi_<event>. */
function toCompletedList_(r, event, headline, extra) {
  var users = usersById_();
  sendOnce_(r, users, '', [
    { ids: completedIds_(r, users), event: event, text: noticeText_(r, headline, false, extra) },
    { ids: watcherIds_(r, null), event: 'fyi_' + event, text: noticeText_(r, headline, true, extra) }]);
}

/**
 * The PDF of r is stored (pdfReady) or has finally failed. "completed" goes out
 * once per completion; a PDF made after a failure is announced as "pdf_ready".
 */
function noticeCompleted_(r, pdfReady) {
  noticeSafe_('completed', r, function () {
    if (!completedQueued_(r)) {
      toCompletedList_(r, 'completed', 'is completed', pdfReady ? [] : ['The PDF is not ready yet.']);
    } else if (pdfReady) {
      toCompletedList_(r, 'pdf_ready', 'PDF is ready', []);
    }
  });
}

/** The PDF finally failed: every ADMIN is told (Telegram is sent by the caller, outside the lock). */
function noticePdfFailed_(r) {
  noticeSafe_('admin_alert', r, function () {
    var users = usersById_();
    sendOnce_(r, users, '', [{ ids: adminIds_(users), event: 'admin_alert',
      text: noticeText_(r, 'PDF could not be made') }]);
  });
}
