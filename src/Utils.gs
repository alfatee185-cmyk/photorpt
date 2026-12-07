// ═══════════════════════════════════════════════════════
// FILE    : Utils.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 05
// DATE    : 07/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : Shared helpers: named errors, {ok,data}/{ok:false,err} envelope,
//           api_() endpoint wrapper, lock, ids, time, hashing, batch row I/O,
//           safe JSON for inline <script>.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:20 | Initial creation
// Rev 02 | 06/12/2026 08:12 | withLock_ reentrant + flush before release; appendRows_
//        |                  | locks itself; rowFrom_ guards against formula injection
// Rev 03 | 06/12/2026 08:15 | rowFrom_ writes TEXT_COLS as String(); appendRows_ grows the grid
// Rev 04 | 06/12/2026 12:00 | T6: Invalid in PUBLIC_ERRORS; fail_ returns detail for Invalid only
// Rev 05 | 07/12/2026 09:00 | T11: isoStr_ (cell value -> text, whether Sheets kept it or made a Date)
// ═══════════════════════════════════════════════════════

/* Error names the client may see. Anything else is reported as ServerError. */
var PUBLIC_ERRORS = ['NoSession', 'SessionExpired', 'Forbidden', 'NotActive', 'BadRequest', 'NotFound',
  'Conflict', 'Busy', 'SetupRequired', 'ConfigMissing', 'LoginExpired', 'LoginFailed', 'LoginCancelled', 'Invalid'];

/** Error with a name (shown to client) and detail (server log only). */
function err_(name, detail) {
  var e = new Error(name + (detail ? ': ' + detail : ''));
  e.name = name;
  e.detail = detail || '';
  return e;
}

function ok_(data) { return { ok: true, data: data === undefined ? null : data }; }

function fail_(e) {
  var name = (e && e.name) || 'ServerError';
  if (PUBLIC_ERRORS.indexOf(name) === -1) name = 'ServerError';
  if (name === 'Invalid') return { ok: false, err: name, detail: String(e.detail || '') };  /* field name only */
  return { ok: false, err: name };
}

/**
 * Wrapper for every public google.script.run endpoint:
 *   function me(token, data) { return api_(token, ROLES_ANY, function (ctx) { ... }); }
 * roles: array of roles, or null = any ACTIVE user. guard_ runs first, always.
 */
function api_(token, roles, fn) {
  try {
    var ctx = guard_(token, roles);
    return ok_(fn(ctx));
  } catch (e) {
    if (PUBLIC_ERRORS.indexOf(e.name) === -1) console.error('api_ ' + (e && e.stack ? e.stack : e));
    return fail_(e);
  }
}

/* True while this execution holds the script lock (globals are per execution). */
var LOCK_HELD_ = false;

/**
 * Run fn under the script lock. Busy if not acquired in waitMs. Reentrant: a
 * nested call runs fn directly, so only the outermost call acquires/releases.
 * All locking goes through here (never call LockService elsewhere).
 */
function withLock_(fn, waitMs) {
  if (LOCK_HELD_) return fn();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs || 10000)) throw err_('Busy');
  LOCK_HELD_ = true;
  try {
    return fn();
  } finally {
    /* flush so the next holder's getLastRow() sees these writes */
    try { SpreadsheetApp.flush(); } finally { LOCK_HELD_ = false; lock.releaseLock(); }
  }
}

function uuid_() { return Utilities.getUuid(); }

/** n random bytes as hex (UUIDs are v4-random; two of them = 244 random bits). */
function randHex_(nBytes) {
  var s = (uuid_() + uuid_() + uuid_()).replace(/-/g, '');
  return s.slice(0, nBytes * 2);
}

/** ISO-8601 in Asia/Bangkok with offset, e.g. 2026-12-06T08:20:00+07:00 */
function nowIso_(d) {
  return Utilities.formatDate(d || new Date(), 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ssXXX");
}

/** Timestamp cell -> string, whether Sheets kept the text or turned it into a Date. */
function isoStr_(v) {
  if (v instanceof Date) return nowIso_(v);
  return v == null ? '' : String(v);
}

function bytesToHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function sha256Hex_(s) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
}

function hmacHex_(s, key) {
  return bytesToHex_(Utilities.computeHmacSha256Signature(s, key, Utilities.Charset.UTF_8));
}

/** Constant-time string compare. */
function safeEq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** application/x-www-form-urlencoded body. */
function formEncode_(obj) {
  var parts = [];
  for (var k in obj) if (obj.hasOwnProperty(k)) parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]));
  return parts.join('&');
}

/**
 * JSON safe to drop inside an inline <script>: escapes "<" (no </script> breakout)
 * and "/" (GAS HtmlService strips any literal "//", e.g. in https URLs).
 */
function scriptJson_(obj) {
  var LS = new RegExp(String.fromCharCode(0x2028), 'g'), PS = new RegExp(String.fromCharCode(0x2029), 'g');
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\//g, '\\/')
    .replace(LS, '\\u2028').replace(PS, '\\u2029');
}

/* ---------- batch row I/O (always via COL_) ---------- */

/** {sheet, values} — one getDataRange() read. values[0] is the header. */
function readTab_(name) {
  var sh = sheet_(name);
  return { sheet: sh, values: sh.getDataRange().getValues() };
}

/** Index in values (≥1) of the first row where col === value, or -1. */
function findRow_(values, colIdx, value) {
  if (value === '' || value == null) return -1;
  for (var i = 1; i < values.length; i++) if (String(values[i][colIdx]) === String(value)) return i;
  return -1;
}

/**
 * A string starting with = + - @ would be evaluated by Sheets as a formula, so
 * it gets a leading apostrophe (not returned by getValues). Plain numbers such
 * as "-5" pass through, as do non-strings. "+66..." is escaped to keep the "+".
 */
function cellSafe_(v) {
  if (typeof v !== 'string' || !/^[=+\-@]/.test(v) || /^-?\d+(\.\d+)?$/.test(v)) return v;
  return "'" + v;
}

/** Row array of the right width from an object keyed by header names. */
function rowFrom_(name, obj) {
  var h = HEADERS[name], text = TEXT_COLS[name] || [], row = [];
  for (var i = 0; i < h.length; i++) {
    var v = obj[h[i]];
    if (v === undefined || v === null) v = '';
    else if (text.indexOf(h[i]) !== -1) v = String(v);
    row.push(cellSafe_(v));
  }
  return row;
}

/** Object keyed by header names from a row array. */
function objFrom_(name, row) {
  var h = HEADERS[name], o = {};
  for (var i = 0; i < h.length; i++) o[h[i]] = row[i];
  return o;
}

/** Append rows (arrays) in ONE setValues call, under the script lock (Busy if unavailable). */
function appendRows_(name, rows) {
  if (!rows.length) return;
  var sh = sheet_(name);
  withLock_(function () {
    var start = sh.getLastRow() + 1, max = sh.getMaxRows(), short_ = start + rows.length - 1 - max;
    if (short_ > 0) {                      /* getRange cannot reach past the grid */
      sh.insertRowsAfter(max, short_);
      applyTextFormat_(sh, name);
    }
    sh.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
  });
}

/** Overwrite one data row (values index i → sheet row i+1). */
function writeRow_(sheet, i, row) {
  sheet.getRange(i + 1, 1, 1, row.length).setValues([row]);
}
