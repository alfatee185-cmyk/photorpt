// ═══════════════════════════════════════════════════════
// FILE    : Photos.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 07/12/2026 17:00
// AUTHOR  : tp
// SUMMARY : Photo endpoints (docs/contracts/day3-interface): photoUpload,
//           photoUpdate, photoReorder, photoDelete, photoThumbs, photoGet.
//           Drive files are made outside the script lock; every sheet change
//           is made under it. Photo changes never touch REPORTS.updated_at.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 07/12/2026 17:00 | T18: initial creation
// ═══════════════════════════════════════════════════════

var PHOTO_B64_MAX = 2000000;
var THUMB_B64_MAX = 95000;         /* also fits one CacheService value (100 KB) */
var THUMB_CACHE_S = 21600;
var THUMBS_PER_CALL = 6;
var OLD_FILE_S = 120;

/* ======================= helpers ======================= */

/** A report this vendor may change: visible (else NotFound) and DRAFT (else Conflict). */
function draftReport_(user, reportId) {
  var x = findReport_(user, reportId);
  if (x.r.status !== 'DRAFT') throw err_('Conflict', 'status');
  return x;
}

function numOrNull_(v) {
  return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v);
}

function maxPhotos_() {
  var n = cfgNum_('max_photos');
  return n > 0 ? n : 24;
}

function publicPhoto_(p) {
  return { photo_id: String(p.photo_id), report_id: String(p.report_id), seq: Number(p.seq) || 0,
    caption: unq_(p.caption), lat: numOrNull_(p.lat), lon: numOrNull_(p.lon), accuracy_m: numOrNull_(p.accuracy_m),
    captured_at: isoStr_(p.captured_at_device), received_at: isoStr_(p.received_at_server),
    flags: unq_(p.flag_reason) ? unq_(p.flag_reason).split(',') : [], bytes: Number(p.bytes) || 0 };
}

/** Live photos of one report from a PHOTOS read: [{i, p}] in seq order. */
function livePhotos_(values, reportId) {
  var C = COL_('PHOTOS'), out = [];
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][C.report_id]) !== String(reportId)) continue;
    var p = objFrom_('PHOTOS', values[i]);
    if (p.photo_id && !isDeleted_(p)) out.push({ i: i, p: p });
  }
  out.sort(function (a, b) { return (Number(a.p.seq) || 0) - (Number(b.p.seq) || 0) || a.i - b.i; });
  return out;
}

function publicPhotos_(list) {
  return list.map(function (e) { return publicPhoto_(e.p); });
}

/** {sheet, values, i, p} for a photo id (deleted ones included), else NotFound. */
function findPhoto_(photoId) {
  var t = readTab_('PHOTOS'), i = findRow_(t.values, COL_('PHOTOS').photo_id, photoId);
  if (i === -1) throw err_('NotFound', 'photo');
  return { sheet: t.sheet, values: t.values, i: i, p: objFrom_('PHOTOS', t.values[i]) };
}

/**
 * Write seq 1..n in list order with ONE setValues over the seq column. The
 * values come from a read made under the same lock, so rows in between keep
 * what they had.
 */
function writeSeq_(sheet, values, list) {
  if (!list.length) return;
  var col = COL_('PHOTOS').seq, lo = list[0].i, hi = list[0].i, k, i;
  for (k = 0; k < list.length; k++) {
    list[k].p.seq = k + 1;
    values[list[k].i][col] = k + 1;
    lo = Math.min(lo, list[k].i); hi = Math.max(hi, list[k].i);
  }
  var block = [];
  for (i = lo; i <= hi; i++) block.push([values[i][col]]);
  sheet.getRange(lo + 1, col + 1, block.length, 1).setValues(block);
}

/** REPORTS.photo_count and lat / lon from the live photos. Caller holds the lock and has just read x. */
function updatePhotoTotals_(x, list) {
  var C = COL_('REPORTS'), lat = 0, lon = 0, n = 0;
  for (var k = 0; k < list.length; k++) {
    var a = numOrNull_(list[k].p.lat), o = numOrNull_(list[k].p.lon);
    if (a !== null && o !== null) { lat += a; lon += o; n++; }
  }
  x.sheet.getRange(x.i + 1, C.photo_count + 1).setValue(list.length);
  x.sheet.getRange(x.i + 1, C.lat + 1).setValue(n ? Math.round(lat / n * 1e7) / 1e7 : '');
  x.sheet.getRange(x.i + 1, C.lon + 1).setValue(n ? Math.round(lon / n * 1e7) / 1e7 : '');
}

/* ======================= upload ======================= */

/** The stored answer for a photo id already in PHOTOS (retry), or null. */
function knownPhoto_(values, photoId, reportId) {
  var i = findRow_(values, COL_('PHOTOS').photo_id, photoId);
  if (i === -1) return null;
  var p = objFrom_('PHOTOS', values[i]);
  if (String(p.report_id) !== String(reportId)) throw err_('Conflict', 'photo_id');
  return isDeleted_(p) ? { photo_id: String(p.photo_id), deleted: true } : publicPhoto_(p);
}

/** Plain base64 of a JPEG ("/9j/" = bytes FF D8 FF), else Invalid(key). */
function jpegB64_(d, key, max) {
  var s = d[key];
  if (typeof s !== 'string' || !s || s.length > max || s.length % 4 !== 0 || s.slice(0, 4) !== '/9j/' ||
    !/^[A-Za-z0-9+\/]+={0,2}$/.test(s)) throw err_('Invalid', key);
  return s;
}

/** ISO date-time with an offset or Z → Date, else Invalid(key). */
function isoTime_(d, key) {
  var s = d[key];
  var m = typeof s === 'string' && s.match(/^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+\-]\d{2}:?\d{2})$/);
  if (!m) throw err_('Invalid', key);
  var when = new Date(s), day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (isNaN(when.getTime()) || day.getUTCMonth() !== Number(m[2]) - 1 || day.getUTCDate() !== Number(m[3])) throw err_('Invalid', key);
  return when;
}

/** lat, lon, accuracy_m: all three in range, or none (then null). */
function gps_(meta) {
  var keys = ['lat', 'lon', 'accuracy_m'], lim = { lat: [-90, 90], lon: [-180, 180], accuracy_m: [0, Infinity] };
  var have = 0, missing = '', out = {};
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i], v = meta[k];
    if (v === null || v === undefined || v === '') { missing = missing || k; continue; }
    if (typeof v !== 'number' || !isFinite(v) || v < lim[k][0] || v > lim[k][1]) throw err_('Invalid', k);
    out[k] = v; have++;
  }
  if (!have) return null;
  if (have !== keys.length) throw err_('Invalid', missing);
  return out;
}

/** Checked upload input. nowMs = when the request arrived (before any Drive work). */
function photoInput_(d, nowMs) {
  var meta = d.meta || {}, f = {};
  f.caption = reqText_(meta, 'caption', 200);
  f.b64 = jpegB64_(d, 'b64', PHOTO_B64_MAX);
  f.thumb = jpegB64_(d, 'thumb_b64', THUMB_B64_MAX);
  f.captured = isoTime_(meta, 'captured_at');
  var sent = isoTime_(meta, 'sent_at');
  f.gps = gps_(meta);
  f.skew = Math.round((sent.getTime() - nowMs) / 1000);       /* + = phone ahead of the server */
  f.ua = typeof meta.ua === 'string' ? meta.ua.slice(0, 300) : '';
  var flags = [], limit = cfgNum_('clock_skew_flag_s'), acc = cfgNum_('gps_accuracy_flag_m');
  if (Math.abs(sent.getTime() - nowMs) > (limit > 0 ? limit : 300) * 1000) flags.push('clock_skew');
  if (!f.gps) flags.push('no_gps');
  else if (f.gps.accuracy_m > (acc > 0 ? acc : 50)) flags.push('low_gps_accuracy');
  if (Number(meta.file_age_s) > OLD_FILE_S) flags.push('old_file');
  f.flags = flags.join(',');
  return f;
}

/**
 * photos/ or thumbs/ under the report folder. Looked up without the lock; only
 * a missing one is made under it (childFolder_ looks again), so two uploads at
 * once cannot make two.
 */
function photoSubFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) return f;
  }
  return withLock_(function () { return childFolder_(parent, name); });
}

function reportFolderId_(reportId) {
  var t = readTab_('REPORTS'), C = COL_('REPORTS'), i = findRow_(t.values, C.report_id, reportId);
  return i === -1 ? '' : unq_(t.values[i][C.folder_id]);
}

function trashFiles_(files) {
  for (var i = 0; i < files.length; i++) {
    try { files[i].setTrashed(true); } catch (e) { console.error('trashFiles_ ' + (e && e.name)); }
  }
}

function cacheThumb_(photoId, b64) {
  try { CacheService.getScriptCache().put('TH_' + photoId, b64, THUMB_CACHE_S); } catch (e) { /* cache is only speed */ }
}

/**
 * photoUpload(token, {photo_id, report_id, b64, thumb_b64, meta}) → Photo
 * Safe to retry, also while the first call is still running: whichever call
 * takes the lock second finds the row and trashes its own two files.
 */
function photoUpload(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {}, id = d.photo_id, nowMs = Date.now();
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw err_('BadRequest', 'photo_id');
    var x = findReport_(ctx.user, d.report_id), reportId = String(x.r.report_id);
    var values = readTab_('PHOTOS').values;
    var known = knownPhoto_(values, id, reportId);
    if (known) return known;
    if (x.r.status !== 'DRAFT') throw err_('Conflict', 'status');
    var f = photoInput_(d, nowMs);
    if (livePhotos_(values, reportId).length >= maxPhotos_()) throw err_('Invalid', 'max_photos');

    var folderId = unq_(x.r.folder_id);
    if (!folderId) {
      ensureFolder_(reportId);
      folderId = reportFolderId_(reportId);
      if (!folderId) throw err_('ServerError', 'no report folder');
    }
    var files = [], stored = false, bytes = 0, out;
    try {
      var folder = DriveApp.getFolderById(folderId);
      var photoDir = photoSubFolder_(folder, 'photos'), thumbDir = photoSubFolder_(folder, 'thumbs');
      var name = Utilities.formatDate(f.captured, 'Asia/Bangkok', 'yyyyMMdd-HHmmss') + '_' + id.slice(0, 8) + '.jpg';
      var full = Utilities.base64Decode(f.b64);
      bytes = full.length;
      files.push(photoDir.createFile(Utilities.newBlob(full, 'image/jpeg', name)));
      files.push(thumbDir.createFile(Utilities.newBlob(Utilities.base64Decode(f.thumb), 'image/jpeg', name)));

      out = withLock_(function () {
        var now = findReport_(ctx.user, reportId), t = readTab_('PHOTOS');
        var again = knownPhoto_(t.values, id, reportId);
        if (again) return again;
        if (now.r.status !== 'DRAFT') throw err_('Conflict', 'status');
        var list = livePhotos_(t.values, reportId);
        if (list.length >= maxPhotos_()) throw err_('Invalid', 'max_photos');
        var p = { photo_id: id, report_id: reportId, seq: list.length ? (Number(list[list.length - 1].p.seq) || 0) + 1 : 1,
          file_id: files[0].getId(), thumb_file_id: files[1].getId(), caption: f.caption,
          lat: f.gps ? f.gps.lat : '', lon: f.gps ? f.gps.lon : '', accuracy_m: f.gps ? f.gps.accuracy_m : '',
          captured_at_device: nowIso_(f.captured), received_at_server: nowIso_(new Date(nowMs)), clock_skew_s: f.skew,
          device_ua: f.ua, bytes: bytes, source: 'capture_input', flag_reason: f.flags, deleted: '' };
        appendRows_('PHOTOS', [rowFrom_('PHOTOS', p)]);
        stored = true;                       /* from here on the files belong to the row */
        list.push({ i: t.values.length, p: p });
        updatePhotoTotals_(now, list);
        logEvent_(ctx.user.user_id, 'photo_upload', 'PHOTO', id, { report_id: reportId, flags: f.flags });
        return publicPhoto_(p);
      });
    } catch (e) {
      if (!stored) trashFiles_(files);
      throw e;
    }
    if (stored) cacheThumb_(id, f.thumb); else trashFiles_(files);
    return out;
  });
}

/* ======================= edit ======================= */

/** photoUpdate(token, {photo_id, caption}) → Photo */
function photoUpdate(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {};
    return withLock_(function () {
      var y = findPhoto_(d.photo_id);
      draftReport_(ctx.user, y.p.report_id);
      if (isDeleted_(y.p)) throw err_('NotFound', 'photo');
      y.p.caption = reqText_(d, 'caption', 200);
      y.sheet.getRange(y.i + 1, COL_('PHOTOS').caption + 1).setValue(cellSafe_(y.p.caption));
      logEvent_(ctx.user.user_id, 'photo_update', 'PHOTO', y.p.photo_id, { report_id: String(y.p.report_id) });
      return publicPhoto_(y.p);
    });
  });
}

/** photoReorder(token, {report_id, photo_ids}) → Photo[]. photo_ids = every live photo, each once. */
function photoReorder(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {}, ids = d.photo_ids;
    return withLock_(function () {
      var x = draftReport_(ctx.user, d.report_id), reportId = String(x.r.report_id), t = readTab_('PHOTOS');
      var list = livePhotos_(t.values, reportId), byId = {}, next = [], k;
      if (!ids || typeof ids !== 'object' || ids.length !== list.length) throw err_('Conflict', 'photo_ids');
      for (k = 0; k < list.length; k++) byId['p' + list[k].p.photo_id] = list[k];
      for (k = 0; k < ids.length; k++) {
        var e = byId['p' + ids[k]];
        if (!e) throw err_('Conflict', 'photo_ids');
        delete byId['p' + ids[k]];                       /* a repeat is not found again */
        next.push(e);
      }
      writeSeq_(t.sheet, t.values, next);
      logEvent_(ctx.user.user_id, 'photo_reorder', 'REPORT', reportId, { count: next.length });
      return publicPhotos_(next);
    });
  });
}

/** photoDelete(token, {photo_id}) → Photo[] left. Tombstone; the Drive file stays. Safe to repeat. */
function photoDelete(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    var d = data || {};
    return withLock_(function () {
      var y = findPhoto_(d.photo_id), x = draftReport_(ctx.user, y.p.report_id), reportId = String(x.r.report_id);
      if (isDeleted_(y.p)) return publicPhotos_(livePhotos_(y.values, reportId));
      var col = COL_('PHOTOS').deleted;
      y.sheet.getRange(y.i + 1, col + 1).setValue('TRUE');
      y.values[y.i][col] = 'TRUE';
      var list = livePhotos_(y.values, reportId);
      writeSeq_(y.sheet, y.values, list);
      updatePhotoTotals_(x, list);
      logEvent_(ctx.user.user_id, 'photo_delete', 'PHOTO', y.p.photo_id, { report_id: reportId });
      return publicPhotos_(list);
    });
  });
}

/* ======================= read ======================= */

function fileB64_(fileId) {
  return Utilities.base64Encode(DriveApp.getFileById(unq_(fileId)).getBlob().getBytes());
}

/** photoThumbs(token, {report_id, photo_ids: 1–6}) → {photo_id: b64}; unknown or unreadable left out. */
function photoThumbs(token, data) {
  return api_(token, null, function (ctx) {
    var d = data || {}, ids = d.photo_ids;
    if (!ids || typeof ids !== 'object' || !ids.length || ids.length > THUMBS_PER_CALL) throw err_('BadRequest', 'photo_ids');
    var reportId = String(findReport_(ctx.user, d.report_id).r.report_id);
    var list = livePhotos_(readTab_('PHOTOS').values, reportId), byId = {}, out = {}, k;
    for (k = 0; k < list.length; k++) byId['p' + list[k].p.photo_id] = list[k].p;
    for (k = 0; k < ids.length; k++) {
      var p = byId['p' + ids[k]];
      if (!p) continue;
      var id = String(p.photo_id), b64 = null;
      try { b64 = CacheService.getScriptCache().get('TH_' + id); } catch (e) { b64 = null; }
      if (!b64) {
        try { b64 = fileB64_(p.thumb_file_id); }
        catch (e2) { console.error('photoThumbs ' + id + ' ' + (e2 && e2.name)); continue; }
        cacheThumb_(id, b64);
      }
      out[id] = b64;
    }
    return out;
  });
}

/** photoGet(token, {photo_id}) → {photo_id, b64} full size. */
function photoGet(token, data) {
  return api_(token, null, function (ctx) {
    var y = findPhoto_((data || {}).photo_id);
    findReport_(ctx.user, y.p.report_id);
    if (isDeleted_(y.p)) throw err_('NotFound', 'photo');
    return { photo_id: String(y.p.photo_id), b64: fileB64_(y.p.file_id) };
  });
}
