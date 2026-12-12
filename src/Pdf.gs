// ═══════════════════════════════════════════════════════
// FILE    : Pdf.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 04
// DATE    : 12/12/2026 10:00
// AUTHOR  : tp
// SUMMARY : The archived A4 PDF (docs/contracts/day5-interface): JOBS rows,
//           pdfBuild / pdfStatus / pdfGet / pdfEmail, the sweep's part, and
//           the page drawn on a copy of the blank Slides file. The layout is
//           worked out first as a list of items per page, then drawn. All
//           file and Slides work is outside the lock.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 09/12/2026 10:00 | T31: initial creation
// Rev 02 | 09/12/2026 11:00 | Contract REV 03: dead runs handled like build errors, admin_alert
// Rev 03 | 09/12/2026 13:00 | qa: no Telegram when the report moved on; the notices after a
//        |                  | build only use what is left of the run's time
// Rev 04 | 12/12/2026 10:00 | T40 (day6 B): pdfEmail mail ends with mailFooter_()
// ═══════════════════════════════════════════════════════

var PDF_MAX_TRIES = 3;
var PDF_STALE_MS = 600000;       /* a RUNNING job older than this has died */
var PDF_SWEEP_AGE_MS = 300000;   /* leave a new job to the phone for 5 minutes */
var PDF_TMP_PREFIX = 'tmp_pdf_';
var PDF_TMP_AGE_MS = 3600000;
var PDF_RUN_MS = 150000;         /* build + sending; the sweep has used up to 90 s before it (limit 6 min) */

var PDF_INSET = 7.2;             /* fixed padding inside a Slides text box */
var PDF_EDGE = 41.5;             /* where content starts: text boxes then stay inside the 34 pt margin */
var PDF_FONT = 'Sarabun';        /* has Thai */
var PDF_LINE = 1.35;             /* line height / font size */
var PDF_CONTINUED = '(continued on the last page)';
var PDF_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var PDF_DECISIONS = { SUBMIT: 'Submitted', ACCEPT: 'Accept', ACCEPT_COMMENT: 'Accept with comment', REJECT: 'Reject' };
var PDF_PARTIES = [['VENDOR', 'Vendor / Subcontractor'], ['SINOPEC', 'Sinopec'], ['PTT', 'PTT / WTL']];

/* ======================= JOBS ======================= */

function newPdfJob_(reportId) {
  var now = nowIso_();
  var job = { job_id: uuid_(), type: 'PDF', report_id: reportId, status: 'PENDING', attempts: 0,
    last_error: '', created_at: now, updated_at: now };
  appendRows_('JOBS', [rowFrom_('JOBS', job)]);
  return job;
}

/** Queue the PDF of a report that has just become COMPLETED. Never fails the sign. */
function queuePdf_(reportId) {
  quietly_('queuePdf_', function () { newPdfJob_(reportId); });
}

/**
 * The job of the report's present completion: the newest PDF job created at or
 * after completed_at, as {sheet, i, job}, or null.
 */
function pdfJobOf_(t, r) {
  var since = timeOf_(r.completed_at);
  for (var i = t.values.length - 1; i >= 1; i--) {
    var j = objFrom_('JOBS', t.values[i]);
    if (j.type === 'PDF' && String(j.report_id) === String(r.report_id) && timeOf_(j.created_at) >= since) {
      return { sheet: t.sheet, i: i, job: j };
    }
  }
  return null;
}

function staleRun_(job) {
  return job.status === 'RUNNING' && Date.now() - timeOf_(job.updated_at) > PDF_STALE_MS;
}

/** NONE | PENDING | RUNNING | READY | FAILED for a REPORTS row object. */
function pdfState_(r) {
  if (String(r.status) !== 'COMPLETED') return 'NONE';
  if (unq_(r.pdf_file_id)) return 'READY';
  var x = pdfJobOf_(readTab_('JOBS'), r);
  if (!x) return 'PENDING';                               /* the sweep will make the job */
  if (staleRun_(x.job)) return (Number(x.job.attempts) || 0) >= PDF_MAX_TRIES ? 'FAILED' : 'PENDING';
  var status = String(x.job.status);
  return status === 'PENDING' || status === 'RUNNING' ? status : 'FAILED';
}

/** Save status / attempts / last_error of a job row. Caller holds the lock and has just read x. */
function saveJob_(x, status, lastError) {
  x.job.status = status;
  x.job.last_error = lastError || '';
  x.job.updated_at = nowIso_();
  writeRow_(x.sheet, x.i, rowFrom_('JOBS', x.job));
}

/** The REPORTS row {sheet, i, r} without a visibility check, or null. */
function reportRow_(reportId) {
  var t = readTab_('REPORTS'), i = findRow_(t.values, COL_('REPORTS').report_id, reportId);
  if (i === -1) return null;
  var r = objFrom_('REPORTS', t.values[i]);
  return isDeleted_(r) ? null : { sheet: t.sheet, i: i, r: r };
}

/**
 * A build that failed or died: back to PENDING, FAILED after the last try (or at
 * once when final_). True when it is given up. Caller holds the lock.
 */
function failJob_(x, name, final_) {
  var gaveUp = !!final_ || (Number(x.job.attempts) || 0) >= PDF_MAX_TRIES;
  saveJob_(x, gaveUp ? 'FAILED' : 'PENDING', name);
  return gaveUp;
}

/** Deal with RUNNING jobs whose execution died. */
function expireRuns_() {
  var gone = [];
  withLock_(function () {
    var t = readTab_('JOBS');
    for (var i = 1; i < t.values.length; i++) {
      var j = objFrom_('JOBS', t.values[i]);
      if (j.type !== 'PDF' || !staleRun_(j)) continue;
      var x = { sheet: t.sheet, i: i, job: j }, y = reportRow_(j.report_id);
      if (!y || String(y.r.status) !== 'COMPLETED' || timeOf_(j.created_at) < timeOf_(y.r.completed_at)) {
        saveJob_(x, 'CANCELLED', '');
      } else if (failJob_(x, 'timeout')) {
        gone.push(y.r);
      }
    }
  });
  gone.forEach(pdfGivenUp_);
}

/**
 * Under the lock: take the job of this report if it can be built now.
 * {job_id, r} = build it; {failed: r} = a dead run was its last try; else null.
 */
function claimPdf_(reportId) {
  return withLock_(function () {
    var y = reportRow_(reportId), t = readTab_('JOBS');
    if (!y) return null;
    var done = String(y.r.status) === 'COMPLETED', since = timeOf_(y.r.completed_at);
    for (var i = 1; i < t.values.length; i++) {          /* cancel what is left over from before */
      var j = objFrom_('JOBS', t.values[i]);
      if (j.type === 'PDF' && String(j.report_id) === String(reportId) && (j.status === 'PENDING' || staleRun_(j)) &&
        (!done || timeOf_(j.created_at) < since)) saveJob_({ sheet: t.sheet, i: i, job: j }, 'CANCELLED', '');
    }
    var x = done ? pdfJobOf_(readTab_('JOBS'), y.r) : null;
    if (!x) return null;
    if (staleRun_(x.job) && failJob_(x, 'timeout')) return { failed: y.r };
    if (x.job.status !== 'PENDING') return null;
    if (unq_(y.r.pdf_file_id)) { saveJob_(x, 'DONE', ''); return null; }
    x.job.attempts = (Number(x.job.attempts) || 0) + 1;
    saveJob_(x, 'RUNNING', x.job.last_error);
    return { job_id: String(x.job.job_id), r: y.r };
  });
}

/** The job row by id {sheet, i, job}, or null. */
function jobById_(jobId) {
  var t = readTab_('JOBS'), i = findRow_(t.values, COL_('JOBS').job_id, jobId);
  return i === -1 ? null : { sheet: t.sheet, i: i, job: objFrom_('JOBS', t.values[i]) };
}

/** The PDF will not be made: tell the admins, and everyone else that the report is completed. */
function pdfGivenUp_(r) {
  var stillMissing = false;
  quietly_('pdfGivenUp_', function () {
    withLock_(function () {
      var y = reportRow_(r.report_id);
      if (!y || String(y.r.status) !== 'COMPLETED' || unq_(y.r.pdf_file_id)) return;
      stillMissing = true;
      noticePdfFailed_(y.r);
      noticeCompleted_(y.r, false);
    });
  });
  if (stillMissing) adminTelegram_('pdf_failed', 'PhotoRpt: the PDF of report ' + unq_(r.report_no) + ' could not be made.');
}

/** After a failed build. */
function pdfError_(claim, name, final_) {
  var gaveUp = false;
  quietly_('pdfError_', function () {
    withLock_(function () {
      var x = jobById_(claim.job_id);
      if (x && x.job.status === 'RUNNING') gaveUp = failJob_(x, name, final_);
    }, 30000);
  });
  if (gaveUp) pdfGivenUp_(claim.r);
}

/**
 * Store the new file as the report's PDF, but only if the report is still the
 * completion it was drawn from. True when the file was taken.
 */
function pdfStore_(claim, fileId) {
  return withLock_(function () {
    var y = reportRow_(claim.r.report_id), x = jobById_(claim.job_id);
    var same = !!y && String(y.r.status) === 'COMPLETED' && (Number(y.r.rev) || 0) === (Number(claim.r.rev) || 0) &&
      isoStr_(y.r.completed_at) === isoStr_(claim.r.completed_at);
    if (!same || unq_(y.r.pdf_file_id)) {
      if (x) saveJob_(x, same ? 'DONE' : 'CANCELLED', '');
      return false;
    }
    y.sheet.getRange(y.i + 1, COL_('REPORTS').pdf_file_id + 1).setValue(cellSafe_(fileId));
    y.r.pdf_file_id = fileId;
    /* the report points at the file now: nothing below may get it trashed */
    quietly_('pdfStore_', function () {
      if (x) saveJob_(x, 'DONE', '');
      logEvent_('', 'pdf_done', 'REPORT', y.r.report_id, { rev: Number(y.r.rev) || 0 });
    });
    noticeCompleted_(y.r, true);
    return true;
  }, 30000);
}

/** Draw, export and save one claimed job. Outside the lock. Never throws. */
function buildPdf_(claim) {
  var r = claim.r, reportId = String(r.report_id), copy = null, file = null, taken = false;
  try {
    var photos = livePhotos_(readTab_('PHOTOS').values, reportId);
    if (cellText_(r.content_hash) !== contentHash_(r, photos)) {
      logEvent_('', 'hash_mismatch', 'REPORT', reportId, { rev: Number(r.rev) || 0 });
      pdfError_(claim, 'hash_mismatch', true);
      return;
    }
    var folderId = unq_(r.folder_id);
    if (!folderId) {
      ensureFolder_(reportId);
      folderId = reportFolderId_(reportId);
      if (!folderId) throw err_('ServerError', 'no report folder');
    }
    var system = DriveApp.getFolderById(reqProp_('SYSTEM_FOLDER_ID'));
    copy = DriveApp.getFileById(reqProp_('A4_TEMPLATE_ID')).makeCopy(PDF_TMP_PREFIX + claim.job_id, system);
    drawPdf_(copy.getId(), r, photos);
    var blob = DriveApp.getFileById(copy.getId()).getAs('application/pdf');
    blob.setName(unq_(r.report_no) + '_R' + (Number(r.rev) || 0) + '.pdf');
    file = DriveApp.getFolderById(folderId).createFile(blob);
    taken = pdfStore_(claim, file.getId());
    if (!taken) trashFiles_([file]);
  } catch (e) {
    console.error('buildPdf_ ' + reportId + ' ' + (e && e.stack ? e.stack : e));
    if (file && !taken) trashFiles_([file]);
    pdfError_(claim, (e && e.name) || 'Error', false);
  } finally {
    if (copy) trashFiles_([copy]);
  }
}

/** Claim, build, send the notices. Returns true when something was done. */
function runPdf_(reportId) {
  var start = Date.now(), claim = claimPdf_(reportId);
  if (!claim) return false;
  if (claim.failed) pdfGivenUp_(claim.failed);
  else buildPdf_(claim);
  var left = PDF_RUN_MS - (Date.now() - start);          /* what is not sent now, the sweep sends */
  if (left > 0) quietly_('runPdf_ notices', function () { flushNotices_(reportId, left); });
  return true;
}

/* ======================= sweep ======================= */

/** A job for every COMPLETED report without a PDF that has none for this completion. */
function missingPdfJobs_() {
  withLock_(function () {
    var reports = readTab_('REPORTS').values, jobs = readTab_('JOBS');
    for (var i = 1; i < reports.length; i++) {
      var r = objFrom_('REPORTS', reports[i]);
      if (!r.report_id || isDeleted_(r) || String(r.status) !== 'COMPLETED' || unq_(r.pdf_file_id)) continue;
      if (!pdfJobOf_(jobs, r)) newPdfJob_(String(r.report_id));
    }
  });
}

/** Trash template copies left behind by a run that died. */
function trashOldCopies_() {
  var it = DriveApp.getFolderById(reqProp_('SYSTEM_FOLDER_ID')).getFiles(), old = [];
  while (it.hasNext()) {
    var f = it.next();
    if (f.getName().indexOf(PDF_TMP_PREFIX) === 0 && !f.isTrashed() &&
      Date.now() - f.getDateCreated().getTime() > PDF_TMP_AGE_MS) old.push(f);
  }
  trashFiles_(old);
}

/** At most one PDF per sweep: a job the phone has not finished. */
function sweepPdf_(buildNow) {
  quietly_('sweepPdf_ jobs', missingPdfJobs_);
  quietly_('sweepPdf_ copies', trashOldCopies_);
  if (!buildNow) return;
  var v = readTab_('JOBS').values, now = Date.now();
  for (var i = 1; i < v.length; i++) {
    var j = objFrom_('JOBS', v[i]);
    if (j.type !== 'PDF') continue;
    var due = j.status === 'PENDING' && ((Number(j.attempts) || 0) > 0 || now - timeOf_(j.created_at) > PDF_SWEEP_AGE_MS);
    if (due && runPdf_(String(j.report_id))) return;
  }
}

/* ======================= endpoints ======================= */

/** pdfBuild(token, {report_id}) → {status}. Builds now when the job is waiting. */
function pdfBuild(token, data) {
  return api_(token, null, function (ctx) {
    var r = findReport_(ctx.user, (data || {}).report_id).r, reportId = String(r.report_id);
    if (String(r.status) !== 'COMPLETED') throw err_('Conflict', 'status');
    if (!unq_(r.pdf_file_id)) {
      withLock_(function () {
        var y = reportRow_(reportId);
        if (!y || String(y.r.status) !== 'COMPLETED' || unq_(y.r.pdf_file_id)) return;
        var x = pdfJobOf_(readTab_('JOBS'), y.r);
        if (!x) { newPdfJob_(reportId); return; }
        var state = pdfState_(y.r);
        if (state === 'FAILED' && ctx.user.role === 'ADMIN') {       /* start again */
          x.job.attempts = 0;
          saveJob_(x, 'PENDING', '');
        }
      });
      runPdf_(reportId);
    }
    return { status: pdfState_(findReport_(ctx.user, reportId).r) };
  });
}

/** pdfStatus(token, {report_id}) → {status} */
function pdfStatus(token, data) {
  return api_(token, null, function (ctx) {
    return { status: pdfState_(findReport_(ctx.user, (data || {}).report_id).r) };
  });
}

/** The PDF file of a report this user may see, else Conflict. {r, file} */
function readyPdf_(user, reportId) {
  var r = findReport_(user, reportId).r;
  if (pdfState_(r) !== 'READY') throw err_('Conflict', 'pdf');
  return { r: r, file: DriveApp.getFileById(unq_(r.pdf_file_id)) };
}

/** pdfGet(token, {report_id}) → {name, b64} */
function pdfGet(token, data) {
  return api_(token, null, function (ctx) {
    var p = readyPdf_(ctx.user, (data || {}).report_id);
    return { name: p.file.getName(), b64: Utilities.base64Encode(p.file.getBlob().getBytes()) };
  });
}

/** pdfEmail(token, {report_id}) → {sent}. To the caller's own address only. */
function pdfEmail(token, data) {
  return api_(token, null, function (ctx) {
    var p = readyPdf_(ctx.user, (data || {}).report_id), reportId = String(p.r.report_id);
    var to = unq_(ctx.user.email);
    if (!to) throw err_('Invalid', 'email');
    withLock_(function () {
      var cache = CacheService.getScriptCache(), key = 'PE_' + ctx.user.user_id + '_' + reportId;
      if (Number(cache.get(key)) > Date.now() - 60000) throw err_('Invalid', 'too_soon');
      cache.put(key, String(Date.now()), 60);
    });
    var subject = '[PhotoRpt] Report ' + unq_(p.r.report_no) + ' PDF';
    var body = noticeText_(p.r, 'PDF') + '\n' + qrUrl_(p.r) + '\n\n' + mailFooter_(), res = { status: 'SENT', error: '' };
    try {
      if (MailApp.getRemainingDailyQuota() <= MAIL_RESERVE) res.status = 'QUOTA_DEFERRED';
      else MailApp.sendEmail(to, subject.slice(0, 150), body, { attachments: [p.file.getBlob()] });
    } catch (e) {
      res = { status: 'FAILED', error: (e && e.name) || 'Error' };
    }
    quietly_('pdfEmail log', function () {
      var now = nowIso_();
      appendRows_('NOTIFY_LOG', [rowFrom_('NOTIFY_LOG', { notify_id: uuid_(), event: 'pdf_email', channel: 'email',
        recipient: ctx.user.user_id, report_id: reportId, payload: subject, status: res.status, attempts: 1,
        last_error: res.error, created_at: now, sent_at: res.status === 'SENT' ? now : '' })]);
    });
    return { sent: res.status === 'SENT' };
  });
}

/* ======================= text measuring ======================= */

/** A mark drawn above or below the letter before it (Thai vowels and tones, accents). */
function isMark_(n) {
  return n === 0x0E31 || (n >= 0x0E34 && n <= 0x0E3A) || (n >= 0x0E47 && n <= 0x0E4E) || (n >= 0x300 && n <= 0x36F);
}

/** Width of one character in font sizes, rounded up: Sarabun, other scripts full width. */
function charWidth_(c) {
  var n = c.charCodeAt(0);
  if (isMark_(n)) return 0;
  if (n >= 0x0E00 && n <= 0x0E7F) return 0.62;
  if (n >= 0x2E80) return 1.05;
  if (' .,:;!|\'()il'.indexOf(c) !== -1) return 0.32;
  if ('MW@%mw'.indexOf(c) !== -1) return 0.92;
  if (c >= 'A' && c <= 'Z') return 0.68;
  return 0.56;
}

/** The lines the text takes at this size in this width. Breaks at spaces, else inside a long run. */
function wrapText_(text, size, width) {
  var room = width * 0.94 / size, out = [];
  String(text).split(/\r\n|\r|\n/).forEach(function (para) {
    var line = '', used = 0, space = -1;
    for (var i = 0; i < para.length; i++) {
      var c = para.charAt(i), w = charWidth_(c), n = para.charCodeAt(i);
      var keep = isMark_(n) || (n >= 0xDC00 && n <= 0xDFFF);          /* never split these off */
      if (used + w > room && line && !keep) {
        if (space > 0 && c !== ' ') {
          out.push(line.slice(0, space));
          line = line.slice(space + 1);
        } else {
          out.push(line);
          line = '';
        }
        used = 0; space = -1;
        for (var k = 0; k < line.length; k++) used += charWidth_(line.charAt(k));
        if (c === ' ' && !line) continue;
      }
      if (c === ' ') space = line.length;
      line += c; used += w;
    }
    out.push(line);
  });
  return out;
}

/** The largest size from `size` down (not under 4) at which the one-paragraph text fits w × h. */
function fitText_(text, size, w, h) {
  var s = String(text).replace(/\s+/g, ' ').trim() || '-', lines = wrapText_(s, size, w);
  while (size > 4 && lines.length * size * PDF_LINE > h) {
    size -= 0.5;
    lines = wrapText_(s, size, w);
  }
  return { text: s, size: size, lines: lines.length };
}

/** dd MMM yyyy HH:mm in Bangkok, '-' when empty. */
function pdfDate_(v) {
  var iso = isoStr_(v), d = new Date(iso);
  if (!iso || isNaN(d.getTime())) return '-';
  var s = Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm');
  return s.slice(8, 10) + ' ' + PDF_MONTHS[Number(s.slice(5, 7)) - 1] + ' ' + s.slice(0, 4) + ' ' + s.slice(11, 16);
}

function pdfGps_(p) {
  var lat = numOrNull_(p.lat), lon = numOrNull_(p.lon), acc = numOrNull_(p.accuracy_m);
  if (lat === null || lon === null) return 'No GPS';
  return lat.toFixed(6) + ', ' + lon.toFixed(6) + (acc === null ? '' : ' ±' + Math.round(acc) + ' m');
}

/* ======================= layout ======================= */

/** Items of a page: {kind: 'text'|'box'|'image', x, y, w, h, ...}. x..h = the visible area. */
function textItem_(page, x, y, w, h, text, size, opt) {
  var o = opt || {};
  page.push({ kind: 'text', x: x, y: y, w: w, h: h, text: String(text), size: size, bold: !!o.bold, center: !!o.center });
}

/** Image kept in its own shape inside the area. optional = leave it out when it cannot be read. */
function imageItem_(page, x, y, w, h, load, optional) {
  page.push({ kind: 'image', x: x, y: y, w: w, h: h, load: load, optional: !!optional });
}

function driveBlob_(fileId) {
  return function () { return DriveApp.getFileById(unq_(fileId)).getBlob(); };
}

/** QR image of the link: error level M, quiet zone of 4 modules. */
function qrBlob_(url) {
  var q = qrLib_()(0, 'M');
  q.addData(url);
  q.make();
  var data = q.createDataURL(8, 32);
  return Utilities.newBlob(Utilities.base64Decode(data.slice(data.indexOf(',') + 1)), 'image/gif', 'qr.gif');
}

/**
 * Label + value rows of page 1. cells = [[label, value]] (1 = full width, 2 = two
 * columns). Values are shrunk to at most maxLines. Returns the new y.
 */
function fieldRow_(page, y, cw, cells, maxLines) {
  var col = cw / cells.length, label = 92, size = 9, tallest = size * PDF_LINE;
  cells.forEach(function (cell, k) {
    var x = PDF_EDGE + k * col, w = col - label - 6;
    var f = fitText_(cell[1], size, w, maxLines * size * PDF_LINE), h = f.lines * f.size * PDF_LINE;
    textItem_(page, x, y, label, size * PDF_LINE, cell[0], size, { bold: true });
    textItem_(page, x + label, y, w, h, f.text, f.size);
    tallest = Math.max(tallest, h);
  });
  return y + tallest + 3;
}

/** At most max lines; the rest is announced and kept for the extra page(s). */
function clipLines_(lines, max, title, full, extra) {
  if (lines.length <= max) return lines;
  extra.push({ title: title, text: full });
  return lines.slice(0, Math.max(0, max - 1)).concat(PDF_CONTINUED);
}

function signColumn_(page, x, y, w, h, title, g) {
  page.push({ kind: 'box', x: x, y: y, w: w, h: h });
  var inner = w - 12, left = x + 6, top = y + 4;
  textItem_(page, left, top, inner, 13, title, 9, { bold: true, center: true });
  if (g) imageItem_(page, left, top + 17, inner, 52, driveBlob_(g.sig_file_id));
  var at = top + 73;
  [['signer_name', 9], ['signer_position', 8], ['company', 8]].forEach(function (part) {
    var f = fitText_(g ? cellText_(g[part[0]]) : '-', part[1], inner, 22);
    textItem_(page, left, at, inner, 22, f.text, f.size, { center: true, bold: part[0] === 'signer_name' });
    at += 23;
  });
  textItem_(page, left, at, inner, 11, g ? pdfDate_(g.signed_at) : '-', 8, { center: true });
  textItem_(page, left, at + 12, inner, 11, g ? (PDF_DECISIONS[g.decision] || String(g.decision)) : '-', 8, { center: true, bold: true });
}

/** Page 1. Returns the items; what does not fit is added to extra. */
function firstPage_(d, pw, bottom, extra) {
  var page = [], r = d.r, M = PDF_EDGE, cw = pw - 2 * M, qr = 92;
  if (d.logoLeft) imageItem_(page, M, M, 120, 40, driveBlob_(d.logoLeft), true);
  if (d.logoRight) imageItem_(page, pw - M - qr - 130, M, 120, 40, driveBlob_(d.logoRight), true);
  imageItem_(page, pw - M - qr, M, qr, qr, function () { return qrBlob_(d.qrUrl); });
  textItem_(page, M, M + 46, cw - qr - 8, 22, 'INSPECTION PHOTO REPORT', 16, { bold: true });
  var no = fitText_('Report No: ' + unq_(r.report_no) + '     Rev: ' + (Number(r.rev) || 0), 11, cw - qr - 8, 28);
  textItem_(page, M, M + 70, cw - qr - 8, 28, no.text, no.size, { bold: true });

  var y = M + qr + 10;
  var v = function (s) { return unq_(s) || '-'; };
  if (d.project) y = fieldRow_(page, y, cw, [['Project', d.project]], 2);
  var pair = [['RFI No', v(r.rfi_no)]];
  if (d.contractNo) pair.unshift(['Contract No', d.contractNo]);
  y = fieldRow_(page, y, cw, pair, 2);
  y = fieldRow_(page, y, cw, [['Station / KP', v(r.station_kp)], ['Inspection', pdfDate_(r.inspection_at)]], 2);
  y = fieldRow_(page, y, cw, [['Vendor / Sub', v(r.vendor_name)], ['System / Package', v(r.system_package)]], 3);
  y = fieldRow_(page, y, cw, [['Discipline', v(r.discipline)], ['Photo count', String(d.photos.length)]], 3);
  var lat = numOrNull_(r.lat), lon = numOrNull_(r.lon);
  y = fieldRow_(page, y, cw, [['Location', lat === null || lon === null ? '-' : lat.toFixed(6) + ', ' + lon.toFixed(6)]], 1);
  y = fieldRow_(page, y, cw, [['Inspection item', v(r.title)]], 4);

  var line = 9 * PDF_LINE, remarks = v(r.remarks);
  var shown = clipLines_(wrapText_(remarks, 9, cw - 98), 6, 'Remarks', remarks, extra);
  textItem_(page, M, y, 92, line, 'Remarks', 9, { bold: true });
  textItem_(page, M + 92, y, cw - 98, shown.length * line, shown.join('\n'), 9);
  y += shown.length * line + 10;

  textItem_(page, M, y, cw, 14, 'SIGN-OFF', 10, { bold: true });
  y += 17;
  var col = cw / PDF_PARTIES.length, boxH = 174;
  PDF_PARTIES.forEach(function (p, k) { signColumn_(page, M + k * col, y, col, boxH, p[1], d.signed[p[0]]); });
  y += boxH + 8;

  textItem_(page, M, y, cw, 14, 'Comments', 10, { bold: true });
  y += 16;
  var comments = [];
  PDF_PARTIES.forEach(function (p) {
    var g = d.signed[p[0]];
    if (g && cellText_(g.comment)) comments.push(p[1] + ' (' + cellText_(g.signer_name) + '): ' + cellText_(g.comment));
  });
  var text = comments.join('\n') || '-';
  var room = Math.max(1, Math.floor((bottom - y) / line));
  var lines = clipLines_(wrapText_(text, 9, cw), room, 'Comments', text, extra);
  textItem_(page, M, y, cw, lines.length * line, lines.join('\n'), 9);
  return page;
}

/** 2 × 3 photos. */
function photoPages_(photos, pw, bottom) {
  var pages = [], M = PDF_EDGE, gap = 12, w = (pw - 2 * M - gap) / 2, h = (bottom - M - 2 * gap) / 3;
  var capH = 34, infoH = 22, imgH = h - capH - infoH - 4;
  photos.forEach(function (e, n) {
    var k = n % 6;
    if (!k) pages.push([]);
    var page = pages[pages.length - 1], p = e.p;
    var x = M + (k % 2) * (w + gap), y = M + Math.floor(k / 2) * (h + gap);
    imageItem_(page, x, y, w, imgH, driveBlob_(p.file_id));
    var cap = fitText_('#' + (n + 1) + ' ' + cellText_(p.caption), 8.5, w, capH);
    textItem_(page, x, y + imgH + 3, w, capH, cap.text, cap.size, { bold: true });
    textItem_(page, x, y + imgH + 3 + capH, w, infoH, pdfDate_(p.captured_at_device) + '\n' + pdfGps_(p), 7.5);
  });
  return pages;
}

/** The pages for text that did not fit on page 1, in full. */
function extraPages_(extra, pw, bottom) {
  if (!extra.length) return [];
  var M = PDF_EDGE, cw = pw - 2 * M, size = 9, line = size * PDF_LINE, lines = [];
  extra.forEach(function (part) {
    if (lines.length) lines.push('');
    lines.push(part.title + ' (full text)');
    lines = lines.concat(wrapText_(part.text, size, cw));
  });
  var per = Math.floor((bottom - M) / line), pages = [];
  for (var i = 0; i < lines.length; i += per) {
    var part = lines.slice(i, i + per), page = [];
    textItem_(page, M, M, cw, part.length * line, part.join('\n') || ' ', size);
    pages.push(page);
  }
  return pages;
}

/** All pages with their footers. */
function layoutPdf_(d, pw, ph) {
  var footTop = ph - PDF_EDGE - 10, bottom = footTop - 8, extra = [];
  var first = firstPage_(d, pw, bottom, extra);
  var pages = [first].concat(photoPages_(d.photos, pw, bottom), extraPages_(extra, pw, bottom));
  var no = unq_(d.r.report_no), rev = Number(d.r.rev) || 0, hash = cellText_(d.r.content_hash).slice(0, 12);
  pages.forEach(function (page, i) {
    textItem_(page, PDF_EDGE, footTop, pw - 2 * PDF_EDGE, 10,
      no + ' · Rev ' + rev + ' · Page ' + (i + 1) + '/' + pages.length + ' · ' + hash, 7, { center: true });
  });
  return pages;
}

/** What the page shows: live signatures only (newest per party). */
function pdfData_(r, photos) {
  var signed = {}, rev = Number(r.rev) || 0;
  signatureRows_(readTab_('SIGNATURES').values, r.report_id).forEach(function (e) {
    if (isLiveSig_(e.g, rev) && e.g.decision !== 'REJECT') signed[String(e.g.party)] = e.g;
  });
  reqProp_('EXEC_URL');
  return { r: r, photos: photos, signed: signed, qrUrl: qrUrl_(r), project: cfg_('pdf_project'),
    contractNo: cfg_('pdf_contract_no'), logoLeft: cfg_('pdf_logo_left'), logoRight: cfg_('pdf_logo_right') };
}

/* ======================= drawing ======================= */

function drawText_(slide, it) {
  var box = slide.insertTextBox(it.text || ' ', it.x - PDF_INSET, it.y - PDF_INSET, it.w + 2 * PDF_INSET, it.h + 2 * PDF_INSET);
  box.setContentAlignment(SlidesApp.ContentAlignment.TOP);
  var t = box.getText();
  t.getTextStyle().setFontFamily(PDF_FONT).setFontSize(it.size).setBold(it.bold).setForegroundColor('#000000');
  t.getParagraphStyle().setLineSpacing(100).setSpaceAbove(0).setSpaceBelow(0)
    .setParagraphAlignment(it.center ? SlidesApp.ParagraphAlignment.CENTER : SlidesApp.ParagraphAlignment.START);
}

function drawBox_(slide, it) {
  var s = slide.insertShape(SlidesApp.ShapeType.RECTANGLE, it.x, it.y, it.w, it.h);
  s.getFill().setTransparent();
  s.getBorder().setWeight(0.75);
  s.getBorder().getLineFill().setSolidFill('#888888');
}

/** Fitted without cropping or stretching, centred in the area. */
function drawImage_(slide, it) {
  var img = slide.insertImage(it.load());
  var w = img.getWidth(), h = img.getHeight(), s = Math.min(it.w / w, it.h / h);
  img.setWidth(w * s);
  img.setHeight(h * s);
  img.setLeft(it.x + (it.w - w * s) / 2);
  img.setTop(it.y + (it.h - h * s) / 2);
}

/** Draw the report on the copy and save it. A missing photo or signature throws. */
function drawPdf_(presentationId, r, photos) {
  var data = pdfData_(r, photos);
  var pres = SlidesApp.openById(presentationId), pw = pres.getPageWidth(), ph = pres.getPageHeight();
  if (!(pw > 560 && pw < 630 && ph > 800 && ph < 880)) throw err_('ConfigMissing', 'template is not A4 portrait: ' + pw + ' x ' + ph);
  var pages = layoutPdf_(data, pw, ph), base = pres.getSlides()[0], i;
  base.getPageElements().forEach(function (e) { e.remove(); });
  for (i = 1; i < pages.length; i++) pres.appendSlide(base);      /* copies of the blank slide */
  var slides = pres.getSlides();
  pages.forEach(function (page, n) {
    page.forEach(function (it) {
      if (it.kind === 'text') drawText_(slides[n], it);
      else if (it.kind === 'box') drawBox_(slides[n], it);
      else if (!it.optional) drawImage_(slides[n], it);
      else {
        try { drawImage_(slides[n], it); }
        catch (e) { console.error('drawPdf_ logo left out ' + (e && e.name)); }
      }
    });
  });
  pres.saveAndClose();
}
