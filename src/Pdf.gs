// ═══════════════════════════════════════════════════════
// FILE    : Pdf.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 07
// DATE    : 12/12/2026 19:00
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
// Rev 05 | 12/12/2026 16:00 | T50 (day6 G): new layout, every page = header band + 6-photo grid + sign-off
//        |                  | strip + footer; comments / full remarks on the last page; no cover page
// Rev 06 | 12/12/2026 17:00 | T50: QR 72 pt (2.54 cm) for paper scanning
// Rev 07 | 12/12/2026 19:00 | T55 (day7 D): no date / GPS line under a photo (both are burned in);
//        |                  | a flag line in words only when the photo has flags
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
var PDF_NAVY = '#1F3A5F', PDF_GREY = '#6B7280', PDF_INK = '#111827', PDF_RULE = '#D1D5DB', PDF_CELL = '#F3F4F6';
var PDF_BAR_H = 30, PDF_QR = 72, PDF_GUTTER = 8, PDF_STRIP_H = 72, PDF_CAP_H = 24, PDF_FLAG_H = 10;
/* the words of FLAG_TEXT in ClientDetail.html */
var PDF_FLAG_TEXT = { no_gps: 'No GPS', low_gps_accuracy: 'GPS not accurate', clock_skew: 'Phone clock is wrong', old_file: 'Older photo' };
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

/** A photo's flags in words, '' when it has none. An unknown flag keeps its name. */
function pdfFlags_(p) {
  return unq_(p.flag_reason).split(',').map(function (f) {
    var k = f.trim();
    return PDF_FLAG_TEXT.hasOwnProperty(k) ? PDF_FLAG_TEXT[k] : k;
  }).filter(function (t) { return t; }).join(', ');
}

/* ======================= layout ======================= */

/* Items of a page: {kind: 'text'|'box'|'image', x, y, w, h, ...}. x..h = the visible area. */
/** Text with a colour. opt: bold, center, color. */
function textItem_(page, x, y, w, h, text, size, opt) {
  var o = opt || {};
  page.push({ kind: 'text', x: x, y: y, w: w, h: h, text: String(text), size: size, bold: !!o.bold, center: !!o.center,
    color: o.color || '' });
}

/** Rectangle. fill = colour or '' (none); line = colour, '' (default grey) or false (no border). */
function boxItem_(page, x, y, w, h, fill, line) {
  page.push({ kind: 'box', x: x, y: y, w: w, h: h, fill: fill || '', line: line === undefined ? '' : line });
}

/** Image kept in its own shape inside the area. optional = leave it out when it cannot be read. */
function imageItem_(page, x, y, w, h, load, optional) {
  page.push({ kind: 'image', x: x, y: y, w: w, h: h, load: load, optional: !!optional });
}

/** The loader runs once however many pages use the image. */
function memo_(load) {
  var done = false, val = null;
  return function () {
    if (!done) { val = load(); done = true; }
    return val;
  };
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

function textWidth_(s, size) {
  var w = 0;
  for (var i = 0; i < s.length; i++) w += charWidth_(s.charAt(i));
  return w * size;
}

/** One paragraph in at most maxLines lines; the last one ends with "…" when text is cut. */
function clipText_(text, size, w, maxLines) {
  var s = String(text).replace(/\s+/g, ' ').trim(), lines = wrapText_(s, size, w);
  if (lines.length <= maxLines) return { lines: lines, clipped: false };
  var out = lines.slice(0, maxLines), last = out[maxLines - 1], room = w * 0.94;
  while (last && textWidth_(last + '…', size) > room) last = last.slice(0, -1);
  out[maxLines - 1] = last + '…';
  return { lines: out, clipped: true };
}

/**
 * Label + value cells in a row at x0. cells = [[label, value]] (1 = full width, 2 = two
 * columns). Values are shrunk to at most maxLines. o = {size, label, bold}. Returns the new y.
 */
function fieldRow_(page, x0, y, cw, cells, maxLines, o) {
  var op = o || {}, size = op.size || 8, label = op.label || 56, col = cw / cells.length, tallest = size * PDF_LINE;
  cells.forEach(function (cell, k) {
    var x = x0 + k * col, w = col - label - 6;
    var f = fitText_(cell[1], size, w, maxLines * size * PDF_LINE), h = f.lines * f.size * PDF_LINE;
    textItem_(page, x, y, label, size * PDF_LINE, cell[0], size, { color: PDF_GREY });
    textItem_(page, x + label, y, w, h, f.text, f.size, { bold: !!op.bold, color: PDF_INK });
    tallest = Math.max(tallest, h);
  });
  return y + tallest + 2.5;
}

/**
 * The header band and the key/value block, the same on every page.
 * Returns {items, bottom, remarksFull} (remarksFull = the remarks were cut to one line).
 */
function headerItems_(d, pw) {
  var items = [], r = d.r, M = PDF_EDGE, cw = pw - 2 * M, v = function (s) { return unq_(s) || '-'; };
  boxItem_(items, 0, 0, pw, PDF_BAR_H, PDF_NAVY, false);
  textItem_(items, M, 9, 200, 13, 'INSPECTION PHOTO REPORT', 10.5, { bold: true, color: '#FFFFFF' });
  var right = pw - M;
  if (d.logoRight) { imageItem_(items, right - 56, 4, 56, 22, d.logoLoad(d.logoRight), true); right -= 62; }
  if (d.logoLeft) { imageItem_(items, right - 56, 4, 56, 22, d.logoLoad(d.logoLeft), true); right -= 62; }
  var pw2 = right - 6 - (M + 205);
  if (d.project && pw2 > 40) {
    var pj = fitText_(d.project, 8, pw2, 11);
    textItem_(items, M + 205, 10, pw2, 11, pj.text, pj.size, { color: '#FFFFFF' });
  }
  var top = PDF_BAR_H + 8, bw = cw - PDF_QR - 10, col = bw / 2, y = top;
  imageItem_(items, pw - M - PDF_QR, top, PDF_QR, PDF_QR, d.qrLoad);
  y = fieldRow_(items, M, y, bw, [['Report No', unq_(r.report_no) + '     Rev ' + (Number(r.rev) || 0)]], 1, { size: 10, bold: true });
  y = fieldRow_(items, M, y, bw, [['Station / KP', v(r.station_kp)], ['Discipline', v(r.discipline)]], 2);
  y = fieldRow_(items, M, y, bw, [['Inspection item', v(r.title)]], 2);
  var rfi = [['RFI No', v(r.rfi_no)], ['Vendor / Sub', v(r.vendor_name)]];
  y = fieldRow_(items, M, y, bw, rfi, 2);
  var lat = numOrNull_(r.lat), lon = numOrNull_(r.lon);
  y = fieldRow_(items, M, y, bw, [['Inspection date', pdfDate_(r.inspection_at)],
    ['Location', lat === null || lon === null ? '-' : lat.toFixed(6) + ', ' + lon.toFixed(6)]], 2);
  var sys = unq_(r.system_package);
  if (sys) y = fieldRow_(items, M, y, bw, [['System / Package', sys]], 2);
  var remarks = unq_(r.remarks), full = false;
  if (remarks) {
    var c = clipText_(remarks, 8, bw - 56 - 6, 1);
    full = c.clipped;
    y = fieldRow_(items, M, y, bw, [['Remarks', c.lines.join(' ')]], 1);
  }
  return { items: items, bottom: Math.max(y, top + PDF_QR) + 4, remarksFull: full ? remarks : '' };
}

/** One sign-off box. g = the live signature of the party, or undefined. */
function signBox_(page, d, x, y, w, party, label, g) {
  boxItem_(page, x, y, w, PDF_STRIP_H, '', PDF_RULE);
  var inner = w - 10, left = x + 5;
  textItem_(page, left, y + 3, inner, 10, label, 7, { center: true, color: PDF_GREY });
  if (!g) {
    textItem_(page, left, y + 28, inner, 14, '—', 11, { center: true, color: PDF_GREY });
    return;
  }
  if (!d.sig[party]) d.sig[party] = memo_(driveBlob_(g.sig_file_id));
  imageItem_(page, left, y + 13, inner, 26, d.sig[party]);
  var name = fitText_(cellText_(g.signer_name), 8, inner, 11);
  textItem_(page, left, y + 40, inner, 11, name.text, name.size, { center: true, bold: true, color: PDF_INK });
  var pc = fitText_([cellText_(g.signer_position), cellText_(g.company)].filter(function (s) { return s; }).join(' · ') || '-', 7, inner, 9.5);
  textItem_(page, left, y + 51, inner, 9.5, pc.text, pc.size, { center: true, color: PDF_GREY });
  var dd = fitText_(pdfDate_(g.signed_at) + ' · ' + (PDF_DECISIONS[g.decision] || String(g.decision)), 7, inner, 9.5);
  textItem_(page, left, y + 61, inner, 9.5, dd.text, dd.size, { center: true, color: PDF_INK });
}

/** The three sign-off boxes of every page. */
function signStrip_(page, d, pw, y) {
  var M = PDF_EDGE, gap = 6, w = (pw - 2 * M - 2 * gap) / 3;
  PDF_PARTIES.forEach(function (p, k) { signBox_(page, d, M + k * (w + gap), y, w, p[0], p[1], d.signed[p[0]]); });
}

/** One photo cell: grey cell, the photo fitted inside, number, caption, flags if any. */
function photoCell_(page, p, n, x, y, w, h) {
  var flags = pdfFlags_(p), imgH = h - PDF_CAP_H - (flags ? PDF_FLAG_H : 0) - 3;
  boxItem_(page, x, y, w, imgH, PDF_CELL, false);
  imageItem_(page, x + 2, y + 2, w - 4, imgH - 4, driveBlob_(p.file_id));
  var cy = y + imgH + 3, cap = clipText_(cellText_(p.caption), 8, w - 24, 2);
  textItem_(page, x, cy, 22, 11, '#' + n, 8, { bold: true, color: PDF_INK });
  textItem_(page, x + 22, cy, w - 24, 22, cap.lines.join('\n') || ' ', 8, { color: PDF_INK });
  if (flags) textItem_(page, x, cy + 22, w, PDF_FLAG_H, clipText_(flags, 7, w, 1).lines[0], 7, { color: PDF_GREY });
}

/** Comments (and remarks that were cut in the header) as lines {text, bold}. */
function noteRows_(d, remarksFull, cw) {
  var rows = [], lines = [];
  PDF_PARTIES.forEach(function (p) {
    var g = d.signed[p[0]];
    if (g && cellText_(g.comment)) lines = lines.concat(wrapText_(p[1] + ' — ' + cellText_(g.signer_name) + ': ' + cellText_(g.comment), 8, cw));
  });
  if (lines.length) rows.push({ text: 'Comments', bold: true });
  lines.forEach(function (t) { rows.push({ text: t, bold: false }); });
  if (remarksFull) {
    if (rows.length) rows.push({ text: ' ', bold: false });
    rows.push({ text: 'Remarks', bold: true });
    wrapText_(remarksFull, 8, cw).forEach(function (t) { rows.push({ text: t, bold: false }); });
  }
  return rows;
}

function noteItems_(page, rows, x, y, w) {
  var lh = 8 * PDF_LINE;
  rows.forEach(function (row, i) {
    textItem_(page, x, y + i * lh, w, lh, row.text, 8, { bold: row.bold, color: PDF_INK });
  });
}

/**
 * All pages, each the same frame: header, 2 × 3 photo grid, sign-off strip, footer.
 * Comments and full remarks sit above the strip on the last page, or on extra pages.
 */
function layoutPdf_(d, pw, ph) {
  var M = PDF_EDGE, cw = pw - 2 * M, footTop = ph - PDF_EDGE - 10, stripTop = footTop - 6 - PDF_STRIP_H;
  var hdr = headerItems_(d, pw), gridTop = hdr.bottom + 6, gridBottom = stripTop - 6, lh = 8 * PDF_LINE;
  var cellH = (gridBottom - gridTop - 2 * PDF_GUTTER) / 3, cellW = (cw - PDF_GUTTER) / 2;
  var n = d.photos.length, count = Math.max(1, Math.ceil(n / 6)), plans = [], i;
  for (i = 0; i < count; i++) plans.push({ from: i * 6, notes: [] });
  var rows = noteRows_(d, hdr.remarksFull, cw);
  if (rows.length) {
    var onLast = n - (count - 1) * 6, used = Math.ceil(Math.max(0, onLast) / 2);
    var left = gridBottom - (gridTop + (used ? used * (cellH + PDF_GUTTER) : 0));
    if (rows.length * lh <= left) {
      plans[count - 1].notes = rows;
    } else {
      var per = Math.max(1, Math.floor((gridBottom - gridTop) / lh));
      for (i = 0; i < rows.length; i += per) plans.push({ from: n, extra: true, notes: rows.slice(i, i + per) });
    }
  }
  var no = unq_(d.r.report_no), rev = Number(d.r.rev) || 0, hash = cellText_(d.r.content_hash).slice(0, 12);
  return plans.map(function (plan, pi) {
    var page = pi === 0 ? hdr.items : headerItems_(d, pw).items, k;
    for (k = 0; k < 6 && plan.from + k < n; k++) {
      var x = M + (k % 2) * (cellW + PDF_GUTTER), y = gridTop + Math.floor(k / 2) * (cellH + PDF_GUTTER);
      photoCell_(page, d.photos[plan.from + k].p, plan.from + k + 1, x, y, cellW, cellH);
    }
    if (plan.notes.length) {
      noteItems_(page, plan.notes, M, plan.extra ? gridTop : gridBottom - plan.notes.length * lh, cw);
    }
    signStrip_(page, d, pw, stripTop);
    textItem_(page, M, footTop, cw, 10, no + ' · Rev ' + rev + ' · Page ' + (pi + 1) + '/' + plans.length + ' · ' + hash, 7,
      { center: true, color: PDF_GREY });
    return page;
  });
}

/** What the page shows: live signatures only (newest per party). */
function pdfData_(r, photos) {
  var signed = {}, rev = Number(r.rev) || 0;
  signatureRows_(readTab_('SIGNATURES').values, r.report_id).forEach(function (e) {
    if (isLiveSig_(e.g, rev) && e.g.decision !== 'REJECT') signed[String(e.g.party)] = e.g;
  });
  reqProp_('EXEC_URL');
  var url = qrUrl_(r), logos = {};
  return { r: r, photos: photos, signed: signed, qrUrl: url, sig: {}, qrLoad: memo_(function () { return qrBlob_(url); }),
    logoLoad: function (id) { return logos[id] || (logos[id] = memo_(driveBlob_(id))); }, project: cfg_('pdf_project'),
    contractNo: cfg_('pdf_contract_no'), logoLeft: cfg_('pdf_logo_left'), logoRight: cfg_('pdf_logo_right') };
}

/* ======================= drawing ======================= */

function drawText_(slide, it) {
  var box = slide.insertTextBox(it.text || ' ', it.x - PDF_INSET, it.y - PDF_INSET, it.w + 2 * PDF_INSET, it.h + 2 * PDF_INSET);
  box.setContentAlignment(SlidesApp.ContentAlignment.TOP);
  var t = box.getText();
  t.getTextStyle().setFontFamily(PDF_FONT).setFontSize(it.size).setBold(it.bold).setForegroundColor(it.color || '#000000');
  t.getParagraphStyle().setLineSpacing(100).setSpaceAbove(0).setSpaceBelow(0)
    .setParagraphAlignment(it.center ? SlidesApp.ParagraphAlignment.CENTER : SlidesApp.ParagraphAlignment.START);
}

function drawBox_(slide, it) {
  var s = slide.insertShape(SlidesApp.ShapeType.RECTANGLE, it.x, it.y, it.w, it.h);
  if (it.fill) s.getFill().setSolidFill(it.fill);
  else s.getFill().setTransparent();
  if (it.line === false) {
    s.getBorder().setTransparent();
  } else {
    s.getBorder().setWeight(0.75);
    s.getBorder().getLineFill().setSolidFill(it.line || '#888888');
  }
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
