// ═══════════════════════════════════════════════════════
// FILE    : Signers.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 03
// DATE    : 09/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : Signer picking (docs/contracts/day3-interface): signerCandidates,
//           reportSignersSet, and the signer lists shown by reportGet. Step
//           SINOPEC = role CONTRACTOR, step PTT = role OWNER (PTT / WTL).
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 07/12/2026 17:00 | T18: initial creation
// Rev 02 | 08/12/2026 09:00 | T24: changes after submit (a step already signed is closed; an
//        |                  | open step keeps at least one active signer)
// Rev 03 | 09/12/2026 09:00 | T30: a signer added to the step now waiting gets a notice
// ═══════════════════════════════════════════════════════

var SIGNERS_PER_STEP = 10;

/* [client key, REPORT_SIGNERS.step, USERS.role] */
var SIGNER_STEPS = [['sinopec', 'SINOPEC', 'CONTRACTOR'], ['ptt', 'PTT', 'OWNER']];

/** user_id → USERS row object, from one fresh read. */
function usersById_() {
  var t = readTab_('USERS'), m = {};
  for (var i = 1; i < t.values.length; i++) {
    var u = objFrom_('USERS', t.values[i]);
    if (u.user_id) m[String(u.user_id)] = u;
  }
  return m;
}

function isCandidate_(u, role) {
  return !!u && !isDeleted_(u) && u.status === 'ACTIVE' && u.role === role;
}

/** No email, phone or LINE id. */
function signerCard_(userId, u) {
  return { user_id: String(userId), full_name: u ? unq_(u.full_name || u.display_name) : '',
    position: u ? unq_(u.position) : '', company_name: u ? unq_(companyName_(u.company_id)) : '' };
}

/** Live REPORT_SIGNERS rows of one report: [{i, s}] in the order added. */
function signerRows_(values, reportId) {
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var s = objFrom_('REPORT_SIGNERS', values[i]);
    if (s.rs_id && !isDeleted_(s) && String(s.report_id) === String(reportId)) out.push({ i: i, s: s });
  }
  return out;
}

/** {sinopec: Signer[], ptt: Signer[]} with active = still a candidate for the step. */
function reportSigners_(reportId) {
  var rows = signerRows_(readTab_('REPORT_SIGNERS').values, reportId), out = { sinopec: [], ptt: [] };
  if (!rows.length) return out;
  var users = usersById_();
  SIGNER_STEPS.forEach(function (step) {
    rows.forEach(function (e) {
      if (String(e.s.step) !== step[1]) return;
      var u = users[String(e.s.user_id)], card = signerCard_(e.s.user_id, u);
      card.active = isCandidate_(u, step[2]);
      out[step[0]].push(card);
    });
  });
  return out;
}

/** signerCandidates(token, {}) → {sinopec: [..], ptt: [..]} by name. */
function signerCandidates(token, data) {
  return api_(token, ['VENDOR', 'ADMIN'], function () {
    var users = usersById_(), out = { sinopec: [], ptt: [] };
    SIGNER_STEPS.forEach(function (step) {
      for (var id in users) {
        if (users.hasOwnProperty(id) && isCandidate_(users[id], step[2])) out[step[0]].push(signerCard_(id, users[id]));
      }
      out[step[0]].sort(function (a, b) { return byText_(a.full_name, b.full_name); });
    });
    return out;
  });
}

/** Wanted user ids of one step, repeats dropped, at most SIGNERS_PER_STEP; else Invalid(key). */
function signerIds_(d, key) {
  var raw = d[key], out = [];
  if (!raw || typeof raw !== 'object' || typeof raw.length !== 'number') throw err_('Invalid', key);
  for (var i = 0; i < raw.length; i++) {
    if (typeof raw[i] !== 'string' || !raw[i]) throw err_('Invalid', key);
    if (out.indexOf(raw[i]) === -1) out.push(raw[i]);
  }
  if (out.length > SIGNERS_PER_STEP) throw err_('Invalid', key);
  return out;
}

/**
 * reportSignersSet(token, {report_id, sinopec: [user_id], ptt: [user_id]}) → signers
 * Replaces both lists, writing only the difference. After submit the list of a
 * step already signed must stay as stored, and an open step needs at least one
 * active signer. COMPLETED / VOID → Conflict.
 */
function reportSignersSet(token, data) {
  return api_(token, ['VENDOR', 'ADMIN'], function (ctx) {
    var d = data || {};
    return withLock_(function () {
      var x = findReport_(ctx.user, d.report_id), reportId = String(x.r.report_id);
      if (ctx.user.role === 'VENDOR' && String(x.r.created_by) !== String(ctx.user.user_id)) throw err_('Forbidden', 'not the creator');
      var status = String(x.r.status), draft = status === 'DRAFT';
      if (!draft && !currentStep_(status)) throw err_('Conflict', 'status');
      var t = readTab_('REPORT_SIGNERS'), rows = signerRows_(t.values, reportId), users = usersById_();
      var add = [], drop = [], now = nowIso_();
      SIGNER_STEPS.forEach(function (step) {            /* check everything before any write */
        var want = signerIds_(d, step[0]), have = [];
        if (status === 'PENDING_PTT' && step[1] === 'SINOPEC') {       /* already signed */
          var stored = [];
          rows.forEach(function (e) {
            var id = String(e.s.user_id);
            if (String(e.s.step) === step[1] && stored.indexOf(id) === -1) stored.push(id);
          });
          if (want.length !== stored.length || want.some(function (id) { return stored.indexOf(id) === -1; })) throw err_('Invalid', step[0]);
          return;
        }
        if (!draft && !want.some(function (id) { return isCandidate_(users[id], step[2]); })) throw err_('Invalid', step[0]);
        rows.forEach(function (e) {
          if (String(e.s.step) !== step[1]) return;
          var id = String(e.s.user_id);
          if (want.indexOf(id) === -1 || have.indexOf(id) !== -1) drop.push(e); else have.push(id);
        });
        want.forEach(function (id) {
          if (have.indexOf(id) !== -1) return;          /* may stay even if no longer active */
          if (!isCandidate_(users[id], step[2])) throw err_('Invalid', step[0]);
          add.push({ rs_id: uuid_(), report_id: reportId, step: step[1], user_id: id,
            added_by: ctx.user.user_id, added_at: now, deleted: '' });
        });
      });
      var col = COL_('REPORT_SIGNERS').deleted;
      drop.forEach(function (e) { t.sheet.getRange(e.i + 1, col + 1).setValue('TRUE'); });
      appendRows_('REPORT_SIGNERS', add.map(function (s) { return rowFrom_('REPORT_SIGNERS', s); }));
      if (add.length || drop.length) {
        logEvent_(ctx.user.user_id, 'report_signers_set', 'REPORT', reportId, {
          added: add.map(function (s) { return s.user_id; }),
          removed: drop.map(function (e) { return String(e.s.user_id); }) });
      }
      noticeSigners_(ctx.user.user_id, x.r, add);
      return reportSigners_(reportId);
    });
  });
}
