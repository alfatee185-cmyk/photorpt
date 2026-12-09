// ═══════════════════════════════════════════════════════
// FILE    : SheetConfig.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 09
// DATE    : 09/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : Registry of every DB tab and its header row (spec v0.7 §5.3).
//           Column indices are derived lazily by COL_(sheet) — never
//           hardcode an index anywhere else. Append new columns at the
//           END of a header list only (live sheets are never rewritten).
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:20 | Initial creation: 21 tabs
// Rev 02 | 06/12/2026 08:15 | TEXT_COLS map + applyTextFormat_ (ids kept as text)
// Rev 03 | 06/12/2026 12:00 | T6 / contract REV 04: USERS schema (party, registered_at, approved_at,
//        |                  | deleted; auth_provider + google_sub dropped), INVITES removed, status NEW
// Rev 04 | 07/12/2026 09:00 | T11: REPORT_SIGNERS, WATCHERS, REPORT_NOS tabs; more TEXT_COLS
// Rev 05 | 07/12/2026 10:15 | REPORTS.updated_at is text (contract REV 03)
// Rev 06 | 07/12/2026 11:00 | COMPANIES company_name + short_code are text ("007" stays "007")
// Rev 07 | 07/12/2026 17:00 | T18: PHOTOS text/time columns and RFI rfi_title, confirmed_by are text
// Rev 08 | 08/12/2026 09:00 | T24: REPORTS.content_hash and the SIGNATURES text / time columns are text
// Rev 09 | 09/12/2026 09:00 | T30: NOTIFY_LOG, JOBS and WATCHERS text / time columns are text
// ═══════════════════════════════════════════════════════

/* Top level holds only literals (file load order is unspecified). */
var HEADERS = {
  REPORTS: ['report_id', 'report_no', 'rev', 'status', 'company_id', 'vendor_name', 'station_kp', 'loc_type',
    'lat', 'lon', 'system_package', 'discipline', 'subgroup', 'activity', 'title', 'remarks',
    'inspection_at', 'rfi_id', 'rfi_no', 'folder_id', 'pdf_file_id', 'qr_token', 'photo_count',
    'created_by', 'created_at', 'submitted_at', 'completed_at', 'updated_at', 'content_hash', 'deleted'],
  PHOTOS: ['photo_id', 'report_id', 'seq', 'file_id', 'thumb_file_id', 'caption', 'lat', 'lon', 'accuracy_m',
    'captured_at_device', 'received_at_server', 'clock_skew_s', 'device_ua', 'bytes',
    'source', 'flag_reason', 'deleted'],
  SIGNATURES: ['sig_id', 'report_id', 'rev', 'party', 'user_id', 'signer_name', 'signer_position', 'company',
    'decision', 'comment', 'sig_file_id', 'signed_at', 'lat', 'lon', 'content_hash_at_sign', 'voided_at'],
  RFI: ['rfi_id', 'rfi_no', 'rfi_title', 'image_file_id', 'ocr_raw', 'ocr_engine', 'source',
    'confirmed_by', 'created_at', 'deleted'],
  USERS: ['user_id', 'line_user_id', 'display_name', 'full_name', 'position', 'party', 'role', 'company_id',
    'email', 'phone', 'status', 'line_friend', 'notify_pref', 'created_at', 'registered_at', 'approved_at',
    'approved_by', 'deleted'],
  COMPANIES: ['company_id', 'company_name', 'short_code', 'party', 'status', 'created_by', 'created_at', 'deleted'],
  SESSIONS: ['session_id', 'user_id', 'auth_provider', 'created_at', 'expires_at', 'last_seen_at', 'device_ua', 'revoked_at'],
  MASTER_LOC: ['loc_code', 'loc_type', 'kp_m', 'name', 'lat', 'lon', 'source', 'active'],
  MASTER_PKG: ['system_package', 'discipline', 'subgroup', 'activity', 'source', 'active'],
  COUNTERS: ['counter_key', 'value', 'updated_at'],
  REPORT_SIGNERS: ['rs_id', 'report_id', 'step', 'user_id', 'added_by', 'added_at', 'deleted'],
  WATCHERS: ['watch_id', 'user_id', 'scope_type', 'scope_value', 'created_by', 'created_at', 'deleted'],
  REPORT_NOS: ['report_no', 'report_id', 'issued_at', 'issued_by', 'retired_at'],
  NOTIFY_LOG: ['notify_id', 'event', 'channel', 'recipient', 'report_id', 'payload', 'status', 'attempts',
    'last_error', 'created_at', 'sent_at'],
  EVENT_LOG: ['ts', 'actor_user_id', 'action', 'entity', 'entity_id', 'detail'],
  JOBS: ['job_id', 'type', 'report_id', 'status', 'attempts', 'last_error', 'created_at', 'updated_at'],
  API_USAGE: ['ts', 'api', 'units', 'cost_usd', 'user_id', 'detail'],
  CONFIG: ['key', 'value', 'note']
};

/*
 * Columns that must stay text. Without this Sheets turns long digit strings
 * (line_user_id, phone) into numbers and loses precision. Applied as number
 * format '@' by applyTextFormat_, and rowFrom_ writes them as String().
 */
var TEXT_COLS = {
  REPORTS: ['report_id', 'report_no', 'company_id', 'rfi_id', 'rfi_no', 'folder_id', 'pdf_file_id', 'qr_token',
    'station_kp', 'system_package', 'discipline', 'title', 'remarks', 'updated_at', 'content_hash'],
  REPORT_SIGNERS: ['rs_id', 'report_id', 'user_id', 'added_by'],
  WATCHERS: ['watch_id', 'user_id', 'scope_value', 'created_by', 'created_at'],
  REPORT_NOS: ['report_no', 'report_id', 'issued_by'],
  MASTER_LOC: ['loc_code'],
  PHOTOS: ['photo_id', 'report_id', 'file_id', 'thumb_file_id', 'caption', 'captured_at_device',
    'received_at_server', 'device_ua', 'flag_reason'],
  SIGNATURES: ['sig_id', 'report_id', 'user_id', 'sig_file_id', 'signer_name', 'signer_position', 'company',
    'comment', 'signed_at', 'content_hash_at_sign', 'voided_at'],
  RFI: ['rfi_id', 'rfi_no', 'rfi_title', 'image_file_id', 'confirmed_by'],
  USERS: ['user_id', 'line_user_id', 'phone', 'company_id'],
  COMPANIES: ['company_id', 'company_name', 'short_code'],
  SESSIONS: ['session_id', 'user_id'],
  COUNTERS: ['counter_key'],
  NOTIFY_LOG: ['notify_id', 'report_id', 'recipient', 'payload', 'last_error', 'created_at', 'sent_at'],
  EVENT_LOG: ['actor_user_id', 'entity_id'],
  JOBS: ['job_id', 'report_id', 'last_error', 'created_at', 'updated_at'],
  API_USAGE: ['user_id'],
  CONFIG: ['key', 'value']
};

/* Allowed enum values (validated server-side). */
var ROLES = ['VENDOR', 'CONTRACTOR', 'OWNER', 'ADMIN', 'VIEWER'];
var USER_STATUS = ['NEW', 'PENDING', 'ACTIVE', 'REJECTED', 'DISABLED'];

/**
 * COL_('USERS').status → 0-based column index. Memoized per execution.
 * Throws BadSheet for an unknown tab so a typo fails loudly.
 */
function COL_(sheetName) {
  if (!COL_._memo) COL_._memo = {};
  if (COL_._memo[sheetName]) return COL_._memo[sheetName];
  var h = HEADERS[sheetName];
  if (!h) throw err_('BadSheet', sheetName);
  var m = {};
  for (var i = 0; i < h.length; i++) m[h[i]] = i;
  COL_._memo[sheetName] = m;
  return m;
}

/** Sheet handle by name; throws SetupRequired if missing. */
function sheet_(name) {
  var sh = db_().getSheetByName(name);
  if (!sh) throw err_('SetupRequired', 'missing tab ' + name);
  return sh;
}

/** Set plain-text format on the whole of each TEXT_COLS column. Idempotent. */
function applyTextFormat_(sh, name) {
  var cols = TEXT_COLS[name] || [], C = COL_(name);
  for (var i = 0; i < cols.length; i++) sh.getRange(1, C[cols[i]] + 1, sh.getMaxRows(), 1).setNumberFormat('@');
}

/** Create the tab with its header row if missing. Returns {sheet, created, headerOk}. */
function getOrCreateSheet_(ss, name) {
  var h = HEADERS[name];
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    applyTextFormat_(sh, name);
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return { sheet: sh, created: true, headerOk: true };
  }
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var live = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var ok = true;
  for (var i = 0; i < h.length; i++) if (String(live[i]) !== h[i]) { ok = false; break; }
  return { sheet: sh, created: false, headerOk: ok };
}
