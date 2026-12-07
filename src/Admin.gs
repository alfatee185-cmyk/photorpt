// ═══════════════════════════════════════════════════════
// FILE    : Admin.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 02
// DATE    : 07/12/2026 09:45
// AUTHOR  : tp
// SUMMARY : ADMIN endpoints (docs/contracts/day2-interface): userList,
//           userApprove, userReject, userUpdate, companyAdminList, companySave.
//           Every change re-reads the row under the lock, clears the user
//           cache and writes EVENT_LOG. Notices go out after the lock.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 07/12/2026 09:00 | T11: initial creation
// Rev 02 | 07/12/2026 09:45 | userApprove / userReject also refuse an ADMIN-role row (Forbidden)
// ═══════════════════════════════════════════════════════

/* ADMIN is not assignable (D39). */
var ASSIGNABLE_ROLES = ['VENDOR', 'CONTRACTOR', 'OWNER', 'VIEWER'];
var COMPANY_PARTIES = ['VENDOR', 'CONTRACTOR', 'OWNER'];

function byText_(a, b) {
  a = String(a).toLowerCase(); b = String(b).toLowerCase();
  return a < b ? -1 : (a > b ? 1 : 0);
}

/* ======================= users ======================= */

/** publicUser_ plus the admin-only dates. */
function adminUser_(u) {
  var o = publicUser_(u);
  o.registered_at = isoStr_(u.registered_at);
  o.approved_at = isoStr_(u.approved_at);
  return o;
}

/** userList(token, {}) → not deleted, not NEW; PENDING first, then by full_name. */
function userList(token, data) {
  return api_(token, ['ADMIN'], function () {
    var t = readTab_('USERS'), out = [];
    for (var i = 1; i < t.values.length; i++) {
      var u = objFrom_('USERS', t.values[i]);
      if (!u.user_id || isDeleted_(u) || u.status === 'NEW') continue;
      out.push(adminUser_(u));
    }
    out.sort(function (a, b) {
      var pa = a.status === 'PENDING' ? 0 : 1, pb = b.status === 'PENDING' ? 0 : 1;
      return pa !== pb ? pa - pb : byText_(a.full_name, b.full_name);
    });
    return out;
  });
}

/**
 * Lock, re-read the user row, let fn change it, save, clear the cache, log.
 * Unknown or deleted id → NotFound. Returns the saved row object.
 */
function changeUser_(actorId, userId, action, fn) {
  return withLock_(function () {
    var t = readTab_('USERS'), C = COL_('USERS');
    var i = findRow_(t.values, C.user_id, userId);
    if (i === -1) throw err_('NotFound', 'user');
    var u = objFrom_('USERS', t.values[i]);
    if (isDeleted_(u)) throw err_('NotFound', 'user');
    var detail = fn(u);
    writeRow_(t.sheet, i, rowFrom_('USERS', u));
    CacheService.getScriptCache().remove('U_' + u.user_id);
    logEvent_(actorId, action, 'USER', u.user_id, detail);
    return u;
  });
}

/** The ACTIVE, not deleted company row object, or null. */
function activeCompany_(companyId) {
  var t = readTab_('COMPANIES'), C = COL_('COMPANIES'), i = findRow_(t.values, C.company_id, companyId);
  if (i === -1) return null;
  var c = objFrom_('COMPANIES', t.values[i]);
  return c.status === 'ACTIVE' && !isDeleted_(c) ? c : null;
}

/** For VENDOR / CONTRACTOR / OWNER the company's party must equal the role; VIEWER: any ACTIVE company. */
function checkRoleCompany_(role, companyId) {
  var c = activeCompany_(companyId);
  if (!c || (COMPANY_PARTIES.indexOf(role) !== -1 && c.party !== role)) throw err_('Invalid', 'company_id');
}

/** userApprove(token, {user_id, role?, company_id?}) → user. PENDING or REJECTED → ACTIVE. */
function userApprove(token, data) {
  return api_(token, ['ADMIN'], function (ctx) {
    var d = data || {};
    var u = changeUser_(ctx.user.user_id, d.user_id, 'user_approve', function (u) {
      if (u.role === 'ADMIN') throw err_('Forbidden', 'admin row');
      if (u.status !== 'PENDING' && u.status !== 'REJECTED') throw err_('Conflict', 'status');
      var role = d.role ? String(d.role) : String(u.party);
      var companyId = d.company_id ? String(d.company_id) : String(u.company_id);
      if (ASSIGNABLE_ROLES.indexOf(role) === -1) throw err_('Invalid', 'role');
      checkRoleCompany_(role, companyId);
      u.role = role; u.company_id = companyId;
      if (role !== 'VIEWER') u.party = role;
      u.status = 'ACTIVE'; u.approved_at = nowIso_(); u.approved_by = ctx.user.user_id;
      return { role: role, company_id: companyId };
    });
    notifyUser_(u, 'user_approved', 'Account approved', 'Your PhotoRpt account is active');
    return adminUser_(u);
  });
}

/** userReject(token, {user_id}) → user. PENDING → REJECTED. */
function userReject(token, data) {
  return api_(token, ['ADMIN'], function (ctx) {
    var u = changeUser_(ctx.user.user_id, (data || {}).user_id, 'user_reject', function (u) {
      if (u.role === 'ADMIN') throw err_('Forbidden', 'admin row');
      if (u.status !== 'PENDING') throw err_('Conflict', 'status');
      u.status = 'REJECTED';
      return '';
    });
    notifyUser_(u, 'user_rejected', 'Account not approved', 'Your PhotoRpt account was not approved');
    return adminUser_(u);
  });
}

/**
 * userUpdate(token, {user_id, full_name, position, role, company_id, email, phone, status}) → user
 * ACTIVE or DISABLED users only. An ADMIN row keeps its role and status.
 */
function userUpdate(token, data) {
  return api_(token, ['ADMIN'], function (ctx) {
    var d = data || {};
    var u = changeUser_(ctx.user.user_id, d.user_id, 'user_update', function (u) {
      if (u.status !== 'ACTIVE' && u.status !== 'DISABLED') throw err_('Conflict', 'status');
      var isAdmin = u.role === 'ADMIN';
      if (isAdmin && ((d.role && d.role !== 'ADMIN') || (d.status && d.status !== u.status))) throw err_('Forbidden', 'admin row');
      var fullName = reqText_(d, 'full_name', 100);
      var position = reqText_(d, 'position', 100);
      var role = isAdmin ? 'ADMIN' : reqText_(d, 'role', 0);
      if (!isAdmin && ASSIGNABLE_ROLES.indexOf(role) === -1) throw err_('Invalid', 'role');
      var companyId = reqText_(d, 'company_id', 0);
      checkRoleCompany_(role, companyId);
      var email = cleanEmail_(reqText_(d, 'email', 0));
      var phone = cleanPhone_(reqText_(d, 'phone', 0));
      var status = isAdmin ? u.status : reqText_(d, 'status', 0);
      if (!isAdmin && status !== 'ACTIVE' && status !== 'DISABLED') throw err_('Invalid', 'status');
      var before = { role: u.role, company_id: u.company_id, status: u.status };
      u.full_name = fullName; u.position = position; u.role = role; u.company_id = companyId;
      u.email = email; u.phone = phone; u.status = status;
      if (COMPANY_PARTIES.indexOf(role) !== -1) u.party = role;
      return { from: before, to: { role: role, company_id: companyId, status: status } };
    });
    return adminUser_(u);
  });
}

/* ======================= companies ======================= */

function publicCompany_(c) {
  return { company_id: String(c.company_id), company_name: unq_(c.company_name), short_code: unq_(c.short_code),
    party: String(c.party), status: String(c.status) };
}

/** companyAdminList(token, {}) → all not deleted companies, by name. */
function companyAdminList(token, data) {
  return api_(token, ['ADMIN'], function () {
    var t = readTab_('COMPANIES'), out = [];
    for (var i = 1; i < t.values.length; i++) {
      var c = objFrom_('COMPANIES', t.values[i]);
      if (!c.company_id || isDeleted_(c)) continue;
      out.push(publicCompany_(c));
    }
    out.sort(function (a, b) { return byText_(a.company_name, b.company_name); });
    return out;
  });
}

/** companySave(token, {company_id?, company_name, short_code, party, status}) → company. No id = create. */
function companySave(token, data) {
  return api_(token, ['ADMIN'], function (ctx) {
    var d = data || {};
    var name = reqText_(d, 'company_name', 100);
    var code = reqText_(d, 'short_code', 0).toUpperCase();
    if (!/^[A-Z0-9]{2,10}$/.test(code)) throw err_('Invalid', 'short_code');
    var party = reqText_(d, 'party', 0);
    if (COMPANY_PARTIES.indexOf(party) === -1) throw err_('Invalid', 'party');
    var status = reqText_(d, 'status', 0);
    if (status !== 'ACTIVE' && status !== 'INACTIVE') throw err_('Invalid', 'status');
    var id = d.company_id ? String(d.company_id) : '';

    return withLock_(function () {
      var t = readTab_('COMPANIES'), C = COL_('COMPANIES'), at = -1, c, i;
      if (id) {
        at = findRow_(t.values, C.company_id, id);
        if (at === -1 || isDeleted_(objFrom_('COMPANIES', t.values[at]))) throw err_('NotFound', 'company');
        c = objFrom_('COMPANIES', t.values[at]);
        if (c.party !== party) throw err_('Invalid', 'party');
      }
      for (i = 1; i < t.values.length; i++) {
        var o = objFrom_('COMPANIES', t.values[i]);
        if (i === at || !o.company_id || isDeleted_(o)) continue;
        if (byText_(unq_(o.company_name), name) === 0) throw err_('Invalid', 'company_name');
        if (byText_(unq_(o.short_code), code) === 0) throw err_('Invalid', 'short_code');
      }
      if (!id) c = { company_id: uuid_(), party: party, created_by: ctx.user.user_id, created_at: nowIso_(), deleted: '' };
      c.company_name = name; c.short_code = code; c.status = status;
      var row = rowFrom_('COMPANIES', c);
      if (id) writeRow_(t.sheet, at, row); else appendRows_('COMPANIES', [row]);
      companyName_._memo = null;
      logEvent_(ctx.user.user_id, id ? 'company_update' : 'company_create', 'COMPANY', c.company_id,
        { company_name: name, short_code: code, party: party, status: status });
      return publicCompany_(c);
    });
  });
}
