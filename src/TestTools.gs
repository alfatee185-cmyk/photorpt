// ═══════════════════════════════════════════════════════
// FILE    : TestTools.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 06
// DATE    : 12/12/2026 23:30
// AUTHOR  : tp
// SUMMARY : TEMPORARY — delete this file before the pilot. Lets the one LINE
//           account of the tester play every role (docs/contracts/day5-interface
//           REV 04, "Test switch"). Run from the Apps Script editor only:
//           testVendor, testSinopec, testPtt, testAdmin, testEnd. Nothing else
//           in src/ uses this file. It writes the tester's own USERS row, the
//           two test users, signer rows on the tester's own reports, and (testEnd)
//           the watcher rows of the test users. The log prints names only.
//           testPdfLook draws a throw-away PDF to judge the layout.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 09/12/2026 14:00 | T36: initial creation
// Rev 02 | 09/12/2026 15:00 | Contract REV 05: testEnd also removes the test users' watcher rows
// Rev 03 | 09/12/2026 15:30 | testAdmin / testEnd set party OWNER again, as tp's ADMIN row had it
// Rev 04 | 12/12/2026 18:00 | T52: testHashWhy (read-only diagnostic of hash_mismatch)
// Rev 05 | 12/12/2026 21:00 | T61 (day7 E): testPdfLook
// Rev 06 | 12/12/2026 23:30 | T64: testPdfLook logs whether Thai word breaks are available
// ═══════════════════════════════════════════════════════

/* role → company name. */
var TEST_ROLES = { VENDOR: 'TestVendor', CONTRACTOR: 'Sinopec', OWNER: 'PTT', ADMIN: 'PTT' };
var TEST_ADMIN_PARTY = 'OWNER';     /* the party of the tester's own ADMIN row */

/* [user_id, full_name, role, step] */
var TEST_USERS = [
  ['test-sinopec', 'TEST Sinopec signer', 'CONTRACTOR', 'SINOPEC'],
  ['test-ptt', 'TEST PTT signer', 'OWNER', 'PTT']
];

function testVendor() { testSwitch_('testVendor', 'VENDOR'); }
function testSinopec() { testSwitch_('testSinopec', 'CONTRACTOR'); }
function testPtt() { testSwitch_('testPtt', 'OWNER'); }
function testAdmin() { testSwitch_('testAdmin', 'ADMIN'); }

/** Tester back to ADMIN, the test users switched off, their and the tester's picks removed. */
function testEnd() { testSwitch_('testEnd', 'ADMIN', true); }

/** The one live USERS row with a LINE id whose email is in ADMIN_EMAILS: {sheet, i, u}. */
function tester_(users) {
  var emails = adminEmails_(), found = [];
  for (var i = 1; i < users.values.length; i++) {
    var u = objFrom_('USERS', users.values[i]);
    if (u.user_id && !isDeleted_(u) && u.line_user_id && emails.indexOf(unq_(u.email).toLowerCase()) !== -1) {
      found.push({ sheet: users.sheet, i: i, u: u });
    }
  }
  if (found.length !== 1) {
    throw err_('SetupRequired', found.length + ' users with a LINE account and an ADMIN_EMAILS address (need 1)');
  }
  return found[0];
}

/** company_id of the one ACTIVE company of that name (and of the role's party, ADMIN: any). */
function testCompany_(role) {
  var name = TEST_ROLES[role], t = readTab_('COMPANIES'), found = [];
  for (var i = 1; i < t.values.length; i++) {
    var c = objFrom_('COMPANIES', t.values[i]);
    if (c.company_id && !isDeleted_(c) && c.status === 'ACTIVE' && unq_(c.company_name) === name &&
      (role === 'ADMIN' || c.party === role)) found.push(String(c.company_id));
  }
  if (found.length !== 1) throw err_('SetupRequired', found.length + ' ACTIVE companies named ' + name + ' (need 1)');
  return found[0];
}

function saveTestUser_(sheet, i, u) {
  writeRow_(sheet, i, rowFrom_('USERS', u));
  CacheService.getScriptCache().remove('U_' + u.user_id);
}

/** Make the two test users exist and be ACTIVE. companies = [company_id] in TEST_USERS order. */
function ensureTestUsers_(tester, companies) {
  var t = readTab_('USERS'), now = nowIso_(), add = [];
  TEST_USERS.forEach(function (d, k) {
    var i = findRow_(t.values, COL_('USERS').user_id, d[0]);
    var u = i === -1 ? { user_id: d[0], created_at: now, registered_at: now } : objFrom_('USERS', t.values[i]);
    u.line_user_id = ''; u.display_name = d[1]; u.full_name = d[1]; u.position = 'Test signer';
    u.role = d[2]; u.party = d[2]; u.company_id = companies[k]; u.email = unq_(tester.email);
    u.status = 'ACTIVE'; u.line_friend = 'FALSE'; u.approved_at = now; u.approved_by = tester.user_id; u.deleted = '';
    if (i === -1) add.push(rowFrom_('USERS', u));
    else saveTestUser_(t.sheet, i, u);
  });
  appendRows_('USERS', add);
}

/** Live reports the tester created. */
function testerReports_(testerId) {
  var t = readTab_('REPORTS'), out = [];
  for (var i = 1; i < t.values.length; i++) {
    var r = objFrom_('REPORTS', t.values[i]);
    if (r.report_id && !isDeleted_(r) && String(r.created_by) === String(testerId)) out.push(r);
  }
  return out;
}

/** Pick the tester for the step on each own report now waiting for it. Returns how many were added. */
function pickTester_(testerId, step) {
  var signers = readTab_('REPORT_SIGNERS').values, now = nowIso_(), add = [];
  testerReports_(testerId).forEach(function (r) {
    var waiting = currentStep_(String(r.status));
    if (!waiting || waiting[1] !== step) return;
    var has = signerRows_(signers, r.report_id).some(function (e) {
      return String(e.s.step) === step && String(e.s.user_id) === String(testerId);
    });
    if (!has) {
      add.push(rowFrom_('REPORT_SIGNERS', { rs_id: uuid_(), report_id: r.report_id, step: step,
        user_id: testerId, added_by: testerId, added_at: now, deleted: '' }));
    }
  });
  appendRows_('REPORT_SIGNERS', add);
  return add.length;
}

/** Switch the test users off and tombstone their and the tester's picks on the tester's reports. */
function endTest_(testerId) {
  var t = readTab_('USERS'), ids = [String(testerId)];
  TEST_USERS.forEach(function (d) {
    ids.push(d[0]);
    var i = findRow_(t.values, COL_('USERS').user_id, d[0]);
    if (i === -1) return;
    var u = objFrom_('USERS', t.values[i]);
    u.status = 'DISABLED'; u.deleted = 'TRUE';
    saveTestUser_(t.sheet, i, u);
  });
  var signers = readTab_('REPORT_SIGNERS'), col = COL_('REPORT_SIGNERS').deleted, n = 0;
  testerReports_(testerId).forEach(function (r) {
    signerRows_(signers.values, r.report_id).forEach(function (e) {
      if (ids.indexOf(String(e.s.user_id)) === -1) return;
      signers.sheet.getRange(e.i + 1, col + 1).setValue('TRUE');
      n++;
    });
  });
  endTestWatchers_();
  return n;
}

function endTestWatchers_() {
  var t = readTab_('WATCHERS'), col = COL_('WATCHERS').deleted;
  var ids = TEST_USERS.map(function (d) { return d[0]; });
  for (var i = 1; i < t.values.length; i++) {
    var w = objFrom_('WATCHERS', t.values[i]);
    if (w.watch_id && !isDeleted_(w) && ids.indexOf(String(w.user_id)) !== -1) {
      t.sheet.getRange(i + 1, col + 1).setValue('TRUE');
    }
  }
}

/** Everything is looked up first, so a missing tester or company changes nothing. */
function testSwitch_(name, role, end) {
  if (!isEditorCall_()) {
    console.warn(name + ' refused: not run by the script owner from the editor');
    return;
  }
  withLock_(function () {
    var x = tester_(readTab_('USERS')), testerId = String(x.u.user_id);
    var companyId = testCompany_(role), companies = [];
    if (!end) companies = TEST_USERS.map(function (d) { return testCompany_(d[2]); });
    readTab_('REPORTS'); readTab_('REPORT_SIGNERS'); readTab_('WATCHERS');   /* the tabs must be there */

    if (!end) ensureTestUsers_(x.u, companies);
    var y = tester_(readTab_('USERS'));
    y.u.role = role; y.u.company_id = companyId;
    y.u.party = role === 'ADMIN' ? TEST_ADMIN_PARTY : role;
    saveTestUser_(y.sheet, y.i, y.u);

    var note = '';
    if (end) {
      note = '; test users off, ' + endTest_(testerId) + ' signer pick(s) removed';
    } else if (role === 'CONTRACTOR' || role === 'OWNER') {
      var step = role === 'CONTRACTOR' ? 'SINOPEC' : 'PTT';
      note = '; picked as ' + step + ' signer on ' + pickTester_(testerId, step) + ' waiting report(s)';
    }
    logEvent_(testerId, 'test_switch', 'USER', testerId, { run: name, role: role });
    console.log(name + ': ' + unq_(y.u.full_name || y.u.display_name) + ' is now ' + role + ' (' + TEST_ROLES[role] + ')' + note);
  });
}

/* ======================= T52: why does the hash not match? ======================= */

var HASH_FIELDS = ['report_id', 'report_no', 'rev', 'company_id', 'vendor_name', 'station_kp', 'system_package',
  'discipline', 'title', 'remarks', 'inspection_at', 'rfi_id', 'rfi_no'];
var HASH_ID_FIELDS = ['report_id', 'company_id', 'rfi_id'];      /* length only, never the value */

function hashKind_(v) {
  return v instanceof Date ? 'Date' : (v === null ? 'null' : typeof v);
}

/**
 * Read-only. For every live report in PENDING_* with a stored content_hash: stored
 * vs computed hash (12 chars), every hashed field's type / length / text, every
 * live photo's seq / caption type / lengths, the cell number formats and the
 * spreadsheet time zone, and whether the stored hash is found when inspection_at
 * is shifted by a second or by whole hours. Editor only. Prints no user data.
 */
function testHashWhy() {
  if (!isEditorCall_()) {
    console.warn('testHashWhy refused: not run by the script owner from the editor');
    return;
  }
  var t = readTab_('REPORTS'), C = COL_('REPORTS'), photoVals = readTab_('PHOTOS').values;
  var ss = db_();
  Logger.log('spreadsheet time zone: ' + ss.getSpreadsheetTimeZone() + ' | script time zone: ' + Session.getScriptTimeZone());
  for (var i = 1; i < t.values.length; i++) {
    var r = objFrom_('REPORTS', t.values[i]);
    if (!r.report_id || isDeleted_(r) || String(r.status).indexOf('PENDING_') !== 0 || !cellText_(r.content_hash)) continue;
    var photos = livePhotos_(photoVals, r.report_id), stored = cellText_(r.content_hash);
    var now = contentHash_(r, photos);
    Logger.log('== ' + cellText_(r.report_no) + ' | status ' + r.status + ' | stored ' + stored.slice(0, 12) +
      ' | computed ' + now.slice(0, 12) + ' | ' + (stored === now ? 'MATCH' : 'MISMATCH'));
    HASH_FIELDS.forEach(function (f) {
      var v = r[f], txt = cellText_(v), cell = t.sheet.getRange(i + 1, C[f] + 1);
      var shown = HASH_ID_FIELDS.indexOf(f) !== -1 ? '(id)' : JSON.stringify(txt);
      Logger.log('  ' + f + ': ' + hashKind_(v) + ' len ' + txt.length + ' text ' + shown + ' | numberFormat "' +
        cell.getNumberFormat() + '" | display ' + (HASH_ID_FIELDS.indexOf(f) !== -1 ? '(id)' : JSON.stringify(cell.getDisplayValue())));
    });
    var ins = r.inspection_at;
    if (ins instanceof Date) Logger.log('  inspection_at ms ' + ins.getTime() + ' (fraction ' + (ins.getTime() % 1000) + ')');
    photos.forEach(function (e) {
      var p = e.p;
      Logger.log('  photo seq ' + p.seq + ': caption ' + hashKind_(p.caption) + ' len ' + cellText_(p.caption).length +
        ' | file_id ' + hashKind_(p.file_id) + ' len ' + cellText_(p.file_id).length);
    });
    if (stored !== now && ins instanceof Date) {
      var found = [], deltas = [-2000, -1000, 1000, 2000], h;
      for (h = -14; h <= 14; h++) if (h) deltas.push(h * 3600000);
      deltas.forEach(function (dm) {
        var r2 = {}, k;
        for (k in r) if (r.hasOwnProperty(k)) r2[k] = r[k];
        r2.inspection_at = new Date(ins.getTime() + dm);
        if (contentHash_(r2, photos) === stored) found.push(dm / 1000 + ' s');
      });
      Logger.log('  stored hash found when inspection_at is shifted by: ' + (found.length ? found.join(', ') : 'none'));
    }
  }
  Logger.log('testHashWhy done');
}

/* ======================= T61: how does the PDF look now? ======================= */

/**
 * Draws the newest COMPLETED report with the current code and saves it as
 * LOOK_<report no>_<HHmm>.pdf in the report's folder. No sheet is written: the
 * archived PDF, JOBS and notices stay as they are. Editor only.
 */
function testPdfLook() {
  if (!isEditorCall_()) {
    console.warn('testPdfLook refused: not run by the script owner from the editor');
    return;
  }
  var t = readTab_('REPORTS'), r = null;
  for (var i = 1; i < t.values.length; i++) {
    var x = objFrom_('REPORTS', t.values[i]);
    if (!x.report_id || isDeleted_(x) || String(x.status) !== 'COMPLETED' || !unq_(x.folder_id)) continue;
    if (!r || timeOf_(x.completed_at) >= timeOf_(r.completed_at)) r = x;
  }
  if (!r) {
    console.log('testPdfLook: no COMPLETED report with a folder');
    return;
  }
  var photos = livePhotos_(readTab_('PHOTOS').values, String(r.report_id));
  var blob = renderPdf_(r, photos, 'look_' + uuid_());
  var name = 'LOOK_' + unq_(r.report_no) + '_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'HHmm') + '.pdf';
  blob.setName(name);
  DriveApp.getFolderById(unq_(r.folder_id)).createFile(blob);
  console.log('testPdfLook: saved ' + name);
  console.log('word breaks: ' + (thaiSegmenter_() ? 'Segmenter' : 'none'));
}
