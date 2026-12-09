// ═══════════════════════════════════════════════════════
// FILE    : Setup.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 08
// DATE    : 09/12/2026 11:00
// AUTHOR  : tp
// SUMMARY : runSetup() — idempotent bootstrap (gas-spec v0.2 §3). Run from
//           the Apps Script editor only (grants scopes). Safe to re-run: never
//           rewrites a live header, never overwrites a CONFIG key or a
//           seeded reference table, never duplicates a trigger.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:25 | Initial creation: DB tabs, Drive tree, CONFIG,
//        |                  | trigger registry (empty on Day 1), manual-props report
// Rev 02 | 06/12/2026 08:15 | Owner-from-editor only; broken ID property throws; runs under
//        |                  | the script lock; text format on existing tabs
// Rev 03 | 06/12/2026 08:17 | Lock wait 30 s -> 10 s (gas-spec rule)
// Rev 04 | 06/12/2026 12:00 | T6: seed COMPANIES (Sinopec/PTT/WTL) when it has no data rows
// Rev 05 | 07/12/2026 09:30 | T12: seed MASTER_LOC / MASTER_PKG when empty (Masters.gs)
// Rev 06 | 09/12/2026 09:00 | T30: A4_TEMPLATE_ID from _system/PhotoRpt-A4; 5-minute sweep trigger
// Rev 07 | 09/12/2026 10:00 | T31: the sweep also finishes waiting PDFs
// Rev 08 | 09/12/2026 11:00 | Contract REV 03: dead PDF runs first, 3 min flush, PDF only before 90 s
// ═══════════════════════════════════════════════════════

/* Drive tree (spec §5.1): [propertyKey, folderName, parentPropertyKey|null] */
var DRIVE_TREE = [
  ['ROOT_FOLDER_ID', 'PhotoRpt', null],
  ['SYSTEM_FOLDER_ID', '_system', 'ROOT_FOLDER_ID'],
  ['BACKUP_FOLDER_ID', 'backups', 'SYSTEM_FOLDER_ID'],
  ['RFI_FOLDER_ID', '_rfi', 'ROOT_FOLDER_ID'],
  ['REPORTS_FOLDER_ID', 'reports', 'ROOT_FOLDER_ID']
];

/*
 * Time-driven triggers: [handlerName, everyMinutes | 'daily@H'].
 * A trigger is added here only on the day its handler exists
 * (dailyBackup_ post-pilot).
 */
var TRIGGERS = [['sweep', 5]];

var A4_TEMPLATE_NAME = 'PhotoRpt-A4';

var SWEEP_FLUSH_MS = 180000;     /* the sweep stops sending after this */
var SWEEP_PDF_BY_MS = 90000;     /* and starts a PDF only before this */

/* Public name so it shows in the editor's Run menu, hence the caller check. */
function runSetup() {
  if (!isEditorCall_()) {
    console.warn('runSetup refused: not run by the script owner from the editor');
    return;
  }
  withLock_(setup_, 10000);
}

/* An anonymous web-app call has an empty active user. */
function isEditorCall_() {
  var active = Session.getActiveUser().getEmail();
  return !!active && active === Session.getEffectiveUser().getEmail();
}

function setup_() {
  var log = [];
  var p = PropertiesService.getScriptProperties();

  /* 1. Drive tree */
  for (var i = 0; i < DRIVE_TREE.length; i++) {
    var key = DRIVE_TREE[i][0], name = DRIVE_TREE[i][1], parentKey = DRIVE_TREE[i][2];
    var id = p.getProperty(key);
    if (id) {
      /* Never recreate or overwrite a set property: tp decides what happened. */
      try { DriveApp.getFolderById(id).getName(); }
      catch (e) { throw err_('SetupRequired', key + ' is set but the folder cannot be opened (' + e.message + ')'); }
      log.push('folder ok      ' + name);
      continue;
    }
    var parent = parentKey ? DriveApp.getFolderById(p.getProperty(parentKey)) : DriveApp.getRootFolder();
    var f = parent.createFolder(name);
    p.setProperty(key, f.getId());
    log.push('folder created ' + name);
  }

  /* 2. Spreadsheet + tabs */
  var dbId = p.getProperty('DB_ID'), ss = null;
  if (dbId) {
    try { ss = SpreadsheetApp.openById(dbId); }
    catch (e2) { throw err_('SetupRequired', 'DB_ID is set but the spreadsheet cannot be opened (' + e2.message + ')'); }
  }
  if (!ss) {
    ss = SpreadsheetApp.create('PhotoRpt-DB');
    DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(p.getProperty('SYSTEM_FOLDER_ID')));
    p.setProperty('DB_ID', ss.getId());
    log.push('spreadsheet created PhotoRpt-DB');
  } else {
    log.push('spreadsheet ok PhotoRpt-DB');
  }
  ss.setSpreadsheetTimeZone('Asia/Bangkok');
  var mismatches = [];
  for (var tab in HEADERS) {
    if (!HEADERS.hasOwnProperty(tab)) continue;
    var r = getOrCreateSheet_(ss, tab);
    if (r.created) log.push('tab created    ' + tab);
    else if (!r.headerOk) mismatches.push(tab);
    else applyTextFormat_(r.sheet, tab);
  }
  var def = ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);

  /* 3. CONFIG defaults by key */
  var cs = ss.getSheetByName('CONFIG'), cv = cs.getDataRange().getValues(), C = COL_('CONFIG');
  var have = {}, add = [];
  for (var r2 = 1; r2 < cv.length; r2++) have[String(cv[r2][C.key])] = true;
  for (var d = 0; d < CONFIG_DEFAULTS.length; d++) {
    if (!have[CONFIG_DEFAULTS[d][0]]) add.push(rowFrom_('CONFIG', { key: CONFIG_DEFAULTS[d][0], value: CONFIG_DEFAULTS[d][1], note: CONFIG_DEFAULTS[d][2] }));
  }
  if (add.length) { cs.getRange(cs.getLastRow() + 1, 1, add.length, add[0].length).setValues(add); log.push('CONFIG seeded ' + add.length + ' key(s)'); }

  /* 3b. COMPANIES seed (only while the tab has no data rows) */
  var cos = ss.getSheetByName('COMPANIES');
  if (cos.getLastRow() <= 1) {
    var seed = [['Sinopec', 'SINOPEC', 'CONTRACTOR'], ['PTT', 'PTT', 'OWNER'], ['WTL', 'WTL', 'OWNER']], srows = [], nowS = nowIso_();
    for (var q = 0; q < seed.length; q++) {
      srows.push(rowFrom_('COMPANIES', { company_id: uuid_(), company_name: seed[q][0], short_code: seed[q][1],
        party: seed[q][2], status: 'ACTIVE', created_by: 'setup', created_at: nowS }));
    }
    cos.getRange(2, 1, srows.length, srows[0].length).setValues(srows);
    log.push('COMPANIES seeded ' + srows.length);
  }

  /* 3c. Masters seed (each only while its tab has no data rows) */
  seedMasters_(ss, log);

  /* 3d. PDF page template: stored once, never changed */
  setTemplateId_(p, log);

  /* 4. Triggers (by handler name, never duplicated) */
  var existing = {}, trg = ScriptApp.getProjectTriggers();
  for (var t = 0; t < trg.length; t++) existing[trg[t].getHandlerFunction()] = true;
  for (var k = 0; k < TRIGGERS.length; k++) {
    var h = TRIGGERS[k][0], every = TRIGGERS[k][1];
    if (existing[h]) continue;
    var b = ScriptApp.newTrigger(h).timeBased();
    if (typeof every === 'number') b.everyMinutes(every).create();
    else b.everyDays(1).atHour(Number(String(every).split('@')[1])).create();
    log.push('trigger created ' + h);
  }

  /* 5. EXEC_URL sanity (never printed — compare only) */
  var svc = '';
  try { svc = ScriptApp.getService().getUrl() || ''; } catch (e3) { svc = ''; }
  var execProp = p.getProperty('EXEC_URL') || '';
  if (execProp && svc && svc.indexOf('/exec') !== -1 && svc !== execProp) log.push('WARN EXEC_URL property differs from ScriptApp service URL — check the pinned deployment');

  /* 6. Manual properties still empty */
  var missing = [];
  for (var m = 0; m < MANUAL_PROPS.length; m++) if (!p.getProperty(MANUAL_PROPS[m])) missing.push(MANUAL_PROPS[m]);

  if (mismatches.length) log.push('HEADER MISMATCH (not rewritten, fix by hand): ' + mismatches.join(', '));
  log.push(missing.length ? 'MANUAL Script Properties still empty: ' + missing.join(', ') : 'All manual Script Properties set');
  console.log('runSetup\n  ' + log.join('\n  '));
}

/** A4_TEMPLATE_ID = the one Google Slides file PhotoRpt-A4 in _system/. Never fails the setup. */
function setTemplateId_(p, log) {
  if (p.getProperty('A4_TEMPLATE_ID')) return;
  var found = [];
  try {
    var it = DriveApp.getFolderById(p.getProperty('SYSTEM_FOLDER_ID')).getFilesByName(A4_TEMPLATE_NAME);
    while (it.hasNext()) {
      var f = it.next();
      if (!f.isTrashed() && f.getMimeType() === 'application/vnd.google-apps.presentation') found.push(f.getId());
    }
  } catch (e) {
    log.push('WARN A4_TEMPLATE_ID not set: could not search _system (' + (e && e.name) + ')');
    return;
  }
  if (found.length === 1) { p.setProperty('A4_TEMPLATE_ID', found[0]); log.push('A4_TEMPLATE_ID set'); }
  else log.push('WARN A4_TEMPLATE_ID not set: ' + found.length + ' Slides files named ' + A4_TEMPLATE_NAME + ' in _system');
}

/** True when e comes from one of the project's own sweep triggers. */
function isSweepTrigger_(e) {
  var uid = e && e.triggerUid;
  return !!uid && ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'sweep' && String(t.getUniqueId()) === String(uid);
  });
}

/**
 * The 5-minute trigger. A trigger handler needs a public name, so it does
 * nothing unless a trigger of this project (or the editor) is calling.
 */
function sweep(e) {
  if (!isSweepTrigger_(e) && !isEditorCall_()) return;
  var start = Date.now();
  try { expireRuns_(); }
  catch (err0) { console.error('sweep jobs ' + (err0 && err0.stack ? err0.stack : err0)); }
  try { flushNotices_(null, SWEEP_FLUSH_MS); }
  catch (err) { console.error('sweep notices ' + (err && err.stack ? err.stack : err)); }
  /* a PDF needs up to 2 of the 6 minutes: start one only when the run is still young */
  try { sweepPdf_(Date.now() - start < SWEEP_PDF_BY_MS); }
  catch (err2) { console.error('sweep pdf ' + (err2 && err2.stack ? err2.stack : err2)); }
}
