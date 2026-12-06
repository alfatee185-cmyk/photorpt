// ═══════════════════════════════════════════════════════
// FILE    : Notify.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 06/12/2026 08:11
// AUTHOR  : tp
// SUMMARY : Admin alerts over the Telegram Bot API. Every attempt (sent,
//           failed or skipped) writes one NOTIFY_LOG row. Never throws.
//           The bot token is never logged.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:11 | Initial creation: adminTelegram_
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
