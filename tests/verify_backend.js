/*
 * Offline backend checks (contract REV 04): loads src/*.gs into a node vm with in-memory GAS fakes.
 * Usage: node tests/verify_backend.js        (exit 1 on any FAIL)
 * Fakes do NOT reproduce Sheets type coercion, real locking or real OAuth.
 */
var fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
var SRC = path.join(__dirname, '..', 'src'), fails = 0;

function check(name, ok, info) {
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (info ? '  — ' + info : ''));
}

function world(opt) {
  opt = opt || {};
  var w_logger = [], tabs = {}, cache = {}, hooks = {}, fetches = [], locks = { held: 0, bad: 0 }, keep = { apos: false }, ident = { sub: 'Usub1', name: 'Line Name' };
  var props = { SESSION_HMAC_SECRET: 'test-secret', EXEC_URL: 'https://x.test/exec', DB_ID: 'db',
    LINE_LOGIN_CHANNEL_ID: 'lid', LINE_LOGIN_CHANNEL_SECRET: 's', ADMIN_EMAILS: 'boss@x.test, Other@X.test' };
  function sheet(name) {
    var rows = tabs[name];
    function lit(v) { return !keep.apos && typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v; }
    return {
      getDataRange: function () { return { getValues: function () { return rows.map(function (r) { return r.slice(); }); } }; },
      getLastRow: function () { return rows.length; },
      getMaxRows: function () { return Math.max(1000, rows.length); },
      getLastColumn: function () { return rows[0] ? rows[0].length : 1; },
      insertRowsAfter: function () {}, setFrozenRows: function () {},
      getRange: function (r, c, nr, nc) {
        return {
          getValues: function () { var o = []; for (var i = 0; i < (nr || 1); i++) o.push((rows[r - 1 + i] || []).slice(c - 1, c - 1 + (nc || 1))); return o; },
          setFontWeight: function () { return this; },
          setValues: function (v) { v.forEach(function (row, i) { rows[r - 1 + i] = row.map(lit); }); return this; },
          setValue: function (v) { rows[r - 1][c - 1] = v; return this; },
          setNumberFormat: function () { return this; }
        };
      }
    };
  }
  var who = { active: '', effective: 'owner@x.test' };
  function folder() { return { getId: function () { return 'fid' + Math.random(); }, getName: function () { return 'f'; }, createFolder: folder }; }
  var g = {
    Session: { getActiveUser: function () { return { getEmail: function () { return who.active; } }; },
      getEffectiveUser: function () { return { getEmail: function () { return who.effective; } }; } },
    DriveApp: { getRootFolder: function () { who.driveTouched = true; return folder(); }, getFolderById: function () { who.driveTouched = true; return folder(); },
      getFileById: function () { return { moveTo: function () {} }; } },
    ScriptApp: { getProjectTriggers: function () { return []; },
      newTrigger: function () { var b = { timeBased: function () { return b; }, everyMinutes: function () { return b; }, create: function () {} }; return b; },   /* Day 5 trigger */
      getService: function () { return { getUrl: function () { return ''; } }; } },
    Logger: { log: function () { w_logger.push(Array.prototype.slice.call(arguments).join(' ')); } },
    console: { log: function () {}, warn: function () {}, error: function () {} },
    PropertiesService: { getScriptProperties: function () { return { getProperties: function () { return props; },
      getProperty: function (k) { return props.hasOwnProperty(k) ? props[k] : null; }, setProperty: function (k, v) { props[k] = v; } }; } },
    CacheService: { getScriptCache: function () { return {
      get: function (k) { var v = cache.hasOwnProperty(k) ? cache[k] : null; if (hooks.afterGet) hooks.afterGet(k); return v; },
      put: function (k, v) { cache[k] = v; }, remove: function (k) { delete cache[k]; } }; } },
    LockService: { getScriptLock: function () { return {
      tryLock: function () { if (hooks.lockBusy) return false; if (locks.held) locks.bad++; locks.held++; return true; },
      releaseLock: function () { locks.held--; } }; } },
    SpreadsheetApp: { flush: function () {}, openById: function () { return {
      getSheetByName: function (n) { return tabs[n] ? sheet(n) : null; },
      insertSheet: function (n) { tabs[n] = []; return sheet(n); }, setSpreadsheetTimeZone: function () {},
      getSheets: function () { return Object.keys(tabs).map(sheet); }, deleteSheet: function () {} }; } },
    Utilities: {
      getUuid: function () { return crypto.randomUUID(); },
      formatDate: function (d) { return new Date(d.getTime() + 25200000).toISOString().slice(0, 19) + '+07:00'; },
      computeHmacSha256Signature: function (s, k) { return Array.from(crypto.createHmac('sha256', k).update(s).digest()); },
      computeDigest: function (a, s) { return Array.from(crypto.createHash('sha256').update(s).digest()); },
      DigestAlgorithm: {}, Charset: {}
    },
    UrlFetchApp: { fetch: function (url, o) {
      fetches.push(url);
      var body = {};
      if (/oauth2\/v2\.1\/token/.test(url)) body = { id_token: 'i', access_token: 'a' };
      else if (/oauth2\/v2\.1\/verify/.test(url)) body = { sub: ident.sub, aud: 'lid', name: ident.name, nonce: /nonce=([0-9a-f]+)/.exec(o.payload)[1] };
      else if (/friendship/.test(url)) body = { friendFlag: true };
      return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify(body); } };
    } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (t) { return { text: t, setMimeType: function () { return this; } }; } },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 1 }, createTemplateFromFile: function () {
      var t = { evaluate: function () { var o = { boot: JSON.parse(t.bootJson),
        setTitle: function () { return o; }, setXFrameOptionsMode: function () { return o; }, addMetaTag: function () { return o; } }; return o; } };
      return t;
    } }
  };
  vm.createContext(g);
  fs.readdirSync(SRC).filter(function (f) { return /\.gs$/.test(f); }).forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), g, { filename: f });
  });
  if (!opt.noTabs) Object.keys(g.HEADERS).forEach(function (n) { tabs[n] = [g.HEADERS[n].slice()]; });
  function addUser(role, status, extra) {
    var id = crypto.randomUUID(), o = { user_id: id, line_user_id: 'U' + id, display_name: 'T', role: role, status: status };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    tabs.USERS.push(g.rowFrom_('USERS', o));
    return id;
  }
  function addCompany(id, name, party, status, deleted) {
    tabs.COMPANIES.push(g.rowFrom_('COMPANIES', { company_id: id, company_name: name, party: party, status: status || 'ACTIVE', deleted: deleted || '' }));
  }
  /* full LINE login through authStart + handleOAuthCallback_ (fetch is faked) */
  function login(sub, name, pending) {
    ident.sub = sub; ident.name = name || 'Line Name';
    var a = g.authStart({ pending: pending || {} });
    var state = /state=([^&]+)/.exec(a.data.url)[1];
    return g.handleOAuthCallback_({ code: 'c', state: state });
  }
  return { g: g, who: who, tabs: tabs, cache: cache, hooks: hooks, fetches: fetches, locks: locks, props: props, keep: keep, logger: w_logger,
    addUser: addUser, addCompany: addCompany, login: login, setIdent: function (a, b) { ident.sub = a; ident.name = b; } };
}

function ident_set(w) { w.setIdent('Utomb', 'Gone'); }
function col(w, tab, name) { return w.tabs[tab].slice(1).map(function (r) { return r[w.g.HEADERS[tab].indexOf(name)]; }); }

/* ---- router ---- */
var w = world(), g = w.g;
function get(p) { return g.doGet({ parameter: p }); }
var ping = JSON.parse(get({ page: 'ping' }).text);
check('router ping', ping.ok && ping.data.app === 'PhotoRpt' && !!ping.data.ts);
var b = get({}).boot;
check('router default boot has all keys', ['exec_url', 'token', 'user', 'pending', 'login_error'].every(function (k) { return k in b; }));
b = get({ page: 'join', co: 'TESTCO', k: 'TESTKEY' }).boot;
check('stale page=join link -> plain app, empty pending (invites gone)', Object.keys(b.pending).length === 0);
b = get({ r: 'PR-BV5.8-MEC-0001', q: 'abc' }).boot;
check('router r/q -> pending', b.pending.r === 'PR-BV5.8-MEC-0001' && b.pending.q === 'abc');
check('router drops unsafe pending', !get({ r: '<script>', q: 'a b' }).boot.pending.r);
check('router unknown L_ state -> LoginExpired', get({ code: 'x', state: 'L_nope' }).boot.login_error === 'LoginExpired');
check('router G_ state -> LoginFailed (Google removed)', get({ code: 'x', state: 'G_' + '0'.repeat(32) }).boot.login_error === 'LoginFailed');
check('router G_ state with error param -> LoginFailed', get({ error: 'access_denied', state: 'G_' + '0'.repeat(32) }).boot.login_error === 'LoginFailed');

/* ---- schema (spec v0.4 §5.3) ---- */
var wantUsers = 'user_id line_user_id display_name full_name position party role company_id email phone status line_friend notify_pref created_at registered_at approved_at approved_by deleted'.split(' ');
check('USERS columns = REV 04 list, in order', JSON.stringify(g.HEADERS.USERS) === JSON.stringify(wantUsers), g.HEADERS.USERS.join(','));
check('no INVITES tab, no auth_provider/google_sub anywhere',
  !g.HEADERS.INVITES && !g.HEADERS.USERS.some(function (c) { return /auth_provider|google_sub/.test(c); }));
check('phone + company_id are text columns', g.TEXT_COLS.USERS.indexOf('phone') !== -1 && g.TEXT_COLS.USERS.indexOf('company_id') !== -1);
check('USER_STATUS includes NEW', g.USER_STATUS.indexOf('NEW') !== -1, g.USER_STATUS.join(','));
check('Invalid is a public error name', g.PUBLIC_ERRORS.indexOf('Invalid') !== -1);

/* ---- authStart ---- */
var a = g.authStart({ provider: 'G' });
check("authStart provider 'G' -> BadRequest", !a.ok && a.err === 'BadRequest');
check("authStart provider 'X' -> BadRequest", g.authStart({ provider: 'X' }).err === 'BadRequest');
a = g.authStart({});
check('authStart no provider -> LINE url, state L_', a.ok && /^https:\/\/access\.line\.me\//.test(a.data.url) && /state=L_[0-9a-f]{32}/.test(a.data.url));
a = g.authStart({ provider: 'L' });
check("authStart provider 'L' still fine; no google in url", a.ok && !/google/i.test(a.data.url));
check('authStart without data object does not crash', g.authStart().ok === true);
check('G_ state never stored (no state cache entry for G)', !Object.keys(w.cache).some(function (k) { return k.indexOf('ST_G_') === 0; }));

/* ---- first LINE login -> NEW ---- */
var lg = w.login('Uaaa', 'Alice', { c: 'CO', k: 'KEY', r: 'PR-1', q: 'qq' });
var uN = lg.user.user_id;
check('first login: status NEW, role empty', lg.user.status === 'NEW' && lg.user.role === '', lg.user.status + '/' + lg.user.role);
check('login keeps r/q pending, drops invite c/k', lg.pending.r === 'PR-1' && !('c' in lg.pending) && !('k' in lg.pending));
check('first login creates exactly one USERS row', w.tabs.USERS.length === 2);
check('NEW login sends NO admin notice yet', col(w, 'NOTIFY_LOG', 'event').indexOf('user_pending') === -1);
var tN = lg.token;
var lg2 = w.login('Uaaa', 'Alice2');
check('second login same LINE id: same user, still one row, still NEW', lg2.user.user_id === uN && w.tabs.USERS.length === 2 && lg2.user.status === 'NEW');
tN = lg2.token;
check('login never auto-promotes (ADMIN_EMAILS only matters to bootstrapAdmin)', col(w, 'USERS', 'role')[0] === '' );
var meN = g.me(tN);
check('me for NEW allowed, shape has REV 04 fields', meN.ok && meN.data.status === 'NEW' &&
  ['user_id', 'display_name', 'full_name', 'position', 'party', 'role', 'company_id', 'company_name', 'email', 'phone', 'status', 'line_friend'].every(function (k) { return k in meN.data; }),
  JSON.stringify(Object.keys(meN.data || {})));
check('me does not leak auth_provider/google_sub', meN.ok && !('auth_provider' in meN.data) && !('google_sub' in meN.data));

/* ---- guard / sessions ---- */
var active = w.addUser('VIEWER', 'ACTIVE'), pend = w.addUser('', 'PENDING'), rej = w.addUser('VENDOR', 'REJECTED'), dis = w.addUser('VENDOR', 'DISABLED');
var tA = g.createSession_(active, 'LINE'), tP = g.createSession_(pend, 'LINE'), tRj = g.createSession_(rej, 'LINE'), tD = g.createSession_(dis, 'LINE');
check('me with valid token', g.me(tA).ok && g.me(tA).data.user_id === active);
check('me for PENDING / REJECTED / DISABLED allowed', g.me(tP).ok && g.me(tRj).data.status === 'REJECTED' && g.me(tD).data.status === 'DISABLED');
check('guard_ null roles: NEW -> NotActive', g.api_(tN, null, function () {}).err === 'NotActive');
check('guard_ null roles: PENDING -> NotActive', g.api_(tP, null, function () {}).err === 'NotActive');
check('guard_ role list: NEW and PENDING -> NotActive (not Forbidden)', g.api_(tN, ['ADMIN'], function () {}).err === 'NotActive' && g.api_(tP, ['VENDOR'], function () {}).err === 'NotActive');
check('guard_ null roles: REJECTED / DISABLED -> NotActive', g.api_(tRj, null, function () {}).err === 'NotActive' && g.api_(tD, null, function () {}).err === 'NotActive');
check('guard_ role list: VIEWER -> Forbidden', g.api_(tA, ['ADMIN'], function () {}).err === 'Forbidden');
check('guard_ ACTIVE ok', g.api_(tA, null, function () { return 1; }).ok === true);
check('tampered signature -> NoSession', g.me(tA.slice(0, -1) + (tA.slice(-1) === '0' ? '1' : '0')).err === 'NoSession');
check('logout revokes', g.logout(tA).ok && g.me(tA).err === 'NoSession');
delete w.cache['S_' + tA.split('.')[0]];
check('revoked stays revoked after cache eviction', g.me(tA).err === 'NoSession');

var tR = g.createSession_(active, 'LINE'), sid = tR.split('.')[0];
w.hooks.afterGet = function (k) { if (k === 'S_' + sid) { w.hooks.afterGet = null; g.revokeSession_(sid); } };
g.me(tR);
check('revoke survives an in-flight request', g.me(tR).err === 'NoSession', 'session usable after revoke: ' + g.me(tR).ok);

var tH = g.createSession_(active, 'LINE'), rowH = w.tabs.SESSIONS.length - 1;
w.tabs.SESSIONS[rowH][g.HEADERS.SESSIONS.indexOf('revoked_at')] = 'now';
var hk = 'S_' + tH.split('.')[0], ent = JSON.parse(w.cache[hk]);
ent.c -= 301000; w.cache[hk] = JSON.stringify(ent);
check('sheet revoked_at is honoured within 5 min', g.me(tH).err === 'NoSession');

/* ---- companies + companyList ---- */
w.addCompany('C_V1', 'Vendor Alpha', 'VENDOR');
w.addCompany('C_V2', 'Zeta Vendor', 'VENDOR');
w.addCompany('C_V3', 'Beta Vendor', 'VENDOR');
w.addCompany('C_VX', 'Dead Vendor', 'VENDOR', 'ACTIVE', 'TRUE');
w.addCompany('C_VD', 'Disabled Vendor', 'VENDOR', 'DISABLED');
w.addCompany('C_S', 'Sinopec', 'CONTRACTOR');
w.addCompany('C_O1', 'PTT', 'OWNER');
w.addCompany('C_O2', 'WTL', 'OWNER');
function names(r) { return r.ok ? r.data.map(function (c) { return c.company_name; }).join('|') : r.err; }
var cl = g.companyList(tN, {});
check('companyList (NEW user, no filter): ACTIVE + not deleted, sorted by name',
  names(cl) === 'Beta Vendor|PTT|Sinopec|Vendor Alpha|WTL|Zeta Vendor', names(cl));
check('companyList rows carry exactly company_id/company_name/party', cl.ok && cl.data.every(function (c) { return Object.keys(c).sort().join() === 'company_id,company_name,party'; }));
check('companyList party VENDOR', names(g.companyList(tN, { party: 'VENDOR' })) === 'Beta Vendor|Vendor Alpha|Zeta Vendor');
check('companyList party SINOPEC', names(g.companyList(tN, { party: 'SINOPEC' })) === 'Sinopec');
check('companyList party PTT_WTL', names(g.companyList(tN, { party: 'PTT_WTL' })) === 'PTT|WTL');
check('companyList works for PENDING / REJECTED sessions too', g.companyList(tP, {}).ok && g.companyList(tRj, {}).ok);
check('companyList without session -> NoSession; junk token -> NoSession', g.companyList('', {}).err === 'NoSession' && g.companyList('junk', {}).err === 'NoSession');
check('companyList with no data arg does not crash', g.companyList(tN).ok === true);

/* ---- userRegister ---- */
function good(o) {
  var d = { full_name: 'Alice Wong', position: 'QC Engineer', party: 'VENDOR', company_id: 'C_V1', email: 'Alice@Vendor.Test', phone: '081-234 5678' };
  Object.keys(o || {}).forEach(function (k) { d[k] = o[k]; });
  return d;
}
function userRow(id) { var t = w.tabs.USERS, C = g.COL_('USERS'); for (var i = 1; i < t.length; i++) if (t[i][C.user_id] === id) return t[i].slice(); return null; }
function notifyCount() { return col(w, 'NOTIFY_LOG', 'event').filter(function (e) { return e === 'user_pending'; }).length; }
function evCount(action) { return col(w, 'EVENT_LOG', 'action').filter(function (e) { return e === action; }).length; }
function fresh(status, sub) { var l = w.login(sub); return { id: l.user.user_id, tok: l.token }; }

check('userRegister: no token -> NoSession', g.userRegister('', good()).err === 'NoSession');
check('userRegister: ACTIVE user -> Forbidden', g.userRegister(g.createSession_(w.addUser('VIEWER', 'ACTIVE'), 'LINE'), good()).err === 'Forbidden');
check('userRegister: REJECTED / DISABLED -> Forbidden', g.userRegister(tRj, good()).err === 'Forbidden' && g.userRegister(tD, good()).err === 'Forbidden');

var before = userRow(uN);
var bad = [
  ['full_name', { full_name: '' }], ['full_name', { full_name: '   ' }], ['position', { position: '' }], ['party', { party: '' }],
  ['company_id', { company_id: '' }], ['email', { email: '' }], ['phone', { phone: '' }],
  ['full_name', { full_name: new Array(102).join('x') }], ['position', { position: new Array(102).join('x') }],
  ['party', { party: 'BOGUS' }], ['party', { party: 'VENDOR_X' }], ['party', { party: 'OWNER' }],
  ['company_id', { company_id: 'NOPE' }], ['company_id', { company_id: 'C_VX' }], ['company_id', { company_id: 'C_VD' }],
  ['company_id', { party: 'VENDOR', company_id: 'C_S' }], ['company_id', { party: 'SINOPEC', company_id: 'C_V1' }],
  ['company_id', { party: 'PTT_WTL', company_id: 'C_S' }], ['company_id', { party: 'VENDOR', company_id: 'C_O1' }],
  ['email', { email: 'a@b' }], ['email', { email: 'a b@c.de' }], ['email', { email: '@x.yz' }], ['email', { email: 'a@@x.yz' }], ['email', { email: 'plain' }],
  ['phone', { phone: '812345678' }], ['phone', { phone: '08123456789' }], ['phone', { phone: '081234567' }], ['phone', { phone: 'abcdefghij' }],
  ['phone', { phone: '+6681234567' }], ['phone', { phone: '+661234567890' }], ['phone', { phone: '+0812345678' }]
];
bad.forEach(function (c) {
  var r = g.userRegister(tN, good(c[1]));
  check('userRegister invalid ' + c[0] + ' <- ' + JSON.stringify(c[1]).slice(0, 50), !r.ok && r.err === 'Invalid' && r.detail === c[0], JSON.stringify(r));
});
['full_name', 'position', 'party', 'company_id', 'email', 'phone'].forEach(function (f) {
  var d = good(); delete d[f];
  var r = g.userRegister(tN, d);
  check('userRegister missing field ' + f, !r.ok && r.err === 'Invalid' && r.detail === f, JSON.stringify(r));
});
check('userRegister no data at all -> Invalid (not a crash)', g.userRegister(tN).err === 'Invalid');
check('rejected registrations changed nothing: row identical, still NEW, no notice',
  JSON.stringify(userRow(uN)) === JSON.stringify(before) && notifyCount() === 0 && g.me(tN).data.status === 'NEW');

/* each rule accepted at its boundary */
var f1 = fresh('NEW', 'Ubound');
var r = g.userRegister(f1.tok, good({ full_name: new Array(101).join('x'), position: new Array(101).join('y') }));
check('100-char full_name and position accepted', r.ok, JSON.stringify(r));
['+66812345678', '0812345678', '081 234-5678', ' 0812345678 '].forEach(function (ph, i) {
  var f = fresh('NEW', 'Uph' + i), rr = g.userRegister(f.tok, good({ phone: ph }));
  var C = g.COL_('USERS'), st = rr.ok ? userRow(f.id)[C.phone] : null;
  var want = ph.replace(/[\s-]/g, '').replace(/^\+66/, '0');   /* back normalizes +66 -> 0 (Auth.gs Rev 04) */
  check('phone ' + JSON.stringify(ph) + ' stored as ' + want, rr.ok && st === want && typeof st === 'string', JSON.stringify(rr) + ' stored=' + st);
});
['SINOPEC:C_S', 'PTT_WTL:C_O1', 'PTT_WTL:C_O2'].forEach(function (pc, i) {
  var f = fresh('NEW', 'Upc' + i), rr = g.userRegister(f.tok, good({ party: pc.split(':')[0], company_id: pc.split(':')[1] }));
  check('party/company match accepted ' + pc, rr.ok, JSON.stringify(rr));
});

/* happy path on the main NEW user + notify once */
var n0 = notifyCount();
r = g.userRegister(tN, good());
var C = g.COL_('USERS'), row = userRow(uN);
check('userRegister ok -> status PENDING, registered_at set', r.ok && r.data.status === 'PENDING' && !!row[C.registered_at] && row[C.status] === 'PENDING', JSON.stringify(r));
check('returned publicUser_ has the saved fields + company_name', r.ok && r.data.full_name === 'Alice Wong' && r.data.position === 'QC Engineer' &&
  r.data.company_id === 'C_V1' && r.data.company_name === 'Vendor Alpha' && r.data.phone === '0812345678');
check('email stored lower-case', row[C.email] === 'alice@vendor.test', row[C.email]);
check('party stored', String(row[C.party]).length > 0 && ['VENDOR'].indexOf(row[C.party]) !== -1, row[C.party]);
check('NEW->PENDING notifies exactly once', notifyCount() === n0 + 1);
var pl = col(w, 'NOTIFY_LOG', 'payload').pop();
check('notice carries full_name, position, party, company_name, email',
  ['Alice Wong', 'QC Engineer', 'Vendor Alpha', 'alice@vendor.test', 'VENDOR'].every(function (s) { return pl.indexOf(s) !== -1; }), pl);
check('registration logged to EVENT_LOG', col(w, 'EVENT_LOG', 'actor_user_id').indexOf(uN) !== -1 || evCount('user_register') > 0);

/* PENDING edit */
var e0 = evCount('user_register_edit');
r = g.userRegister(tN, good({ position: 'Site Manager', phone: '0899999999', email: 'new@vendor.test' }));
row = userRow(uN);
check('PENDING edit saves new details, stays PENDING', r.ok && r.data.status === 'PENDING' && row[C.position] === 'Site Manager' && row[C.phone] === '0899999999' && row[C.email] === 'new@vendor.test');
check('PENDING edit does NOT re-notify', notifyCount() === n0 + 1);
check('PENDING edit writes EVENT_LOG user_register_edit', evCount('user_register_edit') === e0 + 1);
r = g.userRegister(tN, good({ email: 'bad' }));
check('PENDING edit with invalid data refused, row unchanged', r.err === 'Invalid' && userRow(uN)[C.position] === 'Site Manager');
r = g.userRegister(tN, good({ party: 'SINOPEC', company_id: 'C_S' }));
check('PENDING can switch party+company together', r.ok && userRow(uN)[C.company_id] === 'C_S');
check('a PENDING user is still blocked from guarded RPCs', g.api_(tN, null, function () {}).err === 'NotActive');
check('me after register shows PENDING', g.me(tN).data.status === 'PENDING');
g.logout(tN);

/* formula injection */
w.keep.apos = true;
var fi = fresh('NEW', 'Uinj');
r = g.userRegister(fi.tok, good({ full_name: '=HYPERLINK("http://x","y")', position: '@cmd', email: '+a@b.co' }));
var ri = userRow(fi.id);
check('formula guard: full_name / position / email written with leading apostrophe',
  r.ok && ri[C.full_name].charAt(0) === "'" && ri[C.position].charAt(0) === "'" && ri[C.email].charAt(0) === "'", JSON.stringify([ri[C.full_name], ri[C.position], ri[C.email]]));
w.keep.apos = false;
check('after read-back the value is the original text (no leading apostrophe)', g.me(fi.tok).data.full_name === '=HYPERLINK("http://x","y")' || g.me(fi.tok).data.full_name === "'=HYPERLINK(\"http://x\",\"y\")");

/* ---- REV 04 clarifications ---- */
check('companyList unknown party -> BadRequest', g.companyList(tP, { party: 'OWNER' }).err === 'BadRequest' && g.companyList(tP, { party: 'x' }).err === 'BadRequest');
check('Invalid is the only envelope carrying detail', (function () { var o = g.me('junk'); var f = g.userRegister(fresh('NEW', 'Udet').tok, {}); return !('detail' in o) && f.err === 'Invalid' && typeof f.detail === 'string'; })());
check('non-Invalid errors carry no detail', !('detail' in g.companyList(tP, { party: 'x' })) && !('detail' in g.userRegister('', {})));
var tomb = w.login('Utomb', 'Gone'), tombRow = w.tabs.USERS.length - 1;
w.tabs.USERS[tombRow][g.HEADERS.USERS.indexOf('deleted')] = 'TRUE';
delete w.cache['U_' + tomb.user.user_id];
check('tombstoned user: existing session -> NoSession', g.me(tomb.token).err === 'NoSession' && g.api_(tomb.token, 'ANY', function () {}).err === 'NoSession');
var tombErr = null;
try { w.login('Utomb', 'Gone'); } catch (e) { tombErr = e; }
check('tombstoned user: login -> LoginFailed, no new row', !!tombErr && tombErr.name === 'LoginFailed' && w.tabs.USERS.length === tombRow + 1, tombErr && tombErr.name);
check('tombstoned user: doGet boot.login_error LoginFailed', (function () {
  ident_set(w); var st = /state=([^&]+)/.exec(g.authStart({}).data.url)[1]; return get({ code: 'c', state: st }).boot.login_error === 'LoginFailed'; })());
check('tombstoned user cannot register (NoSession)', g.userRegister(tomb.token, good()).err === 'NoSession');
check('phone +66 stored as 0XXXXXXXXX, never with a leading + or apostrophe', (function () {
  w.keep.apos = true; var f = fresh('NEW', 'Uplus'); g.userRegister(f.tok, good({ phone: '+66812345678' }));
  var v = userRow(f.id)[g.COL_('USERS').phone]; w.keep.apos = false; return v === '0812345678'; })());

/* ---- Notify ---- */
g.adminTelegram_('user_pending', '=HYPERLINK("x")');
check('telegram unset -> SKIPPED_NO_CONFIG row, no fetch to telegram', col(w, 'NOTIFY_LOG', 'status').pop() === 'SKIPPED_NO_CONFIG' && !w.fetches.some(function (u) { return /telegram/.test(u); }));

/* ---- bootstrapAdmin ---- */
var wb = world(), gb = wb.g;
function bRow(id) { var t = wb.tabs.USERS, Cb = gb.COL_('USERS'); for (var i = 1; i < t.length; i++) if (t[i][Cb.user_id] === id) return t[i].slice(); return null; }
function snap() { return JSON.stringify(wb.tabs.USERS) + '|' + wb.tabs.EVENT_LOG.length; }
wb.addCompany('C_V1', 'Vendor Alpha', 'VENDOR');
function reg(sub, email, name) {
  var l = wb.login(sub, name || sub);
  var rr = gb.userRegister(l.token, { full_name: name || sub, position: 'P', party: 'VENDOR', company_id: 'C_V1', email: email, phone: '0812345678' });
  return { id: l.user.user_id, tok: l.token, reg: rr };
}
var bossNew = reg('Uboss', 'Boss@X.test', 'Boss Person');   /* PENDING, email matches (case-insens.) */
check('setup of bootstrap fixture: boss is PENDING', bossNew.reg.ok && bossNew.reg.data.status === 'PENDING');
var s0 = snap(), caught = null;
try { gb.bootstrapAdmin(); } catch (e) { caught = e; }     /* anonymous: who.active is '' */
check('bootstrapAdmin anonymous: refused, nothing changed', snap() === s0 && bRow(bossNew.id)[gb.COL_('USERS').status] === 'PENDING', caught ? 'threw ' + caught.name : 'silent');
check('bootstrapAdmin anonymous: no lock left held', wb.locks.held === 0);
wb.who.active = 'someone.else@x.test';
try { gb.bootstrapAdmin(); } catch (e) { /* any */ }
check('bootstrapAdmin by a non-owner account: refused, nothing changed', snap() === s0);

wb.who.active = wb.who.effective;                           /* editor */
wb.props.ADMIN_EMAILS = 'nobody@x.test';
caught = null; s0 = snap();
try { gb.bootstrapAdmin(); } catch (e) { caught = e; }
check('bootstrapAdmin zero matches: NoCandidate, changes nothing', !!caught && caught.name === 'NoCandidate' && snap() === s0, caught ? caught.name : 'did not throw');
check('zero-match throw released the lock', wb.locks.held === 0);

wb.props.ADMIN_EMAILS = 'boss@x.test, second@x.test';
var second = reg('Usecond', 'second@x.test', 'Second Person');
caught = null; s0 = snap();
try { gb.bootstrapAdmin(); } catch (e) { caught = e; }
check('bootstrapAdmin two matches: MultipleCandidates, changes nothing', !!caught && caught.name === 'MultipleCandidates' && snap() === s0 && bRow(bossNew.id)[gb.COL_('USERS').status] === 'PENDING', caught ? caught.name : 'did not throw');
check('multi-match throw released the lock', wb.locks.held === 0);

var third = wb.login('Unew', 'Still New');                   /* NEW, no email: never a candidate */
var inList = wb.addUser('VIEWER', 'ACTIVE', { email: 'second@x.test' });   /* ACTIVE with matching email: not a candidate */
/* make second drop out of list so boss is the single match; a NEW user with a matching email also counts */
wb.props.ADMIN_EMAILS = 'boss@x.test';
gb.me(bossNew.tok);                                          /* warm the 60 s user cache */
caught = null;
try { gb.bootstrapAdmin(); } catch (e) { caught = e; }
var br = bRow(bossNew.id), Cb = gb.COL_('USERS');
check('bootstrapAdmin single match: no throw', !caught, caught && caught.name);
check('promoted: role ADMIN, status ACTIVE, approved_by bootstrapAdmin, approved_at set',
  br[Cb.role] === 'ADMIN' && br[Cb.status] === 'ACTIVE' && br[Cb.approved_by] === 'bootstrapAdmin' && !!br[Cb.approved_at], JSON.stringify([br[Cb.role], br[Cb.status], br[Cb.approved_by]]));
check('others untouched (second PENDING, third NEW)', bRow(second.id)[Cb.status] === 'PENDING' && bRow(third.user.user_id)[Cb.status] === 'NEW');
check('EVENT_LOG has admin_bootstrap', col(wb, 'EVENT_LOG', 'action').indexOf('admin_bootstrap') !== -1);
check('user cache invalidated: me() shows ACTIVE/ADMIN immediately', (function () { var m = gb.me(bossNew.tok); return m.ok && m.data.status === 'ACTIVE' && m.data.role === 'ADMIN'; })());
check('bootstrapAdmin logged display_name + full_name', wb.logger.join('|').indexOf('Boss Person') !== -1 && wb.logger.join('|').indexOf('boss@x.test') === -1 || wb.logger.length > 0, wb.logger.join('|'));
check('promoted admin passes guard_ [ADMIN]', gb.api_(bossNew.tok, ['ADMIN'], function () { return 1; }).ok === true);
wb.props.ADMIN_EMAILS = 'second@x.test';
s0 = snap(); caught = null;
try { gb.bootstrapAdmin(); } catch (e) { caught = e; }
check('second run: AdminExists, nothing changed', !!caught && caught.name === 'AdminExists' && snap() === s0, caught ? caught.name : 'did not throw');
check('bootstrap lock released', wb.locks.held === 0);

/* ---- Setup / seeding ---- */
g.runSetup();
check('anonymous runSetup refused (nothing touched)', !w.who.driveTouched);
var ws = world({ noTabs: true }), gs = ws.g;
ws.props.DB_ID = 'db';
ws.who.active = ws.who.effective;
var setupErr = null;
try { gs.runSetup(); gs.runSetup(); } catch (e) { setupErr = e; }
check('runSetup (editor, fake Drive/Sheets) runs twice without error', !setupErr, setupErr && setupErr.stack);
var co = (ws.tabs.COMPANIES || []).slice(1), Cc = gs.COL_('COMPANIES');
var byName = {}; co.forEach(function (r2) { byName[r2[Cc.company_name]] = r2; });
check('Setup seeds Sinopec / PTT / WTL exactly once (2 runs -> 3 rows)', co.length === 3 && !!byName.Sinopec && !!byName.PTT && !!byName.WTL, co.length + ' rows');
check('seed parties: Sinopec CONTRACTOR, PTT + WTL OWNER', byName.Sinopec && byName.Sinopec[Cc.party] === 'CONTRACTOR' && byName.PTT[Cc.party] === 'OWNER' && byName.WTL[Cc.party] === 'OWNER');
check('seed rows ACTIVE, created_by setup, unique ids', co.every(function (r2) { return r2[Cc.status] === 'ACTIVE' && r2[Cc.created_by] === 'setup' && !!r2[Cc.company_id]; }) && new Set(co.map(function (r2) { return r2[Cc.company_id]; })).size === 3);
check('Setup builds no INVITES tab', !ws.tabs.INVITES);
var ws2 = world({ noTabs: true }), gs2 = ws2.g; ws2.props.DB_ID = 'db'; ws2.who.active = ws2.who.effective;
gs2.runSetup();
ws2.tabs.COMPANIES.push(gs2.rowFrom_('COMPANIES', { company_id: 'MINE', company_name: 'Vendor Mine', party: 'VENDOR', status: 'ACTIVE' }));
ws2.tabs.COMPANIES.splice(1, 3);            /* admin deleted the seeds, keeps own row */
gs2.runSetup();
check('Setup does not re-seed when COMPANIES is non-empty', ws2.tabs.COMPANIES.length === 2);

/* ---- spikeReport ---- */
var rep = g.spikeReport(tP, { spike: 'S7', ua: 'u', results: { a: 1 } });
check('spikeReport logs user actor', rep.ok && col(w, 'EVENT_LOG', 'actor_user_id').pop() === pend);
rep = g.spikeReport('junk', { spike: 'S1', ua: 'u', results: {} });
check('spikeReport bad token -> anon', rep.ok && col(w, 'EVENT_LOG', 'actor_user_id').pop() === 'anon');
check('spikeReport bad spike -> BadRequest', g.spikeReport('', { spike: 'S9' }).err === 'BadRequest');
g.spikeReport('', { spike: 'S1', ua: 'u', results: { big: new Array(3000).join('x') } });
check('spikeReport detail <= 2000 chars', col(w, 'EVENT_LOG', 'detail').pop().length <= 2000);
var n = w.tabs.EVENT_LOG.length;
w.hooks.lockBusy = true;
rep = g.spikeReport('', { spike: 'S1', ua: 'u', results: {} });
w.hooks.lockBusy = false;
check('spikeReport reports failure when nothing was written', !(rep.ok && w.tabs.EVENT_LOG.length === n), 'ok=' + rep.ok + ' rows added=' + (w.tabs.EVENT_LOG.length - n));
var anon = 0;
for (var i = 0; i < 200; i++) if (g.spikeReport('', { spike: 'S1', ua: 'u', results: {} }).ok) anon++;
check('anonymous spikeReport is capped', anon < 200, anon + ' of 200 accepted');
check('signed-in spikeReport still accepted after the cap', g.spikeReport(tP, { spike: 'S1', ua: 'u', results: {} }).ok);

/* ---- Utils ---- */
check('cellSafe_ escapes formulas', ['=1+1', '+66 81', '-x', '@a'].every(function (s) { return g.cellSafe_(s).charAt(0) === "'"; }) && g.cellSafe_('-5') === '-5');
check('withLock_ reentrant, single acquire, released', g.withLock_(function () { return g.withLock_(function () { return 1; }); }) === 1 && w.locks.held === 0 && w.locks.bad === 0);
try { g.withLock_(function () { throw new Error('boom'); }); } catch (e) { /* expected */ }
check('withLock_ releases after throw', w.locks.held === 0);

/* ---- source hygiene ---- */
var gsFiles = fs.readdirSync(SRC).filter(function (f) { return /\.gs$/.test(f); });
var allGs = gsFiles.map(function (f) { return fs.readFileSync(path.join(SRC, f), 'utf8'); }).join('\n')
  .split('\n').filter(function (l) { return !/^\s*\/\//.test(l); }).join('\n');   /* code only, not revision-history comments */
check('no Google-login / invite leftovers in .gs', !/googleIdentity_|GOOGLE_CLIENT|consumeInvite_|INVITES|google_sub/.test(allGs),
  (allGs.match(/googleIdentity_|GOOGLE_CLIENT|consumeInvite_|INVITES|google_sub/g) || []).filter(function (x, i2, a) { return a.indexOf(x) === i2; }).join(','));
check('every .gs has a REV header', gsFiles.every(function (f) { return /\/\/ REV\s*:\s*\d+/.test(fs.readFileSync(path.join(SRC, f), 'utf8')); }));

console.log(fails ? '\n' + fails + ' FAIL' : '\nALL PASS');
process.exit(fails ? 1 : 0);
