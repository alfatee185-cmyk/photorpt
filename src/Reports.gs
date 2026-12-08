// ═══════════════════════════════════════════════════════
// FILE    : Reports.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 04
// DATE    : 08/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : Report endpoints (docs/contracts/day2-interface): reportCreate,
//           reportUpdate, reportGet, reportList; Station/KP normalization
//           (normLoc_), numbering + renumbering (D36), Drive folder
//           (ensureFolder_, always after the save lock is released).
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 07/12/2026 09:30 | T12: initial creation
// Rev 02 | 07/12/2026 10:15 | Contract REV 03: updated_at with milliseconds, always later;
//        |                  | non-UUID report_id -> BadRequest
// Rev 03 | 07/12/2026 17:00 | T18: report object gains rfi_id, rfi_no, lat, lon; reportGet adds
//        |                  | photos, rfi, signers, limits; reportList text matches rfi_no
// Rev 04 | 08/12/2026 09:00 | T24: report object gains completed_at; reportGet object built by
//        |                  | reportView_ (Workflow.gs); reportList {to_sign}
// ═══════════════════════════════════════════════════════

var REPORT_LIST_MAX = 200;

/* ======================= Station / KP ======================= */

/**
 * normLoc_(text) → {code, loc_type: KP|BV|S|H|OTHER}. Forms follow sitelog's
 * normalizeLocationRef_, but only when the WHOLE entry matches: free text that
 * merely contains a code stays free text.
 */
function normLoc_(text) {
  var raw = String(text == null ? '' : text).trim();
  var s = raw.toUpperCase().replace(/\s+/g, '');
  var locs = masterLocs_(), i, m;
  for (i = 0; i < locs.length; i++) {
    if (locs[i].loc_code.toUpperCase().replace(/\s+/g, '') === s) return { code: locs[i].loc_code, loc_type: locs[i].loc_type };
  }
  if (/^(BV\.?)?RA[^A-Z0-9]?6(MXS?)?$/.test(s)) return { code: 'RA6MX', loc_type: 'BV' };
  if (/^(BV\.?)?WNMR$/.test(s)) return { code: 'BV5.15', loc_type: 'BV' };
  m = s.match(/^(?:BLOCKVALVE(?:STATION)?|BV[A-Z]?)[.\-]?(\d+)(?:[.\-](\d+))?$/);
  if (m) return { code: 'BV' + m[1] + (m[2] ? '.' + m[2] : ''), loc_type: 'BV' };
  m = s.match(/^KP[.\-]?(\d{1,3})(?:([+.])(\d{1,3}))?$/) || s.match(/^(\d{1,3})(\+)(\d{1,3})$/);
  if (m) {
    /* "145.5" is a decimal km (500 m); "+50" is metres (050) */
    var metres = !m[3] ? '000' : (m[2] === '.' ? (m[3] + '00').slice(0, 3) : ('00' + m[3]).slice(-3));
    return { code: 'KP' + m[1] + '+' + metres, loc_type: 'KP' };
  }
  m = s.match(/^ST?[.\-]?(\d{1,2})$/);
  if (m) return { code: 'S' + ('0' + m[1]).slice(-2), loc_type: 'S' };
  m = s.match(/^H[.\-]?(\d{1,2})$/);
  if (m) return { code: 'H' + Number(m[1]), loc_type: 'H' };
  var code = raw.toUpperCase().replace(/\s+/g, '-').replace(/[^A-Z0-9.+\-]/g, '').slice(0, 20);
  if (!code) throw err_('Invalid', 'station_kp');
  return { code: code, loc_type: 'OTHER' };
}

/* ======================= validation ======================= */

/** Optional trimmed text of at most max chars; missing = ''. */
function optText_(d, key, max) {
  var raw = d[key];
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') throw err_('Invalid', key);
  var s = raw.trim();
  if (s.length > max) throw err_('Invalid', key);
  return s;
}

/** Blank → now. ISO date or date-time; without an offset it is Bangkok time. */
function inspectionAt_(d) {
  var s = optText_(d, 'inspection_at', 40);
  if (!s) return nowIso_();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+\-]\d{2}:?\d{2})?)?$/);
  if (!m) throw err_('Invalid', 'inspection_at');
  var day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  var when = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + (m[4] || '00:00') + (m[5] || '+07:00'));
  if (isNaN(when.getTime()) || day.getUTCMonth() !== Number(m[2]) - 1 || day.getUTCDate() !== Number(m[3])) throw err_('Invalid', 'inspection_at');
  return nowIso_(when);
}

/** Clean header fields, else Invalid(field). current = the stored row on update. */
function reportFields_(d, current) {
  var f = {}, station = reqText_(d, 'station_kp', 100);
  if (current && station === unq_(current.station_kp)) {
    f.station_kp = station; f.loc_type = String(current.loc_type);
  } else {
    var loc = normLoc_(station);
    f.station_kp = loc.code; f.loc_type = loc.loc_type;
  }
  f.discipline = reqText_(d, 'discipline', 100);
  var known = masterPkgs_().some(function (p) { return p.discipline === f.discipline; });
  if (!known) throw err_('Invalid', 'discipline');
  f.title = reqText_(d, 'title', 200);
  f.system_package = optText_(d, 'system_package', 100);
  f.inspection_at = inspectionAt_(d);
  f.remarks = optText_(d, 'remarks', 1000);
  return f;
}

/* ======================= numbering (D36) ======================= */

/**
 * Next number for LOC + discipline code: COUNTERS "{LOC}|{DISC}" + 1 and one
 * REPORT_NOS row. Numbers are never reused.
 */
function allocNo_(reportId, loc, disc, userId) {
  return withLock_(function () {
    var key = loc + '|' + disc, t = readTab_('COUNTERS'), C = COL_('COUNTERS'), at = -1, n = 0;
    for (var i = 1; i < t.values.length; i++) {
      if (unq_(t.values[i][C.counter_key]) === key) { at = i; n = Number(t.values[i][C.value]) || 0; break; }
    }
    n++;
    var row = rowFrom_('COUNTERS', { counter_key: key, value: n, updated_at: nowIso_() });
    if (at === -1) appendRows_('COUNTERS', [row]); else writeRow_(t.sheet, at, row);
    var no = 'PR-' + loc + '-' + disc + '-' + (n < 10000 ? ('000' + n).slice(-4) : n);
    appendRows_('REPORT_NOS', [rowFrom_('REPORT_NOS', { report_no: no, report_id: reportId, issued_at: nowIso_(), issued_by: userId })]);
    return no;
  });
}

/** Stamp retired_at on a number this report no longer carries. Caller holds the lock. */
function retireNo_(reportNo, reportId) {
  var t = readTab_('REPORT_NOS'), C = COL_('REPORT_NOS');
  for (var i = 1; i < t.values.length; i++) {
    if (String(t.values[i][C.report_no]) === reportNo && String(t.values[i][C.report_id]) === reportId) {
      t.sheet.getRange(i + 1, C.retired_at + 1).setValue(nowIso_());
      return;
    }
  }
}

/* ======================= report object ======================= */

/** Bangkok ISO with milliseconds: REPORTS.updated_at, which doubles as the edit version. */
function stampMs_(d) {
  return Utilities.formatDate(d, 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ss.SSSXXX");
}

function updatedAt_(v) {
  return v instanceof Date ? stampMs_(v) : String(v == null ? '' : v);
}

/** A stamp strictly later than previous, even within the same millisecond. */
function nextStamp_(previous) {
  var last = new Date(previous).getTime() || 0;
  return stampMs_(new Date(Math.max(new Date().getTime(), last + 1)));
}

/** user_id → name. Memoized per execution. */
function userNames_() {
  if (!userNames_._memo) {
    var t = readTab_('USERS'), C = COL_('USERS'), m = {};
    for (var i = 1; i < t.values.length; i++) m[String(t.values[i][C.user_id])] = unq_(t.values[i][C.full_name] || t.values[i][C.display_name]);
    userNames_._memo = m;
  }
  return userNames_._memo;
}

function publicReport_(r) {
  var no = unq_(r.report_no), submitted = isoStr_(r.submitted_at);
  return { report_id: String(r.report_id), report_no: no, display_no: submitted ? no : no + '-dr',
    rev: Number(r.rev) || 0, status: String(r.status), company_id: String(r.company_id), vendor_name: unq_(r.vendor_name),
    station_kp: unq_(r.station_kp), loc_type: String(r.loc_type), system_package: unq_(r.system_package),
    discipline: unq_(r.discipline), title: unq_(r.title), remarks: unq_(r.remarks),
    inspection_at: isoStr_(r.inspection_at), photo_count: Number(r.photo_count) || 0,
    created_by: String(r.created_by), created_by_name: userNames_()[String(r.created_by)] || '',
    created_at: isoStr_(r.created_at), submitted_at: submitted, completed_at: isoStr_(r.completed_at), updated_at: updatedAt_(r.updated_at),
    rfi_id: unq_(r.rfi_id), rfi_no: unq_(r.rfi_no), lat: numOrNull_(r.lat), lon: numOrNull_(r.lon) };
}

/** A VENDOR sees only its own company's reports. */
function canSee_(user, r) {
  return user.role !== 'VENDOR' || (!!user.company_id && String(r.company_id) === String(user.company_id));
}

/** {sheet, i, r} for a report this user may see, else NotFound. */
function findReport_(user, reportId) {
  var t = readTab_('REPORTS'), C = COL_('REPORTS'), i = findRow_(t.values, C.report_id, reportId);
  var r = i === -1 ? null : objFrom_('REPORTS', t.values[i]);
  if (!r || isDeleted_(r) || !canSee_(user, r)) throw err_('NotFound', 'report');
  return { sheet: t.sheet, i: i, r: r };
}

/* ======================= endpoints ======================= */

/**
 * reportCreate(token, {report_id, station_kp, discipline, title, system_package, inspection_at, remarks})
 * report_id is made by the client: the same id from the same user returns the
 * existing report (safe retry), from another user → Conflict.
 */
function reportCreate(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {}, id = d.report_id;
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw err_('BadRequest', 'report_id');
    var saved = withLock_(function () {
      var t = readTab_('REPORTS'), C = COL_('REPORTS'), i = findRow_(t.values, C.report_id, id);
      if (i !== -1) {
        var old = objFrom_('REPORTS', t.values[i]);
        if (String(old.created_by) !== String(ctx.user.user_id) || isDeleted_(old)) throw err_('Conflict', 'report_id');
        return old;
      }
      if (!ctx.user.company_id) throw err_('Forbidden', 'no company');
      var r = reportFields_(d, null), now = nowIso_();
      r.report_id = id; r.rev = 0; r.status = 'DRAFT';
      r.company_id = ctx.user.company_id; r.vendor_name = companyName_(ctx.user.company_id);
      r.qr_token = randHex_(16); r.photo_count = 0;
      r.created_by = ctx.user.user_id; r.created_at = now; r.updated_at = stampMs_(new Date());
      r.report_no = allocNo_(id, r.station_kp, discCode_(r.discipline), ctx.user.user_id);
      appendRows_('REPORTS', [rowFrom_('REPORTS', r)]);
      logEvent_(ctx.user.user_id, 'report_create', 'REPORT', id, { report_no: r.report_no });
      return r;
    });
    ensureFolder_(id);
    return publicReport_(saved);
  });
}

/** reportUpdate(token, {report_id, <create fields>, updated_at}) → report. DRAFT only. */
function reportUpdate(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {};
    var saved = withLock_(function () {
      var x = findReport_(ctx.user, d.report_id), r = x.r, stamp = updatedAt_(r.updated_at);
      if (r.status !== 'DRAFT') throw err_('Conflict', 'status');
      if (String(d.updated_at) !== stamp) throw err_('Conflict', 'updated_at');
      var f = reportFields_(d, r), disc = discCode_(f.discipline);
      if (f.station_kp !== unq_(r.station_kp) || disc !== discCode_(unq_(r.discipline))) {
        var from = unq_(r.report_no), id = String(r.report_id);
        r.report_no = allocNo_(id, f.station_kp, disc, ctx.user.user_id);
        retireNo_(from, id);
        logEvent_(ctx.user.user_id, 'report_renumber', 'REPORT', id, { from: from, to: r.report_no });
      }
      for (var k in f) if (f.hasOwnProperty(k)) r[k] = f[k];
      r.updated_at = nextStamp_(stamp);
      writeRow_(x.sheet, x.i, rowFrom_('REPORTS', r));
      logEvent_(ctx.user.user_id, 'report_update', 'REPORT', r.report_id, '');
      return r;
    });
    ensureFolder_(saved.report_id);
    return publicReport_(saved);
  });
}

/** reportGet(token, {report_id}) → report + photos, rfi, signers, limits, content_hash, signatures, qr_url, can. */
function reportGet(token, data) {
  return api_(token, null, function (ctx) {
    return reportViewById_(ctx.user, (data || {}).report_id);
  });
}

/** report_id → true where this user is a picked signer of the step it is waiting for. */
function toSign_(user) {
  var out = {}, t = readTab_('REPORT_SIGNERS').values;
  for (var i = 1; i < t.length; i++) {
    var s = objFrom_('REPORT_SIGNERS', t[i]);
    if (s.rs_id && !isDeleted_(s) && String(s.user_id) === String(user.user_id)) out[String(s.report_id) + '|' + s.step] = true;
  }
  return out;
}

/** reportList(token, {status?, text?, to_sign?}) → newest first, at most REPORT_LIST_MAX. */
function reportList(token, data) {
  return api_(token, null, function (ctx) {
    var d = data || {}, status = d.status ? String(d.status) : '';
    var text = d.text ? String(d.text).trim().toLowerCase() : '';
    var mine = d.to_sign === true ? toSign_(ctx.user) : null;
    var t = readTab_('REPORTS'), hits = [];
    for (var i = 1; i < t.values.length; i++) {
      var r = objFrom_('REPORTS', t.values[i]);
      if (!r.report_id || isDeleted_(r) || !canSee_(ctx.user, r)) continue;
      if (status && String(r.status) !== status) continue;
      if (mine) {
        var step = currentStep_(String(r.status));
        if (!step || step[2] !== ctx.user.role || !mine[String(r.report_id) + '|' + step[1]]) continue;
      }
      if (text) {
        var hay = [unq_(r.report_no) + (isoStr_(r.submitted_at) ? '' : '-dr'), unq_(r.title), unq_(r.station_kp), unq_(r.rfi_no)].join('\n').toLowerCase();
        if (hay.indexOf(text) === -1) continue;
      }
      hits.push({ r: r, at: new Date(isoStr_(r.created_at)).getTime() || 0, i: i });
    }
    hits.sort(function (a, b) { return b.at - a.at || b.i - a.i; });
    return hits.slice(0, REPORT_LIST_MAX).map(function (h) { return publicReport_(h.r); });
  });
}

/* ======================= Drive folder ======================= */

/** The (first not trashed) child folder of that name, created if missing. */
function childFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) return f;
  }
  return parent.createFolder(name);
}

/**
 * Make reports/{loc}/{YYYY-MM created}/{report_no} exist for this report, or
 * move + rename its folder to the current number. Safe to repeat; the script
 * lock stops two calls making two folders. Call it outside the save lock.
 * Never throws: a Drive error is logged and the next call repairs it.
 */
function ensureFolder_(reportId) {
  try {
    withLock_(function () {
      var t = readTab_('REPORTS'), C = COL_('REPORTS'), i = findRow_(t.values, C.report_id, reportId);
      if (i === -1) return;
      var r = objFrom_('REPORTS', t.values[i]), no = unq_(r.report_no), folderId = unq_(r.folder_id);
      var folder = folderId ? DriveApp.getFolderById(folderId) : null;
      if (folder && folder.getName() === no) return;
      var root = DriveApp.getFolderById(reqProp_('REPORTS_FOLDER_ID'));
      var parent = childFolder_(childFolder_(root, unq_(r.station_kp)), isoStr_(r.created_at).slice(0, 7));
      if (folder) {
        folder.moveTo(parent);                       /* move first: a matching name then means done */
        folder.setName(no);
      } else {
        folder = childFolder_(parent, no);
        t.sheet.getRange(i + 1, C.folder_id + 1).setValue(cellSafe_(folder.getId()));
      }
    });
  } catch (e) {
    console.error('ensureFolder_ ' + reportId + ' ' + (e && e.stack ? e.stack : e));
    logEvent_('', 'folder_error', 'REPORT', reportId, (e && e.name) || 'Error');
  }
}
