// ═══════════════════════════════════════════════════════
// FILE    : Config.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 04
// DATE    : 09/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : Script Properties (secrets + IDs) and CONFIG-sheet tunables,
//           both memoized per execution. db_() = the PhotoRpt-DB handle.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:20 | Initial creation
// Rev 02 | 06/12/2026 12:00 | T6: GOOGLE_CLIENT_ID/SECRET removed from MANUAL_PROPS
// Rev 03 | 07/12/2026 09:00 | T11: CONFIG defaults photo_max_px, photo_jpeg_q (D38)
// Rev 04 | 09/12/2026 09:00 | T30: CONFIG defaults for the PDF page (blank = left out)
// ═══════════════════════════════════════════════════════

/* Script Properties set by tp by hand (never by code). Setup reports any that are empty. */
var MANUAL_PROPS = ['EXEC_URL', 'SESSION_HMAC_SECRET', 'ADMIN_EMAILS',
  'LINE_LOGIN_CHANNEL_ID', 'LINE_LOGIN_CHANNEL_SECRET', 'LINE_MSG_TOKEN',
  'TELEGRAM_BOT_TOKEN', 'TELEGRAM_ADMIN_CHAT_ID',
  'GEMINI_API_KEY'];

/* CONFIG sheet defaults: [key, value, note]. Seeded by key; existing keys never overwritten. */
var CONFIG_DEFAULTS = [
  ['session_ttl_days', '30', 'Sliding session lifetime (spec §4.4)'],
  ['max_photos', '24', 'Max photos per report (D10)'],
  ['gps_accuracy_flag_m', '50', 'accuracy_m above this → flag low_gps_accuracy'],
  ['clock_skew_flag_s', '300', '|device − server| above this → flag clock_skew'],
  ['rfi_no_regex', '', 'Blank = accept any RFI number (Q1 pending)'],
  ['gemini_daily_ceiling_usd', '1', 'OCR spend ceiling per day'],
  ['photo_max_px', '1280', 'Photo long edge before upload (D38)'],
  ['photo_jpeg_q', '0.7', 'Photo JPEG quality before upload (D38)'],
  ['pdf_project', '', 'Project name on the PDF (blank = left out)'],
  ['pdf_contract_no', '', 'Contract number on the PDF (blank = left out)'],
  ['pdf_logo_left', '', 'Drive file id of the top left logo (blank = none)'],
  ['pdf_logo_right', '', 'Drive file id of the top right logo (blank = none)']
];

function props_() {
  if (!props_._memo) props_._memo = PropertiesService.getScriptProperties().getProperties();
  return props_._memo;
}

/** Script Property value or '' (never throws). */
function prop_(key) {
  var v = props_()[key];
  return v == null ? '' : String(v);
}

/** Script Property that must exist; throws ConfigMissing (name only, never the value). */
function reqProp_(key) {
  var v = prop_(key);
  if (!v) throw err_('ConfigMissing', key);
  return v;
}

function setProp_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, String(value));
  if (props_._memo) props_._memo[key] = String(value);
}

function db_() {
  if (!db_._memo) db_._memo = SpreadsheetApp.openById(reqProp_('DB_ID'));
  return db_._memo;
}

/** CONFIG-sheet value as string, falling back to CONFIG_DEFAULTS. */
function cfg_(key) {
  if (!cfg_._memo) {
    var m = {};
    for (var d = 0; d < CONFIG_DEFAULTS.length; d++) m[CONFIG_DEFAULTS[d][0]] = CONFIG_DEFAULTS[d][1];
    try {
      var C = COL_('CONFIG');
      var v = sheet_('CONFIG').getDataRange().getValues();
      for (var i = 1; i < v.length; i++) if (v[i][C.key] !== '') m[String(v[i][C.key])] = String(v[i][C.value]);
    } catch (e) { /* before setup: defaults only */ }
    cfg_._memo = m;
  }
  return cfg_._memo[key] == null ? '' : cfg_._memo[key];
}

function cfgNum_(key) {
  var n = Number(cfg_(key));
  return isNaN(n) ? 0 : n;
}

/** Comma-separated ADMIN_EMAILS, lower-cased. */
function adminEmails_() {
  var raw = prop_('ADMIN_EMAILS');
  if (!raw) return [];
  var out = [], parts = raw.split(',');
  for (var i = 0; i < parts.length; i++) {
    var e = parts[i].replace(/\s/g, '').toLowerCase();
    if (e) out.push(e);
  }
  return out;
}
