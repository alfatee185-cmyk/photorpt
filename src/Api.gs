// ═══════════════════════════════════════════════════════
// FILE    : Api.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 04
// DATE    : 06/12/2026 12:00
// AUTHOR  : tp
// SUMMARY : Public google.script.run endpoints (docs/contracts/day1-interface):
//           ping, me, logout, spikeReport. authStart, companyList, userRegister live in Auth.gs.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:11 | Initial creation (Day 1)
// Rev 02 | 06/12/2026 08:15 | Rate cap on anonymous spikeReport (60/min global)
// Rev 03 | 06/12/2026 08:16 | spikeReport returns ServerError if the log row was not written
// Rev 04 | 06/12/2026 12:00 | T6: doc only (companyList/userRegister live in Auth.gs; me uses new publicUser_)
// ═══════════════════════════════════════════════════════

var ANON_SPIKE_PER_MIN = 60;

/** Global per-minute cap on anonymous reports (cache counter, best effort). */
function anonSpikeAllowed_() {
  var cache = CacheService.getScriptCache();
  var key = 'SPK_' + Math.floor(Date.now() / 60000);
  var n = Number(cache.get(key)) || 0;
  if (n >= ANON_SPIKE_PER_MIN) return false;
  cache.put(key, String(n + 1), 120);
  return true;
}

/** No guard: liveness check, token may be ''. */
function ping(token, data) {
  return ok_({ ts: nowIso_() });
}

/** Any signed-in user, any status (Register / Waiting views need it). */
function me(token, data) {
  return api_(token, 'ANY', function (ctx) {
    return publicUser_(ctx.user);
  });
}

function logout(token, data) {
  return api_(token, 'ANY', function (ctx) {
    revokeSession_(ctx.sid);
    logEvent_(ctx.user.user_id, 'logout', 'USER', ctx.user.user_id);
    return null;
  });
}

/**
 * spikeReport(token, {spike:'S1'|'S7', ua, results:{...}}) → null
 * Device-spike results into EVENT_LOG. Token is optional: a missing or bad
 * one is recorded as 'anon', so a failed login can still report. Anonymous
 * calls are rate-capped; the script lock is held only for the one log append.
 */
function spikeReport(token, data) {
  try {
    var spike = data && data.spike;
    if (spike !== 'S1' && spike !== 'S7') throw err_('BadRequest', 'spike');
    var actor = 'anon';
    if (token) {
      try { actor = loadSession_(token).userId; } catch (e1) { actor = 'anon'; }
    }
    if (actor === 'anon' && !anonSpikeAllowed_()) throw err_('BadRequest', 'rate');
    var detail = JSON.stringify({ ua: String(data.ua || '').slice(0, 300), results: data.results || {} });
    /* the log row IS the report: never answer ok if it was lost */
    if (!logEvent_(actor, 'spike_' + spike, 'SPIKE', '', detail.slice(0, 2000))) throw err_('ServerError', 'spike log not written');
    return ok_(null);
  } catch (e) {
    if (PUBLIC_ERRORS.indexOf(e.name) === -1) console.error('spikeReport ' + (e && e.stack ? e.stack : e));
    return fail_(e);
  }
}
