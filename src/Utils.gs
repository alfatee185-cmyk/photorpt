// ═══════════════════════════════════════════════════════
// FILE    : Utils.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 06/12/2026 08:20
// AUTHOR  : tp
// SUMMARY : Shared helpers: named errors, {ok,data}/{ok:false,err} envelope,
//           api_() endpoint wrapper, lock, ids, time, hashing, batch row I/O,
//           safe JSON for inline <script>.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:20 | Initial creation
// ═══════════════════════════════════════════════════════

/* Error names the client may see. Anything else is reported as ServerError. */
var PUBLIC_ERRORS = ['NoSession', 'SessionExpired', 'Forbidden', 'NotActive', 'BadRequest', 'NotFound',
  'Conflict', 'Busy', 'SetupRequired', 'ConfigMissing', 'LoginExpired', 'LoginFailed', 'LoginCancelled'];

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

/** Run fn under the script lock. Busy if not acquired in waitMs. */
function withLock_(fn, waitMs) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs || 10000)) throw err_('Busy');
  try { return fn(); } finally { lock.releaseLock(); }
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

/** Row array of the right width from an object keyed by header names. */
function rowFrom_(name, obj) {
  var h = HEADERS[name], row = [];
  for (var i = 0; i < h.length; i++) row.push(obj[h[i]] === undefined ? '' : obj[h[i]]);
  return row;
}

/** Object keyed by header names from a row array. */
function objFrom_(name, row) {
  var h = HEADERS[name], o = {};
  for (var i = 0; i < h.length; i++) o[h[i]] = row[i];
  return o;
}

/** Append rows (arrays) in ONE setValues call. Caller holds the lock if order matters. */
function appendRows_(name, rows) {
  if (!rows.length) return;
  var sh = sheet_(name);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

/** Overwrite one data row (values index i → sheet row i+1). */
function writeRow_(sheet, i, row) {
  sheet.getRange(i + 1, 1, 1, row.length).setValues([row]);
}
