// ═══════════════════════════════════════════════════════
// FILE    : Watchers.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 09/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : Watchers (D32, docs/contracts/day5-interface), ADMIN only:
//           watcherList, watcherSave, watcherDelete (tombstone).
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 09/12/2026 09:00 | T30: initial creation
// ═══════════════════════════════════════════════════════

var WATCH_SCOPES = ['ALL', 'STEP', 'COMPANY'];
var WATCH_STEPS = { VENDOR: 'Vendor step', SINOPEC: 'Sinopec step', PTT: 'PTT / WTL step' };

function watcherRow_(w, users) {
  var u = users[String(w.user_id)], value = unq_(w.scope_value), type = String(w.scope_type);
  var label = type === 'ALL' ? 'All reports' : type === 'STEP' ? (WATCH_STEPS[value] || value) : 'Company: ' + unq_(companyName_(value));
  return { watch_id: String(w.watch_id), user_id: String(w.user_id),
    full_name: u ? unq_(u.full_name || u.display_name) : '', company_name: u ? unq_(companyName_(u.company_id)) : '',
    active: !!u && !isDeleted_(u) && u.status === 'ACTIVE', scope_type: type, scope_value: value, scope_label: label };
}

/** watcherList(token, {}) → live rows by name. */
function watcherList(token, data) {
  return api_(token, ['ADMIN'], function () {
    var t = readTab_('WATCHERS'), users = usersById_(), out = [];
    for (var i = 1; i < t.values.length; i++) {
      var w = objFrom_('WATCHERS', t.values[i]);
      if (w.watch_id && !isDeleted_(w)) out.push(watcherRow_(w, users));
    }
    out.sort(function (a, b) { return byText_(a.full_name, b.full_name) || byText_(a.scope_label, b.scope_label); });
    return out;
  });
}

/** An existing company of party VENDOR, active or not. */
function isVendorCompany_(companyId) {
  var t = readTab_('COMPANIES'), i = findRow_(t.values, COL_('COMPANIES').company_id, companyId);
  if (i === -1) return false;
  var c = objFrom_('COMPANIES', t.values[i]);
  return !isDeleted_(c) && c.party === 'VENDOR';
}

/** watcherSave(token, {user_id, scope_type, scope_value}) → the row. The same live row is not added twice. */
function watcherSave(token, data) {
  return api_(token, ['ADMIN'], function (ctx) {
    var d = data || {};
    return withLock_(function () {
      var users = usersById_(), userId = String(d.user_id || ''), u = users[userId];
      if (!u || isDeleted_(u) || u.status !== 'ACTIVE') throw err_('Invalid', 'user_id');
      var type = String(d.scope_type || '');
      if (WATCH_SCOPES.indexOf(type) === -1) throw err_('Invalid', 'scope_type');
      var value = type === 'ALL' ? '' : String(d.scope_value || '');
      if (u.role === 'VENDOR' && (type !== 'COMPANY' || !u.company_id || value !== String(u.company_id))) throw err_('Invalid', 'scope_type');
      if (type === 'STEP' && !WATCH_STEPS.hasOwnProperty(value)) throw err_('Invalid', 'scope_value');
      if (type === 'COMPANY' && !isVendorCompany_(value)) throw err_('Invalid', 'scope_value');

      var t = readTab_('WATCHERS');
      for (var i = 1; i < t.values.length; i++) {
        var o = objFrom_('WATCHERS', t.values[i]);
        if (o.watch_id && !isDeleted_(o) && String(o.user_id) === userId && o.scope_type === type &&
          unq_(o.scope_value) === value) return watcherRow_(o, users);
      }
      var w = { watch_id: uuid_(), user_id: userId, scope_type: type, scope_value: value,
        created_by: ctx.user.user_id, created_at: nowIso_(), deleted: '' };
      appendRows_('WATCHERS', [rowFrom_('WATCHERS', w)]);
      logEvent_(ctx.user.user_id, 'watcher_save', 'WATCHER', w.watch_id, { user_id: userId, scope_type: type, scope_value: value });
      return watcherRow_(w, users);
    });
  });
}

/** watcherDelete(token, {watch_id}) → null. Tombstone; unknown or already removed → NotFound. */
function watcherDelete(token, data) {
  return api_(token, ['ADMIN'], function (ctx) {
    var id = (data || {}).watch_id;
    withLock_(function () {
      var t = readTab_('WATCHERS'), C = COL_('WATCHERS'), i = findRow_(t.values, C.watch_id, id);
      if (i === -1 || isDeleted_(objFrom_('WATCHERS', t.values[i]))) throw err_('NotFound', 'watcher');
      t.sheet.getRange(i + 1, C.deleted + 1).setValue('TRUE');
      logEvent_(ctx.user.user_id, 'watcher_delete', 'WATCHER', id, { user_id: String(t.values[i][C.user_id]) });
    });
    return null;
  });
}
