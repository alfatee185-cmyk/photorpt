// ═══════════════════════════════════════════════════════
// FILE    : Workflow.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 05
// DATE    : 09/12/2026 11:00
// AUTHOR  : tp
// SUMMARY : Sign-off workflow (docs/contracts/day4-interface): reportSubmit,
//           signSubmit, signatureImages, reportReopen, reportVoid, reportByQr;
//           content hash (tamper evidence) and the one "Revise" step used by
//           reject, one-time code and ADMIN reopen. The signature PNG is made
//           outside the script lock; every status change is made under it.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 08/12/2026 09:00 | T24: initial creation
// Rev 02 | 08/12/2026 13:00 | T24b: stored hash mismatch -> Invalid; a half-finished sign is
//        |                  | finished by its retry; Revise writes the report row first
// Rev 03 | 09/12/2026 09:00 | T30: every status change queues its notices (Notices.gs)
// Rev 04 | 09/12/2026 10:00 | T31: COMPLETED queues the PDF job; reportGet gains pdf, can.pdf_retry
// Rev 05 | 09/12/2026 11:00 | Contract REV 03: pdf_head; cancel notices to the audience before
//        |                  | the change; admin Telegram after the lock
// ═══════════════════════════════════════════════════════

var SIG_B64_MAX = 200000;
var SIGN_DECISIONS = ['ACCEPT', 'ACCEPT_COMMENT', 'REJECT'];

/* ======================= content hash ======================= */

/** A cell value as text, whether Sheets kept it, made a Date of it or returned the formula guard. */
function cellText_(v) {
  return unq_(isoStr_(v));
}

/**
 * SHA-256 of the signed content. r = REPORTS row object and photos = livePhotos_
 * list, both as read back from the sheet. Workflow status, signers and times are
 * not part of it. Changing the order here invalidates every stored hash.
 */
function contentHash_(r, photos) {
  var a = [cellText_(r.report_id), cellText_(r.report_no), Number(r.rev) || 0, cellText_(r.company_id),
    cellText_(r.vendor_name), cellText_(r.station_kp), cellText_(r.system_package), cellText_(r.discipline),
    cellText_(r.title), cellText_(r.remarks), cellText_(r.inspection_at), cellText_(r.rfi_id), cellText_(r.rfi_no)];
  for (var i = 0; i < photos.length; i++) a.push([cellText_(photos[i].p.file_id), cellText_(photos[i].p.caption)]);
  return sha256Hex_(JSON.stringify(a));
}

/* ======================= what reportGet shows ======================= */

/** [client key, step, role] that signs a report in this status, or null. */
function currentStep_(status) {
  if (status === 'PENDING_SINOPEC') return SIGNER_STEPS[0];
  if (status === 'PENDING_PTT') return SIGNER_STEPS[1];
  return null;
}

/** Is this user a picked signer of the step (live REPORT_SIGNERS row)? */
function isPicked_(reportId, userId, step) {
  var rows = signerRows_(readTab_('REPORT_SIGNERS').values, reportId);
  return rows.some(function (e) { return String(e.s.step) === step && String(e.s.user_id) === String(userId); });
}

/** Signature rows of one report, oldest first (voided ones included): [{i, g}]. */
function signatureRows_(values, reportId) {
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var g = objFrom_('SIGNATURES', values[i]);
    if (g.sig_id && String(g.report_id) === String(reportId)) out.push({ i: i, g: g });
  }
  return out;
}

/** Live = not voided and not from an earlier revision than the report's. */
function isLiveSig_(g, rev) {
  return !isoStr_(g.voided_at) && (Number(g.rev) || 0) >= (Number(rev) || 0);
}

function publicSignature_(g, rev) {
  return { sig_id: String(g.sig_id), rev: Number(g.rev) || 0, party: String(g.party), signer_name: cellText_(g.signer_name),
    signer_position: cellText_(g.signer_position), company: cellText_(g.company), decision: String(g.decision),
    comment: cellText_(g.comment), signed_at: isoStr_(g.signed_at), voided: !isLiveSig_(g, rev) };
}

function qrUrl_(r) {
  var base = prop_('EXEC_URL');
  return base ? base + '?r=' + encodeURIComponent(unq_(r.report_no)) + '&q=' + encodeURIComponent(unq_(r.qr_token)) : '';
}

/** Buttons this user gets now. Every call is checked again on the server. */
function reportCan_(user, r) {
  var status = String(r.status), step = currentStep_(status), admin = user.role === 'ADMIN';
  var creator = user.role === 'VENDOR' && String(r.created_by) === String(user.user_id);
  var picks = admin || creator;
  return {
    submit: user.role === 'VENDOR' && status === 'DRAFT',
    sign: !!step && user.role === step[2] && isPicked_(r.report_id, user.user_id, step[1]),
    edit_signers_sinopec: picks && (status === 'DRAFT' || status === 'PENDING_SINOPEC'),
    edit_signers_ptt: picks && (status === 'DRAFT' || !!step),
    request_edit: creator && !!step,
    reopen: admin && (!!step || status === 'COMPLETED'),
    'void': admin && status !== 'VOID'
  };
}

/** The full reportGet object for a report row this user may see. */
function reportView_(user, r) {
  var out = publicReport_(r), px = cfgNum_('photo_max_px'), q = cfgNum_('photo_jpeg_q');
  var photos = livePhotos_(readTab_('PHOTOS').values, out.report_id);
  out.photos = publicPhotos_(photos);
  out.rfi = rfiRef_(out.rfi_id);
  out.signers = reportSigners_(out.report_id);
  out.limits = { max_photos: maxPhotos_(), photo_max_px: px > 0 ? px : 1280, photo_jpeg_q: q > 0 && q <= 1 ? q : 0.7 };
  out.content_hash = contentHash_(r, photos);
  out.signatures = signatureRows_(readTab_('SIGNATURES').values, out.report_id).map(function (e) { return publicSignature_(e.g, out.rev); });
  out.qr_url = qrUrl_(r);
  out.can = reportCan_(user, r);
  out.pdf = { status: pdfState_(r) };
  out.pdf_head = { project: cfg_('pdf_project'), contract_no: cfg_('pdf_contract_no') };
  out.can.pdf_retry = user.role === 'ADMIN' && out.pdf.status === 'FAILED';
  return out;
}

/** reportView_ from a fresh read. */
function reportViewById_(user, reportId) {
  return reportView_(user, findReport_(user, reportId).r);
}

/* ======================= status changes ======================= */

/** updated_at + one setValues of the row x was read from. Caller holds the lock. */
function saveStatus_(x) {
  x.r.updated_at = nextStamp_(updatedAt_(x.r.updated_at));
  writeRow_(x.sheet, x.i, rowFrom_('REPORTS', x.r));
}

/** EVENT_LOG row of a status change: from, to, rev plus extra. */
function logStatus_(actor, action, x, from, extra) {
  var d = { from: from, to: String(x.r.status), rev: Number(x.r.rev) || 0 };
  for (var k in extra) if (extra.hasOwnProperty(k)) d[k] = extra[k];
  logEvent_(actor, action, 'REPORT', x.r.report_id, d);
}

/**
 * voided_at on the not yet voided signatures that are from an earlier revision,
 * or (party given) from this party in this revision. Caller holds the lock.
 */
function voidSignatures_(reportId, rev, party) {
  var t = readTab_('SIGNATURES'), C = COL_('SIGNATURES'), now = nowIso_();
  signatureRows_(t.values, reportId).forEach(function (e) {
    var of = Number(e.g.rev) || 0;
    if (isoStr_(e.g.voided_at) || !(of < rev || (of === rev && String(e.g.party) === party))) return;
    t.sheet.getRange(e.i + 1, C.voided_at + 1).setValue(now);
  });
}

/**
 * Back to the vendor as the next revision: all live signatures voided, edit code
 * cancelled. submitted_at and the picked signers stay. Caller holds the lock and
 * has just read x. The one write of the report row IS the change (the new rev
 * makes every older signature void, see isLiveSig_); stamping voided_at comes
 * after it, and a failure there is repaired by the next sign or submit.
 */
function revise_(x, actor, action, extra) {
  var from = String(x.r.status);
  x.r.rev = (Number(x.r.rev) || 0) + 1;
  x.r.status = 'DRAFT';
  x.r.content_hash = ''; x.r.completed_at = ''; x.r.pdf_file_id = '';
  saveStatus_(x);
  try { voidSignatures_(x.r.report_id, x.r.rev); }
  catch (e) { console.error('revise_ void ' + x.r.report_id + ' ' + (e && e.name)); }
  cancelEditCode_(x.r.report_id);
  logStatus_(actor, action, x, from, extra);
}

/* ======================= submit + sign ======================= */

/** The checked Sign data fields (not report_id / sig_id / content_hash), else Invalid(field). */
function signInput_(d, isSubmit) {
  var f = {};
  f.signer_name = reqText_(d, 'signer_name', 100);
  f.signer_position = reqText_(d, 'signer_position', 100);
  f.decision = 'SUBMIT';
  if (!isSubmit) {
    if (SIGN_DECISIONS.indexOf(d.decision) === -1) throw err_('Invalid', 'decision');
    f.decision = d.decision;
  }
  f.comment = optText_(d, 'comment', 1000);
  if (!f.comment && (f.decision === 'ACCEPT_COMMENT' || f.decision === 'REJECT')) throw err_('Invalid', 'comment');
  if (d.reviewed !== true) throw err_('Invalid', 'reviewed');
  var s = d.png_b64;                                   /* "iVBOR" + [w-/] = bytes 89 50 4E 47 */
  if (typeof s !== 'string' || s.length > SIG_B64_MAX || s.length % 4 !== 0 || !/^iVBOR[w-z0-9+\/]/.test(s) ||
    !/^[A-Za-z0-9+\/]+={0,2}$/.test(s)) throw err_('Invalid', 'png_b64');
  f.png = s;
  var noLat = d.lat === null || d.lat === undefined, noLon = d.lon === null || d.lon === undefined;
  if (noLat && noLon) { f.lat = ''; f.lon = ''; return f; }
  if (typeof d.lat !== 'number' || !isFinite(d.lat) || Math.abs(d.lat) > 90) throw err_('Invalid', 'lat');
  if (typeof d.lon !== 'number' || !isFinite(d.lon) || Math.abs(d.lon) > 180) throw err_('Invalid', 'lon');
  f.lat = d.lat; f.lon = d.lon;
  return f;
}

/** The party that signs a report in this status ('' when nobody does). */
function signingParty_(status) {
  if (status === 'DRAFT') return 'VENDOR';
  var step = currentStep_(status);
  return step ? step[1] : '';
}

/**
 * Who may sign now. Order: visible, sig_id already stored, report state, picked
 * signer. The role itself is checked by api_. A stored sig_id is a retry:
 *   {done}   the sign was completed (or the report has moved on)
 *   {orphan} the row was saved but the status change failed: finish it
 *   Conflict the row was voided and the report still waits for that party
 */
function signWho_(user, d, isSubmit) {
  var x = findReport_(user, d.report_id), reportId = String(x.r.report_id);
  var t = readTab_('SIGNATURES'), i = findRow_(t.values, COL_('SIGNATURES').sig_id, d.sig_id);
  var g = i === -1 ? null : objFrom_('SIGNATURES', t.values[i]);
  if (g) {
    if (String(g.report_id) !== reportId || String(g.user_id) !== String(user.user_id)) throw err_('Conflict', 'sig_id');
    var unfinished = (Number(g.rev) || 0) === (Number(x.r.rev) || 0) &&
      String(g.party) === signingParty_(String(x.r.status)) && (String(g.party) === 'VENDOR') === isSubmit;
    if (!unfinished) return { x: x, done: true };
    if (isoStr_(g.voided_at)) throw err_('Conflict', 'sig_id');
  }
  if (isSubmit) {
    if (x.r.status !== 'DRAFT') throw err_('Conflict', 'status');
  } else {
    var step = currentStep_(String(x.r.status));
    if (!step || step[2] !== user.role) throw err_('Conflict', 'status');
    if (!isPicked_(reportId, user.user_id, step[1])) throw err_('Forbidden', 'not a picked signer');
  }
  return { x: x, done: false, orphan: g };
}

/** Is the report ready, and is it still what the signer saw? Returns the hash. */
function signContent_(user, x, d, isSubmit) {
  var reportId = String(x.r.report_id), photos = livePhotos_(readTab_('PHOTOS').values, reportId);
  if (isSubmit) {
    if (!photos.length) throw err_('Invalid', 'photos');
    if (!rfiRef_(unq_(x.r.rfi_id))) throw err_('Invalid', 'rfi');
    var signers = reportSigners_(reportId);
    SIGNER_STEPS.forEach(function (step) {
      if (!signers[step[0]].some(function (s) { return s.active; })) throw err_('Invalid', step[0]);
    });
  }
  var hash = contentHash_(x.r, photos);
  if (!isSubmit && cellText_(x.r.content_hash) !== hash) {          /* someone edited the sheet */
    logEvent_(user.user_id, 'hash_mismatch', 'REPORT', reportId, { rev: Number(x.r.rev) || 0 });
    throw err_('Invalid', 'hash_mismatch');
  }
  if (d.content_hash !== hash) throw err_('Conflict', 'content_hash');
  return hash;
}

/** Append the signature row of the step the report is in. Caller holds the lock and has just checked x. */
function addSignature_(user, x, d, f, hash, fileId, party) {
  var row = { sig_id: d.sig_id, report_id: x.r.report_id, rev: Number(x.r.rev) || 0, party: party,
    user_id: user.user_id, signer_name: f.signer_name, signer_position: f.signer_position,
    company: unq_(companyName_(user.company_id)), decision: f.decision, comment: f.comment, sig_file_id: fileId,
    signed_at: nowIso_(), lat: f.lat, lon: f.lon, content_hash_at_sign: hash };
  appendRows_('SIGNATURES', [rowFrom_('SIGNATURES', row)]);
  return row;
}

/**
 * Move the report on according to a stored signature row g (just appended, or
 * left over from a failed attempt). Caller holds the lock and has just checked x.
 */
function advance_(user, x, g) {
  var from = String(x.r.status), at = isoStr_(g.signed_at), decision = String(g.decision);
  var extra = { sig_id: String(g.sig_id), decision: decision };
  if (decision === 'REJECT') {
    revise_(x, user.user_id, 'report_reject', extra);
    noticeRejected_(user.user_id, x.r, g, from);
    return;
  }
  if (from === 'DRAFT') {
    x.r.status = 'PENDING_SINOPEC'; x.r.submitted_at = at; x.r.content_hash = cellText_(g.content_hash_at_sign);
  } else if (from === 'PENDING_SINOPEC') {
    x.r.status = 'PENDING_PTT';
  } else {
    x.r.status = 'COMPLETED'; x.r.completed_at = at;
  }
  saveStatus_(x);
  cancelEditCode_(x.r.report_id);
  logStatus_(user.user_id, from === 'DRAFT' ? 'report_submit' : 'report_sign', x, from, extra);
  if (x.r.status === 'COMPLETED') queuePdf_(String(x.r.report_id));    /* "completed" goes out with the PDF */
  else noticeWaiting_(user.user_id, x.r, from);
}

/** The new signature PNG in signatures/ under the report folder. Outside the lock. */
function signatureFile_(r, f, sigId) {
  var reportId = String(r.report_id), folderId = unq_(r.folder_id);
  if (!folderId) {
    ensureFolder_(reportId);
    folderId = reportFolderId_(reportId);
    if (!folderId) throw err_('ServerError', 'no report folder');
  }
  var name = signingParty_(String(r.status)) + '_R' + (Number(r.rev) || 0) + '_' + sigId.slice(0, 8) + '.png';
  var dir = photoSubFolder_(DriveApp.getFolderById(folderId), 'signatures');
  return dir.createFile(Utilities.newBlob(Utilities.base64Decode(f.png), 'image/png', name));
}

/**
 * check → PNG outside the lock → lock, check everything again, save. A refused
 * or repeated second check trashes the new file. A retry of a half-finished sign
 * makes no file and no row. Returns the reportGet object.
 */
function sign_(user, data, isSubmit) {
  var d = data || {}, id = d.sig_id;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw err_('BadRequest', 'sig_id');
  var first = signWho_(user, d, isSubmit), reportId = String(first.x.r.report_id);
  if (first.done) return reportView_(user, first.x.r);

  var f = null, files = [], stored = false;
  if (!first.orphan) {
    f = signInput_(d, isSubmit);
    signContent_(user, first.x, d, isSubmit);
  }
  try {
    if (f) files.push(signatureFile_(first.x.r, f, id));
    withLock_(function () {
      var now = signWho_(user, d, isSubmit);
      if (now.done) return;
      var x = now.x, hash = signContent_(user, x, d, isSubmit), g = now.orphan;
      if (g) {
        if (cellText_(g.content_hash_at_sign) !== hash) throw err_('Conflict', 'content_hash');
      } else {
        var party = signingParty_(String(x.r.status)), fileId = files[0].getId();
        voidSignatures_(x.r.report_id, Number(x.r.rev) || 0, party);   /* a left-over row of this step */
        stored = true;                                   /* from here on the file may belong to a row */
        g = addSignature_(user, x, d, f, hash, fileId, party);
      }
      advance_(user, x, g);
    });
  } catch (e) {
    if (!stored) trashFiles_(files);
    throw e;
  }
  if (!stored) trashFiles_(files);
  sendTelegramLater_();
  return reportViewById_(user, reportId);
}

/** reportSubmit(token, Sign data) → report. DRAFT → PENDING_SINOPEC with the vendor's signature. */
function reportSubmit(token, data) {
  return api_(token, ['VENDOR'], function (ctx) {
    return sign_(ctx.user, data, true);
  });
}

/** signSubmit(token, Sign data + decision) → report. Picked signer of the current step only. */
function signSubmit(token, data) {
  return api_(token, ['CONTRACTOR', 'OWNER'], function (ctx) {
    return sign_(ctx.user, data, false);
  });
}

/** signatureImages(token, {report_id}) → {sig_id: b64} of live signatures; unreadable ones left out. */
function signatureImages(token, data) {
  return api_(token, null, function (ctx) {
    var r = findReport_(ctx.user, (data || {}).report_id).r, out = {};
    signatureRows_(readTab_('SIGNATURES').values, r.report_id).forEach(function (e) {
      if (!isLiveSig_(e.g, r.rev)) return;
      try { out[String(e.g.sig_id)] = fileB64_(e.g.sig_file_id); }
      catch (e2) { console.error('signatureImages ' + e.g.sig_id + ' ' + (e2 && e2.name)); }
    });
    return out;
  });
}

/* ======================= ADMIN ======================= */

/** reportReopen(token, {report_id, reason}) → report. PENDING_* or COMPLETED → next revision. */
function reportReopen(token, data) {
  return api_(token, ['ADMIN'], function (ctx) {
    var d = data || {};
    var reportId = withLock_(function () {
      var x = findReport_(ctx.user, d.report_id), status = String(x.r.status);
      if (!currentStep_(status) && status !== 'COMPLETED') throw err_('Conflict', 'status');
      var reason = reqText_(d, 'reason', 500), was = cancelAudience_(x.r);
      revise_(x, ctx.user.user_id, 'report_reopen', { reason: reason });
      noticeAdmin_('reopened', ctx.user.user_id, x.r, was, reason);
      return String(x.r.report_id);
    });
    return reportViewById_(ctx.user, reportId);
  });
}

/** reportVoid(token, {report_id, reason}) → report. Signatures are kept. */
function reportVoid(token, data) {
  return api_(token, ['ADMIN'], function (ctx) {
    var d = data || {};
    var reportId = withLock_(function () {
      var x = findReport_(ctx.user, d.report_id), from = String(x.r.status);
      if (from === 'VOID') throw err_('Conflict', 'status');
      var reason = reqText_(d, 'reason', 500), was = cancelAudience_(x.r);
      x.r.status = 'VOID';
      saveStatus_(x);
      cancelEditCode_(x.r.report_id);
      logStatus_(ctx.user.user_id, 'report_void', x, from, { reason: reason });
      noticeAdmin_('voided', ctx.user.user_id, x.r, was, reason);
      return String(x.r.report_id);
    });
    return reportViewById_(ctx.user, reportId);
  });
}

/* ======================= QR ======================= */

/** reportByQr(token, {q}) → {report_id}. The QR only locates: the usual visibility applies. */
function reportByQr(token, data) {
  return api_(token, null, function (ctx) {
    var q = (data || {}).q, t = readTab_('REPORTS');
    var i = typeof q === 'string' ? findRow_(t.values, COL_('REPORTS').qr_token, q) : -1;
    var r = i === -1 ? null : objFrom_('REPORTS', t.values[i]);
    if (!r || isDeleted_(r) || !canSee_(ctx.user, r)) throw err_('NotFound', 'report');
    return { report_id: String(r.report_id) };
  });
}
