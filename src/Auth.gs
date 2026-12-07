// ═══════════════════════════════════════════════════════
// FILE    : Auth.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 05
// DATE    : 07/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : LINE OAuth code flow (callback = EXEC_URL, spec v0.4 §4.1),
//           single-use state/nonce in CacheService, LINE friendship status,
//           USERS upsert (new → NEW), userRegister/companyList, bootstrapAdmin,
//           sessions (uuid.hmac, SESSIONS sheet = truth, cache = speed), guard_.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:35 | Initial creation
// Rev 02 | 06/12/2026 08:15 | Revoke marker R_ + 5-min sheet recheck; invite expiry fails
//        |                  | closed; TTL fallback 30 d; upsert lock wait 10 s; failed
//        |                  | friendship check keeps the stored line_friend
// Rev 03 | 06/12/2026 12:00 | T6 / contract REV 04: Google login + invites + ADMIN_EMAILS
//        |                  | auto-promote removed; new users NEW; companyList, userRegister,
//        |                  | bootstrapAdmin added; publicUser_ per contract; deleted users blocked
// Rev 04 | 06/12/2026 13:00 | userRegister: +66XXXXXXXXX normalized to 0XXXXXXXXX on save
// Rev 05 | 07/12/2026 09:00 | T11: email/phone rules split out (cleanEmail_, cleanPhone_) for userUpdate
// ═══════════════════════════════════════════════════════

var STATE_TTL_S = 600;          /* login must finish within 10 min (spec §4.1) */
var SESSION_CACHE_S = 21600;    /* CacheService max (6 h); sheet is the truth */
var USER_CACHE_S = 60;          /* role/status changes take effect within 60 s */
var SESSION_WRITE_EVERY_MS = 86400000; /* sliding expiry persisted at most daily */
var SESSION_RECHECK_MS = 300000; /* re-read the SESSIONS row after 5 min */

/* ======================= public: login start ======================= */

/**
 * authStart({provider?:'L', pending:{r,q}}) → {url, ttl_s}
 * LINE only. provider absent or 'L' ok, anything else → BadRequest.
 * Creates a single-use state + nonce (10 min) carrying the pending QR (r/q).
 */
function authStart(data) {
  try {
    data = data || {};
    if (data.provider != null && data.provider !== 'L') throw err_('BadRequest', 'provider');
    var pending = cleanPending_(data.pending);
    var state = 'L_' + uuid_().replace(/-/g, '');
    var nonce = uuid_().replace(/-/g, '');
    CacheService.getScriptCache().put('ST_' + state, JSON.stringify({ p: 'L', n: nonce, pending: pending }), STATE_TTL_S);
    var url = 'https://access.line.me/oauth2/v2.1/authorize?response_type=code' +
      '&client_id=' + encodeURIComponent(reqProp_('LINE_LOGIN_CHANNEL_ID')) +
      '&redirect_uri=' + encodeURIComponent(reqProp_('EXEC_URL')) + '&state=' + state + '&nonce=' + nonce +
      '&scope=openid%20profile&bot_prompt=aggressive';
    return ok_({ url: url, ttl_s: STATE_TTL_S });
  } catch (e) {
    if (PUBLIC_ERRORS.indexOf(e.name) === -1) console.error('authStart ' + e.stack);
    return fail_(e);
  }
}

/** Keep only short, URL-safe pending params (r, q). */
function cleanPending_(pd) {
  var out = {}, keys = ['r', 'q'];
  if (!pd) return out;
  for (var i = 0; i < keys.length; i++) {
    var v = pd[keys[i]];
    if (v != null && /^[A-Za-z0-9._+\-]{1,64}$/.test(String(v))) out[keys[i]] = String(v);
  }
  return out;
}

/* ======================= callback (called by doGet) ======================= */

/**
 * handleOAuthCallback_(e.parameter) → {token, user, pending}
 * Throws LoginExpired (state unknown/used/expired), LoginCancelled, LoginFailed.
 */
function handleOAuthCallback_(p) {
  var state = String(p.state || '');
  if (state.indexOf('L_') !== 0) throw err_('LoginFailed', 'state prefix');   /* LINE only */
  var cache = CacheService.getScriptCache();
  var raw = state ? cache.get('ST_' + state) : null;
  if (!raw) throw err_('LoginExpired', 'state not found');
  cache.remove('ST_' + state);                       /* single use */
  var st = JSON.parse(raw);
  if (st.p !== 'L') throw err_('LoginFailed', 'state prefix');
  if (p.error) throw err_('LoginCancelled', String(p.error));
  if (!p.code) throw err_('LoginFailed', 'no code');

  var ident = lineIdentity_(String(p.code), st.n);
  var res = withLock_(function () { return upsertUser_(ident, st.pending); }, 10000);
  var token = createSession_(res.user.user_id, 'LINE');
  logEvent_(res.user.user_id, 'login', 'USER', res.user.user_id, { provider: ident.provider, outcome: res.outcome });
  if (res.notify) adminTelegram_(res.notify.event, res.notify.text);
  return { token: token, user: publicUser_(res.user), pending: st.pending };
}

function lineIdentity_(code, nonce) {
  var cid = reqProp_('LINE_LOGIN_CHANNEL_ID');
  var tok = fetchJson_('https://api.line.me/oauth2/v2.1/token', {
    method: 'post', contentType: 'application/x-www-form-urlencoded',
    payload: formEncode_({ grant_type: 'authorization_code', code: code, redirect_uri: reqProp_('EXEC_URL'),
      client_id: cid, client_secret: reqProp_('LINE_LOGIN_CHANNEL_SECRET') })
  }, 'line_token');
  var idt = fetchJson_('https://api.line.me/oauth2/v2.1/verify', {
    method: 'post', contentType: 'application/x-www-form-urlencoded',
    payload: formEncode_({ id_token: tok.id_token, client_id: cid, nonce: nonce })
  }, 'line_verify');
  if (!idt.sub || String(idt.aud) !== cid || idt.nonce !== nonce) throw err_('LoginFailed', 'line id_token claims');
  var friend = null;                      /* null = unknown, keep the stored value */
  try {
    var fr = fetchJson_('https://api.line.me/friendship/v1/status', {
      method: 'get', headers: { Authorization: 'Bearer ' + tok.access_token }
    }, 'line_friendship');
    friend = fr.friendFlag === true;
  } catch (e) { console.warn('friendship check failed: ' + e.name); }
  return { provider: 'LINE', key: 'line_user_id', id: idt.sub, email: '', name: idt.name || '', line_friend: friend };
}

/** UrlFetch → parsed JSON; any non-2xx = LoginFailed (status only is logged, never the body). */
function fetchJson_(url, opt, label) {
  opt.muteHttpExceptions = true;
  var r = UrlFetchApp.fetch(url, opt);
  var code = r.getResponseCode();
  if (code < 200 || code >= 300) throw err_('LoginFailed', label + ' http ' + code);
  return JSON.parse(r.getContentText());
}

/* ======================= users ======================= */

/**
 * Upsert the USERS row for this LINE identity. Caller holds the script lock.
 * New user → status NEW, role '' (Register view). Returning user keeps status/role.
 * A tombstoned (deleted) user cannot log in. Returns {user, outcome, notify|null}.
 */
function upsertUser_(ident, pending) {
  var t = readTab_('USERS'), C = COL_('USERS'), v = t.values, now = nowIso_();
  var i = findRow_(v, C.line_user_id, ident.id);
  var u, outcome, isNew = i === -1;

  if (isNew) {
    u = objFrom_('USERS', rowFrom_('USERS', {}));
    u.user_id = uuid_(); u.created_at = now; u.line_user_id = ident.id;
    u.status = 'NEW'; u.role = ''; u.notify_pref = 'LINE';
    outcome = 'new';
  } else {
    u = objFrom_('USERS', v[i]);
    if (isDeleted_(u)) throw err_('LoginFailed', 'user deleted');
    outcome = 'returning';
  }
  u.display_name = ident.name || u.display_name;
  if (ident.line_friend !== null) u.line_friend = ident.line_friend ? 'TRUE' : 'FALSE';

  var row = rowFrom_('USERS', u);
  if (isNew) appendRows_('USERS', [row]); else writeRow_(t.sheet, i, row);
  CacheService.getScriptCache().remove('U_' + u.user_id);
  return { user: u, outcome: outcome, notify: null };
}

function isDeleted_(u) {
  return u.deleted === true || String(u.deleted).toUpperCase() === 'TRUE';
}

function getUser_(userId) {
  var cache = CacheService.getScriptCache(), hit = cache.get('U_' + userId);
  if (hit) return JSON.parse(hit);
  var t = readTab_('USERS'), C = COL_('USERS'), i = findRow_(t.values, C.user_id, userId);
  if (i === -1) return null;
  var u = objFrom_('USERS', t.values[i]);
  for (var k in u) if (u.hasOwnProperty(k) && u[k] instanceof Date) u[k] = nowIso_(u[k]);
  cache.put('U_' + userId, JSON.stringify(u), USER_CACHE_S);
  return u;
}

/** Strip the formula-guard apostrophe a text column may hand back. */
function unq_(v) {
  v = v == null ? '' : String(v);
  return /^'[=+\-@]/.test(v) ? v.slice(1) : v;
}

/** COMPANIES.company_name for an id ('' if none). Memoized per execution. */
function companyName_(id) {
  if (!id) return '';
  if (!companyName_._memo) {
    var t = readTab_('COMPANIES'), C = COL_('COMPANIES'), m = {};
    for (var i = 1; i < t.values.length; i++) m[String(t.values[i][C.company_id])] = String(t.values[i][C.company_name]);
    companyName_._memo = m;
  }
  return companyName_._memo[String(id)] || '';
}

function publicUser_(u) {
  return { user_id: u.user_id, display_name: unq_(u.display_name), full_name: unq_(u.full_name),
    position: unq_(u.position), party: u.party, role: u.role, company_id: u.company_id,
    company_name: companyName_(u.company_id), email: unq_(u.email), phone: unq_(u.phone),
    status: u.status, line_friend: String(u.line_friend).toUpperCase() === 'TRUE' };
}

/* ======================= registration (contract REV 04) ======================= */

var PARTY_ROLE = { VENDOR: 'VENDOR', SINOPEC: 'CONTRACTOR', PTT_WTL: 'OWNER' };

/** companyList(token, {party?}) → [{company_id, company_name, party}] ACTIVE, not deleted, by name. */
function companyList(token, data) {
  return api_(token, 'ANY', function (ctx) {
    var party = data && data.party;
    var role = null;
    if (party != null && party !== '') {
      if (!PARTY_ROLE.hasOwnProperty(party)) throw err_('BadRequest', 'party');
      role = PARTY_ROLE[party];
    }
    var t = readTab_('COMPANIES'), C = COL_('COMPANIES'), out = [];
    for (var i = 1; i < t.values.length; i++) {
      var r = t.values[i];
      if (!r[C.company_id] || String(r[C.status]) !== 'ACTIVE' || String(r[C.deleted]).toUpperCase() === 'TRUE') continue;
      if (role && String(r[C.party]) !== role) continue;
      out.push({ company_id: String(r[C.company_id]), company_name: String(r[C.company_name]), party: String(r[C.party]) });
    }
    out.sort(function (a, b) { return a.company_name < b.company_name ? -1 : (a.company_name > b.company_name ? 1 : 0); });
    return out;
  });
}

/**
 * userRegister(token, {full_name, position, party, company_id, email, phone}) → publicUser_
 * Session status NEW or PENDING only (else Forbidden). Invalid carries detail = first bad field.
 */
function userRegister(token, data) {
  var notify = null;
  var res = api_(token, 'ANY', function (ctx) {
    if (ctx.user.status !== 'NEW' && ctx.user.status !== 'PENDING') throw err_('Forbidden', 'status');
    var d = data || {};
    var saved = withLock_(function () {
      var t = readTab_('USERS'), C = COL_('USERS');
      var i = findRow_(t.values, C.user_id, ctx.user.user_id);
      if (i === -1) throw err_('NoSession', 'user gone');
      var u = objFrom_('USERS', t.values[i]);           /* fresh row: the cache can be 60 s stale */
      if (u.status !== 'NEW' && u.status !== 'PENDING') throw err_('Forbidden', 'status');
      var f = validateRegister_(d);
      var wasNew = u.status === 'NEW';
      u.full_name = f.full_name; u.position = f.position; u.party = PARTY_ROLE[f.party];
      u.company_id = f.company_id; u.email = f.email; u.phone = f.phone;
      u.status = 'PENDING';
      if (wasNew) u.registered_at = nowIso_();
      writeRow_(t.sheet, i, rowFrom_('USERS', u));
      CacheService.getScriptCache().remove('U_' + u.user_id);
      if (wasNew) {
        notify = 'PhotoRpt: new user waiting for approval\n' + u.full_name + ' (' + u.position + ')\nparty: ' +
          f.party + '\ncompany: ' + f.company_name + '\nemail: ' + u.email;
      }
      logEvent_(u.user_id, wasNew ? 'user_register' : 'user_register_edit', 'USER', u.user_id, { party: f.party, company_id: f.company_id });
      return u;
    }, 10000);
    return publicUser_(saved);
  });
  if (notify) adminTelegram_('user_pending', notify);     /* outside the lock: UrlFetch is slow */
  return res;
}

/** Required, trimmed text field of at most max chars (0 = no limit), else Invalid(key). */
function reqText_(d, key, max) {
  var raw = d[key];
  if (typeof raw !== 'string' && typeof raw !== 'number') throw err_('Invalid', key);
  var s = String(raw).trim();
  if (!s || (max && s.length > max)) throw err_('Invalid', key);
  return s;
}

/** Lower-cased address, else Invalid(email). */
function cleanEmail_(s) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw err_('Invalid', 'email');
  return s.toLowerCase();
}

/** Phone stored as 0XXXXXXXXX, else Invalid(phone). */
function cleanPhone_(s) {
  var p = s.replace(/[\s\-]/g, '');
  if (!/^0\d{9}$/.test(p) && !/^\+66\d{9}$/.test(p)) throw err_('Invalid', 'phone');
  return p.charAt(0) === '+' ? '0' + p.slice(3) : p;
}

/** Trim + validate the register form; returns clean fields (+ company_name) or throws Invalid(field). */
function validateRegister_(d) {
  var order = ['full_name', 'position', 'party', 'company_id', 'email', 'phone'], f = {}, k;
  for (var i = 0; i < order.length; i++) {
    k = order[i];
    f[k] = reqText_(d, k, (k === 'full_name' || k === 'position') ? 100 : 0);
    if (k === 'party' && !PARTY_ROLE.hasOwnProperty(f.party)) throw err_('Invalid', k);
    if (k === 'company_id') {
      var t = readTab_('COMPANIES'), C = COL_('COMPANIES'), j = findRow_(t.values, C.company_id, f.company_id), r = j === -1 ? null : t.values[j];
      if (!r || String(r[C.status]) !== 'ACTIVE' || String(r[C.deleted]).toUpperCase() === 'TRUE' ||
        String(r[C.party]) !== PARTY_ROLE[f.party]) throw err_('Invalid', k);
      f.company_name = String(r[C.company_name]);
    }
    if (k === 'email') f.email = cleanEmail_(f.email);
    if (k === 'phone') f.phone = cleanPhone_(f.phone);
  }
  return f;
}

/**
 * bootstrapAdmin() — Apps Script editor only (not an RPC). Promotes the single
 * NEW/PENDING user whose email is in ADMIN_EMAILS to ADMIN/ACTIVE.
 * Throws AdminExists / NoCandidate / MultipleCandidates; changes nothing then.
 */
function bootstrapAdmin() {
  if (!isEditorCall_()) {
    console.warn('bootstrapAdmin refused: not run by the script owner from the editor');
    return;
  }
  withLock_(function () {
    var t = readTab_('USERS'), C = COL_('USERS'), v = t.values, emails = adminEmails_(), cand = [], i;
    for (i = 1; i < v.length; i++) {
      var r = v[i];
      if (isDeleted_({ deleted: r[C.deleted] })) continue;
      if (String(r[C.role]) === 'ADMIN' && String(r[C.status]) === 'ACTIVE') throw err_('AdminExists');
    }
    for (i = 1; i < v.length; i++) {
      var st = String(v[i][C.status]);
      if (isDeleted_({ deleted: v[i][C.deleted] })) continue;
      if ((st === 'NEW' || st === 'PENDING') && emails.indexOf(unq_(v[i][C.email]).toLowerCase()) !== -1) cand.push(i);
    }
    if (cand.length === 0) throw err_('NoCandidate');
    if (cand.length > 1) throw err_('MultipleCandidates', String(cand.length));
    var u = objFrom_('USERS', v[cand[0]]);
    u.role = 'ADMIN'; u.status = 'ACTIVE'; u.approved_by = 'bootstrapAdmin'; u.approved_at = nowIso_();
    writeRow_(t.sheet, cand[0], rowFrom_('USERS', u));
    CacheService.getScriptCache().remove('U_' + u.user_id);
    logEvent_('bootstrapAdmin', 'admin_bootstrap', 'USER', u.user_id, '');
    Logger.log('bootstrapAdmin: ' + u.display_name + ' / ' + u.full_name + ' is now ADMIN');
  }, 10000);
}

/* ======================= sessions ======================= */

/** Sliding lifetime in ms; a bad CONFIG value falls back to 30 days. */
function sessionTtlMs_() {
  var days = cfgNum_('session_ttl_days');
  return (days > 0 ? days : 30) * 86400000;
}

/** New session → token "sid.hmac(sid)". */
function createSession_(userId, provider) {
  var sid = uuid_().replace(/-/g, '');
  var now = new Date(), exp = new Date(now.getTime() + sessionTtlMs_());
  appendRows_('SESSIONS', [rowFrom_('SESSIONS', { session_id: sid, user_id: userId, auth_provider: provider,
    created_at: nowIso_(now), expires_at: nowIso_(exp), last_seen_at: nowIso_(now) })]);
  CacheService.getScriptCache().put('S_' + sid, JSON.stringify({ u: userId, e: exp.getTime(), w: now.getTime(), c: now.getTime() }), SESSION_CACHE_S);
  return sid + '.' + hmacHex_(sid, reqProp_('SESSION_HMAC_SECRET'));
}

/**
 * Verify signature, load session (cache → sheet), slide expiry. Returns {sid, userId}.
 * Revocation: the R_ marker is checked first (a concurrent request re-caching
 * S_ cannot undo it), and the sheet row is re-read every SESSION_RECHECK_MS so
 * a hand-set revoked_at / expires_at takes effect.
 * Cache entry: u user, e expiry, w last expiry write, c last sheet check (ms).
 */
function loadSession_(token) {
  if (!token || typeof token !== 'string') throw err_('NoSession');
  var dot = token.indexOf('.');
  if (dot < 1) throw err_('NoSession', 'format');
  var sid = token.slice(0, dot), sig = token.slice(dot + 1);
  if (!safeEq_(sig, hmacHex_(sid, reqProp_('SESSION_HMAC_SECRET')))) throw err_('NoSession', 'signature');

  var cache = CacheService.getScriptCache();
  if (cache.get('R_' + sid)) throw err_('NoSession', 'revoked');
  var raw = cache.get('S_' + sid), s = raw ? JSON.parse(raw) : null;
  var now = Date.now(), C = COL_('SESSIONS'), t = null, i = -1;
  if (!s || !(now - s.c <= SESSION_RECHECK_MS)) {
    t = readTab_('SESSIONS'); i = findRow_(t.values, C.session_id, sid);
    if (i === -1 || t.values[i][C.revoked_at]) throw err_('NoSession', 'unknown/revoked');
    s = { u: String(t.values[i][C.user_id]), e: new Date(t.values[i][C.expires_at]).getTime(),
      w: s ? s.w : 0, c: now };
  }
  if (!(s.e > now)) throw err_('SessionExpired');

  s.e = now + sessionTtlMs_();                                  /* sliding TTL (D5) */
  if (now - (s.w || 0) > SESSION_WRITE_EVERY_MS) {
    if (!t) { t = readTab_('SESSIONS'); i = findRow_(t.values, C.session_id, sid); }
    if (i !== -1) {
      t.sheet.getRange(i + 1, C.expires_at + 1).setValue(nowIso_(new Date(s.e)));
      t.sheet.getRange(i + 1, C.last_seen_at + 1).setValue(nowIso_());
    }
    s.w = now;
  }
  cache.put('S_' + sid, JSON.stringify(s), SESSION_CACHE_S);
  return { sid: sid, userId: s.u };
}

/**
 * guard_(token, roles) → ctx {sid, user}
 *   roles 'ANY'  → any signed-in user, any status (me / logout / waiting page)
 *   roles null   → any ACTIVE user
 *   roles [..]   → ACTIVE and role in list
 * Every public endpoint calls this first (via api_).
 */
function guard_(token, roles) {
  var s = loadSession_(token);
  var u = getUser_(s.userId);
  if (!u || isDeleted_(u)) throw err_('NoSession', 'user gone');
  if (roles !== 'ANY') {
    if (u.status !== 'ACTIVE') throw err_('NotActive');
    if (roles && roles.indexOf(u.role) === -1) throw err_('Forbidden');
  }
  return { sid: s.sid, user: u };
}

/** Revoke a session (cache marker first, then the sheet). */
function revokeSession_(sid) {
  var cache = CacheService.getScriptCache();
  cache.put('R_' + sid, '1', SESSION_CACHE_S);
  cache.remove('S_' + sid);
  var t = readTab_('SESSIONS'), C = COL_('SESSIONS'), i = findRow_(t.values, C.session_id, sid);
  if (i !== -1) t.sheet.getRange(i + 1, C.revoked_at + 1).setValue(nowIso_());
}
