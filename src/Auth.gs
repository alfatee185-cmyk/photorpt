// ═══════════════════════════════════════════════════════
// FILE    : Auth.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 02
// DATE    : 06/12/2026 08:15
// AUTHOR  : tp
// SUMMARY : LINE + Google OAuth code flow (callback = EXEC_URL, spec §4.1–4.2),
//           single-use state/nonce in CacheService, LINE friendship status,
//           USERS upsert (ADMIN_EMAILS bootstrap, invites), sessions
//           (uuid.hmac, SESSIONS sheet = truth, cache = speed), guard_.
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 08:35 | Initial creation
// Rev 02 | 06/12/2026 08:15 | Revoke marker R_ + 5-min sheet recheck; invite expiry fails
//        |                  | closed; TTL fallback 30 d; upsert lock wait 10 s; failed
//        |                  | friendship check keeps the stored line_friend
// ═══════════════════════════════════════════════════════

var STATE_TTL_S = 600;          /* login must finish within 10 min (spec §4.1) */
var SESSION_CACHE_S = 21600;    /* CacheService max (6 h); sheet is the truth */
var USER_CACHE_S = 60;          /* role/status changes take effect within 60 s */
var SESSION_WRITE_EVERY_MS = 86400000; /* sliding expiry persisted at most daily */
var SESSION_RECHECK_MS = 300000; /* re-read the SESSIONS row after 5 min */

/* ======================= public: login start ======================= */

/**
 * authStart({provider:'L'|'G', pending:{r,q,c,k}}) → {url}
 * No session needed. Creates a single-use state + nonce (10 min) carrying the
 * pending QR (r/q) or invite (c/k) so the user lands back where they started.
 */
function authStart(data) {
  try {
    data = data || {};
    var prov = data.provider === 'G' ? 'G' : (data.provider === 'L' ? 'L' : '');
    if (!prov) throw err_('BadRequest', 'provider');
    var pending = cleanPending_(data.pending);
    var state = prov + '_' + uuid_().replace(/-/g, '');
    var nonce = uuid_().replace(/-/g, '');
    CacheService.getScriptCache().put('ST_' + state, JSON.stringify({ p: prov, n: nonce, pending: pending }), STATE_TTL_S);
    var redirect = encodeURIComponent(reqProp_('EXEC_URL'));
    var url;
    if (prov === 'L') {
      url = 'https://access.line.me/oauth2/v2.1/authorize?response_type=code' +
        '&client_id=' + encodeURIComponent(reqProp_('LINE_LOGIN_CHANNEL_ID')) +
        '&redirect_uri=' + redirect + '&state=' + state + '&nonce=' + nonce +
        '&scope=openid%20profile&bot_prompt=aggressive';
    } else {
      url = 'https://accounts.google.com/o/oauth2/v2/auth?response_type=code' +
        '&client_id=' + encodeURIComponent(reqProp_('GOOGLE_CLIENT_ID')) +
        '&redirect_uri=' + redirect + '&state=' + state + '&nonce=' + nonce +
        '&scope=openid%20email%20profile&prompt=select_account';
    }
    return ok_({ url: url, ttl_s: STATE_TTL_S });
  } catch (e) {
    if (PUBLIC_ERRORS.indexOf(e.name) === -1) console.error('authStart ' + e.stack);
    return fail_(e);
  }
}

/** Keep only short, URL-safe pending params. */
function cleanPending_(pd) {
  var out = {}, keys = ['r', 'q', 'c', 'k'];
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
  var cache = CacheService.getScriptCache();
  var raw = state ? cache.get('ST_' + state) : null;
  if (!raw) throw err_('LoginExpired', 'state not found');
  cache.remove('ST_' + state);                       /* single use */
  var st = JSON.parse(raw);
  if (state.charAt(0) !== st.p) throw err_('LoginFailed', 'state prefix');
  if (p.error) throw err_('LoginCancelled', String(p.error));
  if (!p.code) throw err_('LoginFailed', 'no code');

  var ident = st.p === 'L' ? lineIdentity_(String(p.code), st.n) : googleIdentity_(String(p.code), st.n);
  var res = withLock_(function () { return upsertUser_(ident, st.pending); }, 10000);
  var token = createSession_(res.user.user_id, ident.provider);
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

function googleIdentity_(code, nonce) {
  var cid = reqProp_('GOOGLE_CLIENT_ID');
  var tok = fetchJson_('https://oauth2.googleapis.com/token', {
    method: 'post', contentType: 'application/x-www-form-urlencoded',
    payload: formEncode_({ grant_type: 'authorization_code', code: code, redirect_uri: reqProp_('EXEC_URL'),
      client_id: cid, client_secret: reqProp_('GOOGLE_CLIENT_SECRET') })
  }, 'google_token');
  var info = fetchJson_('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(tok.id_token),
    { method: 'get' }, 'google_tokeninfo');
  var issOk = info.iss === 'https://accounts.google.com' || info.iss === 'accounts.google.com';
  if (!info.sub || info.aud !== cid || !issOk || info.nonce !== nonce) throw err_('LoginFailed', 'google id_token claims');
  if (String(info.email_verified) !== 'true') throw err_('LoginFailed', 'email not verified');
  return { provider: 'GOOGLE', key: 'google_sub', id: info.sub, email: String(info.email || '').toLowerCase(),
    name: info.name || info.email || '', line_friend: '' };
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
 * Upsert the USERS row for this identity. Caller holds the script lock.
 * Rules (tp 2026-12-06): Google login whose verified email is in ADMIN_EMAILS
 * → ADMIN/ACTIVE. Valid invite → invite role + company, PENDING. No invite →
 * PENDING with empty role. ADMIN alone approves (Day 2).
 * Returns {user, outcome, notify|null}.
 */
function upsertUser_(ident, pending) {
  var t = readTab_('USERS'), C = COL_('USERS'), v = t.values, now = nowIso_();
  var i = findRow_(v, C[ident.key], ident.id);
  var isAdminEmail = ident.provider === 'GOOGLE' && ident.email && adminEmails_().indexOf(ident.email) !== -1;
  var u, outcome, notify = null, isNew = i === -1;

  if (isNew) {
    u = objFrom_('USERS', rowFrom_('USERS', {}));
    u.user_id = uuid_(); u.auth_provider = ident.provider; u.created_at = now;
    u[ident.key] = ident.id; u.status = 'PENDING'; u.role = '';
    u.notify_pref = ident.provider === 'LINE' ? 'LINE' : 'EMAIL';
  } else {
    u = objFrom_('USERS', v[i]);
  }
  u.display_name = ident.name || u.display_name;
  if (ident.email) u.email = ident.email;
  if (ident.provider === 'LINE' && ident.line_friend !== null) u.line_friend = ident.line_friend ? 'TRUE' : 'FALSE';

  if (isAdminEmail && u.status !== 'DISABLED' && !(u.role === 'ADMIN' && u.status === 'ACTIVE')) {
    u.role = 'ADMIN'; u.status = 'ACTIVE'; u.approved_by = 'ADMIN_EMAILS';
    outcome = 'admin_bootstrap';
    notify = { event: 'admin_first_login', text: 'PhotoRpt: ADMIN signed in for the first time\n' + u.display_name + ' <' + u.email + '>' };
  } else if (u.status === 'PENDING' && !u.role && pending && pending.c && pending.k) {
    var inv = consumeInvite_(pending.c, pending.k);
    if (inv) { u.role = inv.role; u.company_id = inv.company_id; outcome = 'invite_applied'; }
    else outcome = isNew ? 'new_bad_invite' : 'bad_invite';
  } else {
    outcome = isNew ? 'new' : 'returning';
  }

  if (u.status === 'PENDING' && (isNew || outcome === 'invite_applied')) {
    notify = { event: 'user_pending', text: 'PhotoRpt: new user waiting for approval\n' +
      u.display_name + ' (' + ident.provider + ')\nrole: ' + (u.role || '— (no invite)') +
      '\ncompany: ' + (u.company_id || '—') + (outcome.indexOf('bad_invite') !== -1 ? '\n⚠ invite link invalid/expired' : '') };
  }

  var row = rowFrom_('USERS', u);
  if (isNew) appendRows_('USERS', [row]); else writeRow_(t.sheet, i, row);
  CacheService.getScriptCache().remove('U_' + u.user_id);
  return { user: u, outcome: outcome, notify: notify };
}

/** Valid INVITES row for (company_id, key) → {role, company_id} and use_count+1; else null. Lock held. */
function consumeInvite_(c, k) {
  var t = readTab_('INVITES'), C = COL_('INVITES'), v = t.values, now = new Date();
  for (var i = 1; i < v.length; i++) {
    var r = v[i];
    if (String(r[C.company_id]) !== c || !safeEq_(String(r[C.invite_key]), k)) continue;
    if (r[C.deleted] === true || String(r[C.deleted]).toUpperCase() === 'TRUE') return null;
    /* blank = no expiry; unparsable = expired (fail closed) */
    if (r[C.expires_at] && !(new Date(r[C.expires_at]).getTime() > now.getTime())) return null;
    var max = Number(r[C.max_uses]) || 0, used = Number(r[C.use_count]) || 0;
    if (max && used >= max) return null;
    var role = String(r[C.role]);
    if (ROLES.indexOf(role) === -1 || role === 'ADMIN') return null;
    t.sheet.getRange(i + 1, C.use_count + 1).setValue(used + 1);
    return { role: role, company_id: c };
  }
  return null;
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

function publicUser_(u) {
  return { user_id: u.user_id, auth_provider: u.auth_provider, display_name: u.display_name,
    full_name: u.full_name, position: u.position, email: u.email, role: u.role, company_id: u.company_id,
    status: u.status, line_friend: String(u.line_friend).toUpperCase() === 'TRUE' };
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
  if (!u) throw err_('NoSession', 'user gone');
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
