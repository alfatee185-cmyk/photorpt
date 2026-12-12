// ═══════════════════════════════════════════════════════
// FILE    : EditCode.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 03
// DATE    : 12/12/2026 10:00
// AUTHOR  : tp
// SUMMARY : Reopen with a one-time code (D37, docs/contracts/day4-interface):
//           editCodeRequest, editCodeUse. One code per person, kept as an HMAC
//           in CacheService only. A code is never logged, neither in
//           EVENT_LOG, NOTIFY_LOG nor the console.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 08/12/2026 09:00 | T24: initial creation
// Rev 02 | 08/12/2026 13:00 | T24b: the request is dropped by revise_ after the report is saved,
//        |                  | so the same code still works if that save failed
// Rev 03 | 12/12/2026 10:00 | T40 (day6 A): LINE first, email only as backup; sent_by in the result;
//        |                  | backup mail subject without "code"
// ═══════════════════════════════════════════════════════

var EDIT_CODE_TTL_S = 600;
var EDIT_CODE_GAP_MS = 60000;
var EDIT_CODE_PER_HOUR = 3;
var EDIT_CODE_TRIES = 5;

/* ======================= helpers ======================= */

/** Drop the live request of a report. Status and rev are checked at use as well. */
function cancelEditCode_(reportId) {
  try { CacheService.getScriptCache().remove('EC_' + reportId); }
  catch (e) { console.error('cancelEditCode_ ' + (e && e.name)); }
}

function codeHash_(requestId, userId, code) {
  return hmacHex_(requestId + '|' + userId + '|' + code, reqProp_('SESSION_HMAC_SECRET'));
}

/** 6 digits from a random UUID, leading zeros kept, not one of taken. */
function newCode_(taken) {
  var code;
  do { code = ('00000' + (parseInt(randHex_(4), 16) % 1000000)).slice(-6); } while (taken[code]);
  taken[code] = true;
  return code;
}

/** ACTIVE ADMIN, or active picked signer of the step. users = usersById_(). */
function mayAllowEdit_(users, reportId, step) {
  var out = {};
  var rows = signerRows_(readTab_('REPORT_SIGNERS').values, reportId);
  for (var id in users) {
    if (users.hasOwnProperty(id) && isCandidate_(users[id], 'ADMIN')) out[id] = true;
  }
  rows.forEach(function (e) {
    var uid = String(e.s.user_id);
    if (String(e.s.step) === step[1] && isCandidate_(users[uid], step[2])) out[uid] = true;
  });
  return out;
}

/** The creator's own visible report: other VENDOR of the company → Forbidden, not pending → Conflict. */
function editableByCode_(user, reportId) {
  var x = findReport_(user, reportId);
  if (String(x.r.created_by) !== String(user.user_id)) throw err_('Forbidden', 'not the creator');
  if (!currentStep_(String(x.r.status))) throw err_('Conflict', 'status');
  return x;
}

/** 60 s between requests and EDIT_CODE_PER_HOUR per report, else Invalid(too_soon). Records this one. */
function countRequest_(reportId, nowMs) {
  var cache = CacheService.getScriptCache(), key = 'ECR_' + reportId;
  var raw = cache.get(key), times = (raw ? JSON.parse(raw) : []).filter(function (t) { return nowMs - t < 3600000; });
  if (times.length >= EDIT_CODE_PER_HOUR || (times.length && nowMs - times[times.length - 1] < EDIT_CODE_GAP_MS)) {
    throw err_('Invalid', 'too_soon');
  }
  times.push(nowMs);
  cache.put(key, JSON.stringify(times), 3600);
}

/* ======================= endpoints ======================= */

/** editCodeRequest(token, {report_id, reason}) → {sent_to: [full_name], sent_by: {full_name: 'line'|'email'}, ttl_s} */
function editCodeRequest(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {};
    var made = withLock_(function () {
      var x = editableByCode_(ctx.user, d.report_id), r = x.r, reportId = String(r.report_id);
      var reason = reqText_(d, 'reason', 500), nowMs = Date.now();
      countRequest_(reportId, nowMs);
      var users = usersById_(), ids = Object.keys(mayAllowEdit_(users, reportId, currentStep_(String(r.status))));
      var requestId = uuid_(), taken = {}, people = {}, send = [];
      ids.forEach(function (uid) {
        var code = newCode_(taken);
        people[uid] = codeHash_(requestId, uid, code);
        send.push({ user: users[uid], code: code });
      });
      CacheService.getScriptCache().put('EC_' + reportId, JSON.stringify({ id: requestId, status: String(r.status),
        rev: Number(r.rev) || 0, reason: reason, exp: nowMs + EDIT_CODE_TTL_S * 1000, tries: 0, people: people }), EDIT_CODE_TTL_S);
      logEvent_(ctx.user.user_id, 'edit_code_request', 'REPORT', reportId, { reason: reason, recipients: ids });
      return { r: r, reason: reason, send: send };
    });

    /* outside the lock: LINE and mail are slow */
    var no = unq_(made.r.report_no), vendor = unq_(made.r.vendor_name);
    var requester = unq_(ctx.user.full_name || ctx.user.display_name), link = qrUrl_(made.r), sentTo = [], sentBy = {};
    var head = 'PhotoRpt: request to edit report ' + no + '\nVendor: ' + vendor + '\nRequested by: ' + requester +
      '\nReason: ' + made.reason;
    made.send.forEach(function (s) {
      var text = head + '\nCode: ' + s.code + ' (valid 10 minutes)\nIf you give this code to the requester: ' +
        'The report goes back to the vendor and all signatures are cancelled.';
      var opt = { log_text: head, link: link, line_first: true };
      if (notifyUser_(s.user, 'edit_code', 'Request to edit report ' + no, text, opt)) {
        var name = unq_(s.user.full_name || s.user.display_name);
        sentTo.push(name);
        sentBy[name] = opt.by;
      }
    });
    return { sent_to: sentTo, sent_by: sentBy, ttl_s: EDIT_CODE_TTL_S };
  });
}

/**
 * editCodeUse(token, {report_id, code}) → report. Check, count and use are one
 * locked step, so a code works once.
 */
function editCodeUse(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {};
    var reportId = withLock_(function () {
      var x = editableByCode_(ctx.user, d.report_id), id = String(x.r.report_id);
      var cache = CacheService.getScriptCache(), key = 'EC_' + id, raw = cache.get(key);
      var q = raw ? JSON.parse(raw) : null, nowMs = Date.now();
      if (!q || !(nowMs < q.exp) || q.status !== String(x.r.status) || q.rev !== (Number(x.r.rev) || 0)) {
        throw err_('Invalid', 'code_expired');
      }
      var code = String(d.code === null || d.code === undefined ? '' : d.code).replace(/\s+/g, ''), by = '';
      if (/^\d{6}$/.test(code)) {
        for (var uid in q.people) {
          if (q.people.hasOwnProperty(uid) && safeEq_(q.people[uid], codeHash_(q.id, uid, code))) by = uid;
        }
      }
      if (!by) {
        q.tries++;
        if (q.tries >= EDIT_CODE_TRIES) cache.remove(key);
        else cache.put(key, JSON.stringify(q), Math.max(1, Math.ceil((q.exp - nowMs) / 1000)));
        logEvent_(ctx.user.user_id, 'edit_code_wrong', 'REPORT', id, { tries: q.tries });
        throw err_('Invalid', 'code');
      }
      if (!mayAllowEdit_(usersById_(), id, currentStep_(q.status))[by]) throw err_('Invalid', 'code_expired');
      revise_(x, ctx.user.user_id, 'edit_code_use', { allowed_by: by, reason: q.reason });
      return id;
    });
    return reportViewById_(ctx.user, reportId);
  });
}
