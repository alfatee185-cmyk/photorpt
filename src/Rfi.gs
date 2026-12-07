// ═══════════════════════════════════════════════════════
// FILE    : Rfi.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 07/12/2026 17:00
// AUTHOR  : tp
// SUMMARY : RFI endpoints (docs/contracts/day3-interface): rfiSearch,
//           rfiConfirm (manual entry or pick existing). One RFI number = one
//           RFI row. Linking never touches REPORTS.updated_at.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 07/12/2026 17:00 | T18: initial creation
// ═══════════════════════════════════════════════════════

var RFI_SEARCH_MAX = 20;

/** Numbers are the same when they differ only in case and spaces. */
function rfiKey_(no) {
  return String(no).toUpperCase().replace(/\s+/g, '');
}

function publicRfi_(r) {
  return { rfi_id: String(r.rfi_id), rfi_no: unq_(r.rfi_no), rfi_title: unq_(r.rfi_title) };
}

/** {rfi_id, rfi_no, rfi_title} for a report's link, or null. */
function rfiRef_(rfiId) {
  if (!rfiId) return null;
  var t = readTab_('RFI'), i = findRow_(t.values, COL_('RFI').rfi_id, rfiId);
  if (i === -1) return null;
  var r = objFrom_('RFI', t.values[i]);
  return isDeleted_(r) ? null : publicRfi_(r);
}

/**
 * [{i, r}] of the RFIs this user may find. A VENDOR sees those linked to a
 * report of its own company, or confirmed by a user of its company.
 */
function visibleRfis_(user, values) {
  var all = [], i;
  for (i = 1; i < values.length; i++) {
    var r = objFrom_('RFI', values[i]);
    if (r.rfi_id && !isDeleted_(r)) all.push({ i: i, r: r });
  }
  if (user.role !== 'VENDOR') return all;
  var company = String(user.company_id || '');
  if (!company) return [];
  var linked = {}, mine = {};
  var rt = readTab_('REPORTS').values, RC = COL_('REPORTS');
  for (i = 1; i < rt.length; i++) {
    var rep = objFrom_('REPORTS', rt[i]);
    if (rep.rfi_id && !isDeleted_(rep) && String(rt[i][RC.company_id]) === company) linked[String(rep.rfi_id)] = true;
  }
  var ut = readTab_('USERS').values, UC = COL_('USERS');
  for (i = 1; i < ut.length; i++) if (String(ut[i][UC.company_id]) === company) mine[String(ut[i][UC.user_id])] = true;
  return all.filter(function (e) {
    return linked[String(e.r.rfi_id)] === true || mine[String(e.r.confirmed_by)] === true;
  });
}

/** rfiSearch(token, {text?}) → newest first, at most RFI_SEARCH_MAX. */
function rfiSearch(token, data) {
  return api_(token, ['VENDOR', 'ADMIN'], function (ctx) {
    var d = data || {}, text = d.text ? String(d.text).trim().toLowerCase() : '';
    var hits = visibleRfis_(ctx.user, readTab_('RFI').values).filter(function (e) {
      return !text || (unq_(e.r.rfi_no) + '\n' + unq_(e.r.rfi_title)).toLowerCase().indexOf(text) !== -1;
    });
    hits.forEach(function (e) { e.at = new Date(isoStr_(e.r.created_at)).getTime() || 0; });
    hits.sort(function (a, b) { return b.at - a.at || b.i - a.i; });
    return hits.slice(0, RFI_SEARCH_MAX).map(function (e) { return publicRfi_(e.r); });
  });
}

/** CONFIG rfi_no_regex: blank or broken counts as a match. Never blocks. */
function rfiFormatOk_(no) {
  var re = cfg_('rfi_no_regex');
  if (!re) return true;
  try { return new RegExp(re).test(no); } catch (e) { return true; }
}

/** The RFI row for a typed number: the existing one, or a new MANUAL row. Caller holds the lock. */
function rfiByNumber_(userId, d) {
  var no = reqText_(d, 'rfi_no', 0).replace(/\s+/g, ' ');
  if (no.length > 60) throw err_('Invalid', 'rfi_no');
  var title = optText_(d, 'rfi_title', 200), key = rfiKey_(no);
  var t = readTab_('RFI'), C = COL_('RFI');
  for (var i = 1; i < t.values.length; i++) {
    var r = objFrom_('RFI', t.values[i]);
    if (!r.rfi_id || isDeleted_(r) || rfiKey_(unq_(r.rfi_no)) !== key) continue;
    if (title && !unq_(r.rfi_title)) {
      r.rfi_title = title;
      t.sheet.getRange(i + 1, C.rfi_title + 1).setValue(cellSafe_(title));
    }
    return r;
  }
  var row = { rfi_id: uuid_(), rfi_no: no, rfi_title: title, source: 'MANUAL', confirmed_by: userId, created_at: nowIso_() };
  appendRows_('RFI', [rowFrom_('RFI', row)]);
  return row;
}

/**
 * rfiConfirm(token, {report_id, rfi_id} | {report_id, rfi_no, rfi_title?})
 * → {rfi_id, rfi_no, rfi_title, format_ok}. Replaces any earlier link.
 */
function rfiConfirm(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {};
    return withLock_(function () {
      var x = draftReport_(ctx.user, d.report_id), rfi = null;
      if (d.rfi_id) {
        var seen = visibleRfis_(ctx.user, readTab_('RFI').values);
        for (var i = 0; i < seen.length; i++) if (String(seen[i].r.rfi_id) === String(d.rfi_id)) rfi = seen[i].r;
        if (!rfi) throw err_('NotFound', 'rfi');
      } else {
        rfi = rfiByNumber_(ctx.user.user_id, d);
      }
      var out = publicRfi_(rfi), C = COL_('REPORTS');
      x.sheet.getRange(x.i + 1, C.rfi_id + 1).setValue(cellSafe_(out.rfi_id));
      x.sheet.getRange(x.i + 1, C.rfi_no + 1).setValue(cellSafe_(out.rfi_no));
      logEvent_(ctx.user.user_id, 'rfi_confirm', 'REPORT', x.r.report_id, { rfi_id: out.rfi_id, rfi_no: out.rfi_no });
      out.format_ok = rfiFormatOk_(out.rfi_no);
      return out;
    });
  });
}
