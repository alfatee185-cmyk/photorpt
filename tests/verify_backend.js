/*
 * Offline backend checks: loads src/*.gs into a node vm with in-memory GAS fakes.
 * Usage: node tests/verify_backend.js        (exit 1 on any FAIL)
 * Fakes do NOT reproduce Sheets type coercion, real locking or real OAuth.
 */
var fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
var SRC = path.join(__dirname, '..', 'src'), fails = 0;

function check(name, ok, info) {
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (info ? '  — ' + info : ''));
}

function world() {
  var tabs = {}, cache = {}, hooks = {}, fetches = [], locks = { held: 0, bad: 0 };
  var props = { SESSION_HMAC_SECRET: 'test-secret', EXEC_URL: 'https://x.test/exec', DB_ID: 'db',
    LINE_LOGIN_CHANNEL_ID: 'lid', LINE_LOGIN_CHANNEL_SECRET: 's', GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 's' };
  function sheet(name) {
    var rows = tabs[name];
    function lit(v) { return typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v; }
    return {
      getDataRange: function () { return { getValues: function () { return rows.map(function (r) { return r.slice(); }); } }; },
      getLastRow: function () { return rows.length; },
      getMaxRows: function () { return Math.max(1000, rows.length); },
      insertRowsAfter: function () {},
      getRange: function (r, c) {
        return {
          setValues: function (v) { v.forEach(function (row, i) { rows[r - 1 + i] = row.map(lit); }); return this; },
          setValue: function (v) { rows[r - 1][c - 1] = v; return this; },
          setNumberFormat: function () { return this; }
        };
      }
    };
  }
  var who = { active: '', effective: 'owner@x.test' };
  var g = {
    Session: { getActiveUser: function () { return { getEmail: function () { return who.active; } }; },
      getEffectiveUser: function () { return { getEmail: function () { return who.effective; } }; } },
    DriveApp: { getRootFolder: function () { who.driveTouched = true; return {}; }, getFolderById: function () { who.driveTouched = true; return {}; } },
    console: { log: function () {}, warn: function () {}, error: function () {} },
    PropertiesService: { getScriptProperties: function () { return { getProperties: function () { return props; } }; } },
    CacheService: { getScriptCache: function () { return {
      get: function (k) { var v = cache.hasOwnProperty(k) ? cache[k] : null; if (hooks.afterGet) hooks.afterGet(k); return v; },
      put: function (k, v) { cache[k] = v; }, remove: function (k) { delete cache[k]; } }; } },
    LockService: { getScriptLock: function () { return {
      tryLock: function () { if (hooks.lockBusy) return false; if (locks.held) locks.bad++; locks.held++; return true; },
      releaseLock: function () { locks.held--; } }; } },
    SpreadsheetApp: { flush: function () {}, openById: function () { return {
      getSheetByName: function (n) { return tabs[n] ? sheet(n) : null; } }; } },
    Utilities: {
      getUuid: function () { return crypto.randomUUID(); },
      formatDate: function (d) { return new Date(d.getTime() + 25200000).toISOString().slice(0, 19) + '+07:00'; },
      computeHmacSha256Signature: function (s, k) { return Array.from(crypto.createHmac('sha256', k).update(s).digest()); },
      computeDigest: function (a, s) { return Array.from(crypto.createHash('sha256').update(s).digest()); },
      DigestAlgorithm: {}, Charset: {}
    },
    UrlFetchApp: { fetch: function (url) {
      fetches.push(url);
      return { getResponseCode: function () { return 200; }, getContentText: function () { return '{}'; } };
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
  Object.keys(g.HEADERS).forEach(function (n) { tabs[n] = [g.HEADERS[n].slice()]; });
  function addUser(role, status) {
    var id = crypto.randomUUID();
    tabs.USERS.push(g.rowFrom_('USERS', { user_id: id, auth_provider: 'LINE', line_user_id: 'U' + id, display_name: 'T', role: role, status: status }));
    return id;
  }
  return { g: g, who: who, tabs: tabs, cache: cache, hooks: hooks, fetches: fetches, locks: locks, props: props, addUser: addUser };
}

function col(w, tab, name) { return w.tabs[tab].slice(1).map(function (r) { return r[w.g.HEADERS[tab].indexOf(name)]; }); }

/* ---- router ---- */
var w = world(), g = w.g;
function get(p) { return g.doGet({ parameter: p }); }
var ping = JSON.parse(get({ page: 'ping' }).text);
check('router ping', ping.ok && ping.data.app === 'PhotoRpt' && !!ping.data.ts);
var b = get({}).boot;
check('router default boot has all keys', ['exec_url', 'token', 'user', 'pending', 'login_error'].every(function (k) { return k in b; }));
b = get({ page: 'join', co: 'TESTCO', k: 'TESTKEY' }).boot;
check('router join co/k -> pending {c,k}', b.pending.c === 'TESTCO' && b.pending.k === 'TESTKEY');
b = get({ r: 'PR-BV5.8-MEC-0001', q: 'abc' }).boot;
check('router r/q -> pending', b.pending.r === 'PR-BV5.8-MEC-0001' && b.pending.q === 'abc');
check('router drops unsafe pending', !get({ r: '<script>', q: 'a b' }).boot.pending.r);
check('router unknown state -> LoginExpired', get({ code: 'x', state: 'L_nope' }).boot.login_error === 'LoginExpired');

/* ---- guard / sessions ---- */
var active = w.addUser('VIEWER', 'ACTIVE'), pend = w.addUser('', 'PENDING');
var tA = g.createSession_(active, 'LINE'), tP = g.createSession_(pend, 'LINE');
check('me with valid token', g.me(tA).ok && g.me(tA).data.user_id === active);
check('me for PENDING user allowed', g.me(tP).ok);
check('guard_ null roles: PENDING -> NotActive', g.api_(tP, null, function () {}).err === 'NotActive');
check('guard_ role list: VIEWER -> Forbidden', g.api_(tA, ['ADMIN'], function () {}).err === 'Forbidden');
check('tampered signature -> NoSession', g.me(tA.slice(0, -1) + (tA.slice(-1) === '0' ? '1' : '0')).err === 'NoSession');
check('logout revokes', g.logout(tA).ok && g.me(tA).err === 'NoSession');
delete w.cache['S_' + tA.split('.')[0]];
check('revoked stays revoked after cache eviction', g.me(tA).err === 'NoSession');

/* logout lands while another request of the same session is between cache read and cache write */
var tR = g.createSession_(active, 'LINE'), sid = tR.split('.')[0];
w.hooks.afterGet = function (k) { if (k === 'S_' + sid) { w.hooks.afterGet = null; g.revokeSession_(sid); } };
g.me(tR);
check('revoke survives an in-flight request', g.me(tR).err === 'NoSession', 'session usable after revoke: ' + g.me(tR).ok);

/* revoked_at set by hand in the sheet (sheet = truth) */
var tH = g.createSession_(active, 'LINE'), rowH = w.tabs.SESSIONS.length - 1;
w.tabs.SESSIONS[rowH][g.HEADERS.SESSIONS.indexOf('revoked_at')] = 'now';
var hk = 'S_' + tH.split('.')[0], ent = JSON.parse(w.cache[hk]);
ent.c -= 301000; w.cache[hk] = JSON.stringify(ent);   /* pretend 5 min passed */
check('sheet revoked_at is honoured within 5 min', g.me(tH).err === 'NoSession');

/* ---- spikeReport ---- */
var r = g.spikeReport(tP, { spike: 'S7', ua: 'u', results: { a: 1 } });
check('spikeReport logs user actor', r.ok && col(w, 'EVENT_LOG', 'actor_user_id').pop() === pend);
r = g.spikeReport('junk', { spike: 'S1', ua: 'u', results: {} });
check('spikeReport bad token -> anon', r.ok && col(w, 'EVENT_LOG', 'actor_user_id').pop() === 'anon');
check('spikeReport bad spike -> BadRequest', g.spikeReport('', { spike: 'S9' }).err === 'BadRequest');
g.spikeReport('', { spike: 'S1', ua: 'u', results: { big: new Array(3000).join('x') } });
check('spikeReport detail <= 2000 chars', col(w, 'EVENT_LOG', 'detail').pop().length <= 2000);
var n = w.tabs.EVENT_LOG.length;
w.hooks.lockBusy = true;
r = g.spikeReport('', { spike: 'S1', ua: 'u', results: {} });
w.hooks.lockBusy = false;
check('spikeReport reports failure when nothing was written', !(r.ok && w.tabs.EVENT_LOG.length === n),
  'ok=' + r.ok + ' rows added=' + (w.tabs.EVENT_LOG.length - n));

/* ---- Notify ---- */
g.adminTelegram_('user_pending', '=HYPERLINK("x")');
check('telegram unset -> SKIPPED_NO_CONFIG row, no fetch', col(w, 'NOTIFY_LOG', 'status').pop() === 'SKIPPED_NO_CONFIG' && w.fetches.length === 0);

/* ---- Setup / Auth rules ---- */
g.runSetup();
check('anonymous runSetup refused (nothing touched)', !w.who.driveTouched);
var big = '103456789012345678901';
check('rowFrom_ writes google_sub as a string', g.rowFrom_('USERS', { google_sub: big })[g.HEADERS.USERS.indexOf('google_sub')] === big);
check('google_sub column gets text format', g.TEXT_COLS.USERS.indexOf('google_sub') !== -1);
var inv = function (exp) {
  w.tabs.INVITES.length = 1;
  w.tabs.INVITES.push(g.rowFrom_('INVITES', { company_id: 'C1', role: 'VENDOR', invite_key: 'K', expires_at: exp, max_uses: 5, use_count: 0 }));
  return g.consumeInvite_('C1', 'K');
};
check('invite: blank expiry valid, past/unparsable refused', !!inv('') && !inv('2000-01-01T00:00:00+07:00') && !inv('soon'));
var anon = 0;
for (var i = 0; i < 200; i++) if (g.spikeReport('', { spike: 'S1', ua: 'u', results: {} }).ok) anon++;
check('anonymous spikeReport is capped', anon < 200, anon + ' of 200 accepted');
check('signed-in spikeReport still accepted after the cap', g.spikeReport(tP, { spike: 'S1', ua: 'u', results: {} }).ok);

/* ---- Utils ---- */
check('cellSafe_ escapes formulas', ['=1+1', '+66 81', '-x', '@a'].every(function (s) { return g.cellSafe_(s).charAt(0) === "'"; }) && g.cellSafe_('-5') === '-5');
check('withLock_ reentrant, single acquire, released', g.withLock_(function () { return g.withLock_(function () { return 1; }); }) === 1 && w.locks.held === 0 && w.locks.bad === 0);
try { g.withLock_(function () { throw new Error('boom'); }); } catch (e) { /* expected */ }
check('withLock_ releases after throw', w.locks.held === 0);

console.log(fails ? '\n' + fails + ' FAIL' : '\nALL PASS');
process.exit(fails ? 1 : 0);
