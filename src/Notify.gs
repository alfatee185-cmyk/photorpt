// ═══════════════════════════════════════════════════════
// FILE    : Notify.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 03
// DATE    : 08/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : Admin alerts over the Telegram Bot API; user notices by LINE push
//           + email (notifyUser_). Every attempt (sent,
//           failed or skipped) writes one NOTIFY_LOG row. Never throws.
//           The bot token is never logged.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:11 | Initial creation: adminTelegram_
// Rev 02 | 07/12/2026 09:00 | T11: notifyUser_ (LINE push + email to one user)
// Rev 03 | 08/12/2026 09:00 | T24: notifyUser_ takes {log_text, link} and returns true when sent
// ═══════════════════════════════════════════════════════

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
}

/**
 * notifyUser_(user, event, subject, text, opt?) — user = USERS row object.
 * LINE push when line_friend, email when there is an address; one NOTIFY_LOG
 * row per channel. Never throws. Call outside the lock, after the save.
 * opt.log_text is stored instead of text (for text that must not be kept),
 * opt.link replaces EXEC_URL. The link goes on the message only, never into
 * NOTIFY_LOG. Returns true when at least one channel was SENT.
 */
function notifyUser_(user, event, subject, text, opt) {
  var sent = false;
  try {
    var o = opt || {}, kept = o.log_text === undefined ? text : o.log_text;
    var link = o.link || prop_('EXEC_URL');
    var body = String(text) + (link ? '\n' + link : '');
    var res = linePush_(user, body);
    sent = res.status === 'SENT';
    logNotify_('line', user.user_id, event, kept, res.status, res.error);
    var to = unq_(user.email);
    if (to) {
      res = sendMail_(to, '[PhotoRpt] ' + subject, body);
      sent = sent || res.status === 'SENT';
      logNotify_('email', user.user_id, event, kept, res.status, res.error);
    }
  } catch (e) {
    console.error('notifyUser_ failed: ' + event + ' ' + (e && e.name));
  }
  return sent;
}

/** {status, error}. error = HTTP status or error name only. */
function linePush_(user, body) {
  try {
    if (String(user.line_friend).toUpperCase() !== 'TRUE' || !user.line_user_id) return { status: 'SKIPPED_NOT_FRIEND', error: '' };
    var token = prop_('LINE_MSG_TOKEN');
    if (!token) return { status: 'SKIPPED_NO_CONFIG', error: '' };
    var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ to: String(user.line_user_id), messages: [{ type: 'text', text: body }] }),
      muteHttpExceptions: true
    });
    var code = r.getResponseCode();
    return code === 200 ? { status: 'SENT', error: '' } : { status: 'FAILED', error: 'http ' + code };
  } catch (e) {
    return { status: 'FAILED', error: (e && e.name) || 'Error' };
  }
}

function sendMail_(to, subject, body) {
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return { status: 'QUOTA_DEFERRED', error: '' };
    MailApp.sendEmail(to, subject, body);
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
