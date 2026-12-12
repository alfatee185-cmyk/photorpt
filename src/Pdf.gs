// ═══════════════════════════════════════════════════════
// FILE    : Pdf.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 12
// DATE    : 12/12/2026 23:45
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
// Rev 08 | 12/12/2026 21:00 | T61 (day7 E): look of mockup A: IBM Plex Sans Thai with its own widths,
//        |                  | title header + 4-column details, one photo size per report (3×2 or
//        |                  | 2×3 by shape), flag chip on the photo, open sign-off strip; renderPdf_
// Rev 09 | 12/12/2026 22:00 | T61 (day7 E.3): photos top-aligned with number and caption right under
//        |                  | them; grids in PDF_GRIDS; landscape caption area 28, cells in full columns
// Rev 10 | 12/12/2026 23:00 | T61 (qa): lines break inside long runs instead of at an early space; the
//        |                  | last line of a clipped text is filled; "Rev n" on the report no's baseline
// Rev 11 | 12/12/2026 23:30 | T64: inside a Thai run a line ends at a word boundary (Intl.Segmenter,
//        |                  | where the runtime has it)
// Rev 12 | 12/12/2026 23:45 | T69: COMPLETED sits in the middle of its chip (measured in the real PDF)
// ═══════════════════════════════════════════════════════

var PDF_MAX_TRIES = 3;
var PDF_STALE_MS = 600000;       /* a RUNNING job older than this has died */
var PDF_SWEEP_AGE_MS = 300000;   /* leave a new job to the phone for 5 minutes */
var PDF_TMP_PREFIX = 'tmp_pdf_';
var PDF_TMP_AGE_MS = 3600000;
var PDF_RUN_MS = 150000;         /* build + sending; the sweep has used up to 90 s before it (limit 6 min) */

var PDF_INSET = 7.2;             /* fixed padding inside a Slides text box */
var PDF_EDGE = 34;               /* page margin: where content starts */
var PDF_FONT = 'IBM Plex Sans Thai';
var PDF_LINE = 1.65;             /* line height / font size, this font's own */
var PDF_MOCK_LINE = 1.35;        /* text positions are given as in the mockup, which used this */
var PDF_BASELINE = 0.966;        /* baseline below a mockup position, per point of size (ascender 1.116) */
var PDF_NAVY = '#0F2742', PDF_INK = '#111827', PDF_GREY = '#64748B', PDF_SUB = '#475569', PDF_RULE = '#CBD5E1';
var PDF_GREEN = '#0B7A4B', PDF_GREEN_BG = '#E7F5EE', PDF_AMBER = '#92400E', PDF_AMBER_BG = '#FEF3C7', PDF_FOOT = '#94A3B8';
var PDF_QR = 72, PDF_GUTTER = 12, PDF_ROW_GAP = 10, PDF_STRIP_H = 84;
/* The two photo grids: columns x rows per page, cell width / height, height kept for the caption. */
var PDF_GRIDS = { portrait: { cols: 3, rows: 2, ratio: 3 / 4, cap: 34 }, landscape: { cols: 2, rows: 3, ratio: 4 / 3, cap: 28 } };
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
  var r = claim.r, reportId = String(r.report_id), file = null, taken = false;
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
    var blob = renderPdf_(r, photos, claim.job_id);
    blob.setName(unq_(r.report_no) + '_R' + (Number(r.rev) || 0) + '.pdf');
    file = DriveApp.getFolderById(folderId).createFile(blob);
    taken = pdfStore_(claim, file.getId());
    if (!taken) trashFiles_([file]);
  } catch (e) {
    console.error('buildPdf_ ' + reportId + ' ' + (e && e.stack ? e.stack : e));
    if (file && !taken) trashFiles_([file]);
    pdfError_(claim, (e && e.name) || 'Error', false);
  }
}

/** The PDF of the report as a blob, drawn on a throw-away copy of the blank file. Writes no sheet. */
function renderPdf_(r, photos, tag) {
  var system = DriveApp.getFolderById(reqProp_('SYSTEM_FOLDER_ID'));
  var copy = DriveApp.getFileById(reqProp_('A4_TEMPLATE_ID')).makeCopy(PDF_TMP_PREFIX + tag, system);
  try {
    drawPdf_(copy.getId(), r, photos);
    return DriveApp.getFileById(copy.getId()).getAs('application/pdf');
  } finally {
    trashFiles_([copy]);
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

/* IBM Plex Sans Thai advance widths in 1/1000 of the font size: ASCII 32-126, Thai U+0E01-0E5B
   (0 = no own width: the marks above and below). Read from the Google Fonts files. */
var PDF_W_ASCII = [
  236, 284, 419, 713, 598, 927, 694, 242, 335, 335, 450, 600, 272, 399, 272, 383,
  600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 292, 292, 600, 600, 600, 477,
  891, 641, 653, 621, 671, 583, 559, 695, 707, 400, 510, 634, 501, 812, 707, 708,
  606, 708, 640, 581, 572, 678, 609, 891, 613, 593, 580, 317, 383, 317, 600, 565,
  600, 534, 580, 503, 580, 549, 324, 528, 568, 250, 250, 527, 272, 873, 568, 560,
  580, 580, 367, 487, 351, 568, 492, 768, 507, 499, 464, 343, 314, 343, 600];
var PDF_W_ASCII_B = [
  236, 320, 493, 632, 601, 974, 721, 268, 338, 338, 601, 600, 310, 403, 310, 460,
  600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 330, 330, 600, 600, 600, 500,
  903, 685, 667, 651, 697, 607, 585, 719, 724, 432, 559, 696, 530, 819, 724, 714,
  656, 714, 674, 624, 584, 694, 650, 973, 673, 649, 607, 334, 460, 334, 600, 556,
  600, 569, 608, 517, 608, 562, 361, 552, 596, 286, 286, 577, 303, 894, 596, 564,
  608, 608, 404, 504, 383, 596, 538, 841, 560, 534, 518, 372, 402, 372, 600];
var PDF_W_THAI = [
  611, 561, 589, 636, 651, 626, 544, 574, 592, 556, 584, 937, 916, 609, 609, 619,
  640, 958, 935, 639, 654, 614, 596, 548, 606, 616, 616, 687, 687, 721, 721, 609,
  596, 600, 532, 611, 579, 606, 536, 670, 647, 613, 590, 648, 604, 634, 519, 417,
  0, 483, 483, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 641, 316,
  576, 316, 316, 316, 483, 569, 0, 0, 0, 0, 0, 0, 0, 0, 640, 592,
  562, 758, 723, 556, 556, 572, 841, 602, 655, 723, 1410];
var PDF_W_THAI_B = [
  640, 570, 610, 670, 691, 657, 550, 567, 608, 566, 606, 941, 924, 647, 647, 635,
  658, 960, 953, 633, 677, 640, 627, 561, 631, 621, 621, 699, 699, 746, 746, 647,
  623, 601, 552, 629, 600, 632, 528, 720, 678, 640, 622, 681, 597, 656, 596, 407,
  0, 519, 519, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 665, 326,
  605, 326, 326, 326, 519, 601, 0, 0, 0, 0, 0, 0, 0, 0, 666, 590,
  554, 834, 741, 554, 554, 554, 855, 633, 702, 833, 1458];

/** Width of one character in font sizes. Scripts the font lacks: a full width or a digit's. */
function charWidth_(c, bold) {
  var n = c.charCodeAt(0);
  if (isMark_(n)) return 0;
  if (n >= 32 && n <= 126) return (bold ? PDF_W_ASCII_B : PDF_W_ASCII)[n - 32] / 1000;
  if (n >= 0x0E01 && n <= 0x0E5B) return (bold ? PDF_W_THAI_B : PDF_W_THAI)[n - 0x0E01] / 1000;
  if (n >= 0x2E80) return 1.05;
  if (n === 0x2014) return 0.78;
  if (n === 0x2026) return bold ? 0.9 : 0.81;
  if (n === 0xB7) return 0.36;
  return 0.6;
}

/** May a line end just before s[i]? Never inside a consonant + vowel / tone group or a surrogate pair. */
function canBreak_(s, i) {
  var n = s.charCodeAt(i), before = s.charCodeAt(i - 1);
  if (isMark_(n) || (n >= 0xDC00 && n <= 0xDFFF)) return false;
  if (n === 0x0E30 || n === 0x0E32 || n === 0x0E33 || n === 0x0E45) return false;     /* vowels after it */
  return !(before >= 0x0E40 && before <= 0x0E44);                                    /* vowels before it */
}

var PDF_SEG;                     /* Thai word segmenter; null = this runtime has none */

function thaiSegmenter_() {
  if (PDF_SEG === undefined) {
    try {
      var seg = new Intl.Segmenter('th', { granularity: 'word' });
      seg.segment('\u0E01').containing(0);
      PDF_SEG = seg;
    } catch (e) {
      PDF_SEG = null;
    }
  }
  return PDF_SEG;
}

/** The last word start at or before para[at] within its space-free run, or -1 when unknown. */
function wordStart_(para, at, cache) {
  var seg = thaiSegmenter_();
  if (!seg || para.charAt(at) === ' ') return -1;
  try {
    var from = para.lastIndexOf(' ', at) + 1, to = para.indexOf(' ', at);
    if (cache.from !== from) {
      cache.words = seg.segment(para.slice(from, to === -1 ? para.length : to));
      cache.from = from;
    }
    return from + cache.words.containing(at - from).index;
  } catch (e) {
    return -1;
  }
}

/**
 * The lines the text takes at this size in this width. Breaks at the last space when
 * that leaves the line at least 60% full or the word after it is Latin, else inside
 * the run (Thai has no spaces): at a Thai word boundary when one is known, else by
 * character, not splitting a Latin word there when it can be helped.
 */
function wrapText_(text, size, width, bold) {
  var room = width * 0.94 / size, out = [];
  var wide = function (t) { return textWidth_(t, 1, bold); }, alnum = /[A-Za-z0-9]/, thai = /[\u0E01-\u0E5B]/;
  String(text).split(/\r\n|\r|\n/).forEach(function (para) {
    var line = '', cache = {};
    for (var i = 0; i < para.length; i++) {
      var c = para.charAt(i);
      while (line && wide(line + c) > room) {
        var full = line + c, space = line.lastIndexOf(' '), cut = line.length, k;
        if (c !== ' ') {
          if (space > 0 && (wide(line.slice(0, space)) >= 0.6 * room || /^[!-~]+$/.test(full.slice(space + 1)))) {
            cut = space;
          } else {
            while (cut > 0 && !canBreak_(full, cut)) cut--;
            var base = i - line.length;                          /* line = para.slice(base, i) */
            k = thai.test(full.charAt(cut - 1) + full.charAt(cut)) ? wordStart_(para, base + cut, cache) - base : -1;
            if (k > 0 && k <= cut && canBreak_(full, k)) {
              cut = k;
            } else {
              for (k = cut; k > 0 && alnum.test(full.charAt(k)) && alnum.test(full.charAt(k - 1)); k--) continue;
              if (k < cut && k > 0 && wide(line.slice(0, k)) >= 0.6 * room) cut = k;
            }
            if (!cut) break;                                     /* one group wider than the line */
          }
        }
        out.push(line.slice(0, cut).replace(/ +$/, ''));
        line = line.slice(cut).replace(/^ +/, '');
      }
      if (c !== ' ' || line) line += c;
    }
    out.push(line);
  });
  return out;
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
/** Text with a colour. opt: bold, center, right, color. */
function textItem_(page, x, y, w, h, text, size, opt) {
  var o = opt || {};
  page.push({ kind: 'text', x: x, y: y, w: w, h: h, text: String(text), size: size, bold: !!o.bold, center: !!o.center,
    right: !!o.right, color: o.color || '' });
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

function textWidth_(s, size, bold) {
  var w = 0;
  for (var i = 0; i < s.length; i++) w += charWidth_(s.charAt(i), bold);
  return w * size;
}

/**
 * One paragraph in at most maxLines lines. When text is cut, the last line is filled
 * with it character by character and ends with "…".
 */
function clipText_(text, size, w, maxLines, bold) {
  var s = String(text).replace(/\s+/g, ' ').trim(), lines = wrapText_(s, size, w, bold);
  if (lines.length <= maxLines) return { lines: lines, clipped: false };
  var out = lines.slice(0, maxLines - 1), at = 0, room = w * 0.94;
  out.forEach(function (l) {
    at = s.indexOf(l, at) + l.length;
    while (s.charAt(at) === ' ') at++;
  });
  var rest = s.slice(at), end = 0;
  while (end < rest.length && textWidth_(rest.slice(0, end + 1) + '…', size, bold) <= room) end++;
  while (end > 0 && !canBreak_(rest, end)) end--;
  out.push(rest.slice(0, end).replace(/ +$/, '') + '…');
  return { lines: out, clipped: true };
}

/** One line: the size goes down to min, then the text is cut with "…". */
function fitLine_(text, size, min, w, bold) {
  var s = String(text).replace(/\s+/g, ' ').trim();
  while (size > min && textWidth_(s, size, bold) > w * 0.94) size -= 0.5;
  var c = clipText_(s, size, w, 1, bold);
  return { text: c.lines[0], size: size, clipped: c.clipped };
}

/**
 * Text placed as in the mockup: y = the top of a 1.35 line box. The box this font
 * needs starts a little higher so the letters stand in the same place. opt.h cuts
 * the box short where the next line begins.
 */
function lineItem_(page, x, y, w, size, text, opt) {
  var o = opt || {}, lines = String(text).split('\n').length;
  textItem_(page, x, y - (PDF_LINE - PDF_MOCK_LINE) / 2 * size, w, o.h || lines * size * PDF_LINE, text, size, o);
}

/** A thin filled rectangle. */
function ruleItem_(page, x, y, w, h, color) {
  boxItem_(page, x, y, w, h, color, false);
}

/**
 * The title block and the details grid, the same on every page.
 * Returns {items, bottom, remarksFull} (bottom = where the photos start,
 * remarksFull = the remarks when they were cut to one line).
 */
function headerItems_(d, pw) {
  var items = [], r = d.r, M = PDF_EDGE, cw = pw - 2 * M, v = function (s) { return unq_(s) || '-'; };
  var qrX = pw - M - PDF_QR, chipX = qrX - 92, right = chipX - 8, titleW = 244;
  imageItem_(items, qrX, 22, PDF_QR, PDF_QR, d.qrLoad);
  boxItem_(items, chipX, 27, 80, 18, PDF_GREEN_BG, false);
  lineItem_(items, chipX, 33, 80, 7.5, 'COMPLETED', { bold: true, center: true, color: PDF_GREEN });
  [d.logoRight, d.logoLeft].forEach(function (id) {
    if (!id) return;
    imageItem_(items, right - 52, 40, 52, 22, d.logoLoad(id), true);
    right -= 56;
  });
  if (d.project) {
    var pj = fitLine_(String(d.project).toUpperCase(), 7.5, 5.5, chipX - M - 8, true);
    lineItem_(items, M, 26, chipX - M - 8, pj.size, pj.text, { bold: true, color: PDF_GREY, h: 9 });
  }
  lineItem_(items, M, 37, titleW, 19, 'Inspection Photo Report', { bold: true, color: PDF_NAVY, h: 28 });
  var no = fitLine_(unq_(r.report_no), 9.5, 7, chipX - M - 60, true), noW = textWidth_(no.text, no.size, true) / 0.94 + 2;
  lineItem_(items, M, 64, noW, no.size, no.text, { bold: true, color: PDF_NAVY });
  lineItem_(items, M + noW + 8, 64 + PDF_BASELINE * (no.size - 8.5), 48, 8.5, 'Rev ' + (Number(r.rev) || 0), { color: PDF_GREY });
  ruleItem_(items, M, 100, cw, 1.6, PDF_NAVY);

  var lat = numOrNull_(r.lat), lon = numOrNull_(r.lon), more = [], sys = unq_(r.system_package), con = unq_(d.contractNo);
  var rows = [
    [['STATION / KP', v(r.station_kp), 1], ['DISCIPLINE', v(r.discipline), 1], ['INSPECTION DATE', pdfDate_(r.inspection_at), 1],
      ['VENDOR / SUB', v(r.vendor_name), 1]],
    [['INSPECTION ITEM', v(r.title), 2], ['RFI NO', v(r.rfi_no), 1],
      ['LOCATION', lat === null || lon === null ? '-' : lat.toFixed(6) + ', ' + lon.toFixed(6), 1]]
  ];
  if (sys) more.push(['SYSTEM / PACKAGE', sys, 2]);
  if (con) more.push(['CONTRACT NO', con, 2]);
  if (more.length) rows.push(more);
  var remarks = unq_(r.remarks), full = false;
  if (remarks) rows.push([['REMARKS', remarks, 4]]);
  var y = 108, q = cw / 4;
  rows.forEach(function (row) {
    var x = M;
    row.forEach(function (cell) {
      var w = q * cell[2] - 6, f = fitLine_(cell[1], 9, cell[0] === 'REMARKS' ? 9 : 7, w, true);
      if (cell[0] === 'REMARKS') full = f.clipped;
      lineItem_(items, x, y, w, 6, cell[0], { bold: true, color: PDF_GREY, h: 8 });
      lineItem_(items, x, y + 8.5, w, f.size, f.text, { bold: true, color: PDF_INK });
      x += q * cell[2];
    });
    y += 27;
  });
  ruleItem_(items, M, y, cw, 0.6, PDF_RULE);
  return { items: items, bottom: y + 10, remarksFull: full ? remarks : '' };
}

/** One sign-off column. g = the live signature of the party, or undefined. */
function signColumn_(page, d, x, sy, w, k, party, label, g) {
  if (k) ruleItem_(page, x, sy + 8, 0.6, 70, PDF_RULE);
  var left = x + (k ? 10 : 0), edge = x + w - (k < 2 ? 10 : 0), inner = w - 14, dw = 0;
  if (g) {
    var dec = PDF_DECISIONS[g.decision] || String(g.decision);
    dw = textWidth_(dec, 6.8, true) / 0.94 + 2;
    lineItem_(page, edge - dw, sy + 7, dw, 6.8, dec, { bold: true, right: true, color: PDF_GREEN });
  }
  var pl = fitLine_(label.toUpperCase(), 6.5, 5, edge - left - dw - (dw ? 3 : 0), true);
  lineItem_(page, left, sy + 7, edge - left - dw - (dw ? 3 : 0), pl.size, pl.text, { bold: true, color: PDF_GREY });
  if (!g) {
    lineItem_(page, left, sy + 28, inner, 11, '—', { color: PDF_GREY });
    return;
  }
  if (!d.sig[party]) d.sig[party] = memo_(driveBlob_(g.sig_file_id));
  imageItem_(page, left, sy + 18, 90, 30, d.sig[party]);
  page[page.length - 1].left = true;
  var name = fitLine_(cellText_(g.signer_name), 8.5, 6, inner, true);
  lineItem_(page, left, sy + 50, inner, name.size, name.text, { bold: true, color: PDF_INK, h: 11.5 });
  var pc = fitLine_([cellText_(g.signer_position), cellText_(g.company)].filter(function (s) { return s; }).join(', ') || '-',
    7, 5.5, inner);
  lineItem_(page, left, sy + 61.5, inner, pc.size, pc.text, { color: PDF_SUB, h: 10 });
  lineItem_(page, left, sy + 71.5, inner, 7, pdfDate_(g.signed_at), { color: PDF_SUB });
}

/** The sign-off strip of every page: a navy line and three columns. */
function signStrip_(page, d, pw, sy) {
  var M = PDF_EDGE, w = (pw - 2 * M) / 3;
  ruleItem_(page, M, sy, pw - 2 * M, 1.6, PDF_NAVY);
  PDF_PARTIES.forEach(function (p, k) { signColumn_(page, d, M + k * w, sy, w, k, p[0], p[1], d.signed[p[0]]); });
}

/** {w, h} from the header of a JPEG or PNG, or null. bytes = blob bytes (signed). */
function imageSize_(bytes) {
  var b = function (i) { return bytes[i] & 255; }, two = function (i) { return b(i) * 256 + b(i + 1); };
  if (b(0) === 0x89 && b(1) === 0x50) return { w: two(16) * 65536 + two(18), h: two(20) * 65536 + two(22) };
  if (b(0) !== 0xFF || b(1) !== 0xD8) return null;
  for (var i = 2; i + 8 < bytes.length && b(i) === 0xFF;) {
    var m = b(i + 1);
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { w: two(i + 7), h: two(i + 5) };
    i += 2 + two(i + 2);
  }
  return null;
}

/** {w, h} of each photo from its thumbnail, null when it cannot be read. */
function pdfShapes_(photos) {
  return photos.map(function (e) {
    try {
      return imageSize_(DriveApp.getFileById(unq_(e.p.thumb_file_id)).getBlob().getBytes());
    } catch (err) {
      console.warn('pdfShapes_ thumbnail not read ' + (err && err.name));
      return null;
    }
  });
}

/**
 * The grid of a whole report: portrait when half or more of the photos are not wider
 * than tall (unreadable counts as portrait), with the one cell size of all its pages.
 */
function pdfGrid_(shapes, cw, top, bottom) {
  var wide = shapes.filter(function (s) { return s && s.w > s.h; }).length;
  var k = (shapes.length - wide) * 2 >= shapes.length ? PDF_GRIDS.portrait : PDF_GRIDS.landscape;
  var colW = (cw - (k.cols - 1) * PDF_GUTTER) / k.cols, rowH = (bottom - top - (k.rows - 1) * PDF_ROW_GAP) / k.rows;
  var w = Math.min(colW, (rowH - k.cap) * k.ratio), h = w / k.ratio;
  return { cols: k.cols, rows: k.rows, per: k.cols * k.rows, w: w, h: h, x: PDF_EDGE + (colW - w) / 2, y: top,
    dx: colW + PDF_GUTTER, dy: h + k.cap + PDF_ROW_GAP };
}

/**
 * One photo in its cell (x, y, w, h): fitted to the width or height at the top, with
 * number and caption right under it. The border and flag chip are drawn on the picture.
 */
function photoCell_(page, p, n, x, y, w, h, shape) {
  var ih = shape && shape.w ? Math.min(h, w * shape.h / shape.w) : h;
  imageItem_(page, x, y, w, ih, driveBlob_(p.file_id));
  var it = page[page.length - 1];
  it.top = true;
  it.frame = PDF_RULE;
  it.chip = pdfFlags_(p);
  var cap = clipText_(cellText_(p.caption), 8, w - 18, 2);
  lineItem_(page, x, y + ih + 4, 18, 8, (n < 10 ? '0' : '') + n, { bold: true, color: PDF_NAVY });
  lineItem_(page, x + 18, y + ih + 4, w - 18, 8, cap.lines.join('\n') || ' ', { color: PDF_INK });
}

/** The amber chip inside the top right corner of a drawn photo {x, y, w, h}: box and text items. */
function chipItems_(rect, text) {
  var size = 6.5, lines = wrapText_(text, size, rect.w - 20, true), lh = size * PDF_LINE;
  var w = Math.max.apply(null, lines.map(function (l) { return textWidth_(l, size, true); })) + 8;
  var x = rect.x + rect.w - w - 6, y = rect.y + 6, out = [];
  boxItem_(out, x, y, w, lines.length * lh + 1.5, PDF_AMBER_BG, false);
  textItem_(out, x, y + 0.7, w, lines.length * lh, lines.join('\n'), size, { bold: true, center: true, color: PDF_AMBER });
  return out;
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
 * All pages, each the same frame: header, photo grid, sign-off strip, footer.
 * Comments and full remarks sit above the strip on the last page, or on extra pages.
 */
function layoutPdf_(d, pw, ph) {
  var M = PDF_EDGE, cw = pw - 2 * M, footTop = ph - 34, stripTop = footTop - 12 - PDF_STRIP_H;
  var hdr = headerItems_(d, pw), gridTop = hdr.bottom, gridBottom = stripTop - 10, lh = 8 * PDF_LINE;
  var g = pdfGrid_(d.shapes, cw, gridTop, gridBottom);
  var n = d.photos.length, count = Math.max(1, Math.ceil(n / g.per)), plans = [], i;
  for (i = 0; i < count; i++) plans.push({ from: i * g.per, notes: [] });
  var rows = noteRows_(d, hdr.remarksFull, cw);
  if (rows.length) {
    var used = Math.ceil(Math.max(0, n - (count - 1) * g.per) / g.cols);
    if (rows.length * lh <= gridBottom - (gridTop + used * g.dy)) {
      plans[count - 1].notes = rows;
    } else {
      var per = Math.max(1, Math.floor((gridBottom - gridTop) / lh));
      for (i = 0; i < rows.length; i += per) plans.push({ from: n, extra: true, notes: rows.slice(i, i + per) });
    }
  }
  var no = unq_(d.r.report_no), rev = Number(d.r.rev) || 0, hash = cellText_(d.r.content_hash).slice(0, 12);
  return plans.map(function (plan, pi) {
    var page = pi === 0 ? hdr.items : headerItems_(d, pw).items, k;
    for (k = 0; k < g.per && plan.from + k < n; k++) {
      photoCell_(page, d.photos[plan.from + k].p, plan.from + k + 1,
        g.x + (k % g.cols) * g.dx, g.y + Math.floor(k / g.cols) * g.dy, g.w, g.h, d.shapes[plan.from + k]);
    }
    if (plan.notes.length) {
      noteItems_(page, plan.notes, M, plan.extra ? gridTop : gridBottom - plan.notes.length * lh, cw);
    }
    signStrip_(page, d, pw, stripTop);
    lineItem_(page, M, footTop, 320, 6.5, no + '   Rev ' + rev + '   Content ID ' + hash, { color: PDF_FOOT });
    lineItem_(page, pw - M - 100, footTop, 100, 7, 'Page ' + (pi + 1) + ' of ' + plans.length,
      { bold: true, right: true, color: PDF_SUB });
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
  return { r: r, photos: photos, shapes: pdfShapes_(photos), signed: signed, qrUrl: url, sig: {}, qrLoad: memo_(function () { return qrBlob_(url); }),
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
    .setParagraphAlignment(it.center ? SlidesApp.ParagraphAlignment.CENTER :
      it.right ? SlidesApp.ParagraphAlignment.END : SlidesApp.ParagraphAlignment.START);
}

function drawBox_(slide, it) {
  var s = slide.insertShape(SlidesApp.ShapeType.RECTANGLE, it.x, it.y, it.w, it.h);
  if (it.fill) s.getFill().setSolidFill(it.fill);
  else s.getFill().setTransparent();
  if (it.line === false) {
    s.getBorder().setTransparent();
  } else {
    s.getBorder().setWeight(it.weight || 0.75);
    s.getBorder().getLineFill().setSolidFill(it.line || '#888888');
  }
}

/**
 * Fitted without cropping or stretching, centred in the area (it.left: at its left
 * edge, it.top: at its top). it.frame = a border around the picture itself, it.chip = text in its corner.
 */
function drawImage_(slide, it) {
  var img = slide.insertImage(it.load());
  var w = img.getWidth(), h = img.getHeight(), s = Math.min(it.w / w, it.h / h);
  var rect = { x: it.left ? it.x : it.x + (it.w - w * s) / 2, y: it.top ? it.y : it.y + (it.h - h * s) / 2, w: w * s, h: h * s };
  img.setWidth(rect.w);
  img.setHeight(rect.h);
  img.setLeft(rect.x);
  img.setTop(rect.y);
  if (it.frame) drawBox_(slide, { x: rect.x, y: rect.y, w: rect.w, h: rect.h, fill: '', line: it.frame, weight: 0.5 });
  if (it.chip) chipItems_(rect, it.chip).forEach(function (c) { (c.kind === 'box' ? drawBox_ : drawText_)(slide, c); });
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
