// ═══════════════════════════════════════════════════════
// FILE    : SheetConfig.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 06/12/2026 08:20
// AUTHOR  : tp
// SUMMARY : Registry of every DB tab and its header row (spec v0.3 §5.3).
//           Column indices are derived lazily by COL_(sheet) — never
//           hardcode an index anywhere else. Append new columns at the
//           END of a header list only (live sheets are never rewritten).
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:20 | Initial creation: 21 tabs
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
  USERS: ['user_id', 'auth_provider', 'google_sub', 'line_user_id', 'email', 'display_name', 'full_name',
    'position', 'phone', 'role', 'company_id', 'status', 'line_friend', 'notify_pref', 'created_at', 'approved_by'],
  COMPANIES: ['company_id', 'company_name', 'short_code', 'party', 'status', 'created_by', 'created_at', 'deleted'],
  SESSIONS: ['session_id', 'user_id', 'auth_provider', 'created_at', 'expires_at', 'last_seen_at', 'device_ua', 'revoked_at'],
  INVITES: ['invite_id', 'company_id', 'role', 'invite_key', 'created_by', 'created_at', 'expires_at',
    'max_uses', 'use_count', 'deleted'],
  MASTER_LOC: ['loc_code', 'loc_type', 'kp_m', 'name', 'lat', 'lon', 'source', 'active'],
  MASTER_PKG: ['system_package', 'discipline', 'subgroup', 'activity', 'source', 'active'],
  COUNTERS: ['counter_key', 'value', 'updated_at'],
  NOTIFY_LOG: ['notify_id', 'event', 'channel', 'recipient', 'report_id', 'payload', 'status', 'attempts',
    'last_error', 'created_at', 'sent_at'],
  EVENT_LOG: ['ts', 'actor_user_id', 'action', 'entity', 'entity_id', 'detail'],
  JOBS: ['job_id', 'type', 'report_id', 'status', 'attempts', 'last_error', 'created_at', 'updated_at'],
  API_USAGE: ['ts', 'api', 'units', 'cost_usd', 'user_id', 'detail'],
  CONFIG: ['key', 'value', 'note']
};

/* Allowed enum values (validated server-side). */
var ROLES = ['VENDOR', 'CONTRACTOR', 'OWNER', 'ADMIN', 'VIEWER'];
var USER_STATUS = ['PENDING', 'ACTIVE', 'DISABLED'];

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

/** Create the tab with its header row if missing. Returns {sheet, created, headerOk}. */
function getOrCreateSheet_(ss, name) {
  var h = HEADERS[name];
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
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
