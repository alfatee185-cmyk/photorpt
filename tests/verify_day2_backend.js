/*
 * Offline backend checks for Day 2 (docs/contracts/day2-interface.md REV 02).
 * Loads src/*.gs into a node vm with in-memory GAS fakes (Sheets, Drive, Mail, LINE push).
 * Usage: node tests/verify_day2_backend.js        (exit 1 on any FAIL)
 * Fakes do NOT reproduce Sheets type coercion, real locking, real Drive or real LINE/Mail.
 * Written from the contract. Internal names used: normLoc_, allocNo_, ensureFolder_, notifyUser_.
 */
process.env.TZ = 'Asia/Bangkok';                  /* = appsscript.json timeZone */
var fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
var SRC = path.join(__dirname, '..', 'src'), fails = 0, passes = 0;

function check(name, ok, info) {
  if (ok) passes++; else fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (!ok && info !== undefined ? '  — ' + String(info).slice(0, 300) : ''));
}
function section(name, fn) {
  console.log('\n== ' + name);
  try { fn(); } catch (e) { check(name + ': section crashed', false, e && e.stack); }
}
var J = JSON.stringify;

function world(opt) {
  opt = opt || {};
  var tabs = {}, cache = {}, hooks = {}, fetches = [], mails = [], logs = [], locks = { held: 0, bad: 0 };
  var clock = { now: Date.parse('2026-12-07T03:00:00.000Z'), frozen: false };
  var mail = { quota: 100, fail: false }, line = { code: 200, fail: false };
  var props = { SESSION_HMAC_SECRET: 'test-secret', EXEC_URL: 'https://exec.secret.test/macros/s/SECRETDEPLOY/exec', DB_ID: 'db',
    LINE_LOGIN_CHANNEL_ID: 'lid', LINE_LOGIN_CHANNEL_SECRET: 's', LINE_MSG_TOKEN: 'LINETOKEN-SECRET-123',
    ADMIN_EMAILS: 'boss@x.test', ROOT_FOLDER_ID: 'ROOT', SYSTEM_FOLDER_ID: 'SYS', BACKUP_FOLDER_ID: 'BAK',
    RFI_FOLDER_ID: 'RFI', REPORTS_FOLDER_ID: 'REPORTS' };

  /* ---- Drive fake: a real tree so duplicates and moves are visible ---- */
  var nodes = {}, seq = 0, drive = { fail: false, creates: 0 };
  function die() { if (drive.fail) throw new Error('Service error: Drive'); if (hooks.driveCall) hooks.driveCall(); }
  function iter(list) { var i = 0; return { hasNext: function () { return i < list.length; }, next: function () { return list[i++]; } }; }
  function node(id, name, parent) {
    var n = { id: id, name: name, parent: parent, trashed: false };
    n.api = {
      getId: function () { return n.id; },
      getName: function () { die(); return n.name; },
      setName: function (x) { die(); n.name = x; return n.api; },
      createFolder: function (x) { die(); drive.creates++; if (hooks.beforeCreate) hooks.beforeCreate(x); return node('F' + (++seq), x, n.id).api; },
      getFolders: function () { die(); return iter(kids(n.id)); },
      getFoldersByName: function (x) { die(); return iter(kids(n.id).filter(function (f) { return f.getName() === x; })); },
      getParents: function () { die(); return iter(n.parent ? [nodes[n.parent].api] : []); },
      moveTo: function (dest) { die(); n.parent = dest.getId(); return n.api; },
      addFolder: function (f) { die(); nodes[f.getId()].parent = n.id; return n.api; },
      removeFolder: function () { die(); return n.api; },
      isTrashed: function () { return n.trashed; },
      setTrashed: function (v) { n.trashed = v; return n.api; }
    };
    nodes[id] = n;
    return n;
  }
  function kids(id) { return Object.keys(nodes).filter(function (k) { return nodes[k].parent === id && !nodes[k].trashed; }).map(function (k) { return nodes[k].api; }); }
  node('MYDRIVE', 'My Drive', null); node('ROOT', 'PhotoRpt', 'MYDRIVE'); node('SYS', '_system', 'ROOT');
  node('BAK', 'backups', 'SYS'); node('RFI', '_rfi', 'ROOT'); node('REPORTS', 'reports', 'ROOT');
  function pathOf(id) { var p = []; while (id && id !== 'REPORTS' && nodes[id]) { p.unshift(nodes[id].name); id = nodes[id].parent; } return (id === 'REPORTS' ? 'reports/' : '??/') + p.join('/'); }

  function sheet(name) {
    var rows = tabs[name];
    function lit(v) { return typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v; }
    return {
      getName: function () { return name; },
      getDataRange: function () { return { getValues: function () { return rows.map(function (r) { return r.slice(); }); } }; },
      getLastRow: function () { return rows.length; },
      getMaxRows: function () { return Math.max(1000, rows.length); },
      getLastColumn: function () { return rows[0] ? rows[0].length : 1; },
      insertRowsAfter: function () {}, setFrozenRows: function () {},
      getRange: function (r, c, nr, nc) {
        return {
          getValues: function () { var o = []; for (var i = 0; i < (nr || 1); i++) { var src = rows[r - 1 + i] || [], line_ = []; for (var j = 0; j < (nc || 1); j++) line_.push(src[c - 1 + j] === undefined ? '' : src[c - 1 + j]); o.push(line_); } return o; },
          setFontWeight: function () { return this; },
          setValues: function (v) { v.forEach(function (row, i) { var cur = rows[r - 1 + i] ? rows[r - 1 + i].slice() : []; row.forEach(function (x, j) { cur[c - 1 + j] = lit(x); }); rows[r - 1 + i] = cur; }); return this; },
          setValue: function (v) { rows[r - 1][c - 1] = lit(v); return this; },
          setNumberFormat: function () { return this; }
        };
      }
    };
  }

  var who = { active: '', effective: 'owner@x.test' };
  var RealDate = Date;
  function FakeDate(a, b, c, d, e, f, h) {
    if (!(this instanceof FakeDate)) return new RealDate(clock.now).toString();
    if (arguments.length === 0) return new RealDate(clock.now);
    if (arguments.length === 1) return new RealDate(a);
    return new RealDate(a, b, c || 1, d || 0, e || 0, f || 0, h || 0);
  }
  FakeDate.prototype = RealDate.prototype; FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;
  FakeDate.now = function () { return clock.now; };

  var g = {
    Date: FakeDate,
    Session: { getActiveUser: function () { return { getEmail: function () { return who.active; } }; },
      getEffectiveUser: function () { return { getEmail: function () { return who.effective; } }; } },
    DriveApp: { getRootFolder: function () { return nodes.MYDRIVE.api; },
      getFolderById: function (id) { die(); if (!nodes[id]) throw new Error('No item with the given ID'); return nodes[id].api; },
      getFileById: function () { return { moveTo: function () {} }; } },
    ScriptApp: { getProjectTriggers: function () { return []; },
      newTrigger: function () { var b = { timeBased: function () { return b; }, everyMinutes: function () { return b; }, create: function () {} }; return b; },   /* Day 5 trigger */
      getService: function () { return { getUrl: function () { return ''; } }; } },
    Logger: { log: function () { logs.push([].join.call(arguments, ' ')); } },
    console: { log: function () { logs.push([].join.call(arguments, ' ')); }, warn: function () { logs.push([].join.call(arguments, ' ')); }, error: function () { logs.push([].join.call(arguments, ' ')); } },
    PropertiesService: { getScriptProperties: function () { return { getProperties: function () { return props; },
      getProperty: function (k) { return props.hasOwnProperty(k) ? props[k] : null; }, setProperty: function (k, v) { props[k] = v; } }; } },
    CacheService: { getScriptCache: function () { return {
      get: function (k) { return cache.hasOwnProperty(k) ? cache[k] : null; },
      put: function (k, v) { cache[k] = v; }, remove: function (k) { delete cache[k]; },
      removeAll: function (ks) { ks.forEach(function (k) { delete cache[k]; }); } }; } },
    LockService: { getScriptLock: function () { return {
      tryLock: function () { if (hooks.lockBusy) return false; if (locks.held) locks.bad++; locks.held++; return true; },
      waitLock: function () { locks.held++; },
      releaseLock: function () { locks.held--; } }; } },
    SpreadsheetApp: { flush: function () {}, openById: function () { return {
      getSheetByName: function (n) { return tabs[n] ? sheet(n) : null; },
      insertSheet: function (n) { tabs[n] = []; return sheet(n); }, setSpreadsheetTimeZone: function () {},
      getSheets: function () { return Object.keys(tabs).map(sheet); }, deleteSheet: function () {} }; } },
    Utilities: {
      getUuid: function () { return crypto.randomUUID(); },
      sleep: function () {},
      formatDate: function (d, tz, pat) {
        var s = new RealDate(d.getTime() + 25200000).toISOString();     /* Asia/Bangkok */
        var map = { yyyy: s.slice(0, 4), MM: s.slice(5, 7), dd: s.slice(8, 10), HH: s.slice(11, 13), mm: s.slice(14, 16), ss: s.slice(17, 19), SSS: s.slice(20, 23), XXX: '+07:00', Z: '+0700' };
        return String(pat || "yyyy-MM-dd'T'HH:mm:ssXXX").replace(/'([^']*)'|yyyy|SSS|XXX|MM|dd|HH|mm|ss|Z/g, function (m, q) { return q !== undefined ? q : map[m]; });
      },
      computeHmacSha256Signature: function (s, k) { return Array.from(crypto.createHmac('sha256', k).update(s).digest()); },
      computeDigest: function (a, s) { return Array.from(crypto.createHash('sha256').update(s).digest()); },
      DigestAlgorithm: {}, Charset: {}
    },
    MailApp: {
      getRemainingDailyQuota: function () { return mail.quota; },
      sendEmail: function (a, b, c, d) {
        if (mail.fail) { var e = new Error('Mail failed for ' + props.EXEC_URL); e.name = 'MailError'; throw e; }
        var m = typeof a === 'object' ? a : { to: a, subject: b, body: c, opts: d };
        mails.push({ to: m.to, subject: m.subject, body: String(m.body || m.htmlBody || ''), lockHeld: locks.held });
      }
    },
    UrlFetchApp: { fetch: function (url, o) {
      var f = { url: url, opts: o || {}, lockHeld: locks.held }; fetches.push(f);
      if (/message\/push/.test(url)) {
        if (line.fail) { var e = new Error('Address unavailable ' + url + ' ' + props.LINE_MSG_TOKEN); e.name = 'FetchError'; throw e; }
        if (line.code !== 200 && !(o && o.muteHttpExceptions)) throw new Error('Request failed ' + line.code + ' ' + props.LINE_MSG_TOKEN);
        return { getResponseCode: function () { return line.code; }, getContentText: function () { return '{"message":"x ' + props.LINE_MSG_TOKEN + '"}'; } };
      }
      return { getResponseCode: function () { return 200; }, getContentText: function () { return '{}'; } };
    } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (t) { return { text: t, setMimeType: function () { return this; } }; } },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 1 } }
  };
  vm.createContext(g);
  var dir = opt.src || SRC;
  var srcs = fs.readdirSync(dir).filter(function (f) { return /\.gs$/.test(f); });
  if (opt.reverse) srcs.reverse();                /* file load order is not guaranteed in GAS */
  srcs.forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), g, { filename: f }); });

  function runSetup() { who.active = who.effective; g.runSetup(); who.active = ''; resetMemo(); }
  /* every google.script.run call is a fresh execution: drop per-execution memos */
  function resetMemo() {
    Object.keys(g).forEach(function (k) { if (typeof g[k] === 'function' && g[k]._memo !== undefined) delete g[k]._memo; });
  }
  var w = { g: g, tabs: tabs, cache: cache, hooks: hooks, fetches: fetches, mails: mails, logs: logs, locks: locks, props: props,
    clock: clock, mail: mail, line: line, nodes: nodes, drive: drive, kids: kids, pathOf: pathOf, who: who, runSetup: runSetup, resetMemo: resetMemo };

  w.tick = function (ms) { clock.now += ms === undefined ? 2000 : ms; };
  /* call a public RPC as a new execution; a missing function is a FAIL, not a crash */
  w.guard = function (token) { resetMemo(); return g.api_(token, null, function () { return 1; }); };
  w.rpc = function (fn, token, data) {
    resetMemo();
    if (typeof g[fn] !== 'function') return { ok: false, err: 'MISSING_FUNCTION ' + fn };
    try { return g[fn](token, data); } catch (e) { return { ok: false, err: 'THREW ' + (e && e.message) }; }
  };
  w.row = function (tab, key, val) {
    var C = g.COL_(tab), t = tabs[tab];
    for (var i = 1; i < t.length; i++) if (String(t[i][C[key]]) === String(val)) return g.objFrom_(tab, t[i]);
    return null;
  };
  w.rows = function (tab) { return (tabs[tab] || []).slice(1).map(function (r) { return g.objFrom_(tab, r); }); };
  w.set = function (tab, key, val, field, v) {
    var C = g.COL_(tab), t = tabs[tab];
    for (var i = 1; i < t.length; i++) if (String(t[i][C[key]]) === String(val)) t[i][C[field]] = v;
    Object.keys(cache).forEach(function (k) { if (k.indexOf('U_') === 0) delete cache[k]; });
  };
  w.addCompany = function (id, name, short_, party, status, deleted) {
    tabs.COMPANIES.push(g.rowFrom_('COMPANIES', { company_id: id, company_name: name, short_code: short_, party: party, status: status || 'ACTIVE', deleted: deleted || '' }));
    resetMemo();
  };
  w.addUser = function (role, status, extra) {
    var id = crypto.randomUUID(), o = { user_id: id, line_user_id: 'U' + id, display_name: 'D', full_name: 'Name ' + id.slice(0, 4),
      position: 'Pos', party: role === 'VIEWER' || role === 'ADMIN' ? '' : role, role: role, status: status, email: id.slice(0, 8) + '@u.test', phone: '0812345678', line_friend: 'TRUE' };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    tabs.USERS.push(g.rowFrom_('USERS', o));
    resetMemo();
    var token = g.createSession_(id, 'LINE');
    return { id: id, token: token };
  };
  if (!opt.noSetup) {
    runSetup();
    w.addCompany('C_VA', 'Vendor Alpha', 'VALPHA', 'VENDOR');
    w.addCompany('C_VB', 'Vendor Beta', 'VBETA', 'VENDOR');
    w.addCompany('C_CT', 'Contractor Co', 'CTCO', 'CONTRACTOR');
    w.addCompany('C_OW', 'Owner Co', 'OWCO', 'OWNER');
    w.addCompany('C_IN', 'Sleeping Vendor', 'SLEEP', 'VENDOR', 'INACTIVE');
    w.addCompany('C_DEL', 'Gone Vendor', 'GONE', 'VENDOR', 'ACTIVE', 'TRUE');
    w.admin = w.addUser('ADMIN', 'ACTIVE', { company_id: 'C_CT', full_name: 'Admin Person' });
    w.vA = w.addUser('VENDOR', 'ACTIVE', { company_id: 'C_VA', full_name: 'Vera Alpha' });
    w.vA2 = w.addUser('VENDOR', 'ACTIVE', { company_id: 'C_VA', full_name: 'Alan Alpha' });
    w.vB = w.addUser('VENDOR', 'ACTIVE', { company_id: 'C_VB', full_name: 'Ben Beta' });
    w.ct = w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT' });
    w.ow = w.addUser('OWNER', 'ACTIVE', { company_id: 'C_OW' });
    w.vw = w.addUser('VIEWER', 'ACTIVE', { company_id: 'C_OW' });
  }
  w.disciplines = function () { var C = g.COL_('MASTER_PKG'); return (tabs.MASTER_PKG || []).slice(1).map(function (r) { return String(r[C.discipline]); }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }); };
  return w;
}

function uuid() { return crypto.randomUUID(); }
function rep(w, over) {
  var d = { report_id: uuid(), station_kp: 'KP12+345', discipline: w.disciplines()[0], title: 'Weld inspection', system_package: '', inspection_at: '', remarks: '' };
  Object.keys(over || {}).forEach(function (k) { d[k] = over[k]; });
  return d;
}
function create(w, u, over) { w.tick(); return w.rpc('reportCreate', u.token, rep(w, over)); }
function update(w, u, obj, over) {
  var d = { report_id: obj.report_id, station_kp: obj.station_kp, discipline: obj.discipline, title: obj.title,
    system_package: obj.system_package, inspection_at: obj.inspection_at, remarks: obj.remarks, updated_at: obj.updated_at };
  Object.keys(over || {}).forEach(function (k) { d[k] = over[k]; });
  w.tick();
  return w.rpc('reportUpdate', u.token, d);
}
var NO_RE = /^PR-([A-Z0-9.+-]{1,20})-([A-Z0-9]{2,5})-(\d{4,})$/;
function isForbidden(r) { return !!r && r.ok === false && r.err === 'Forbidden'; }
function invalid(r, field) { return !!r && r.ok === false && r.err === 'Invalid' && r.detail === field; }
function evs(w, action) { return w.rows('EVENT_LOG').filter(function (e) { return e.action === action; }); }
function snapshot(w) { return J([w.tabs.USERS, w.tabs.COMPANIES]); }

var ADMIN_RPCS = [
  ['userList', function () { return {}; }],
  ['userApprove', function (w) { return { user_id: w.pend.id }; }],
  ['userReject', function (w) { return { user_id: w.pend.id }; }],
  ['userUpdate', function (w) { return { user_id: w.vB.id, full_name: 'Hacked', position: 'x', role: 'VIEWER', company_id: 'C_VB', email: 'h@x.co', phone: '0812345678', status: 'DISABLED' }; }],
  ['companyAdminList', function () { return {}; }],
  ['companySave', function () { return { company_name: 'Evil Co', short_code: 'EVIL', party: 'VENDOR', status: 'ACTIVE' }; }]
];

section('schema + setup', function () {
  var w = world(), g = w.g;
  var want = {
    REPORT_SIGNERS: 'rs_id report_id step user_id added_by added_at deleted',
    WATCHERS: 'watch_id user_id scope_type scope_value created_by created_at deleted',
    REPORT_NOS: 'report_no report_id issued_at issued_by retired_at'
  };
  Object.keys(want).forEach(function (t) {
    check('tab ' + t + ' has the spec §5.3 columns', J(g.HEADERS[t]) === J(want[t].split(' ')), J(g.HEADERS[t]));
    check('tab ' + t + ' created by runSetup', !!w.tabs[t]);
  });
  var txt = { REPORTS: ['report_id', 'report_no', 'station_kp', 'system_package', 'discipline', 'title', 'remarks'],
    REPORT_SIGNERS: ['rs_id', 'report_id', 'user_id'], WATCHERS: ['watch_id', 'user_id', 'scope_value'], REPORT_NOS: ['report_no', 'report_id'] };
  Object.keys(txt).forEach(function (t) {
    var miss = txt[t].filter(function (c) { return (g.TEXT_COLS[t] || []).indexOf(c) === -1; });
    check('TEXT_COLS ' + t + ' covers id/number/free-text columns', !miss.length, 'missing ' + miss.join(','));
  });
  var cfg = {}; w.rows('CONFIG').forEach(function (r) { cfg[r.key] = String(r.value); });
  check('CONFIG photo_max_px=1280, photo_jpeg_q=0.7', cfg.photo_max_px === '1280' && cfg.photo_jpeg_q === '0.7', J([cfg.photo_max_px, cfg.photo_jpeg_q]));
  var loc = w.rows('MASTER_LOC').length, pkg = w.rows('MASTER_PKG').length;
  check('runSetup seeds MASTER_LOC and MASTER_PKG', loc > 0 && pkg > 0, 'loc=' + loc + ' pkg=' + pkg);
  var co = w.rows('COMPANIES').length;
  w.runSetup();
  check('second runSetup adds no master / company rows', w.rows('MASTER_LOC').length === loc && w.rows('MASTER_PKG').length === pkg && w.rows('COMPANIES').length === co);
  w.tabs.MASTER_LOC.splice(1);
  w.tabs.MASTER_PKG.splice(2);
  w.runSetup();
  check('empty MASTER_LOC re-seeded, non-empty MASTER_PKG left alone', w.rows('MASTER_LOC').length === loc && w.rows('MASTER_PKG').length === 1);
  var wr = world({ reverse: true });
  check('works with reversed .gs load order', wr.rows('MASTER_PKG').length === pkg && create(wr, wr.vA).ok === true);
  check('no lock left held after setup', w.locks.held === 0);
});

section('admin RPCs refused for non-admins', function () {
  var w = world();
  w.pend = w.addUser('VENDOR', 'PENDING', { company_id: 'C_VA' });
  var callers = { VENDOR: w.vA, CONTRACTOR: w.ct, OWNER: w.ow, VIEWER: w.vw };
  var before = snapshot(w), fetchN = w.fetches.length;
  ADMIN_RPCS.forEach(function (rpc) {
    Object.keys(callers).forEach(function (role) {
      var r = w.rpc(rpc[0], callers[role].token, rpc[1](w));
      check(rpc[0] + ' by ' + role + ' -> Forbidden', isForbidden(r) && r.data === undefined, J(r));
    });
    ['NEW', 'PENDING', 'REJECTED', 'DISABLED'].forEach(function (st) {
      var u = w.addUser('ADMIN', st);        /* even an ADMIN role must be refused when not ACTIVE */
      var snap = snapshot(w);
      var r = w.rpc(rpc[0], u.token, rpc[1](w));
      check(rpc[0] + ' by ' + st + ' session -> NotActive, nothing changed', !r.ok && r.err === 'NotActive' && snapshot(w) === snap, J(r));
      w.tabs.USERS.pop();
    });
    var r0 = w.rpc(rpc[0], '', rpc[1](w)), r1 = w.rpc(rpc[0], 'abc.def', rpc[1](w));
    check(rpc[0] + ' without / junk session -> NoSession', r0.err === 'NoSession' && r1.err === 'NoSession', J([r0, r1]));
  });
  check('refused calls changed no USERS / COMPANIES row', snapshot(w) === before);
  check('refused calls sent no notification', w.fetches.length === fetchN && !w.mails.length);
  var dem = w.addUser('ADMIN', 'ACTIVE');
  check('second admin can list', w.rpc('userList', dem.token, {}).ok);
  w.set('USERS', 'user_id', dem.id, 'status', 'DISABLED');
  check('admin disabled -> refused at once after cache clear', w.rpc('userList', dem.token, {}).err === 'NotActive');
});

section('userList / userApprove / userReject', function () {
  var w = world(), a = w.admin.token;
  var pZ = w.addUser('VENDOR', 'PENDING', { company_id: 'C_VA', full_name: 'Zed Pending', registered_at: '2026-12-07T09:00:00+07:00' });
  var pA = w.addUser('CONTRACTOR', 'PENDING', { company_id: 'C_CT', full_name: 'Amy Pending', registered_at: '2026-12-07T09:00:00+07:00' });
  var neu = w.addUser('', 'NEW', { full_name: '' });
  var gone = w.addUser('VENDOR', 'ACTIVE', { full_name: 'Del User', deleted: 'TRUE' });
  var rej = w.addUser('OWNER', 'REJECTED', { company_id: 'C_OW', full_name: 'Aaron Rejected' });
  var r = w.rpc('userList', a, {});
  var ids = (r.data || []).map(function (u) { return u.user_id; });
  check('userList ok; NEW and deleted users excluded', r.ok && ids.indexOf(neu.id) === -1 && ids.indexOf(gone.id) === -1, J(r).slice(0, 200));
  check('userList: PENDING first (by name), then others by name', r.ok && r.data[0].user_id === pA.id && r.data[1].user_id === pZ.id &&
    (function () { var n = r.data.slice(2).map(function (u) { return u.full_name; }); return J(n) === J(n.slice().sort(function (x, y) { return x.localeCompare(y); })); })(),
    J((r.data || []).map(function (u) { return u.status + ':' + u.full_name; })));
  var keys = r.ok ? Object.keys(r.data[0]) : [];
  check('userList rows = publicUser_ + registered_at, approved_at', ['user_id', 'full_name', 'position', 'party', 'role', 'company_id', 'company_name', 'email', 'phone', 'status', 'registered_at', 'approved_at'].every(function (k) { return keys.indexOf(k) !== -1; }), J(keys));
  check('userList leaks no line_user_id', r.ok && J(r.data).indexOf('line_user_id') === -1);

  var f0 = w.fetches.length, m0 = w.mails.length;
  w.cache['U_' + pZ.id] = J(w.row('USERS', 'user_id', pZ.id));
  var ap = w.rpc('userApprove', a, { user_id: pZ.id });
  var row = w.row('USERS', 'user_id', pZ.id);
  check('userApprove (defaults) -> ACTIVE, registered role + company, approved_at/by', ap.ok && ap.data.status === 'ACTIVE' && ap.data.role === 'VENDOR' && ap.data.company_id === 'C_VA' &&
    row.status === 'ACTIVE' && !!row.approved_at && row.approved_by === w.admin.id, J(ap) + J([row.approved_at, row.approved_by]));
  check('userApprove returns company_name', ap.ok && ap.data.company_name === 'Vendor Alpha');
  check('userApprove clears the U_ cache (approved user works at once)', w.guard(pZ.token).ok);
  check('userApprove writes EVENT_LOG', w.rows('EVENT_LOG').some(function (e) { return e.entity_id === pZ.id && e.actor_user_id === w.admin.id; }));
  var push = w.fetches.slice(f0).filter(function (f) { return /message\/push/.test(f.url); });
  check('userApprove notifies by LINE push + email, outside the lock', push.length === 1 && w.mails.length === m0 + 1 && push[0].lockHeld === 0 && w.mails[w.mails.length - 1].lockHeld === 0,
    J([push.length, w.mails.length - m0, push[0] && push[0].lockHeld]));
  check('approval message text', w.mails.length && /^\[PhotoRpt\] /.test(w.mails[w.mails.length - 1].subject) && /Your PhotoRpt account is active/.test(w.mails[w.mails.length - 1].subject + w.mails[w.mails.length - 1].body));
  var again = w.rpc('userApprove', a, { user_id: pZ.id });
  check('userApprove on ACTIVE -> Conflict, no second notice', again.err === 'Conflict' && w.mails.length === m0 + 1, J(again));
  check('userReject on ACTIVE -> Conflict', w.rpc('userReject', a, { user_id: pZ.id }).err === 'Conflict');

  var rj = w.rpc('userReject', a, { user_id: pA.id });
  check('userReject PENDING -> REJECTED, returns user', rj.ok && rj.data.status === 'REJECTED' && w.row('USERS', 'user_id', pA.id).status === 'REJECTED', J(rj));
  check('reject notice text', /Your PhotoRpt account was not approved/.test(J(w.mails[w.mails.length - 1])));
  check('userReject twice -> Conflict', w.rpc('userReject', a, { user_id: pA.id }).err === 'Conflict');
  var re = w.rpc('userApprove', a, { user_id: rej.id });
  check('userApprove REJECTED -> ACTIVE', re.ok && re.data.status === 'ACTIVE', J(re));
  check('userApprove NEW user -> Conflict', w.rpc('userApprove', a, { user_id: neu.id }).err === 'Conflict');
  check('userApprove / Reject / Update unknown id -> NotFound', ['userApprove', 'userReject'].every(function (fn) { return w.rpc(fn, a, { user_id: 'nope' }).err === 'NotFound'; }) &&
    w.rpc('userUpdate', a, { user_id: 'nope', full_name: 'a', position: 'b', role: 'VIEWER', company_id: 'C_OW', email: 'a@b.co', phone: '0812345678', status: 'ACTIVE' }).err === 'NotFound');
  check('userApprove without data does not crash', ['NotFound', 'BadRequest', 'Invalid'].indexOf(w.rpc('userApprove', a).err) !== -1, J(w.rpc('userApprove', a)));

  function pend(role, co) { return w.addUser(role, 'PENDING', { company_id: co }); }
  var p = pend('VENDOR', 'C_VA');
  var bad = w.rpc('userApprove', a, { user_id: p.id, role: 'ADMIN' });
  check('userApprove role ADMIN -> Invalid role', invalid(bad, 'role') && w.row('USERS', 'user_id', p.id).status === 'PENDING', J(bad));
  check('userApprove role junk -> Invalid role', invalid(w.rpc('userApprove', a, { user_id: p.id, role: 'BOSS' }), 'role'));
  [['VENDOR', 'C_CT'], ['CONTRACTOR', 'C_VA'], ['OWNER', 'C_CT'], ['VENDOR', 'C_OW']].forEach(function (m) {
    var x = w.rpc('userApprove', a, { user_id: p.id, role: m[0], company_id: m[1] });
    check('userApprove mismatch role ' + m[0] + ' / ' + m[1] + ' -> Invalid company_id', invalid(x, 'company_id'), J(x));
  });
  ['C_IN', 'C_DEL', 'C_NOPE'].forEach(function (c) {
    check('userApprove company ' + c + ' (inactive/deleted/unknown) -> Invalid', invalid(w.rpc('userApprove', a, { user_id: p.id, role: 'VENDOR', company_id: c }), 'company_id'));
  });
  var sw = w.rpc('userApprove', a, { user_id: p.id, role: 'CONTRACTOR', company_id: 'C_CT' });
  check('admin may correct role + company; USERS.party follows role', sw.ok && sw.data.role === 'CONTRACTOR' && w.row('USERS', 'user_id', p.id).party === 'CONTRACTOR' && sw.data.company_id === 'C_CT', J(sw));
  var p2 = pend('VENDOR', 'C_VA'), v = w.rpc('userApprove', a, { user_id: p2.id, role: 'VIEWER', company_id: 'C_OW' });
  check('VIEWER may take any ACTIVE company', v.ok && v.data.role === 'VIEWER' && v.data.company_id === 'C_OW', J(v));
  var p3 = pend('VENDOR', 'C_IN');
  check('approve with defaults when registered company is now INACTIVE -> Invalid company_id', invalid(w.rpc('userApprove', a, { user_id: p3.id }), 'company_id'), J(w.row('USERS', 'user_id', p3.id)));

  /* stale cache must not decide the state */
  var p4 = pend('VENDOR', 'C_VA');
  w.cache['U_' + p4.id] = J(w.row('USERS', 'user_id', p4.id));
  var C = w.g.COL_('USERS'); w.tabs.USERS.forEach(function (rw) { if (rw[C.user_id] === p4.id) rw[C.status] = 'REJECTED'; });
  check('userReject re-reads the row (cache says PENDING, sheet says REJECTED) -> Conflict', w.rpc('userReject', a, { user_id: p4.id }).err === 'Conflict');
  w.hooks.lockBusy = true;
  var busy = w.rpc('userApprove', a, { user_id: p4.id });
  w.hooks.lockBusy = false;
  check('lock busy -> Busy, row untouched', busy.err === 'Busy' && w.row('USERS', 'user_id', p4.id).status === 'REJECTED', J(busy));
});

section('userUpdate', function () {
  var w = world(), a = w.admin.token;
  function d(u, over) {
    var r = w.row('USERS', 'user_id', u.id);
    var o = { user_id: u.id, full_name: r.full_name, position: r.position, role: r.role, company_id: r.company_id, email: r.email, phone: String(r.phone), status: r.status };
    Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; });
    return o;
  }
  var r = w.rpc('userUpdate', a, d(w.vB, { full_name: '  New Name ', position: 'QA', email: 'UP@X.CO', phone: '+66891234567' }));
  var row = w.row('USERS', 'user_id', w.vB.id);
  check('userUpdate saves, trims, lower-cases email, normalizes phone', r.ok && row.full_name === 'New Name' && row.email === 'up@x.co' && row.phone === '0891234567', J(r) + J([row.full_name, row.email, row.phone]));
  check('userUpdate writes EVENT_LOG', w.rows('EVENT_LOG').some(function (e) { return e.entity_id === w.vB.id && e.actor_user_id === w.admin.id; }));
  [['full_name', ''], ['full_name', new Array(102).join('x')], ['position', ' '], ['email', 'a@b'], ['phone', '123'], ['company_id', 'C_NOPE']].forEach(function (c) {
    var o = {}; o[c[0]] = c[1];
    var x = w.rpc('userUpdate', a, d(w.vB, o));
    check('userUpdate invalid ' + c[0] + ' -> Invalid ' + c[0], invalid(x, c[0]), J(x));
  });
  check('userUpdate role ADMIN on a non-admin -> Invalid role (D39)', invalid(w.rpc('userUpdate', a, d(w.vB, { role: 'ADMIN' })), 'role') && w.row('USERS', 'user_id', w.vB.id).role === 'VENDOR');
  check('userUpdate role/company mismatch -> Invalid company_id', invalid(w.rpc('userUpdate', a, d(w.vB, { role: 'OWNER' })), 'company_id'));
  var sw = w.rpc('userUpdate', a, d(w.vB, { role: 'OWNER', company_id: 'C_OW' }));
  check('userUpdate role + company together; party follows', sw.ok && w.row('USERS', 'user_id', w.vB.id).party === 'OWNER', J(sw));
  ['PENDING', 'NEW', 'REJECTED', 'banana', ''].forEach(function (st) {
    var x = w.rpc('userUpdate', a, d(w.vA2, { status: st }));
    check('userUpdate to status "' + st + '" refused', !x.ok && w.row('USERS', 'user_id', w.vA2.id).status === 'ACTIVE', J(x));
  });
  var dis = w.rpc('userUpdate', a, d(w.vA2, { status: 'DISABLED' }));
  check('userUpdate disable works and takes effect at once', dis.ok && w.guard(w.vA2.token).err === 'NotActive', J(dis));
  check('userUpdate re-enable DISABLED -> ACTIVE', w.rpc('userUpdate', a, d(w.vA2, { status: 'ACTIVE' })).ok);
  ['PENDING', 'REJECTED', 'NEW'].forEach(function (st) {
    var u = w.addUser('VENDOR', st, { company_id: 'C_VA' });
    var x = w.rpc('userUpdate', a, d(u, { status: 'ACTIVE' }));
    check('userUpdate on a ' + st + ' user -> Conflict', x.err === 'Conflict' && w.row('USERS', 'user_id', u.id).status === st, J(x));
  });
  /* ADMIN row protection */
  var other = w.addUser('ADMIN', 'ACTIVE', { company_id: 'C_CT' });
  [['self', w.admin], ['another admin', other]].forEach(function (t) {
    var x = w.rpc('userUpdate', a, d(t[1], { role: 'VIEWER' }));
    var y = w.rpc('userUpdate', a, d(t[1], { status: 'DISABLED' }));
    var rr = w.row('USERS', 'user_id', t[1].id);
    check('ADMIN row (' + t[0] + '): role change -> Forbidden', isForbidden(x), J(x));
    check('ADMIN row (' + t[0] + '): disable -> Forbidden, row unchanged', isForbidden(y) && rr.role === 'ADMIN' && rr.status === 'ACTIVE', J(y));
    var ok = w.rpc('userUpdate', a, d(t[1], { position: 'Boss ' + t[0] }));
    check('ADMIN row (' + t[0] + '): other fields can change, stays ADMIN/ACTIVE', ok.ok && w.row('USERS', 'user_id', t[1].id).position === 'Boss ' + t[0] && w.row('USERS', 'user_id', t[1].id).role === 'ADMIN', J(ok));
  });
  /* REV 02 clarifications */
  ['', undefined].forEach(function (v) {
    var o = d(w.admin, { position: 'omit test' }); if (v === undefined) { delete o.role; delete o.status; } else o.role = v;
    var x = w.rpc('userUpdate', a, o), rr = w.row('USERS', 'user_id', w.admin.id);
    check('ADMIN row: role ' + (v === undefined ? 'and status omitted' : 'blank') + ' accepted, stays ADMIN/ACTIVE', x.ok && rr.role === 'ADMIN' && rr.status === 'ACTIVE' && rr.position === 'omit test', J(x));
  });
  check('ADMIN row: INACTIVE company refused', invalid(w.rpc('userUpdate', a, d(w.admin, { company_id: 'C_IN' })), 'company_id'));
  check('ADMIN row: any ACTIVE company accepted', w.rpc('userUpdate', a, d(w.admin, { company_id: 'C_VA' })).ok);
  var pb = w.row('USERS', 'user_id', w.vA.id).party;
  var vv = w.rpc('userUpdate', a, d(w.vA, { role: 'VIEWER', company_id: 'C_CT' }));
  check('set to VIEWER leaves USERS.party as it was', vv.ok && w.row('USERS', 'user_id', w.vA.id).party === pb, J([pb, w.row('USERS', 'user_id', w.vA.id).party]));
  w.set('USERS', 'user_id', other.id, 'status', 'PENDING');
  check('userApprove cannot demote an ADMIN-role row', (function () { var x = w.rpc('userApprove', a, { user_id: other.id, role: 'VIEWER', company_id: 'C_CT' }); return w.row('USERS', 'user_id', other.id).role === 'ADMIN'; })(), J(w.row('USERS', 'user_id', other.id)));
  var inj = w.rpc('userUpdate', a, d(w.vA2, { full_name: '=1+1' }));
  check('formula-like full_name round-trips as text', inj.ok && inj.data.full_name === '=1+1', J(inj));
});

section('companies', function () {
  var w = world(), a = w.admin.token;
  function d(over) { var o = { company_name: 'New Vendor', short_code: 'newv', party: 'VENDOR', status: 'ACTIVE' }; Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; }); return o; }
  var l = w.rpc('companyAdminList', a, {});
  var names = (l.data || []).map(function (c) { return c.company_name; });
  check('companyAdminList: not deleted, includes INACTIVE, by name', l.ok && names.indexOf('Gone Vendor') === -1 && names.indexOf('Sleeping Vendor') !== -1 && J(names) === J(names.slice().sort(function (x, y) { return x.localeCompare(y); })), J(names));
  check('companyAdminList row shape', l.ok && l.data.every(function (c) { return ['company_id', 'company_name', 'party', 'short_code', 'status'].every(function (k) { return k in c; }); }));
  var c = w.rpc('companySave', a, d());
  check('companySave create: id issued, short_code upper-cased', c.ok && !!c.data.company_id && c.data.short_code === 'NEWV' && c.data.company_name === 'New Vendor', J(c));
  var id = c.ok && c.data.company_id;
  check('companySave writes EVENT_LOG', w.rows('EVENT_LOG').some(function (e) { return e.entity_id === id; }));
  check('new company visible to userRegister dropdown at once', (w.rpc('companyList', a, { party: 'VENDOR' }).data || []).some(function (x) { return x.company_id === id; }));
  var n = w.rows('COMPANIES').length;
  check('duplicate name (case/space-insensitive) -> Invalid company_name', invalid(w.rpc('companySave', a, d({ company_name: '  new VENDOR ', short_code: 'OTHER' })), 'company_name'), J(w.rpc('companySave', a, d({ company_name: '  new VENDOR ', short_code: 'OTHE2' }))));
  check('duplicate short code (case-insensitive) -> Invalid short_code', invalid(w.rpc('companySave', a, d({ company_name: 'Another', short_code: 'NeWv' })), 'short_code'));
  check('duplicate of an INACTIVE company name -> Invalid', invalid(w.rpc('companySave', a, d({ company_name: 'Sleeping Vendor', short_code: 'SLP2' })), 'company_name'));
  [['company_name', ''], ['company_name', '   '], ['company_name', new Array(102).join('n')], ['short_code', ''], ['short_code', 'A'],
    ['short_code', 'ABCDEFGHIJK'], ['short_code', 'AB-C'], ['short_code', 'A B'], ['short_code', 'กข'], ['party', 'SINOPEC'], ['party', ''], ['status', 'DISABLEDX'], ['status', '']
  ].forEach(function (t) {
    var o = { company_name: 'Uniq ' + Math.random(), short_code: 'UNQ1' }; o[t[0]] = t[1];
    var x = w.rpc('companySave', a, d(o));
    check('companySave ' + t[0] + ' ' + J(t[1]).slice(0, 20) + ' -> Invalid ' + t[0], invalid(x, t[0]), J(x));
  });
  check('rejected saves added no row', w.rows('COMPANIES').length === n, w.rows('COMPANIES').length - n);
  var e = w.rpc('companySave', a, d({ company_id: id, company_name: 'New Vendor', short_code: 'NEWV', status: 'INACTIVE' }));
  check('edit keeping own name/code is not a duplicate; status saved', e.ok && e.data.status === 'INACTIVE' && w.rows('COMPANIES').length === n, J(e));
  var p = w.rpc('companySave', a, d({ company_id: id, party: 'OWNER' }));
  check('party cannot change on edit -> Invalid party', invalid(p, 'party') && w.row('COMPANIES', 'company_id', id).party === 'VENDOR', J(p));
  check('edit to another company\'s name -> Invalid', invalid(w.rpc('companySave', a, d({ company_id: id, company_name: 'vendor alpha' })), 'company_name'));
  check('edit unknown / deleted id -> NotFound, nothing created', w.rpc('companySave', a, d({ company_id: 'nope', company_name: 'Q1', short_code: 'Q1' })).err === 'NotFound' &&
    w.rpc('companySave', a, d({ company_id: 'C_DEL', company_name: 'Q2', short_code: 'Q2' })).err === 'NotFound' && w.rows('COMPANIES').length === n);
  var f = w.rpc('companySave', a, d({ company_name: '=cmd', short_code: 'CMD1' }));
  check('formula-like company name round-trips as text', f.ok && f.data.company_name === '=cmd', J(f));
  w.rpc('companySave', a, d({ company_id: 'C_VA', company_name: 'Vendor Alpha Renamed', short_code: 'VALPHA' }));
  check('rename is visible in userList company_name', (w.rpc('userList', a, {}).data || []).some(function (u) { return u.company_name === 'Vendor Alpha Renamed'; }));
});

section('masters', function () {
  var w = world();
  var r = w.rpc('masterList', w.vA.token, {});
  check('masterList ok with locs + pkgs', r.ok && r.data.locs.length > 0 && r.data.pkgs.length > 0, J(r).slice(0, 200));
  check('masterList loc / pkg shapes', r.ok && r.data.locs.every(function (l) { return 'loc_code' in l && 'loc_type' in l && 'kp_m' in l && 'name' in l; }) && r.data.pkgs.every(function (p) { return 'system_package' in p && !!p.discipline; }));
  var keys = (r.data ? r.data.pkgs : []).map(function (p) { return p.system_package + '|' + p.discipline; });
  check('masterList pkgs unique', keys.length === new Set(keys).size, keys.length - new Set(keys).size + ' duplicates');
  var codes = (r.data ? r.data.locs : []).map(function (l) { return l.loc_code; });
  check('MASTER_LOC codes unique', codes.length === new Set(codes).size);
  ['VENDOR vA', 'ct', 'ow', 'vw', 'admin'].forEach(function (k) { var u = w[k.split(' ').pop()]; check('masterList allowed for ' + k, w.rpc('masterList', u.token, {}).ok); });
  var pen = w.addUser('VENDOR', 'PENDING');
  check('masterList PENDING -> NotActive, no token -> NoSession', w.rpc('masterList', pen.token, {}).err === 'NotActive' && w.rpc('masterList', '', {}).err === 'NoSession');
  var CL = w.g.COL_('MASTER_LOC'); w.tabs.MASTER_LOC[1][CL.active] = 'FALSE';
  check('inactive master row not listed', !(w.rpc('masterList', w.vA.token, {}).data.locs || []).some(function (l) { return l.loc_code === String(w.tabs.MASTER_LOC[1][CL.loc_code]); }));
});

section('normLoc_', function () {
  var w = world(), g = w.g;
  if (typeof g.normLoc_ !== 'function') return check('normLoc_ exists', false);
  function n(s) { w.resetMemo(); try { return g.normLoc_(s); } catch (e) { return { threw: e.name, detail: e.detail }; } }
  function code(s, want, other) {
    var r = n(s), types = other ? r.loc_type === 'OTHER' : r.loc_type && r.loc_type !== 'OTHER';
    check('normLoc_ ' + J(s) + ' -> ' + J(want) + (other ? ' OTHER' : ''), [].concat(want).indexOf(r.code) !== -1 && !!types, J(r));
  }
  code('KP12+345', 'KP12+345'); code('kp 12+345', 'KP12+345'); code('12+345', 'KP12+345'); code(' 12 + 345 ', 'KP12+345');
  code('KP174+500', 'KP174+500'); code('KP.174+500', 'KP174+500'); code('KP12+50', 'KP12+050');
  code('BV5.8', 'BV5.8'); code('bv 5.8', 'BV5.8'); code('BV.5.8', 'BV5.8');
  code('S7', 'S07'); code('s18', 'S18'); code('H12', 'H12');
  code('1-2', '1-2', true);
  code('Station A', 'STATION-A', true);
  code('Trench 5', 'TRENCH-5', true); code('Tanks 2', 'TANKS-2', true); code('Workshops 3', 'WORKSHOPS-3', true);
  ['ที่ทำงานสนาม', '   ', '', '!!!', '()'].forEach(function (s) {
    var r = n(s);
    check('normLoc_ ' + J(s) + ' -> Invalid station_kp', r.threw === 'Invalid' && r.detail === 'station_kp', J(r));
  });
  ['=HYPERLINK("http://x","y")', '+66 81', '@SUM(A1)', '-2+3', '<img src=x>', 'a/b\\c:*?"<>|', 'โรงงาน A1', new Array(60).join('abc ')].forEach(function (s) {
    var r = n(s);
    check('normLoc_ ' + J(s).slice(0, 30) + ' -> only A-Z 0-9 . + -, max 20', r.threw === 'Invalid' || (/^[A-Z0-9.+-]{1,20}$/.test(r.code) && r.code.indexOf('//') === -1), J(r));
  });
  var codes = w.rows('MASTER_LOC').map(function (l) { return { c: String(l.loc_code), t: String(l.loc_type) }; });
  var changed = codes.filter(function (x) { return n(x.c).code !== x.c; });
  check('every seeded MASTER_LOC code is accepted as is (' + codes.length + ')', !changed.length, J(changed.slice(0, 5)));
  var unsafe = codes.filter(function (x) { return !/^[A-Za-z0-9.+-]{1,20}$/.test(x.c); });
  check('seeded codes are safe for a report number / folder name', !unsafe.length, J(unsafe.slice(0, 5)));
  var dup = codes.filter(function (x) { return /^BV\.?\d/.test(x.c); }).filter(function (x) {
    var tail = x.c.replace(/^BV\.?/, ''); return n('BV' + tail).code !== x.c || n('BV.' + tail).code !== x.c || n('bv ' + tail).code !== x.c;
  });
  check('seeded BV sites: dotted / undotted / spaced typing gives the same code', !dup.length, J(dup.slice(0, 5)));
});

section('reportCreate', function () {
  var w = world(), D = w.disciplines()[0];
  var in_ = rep(w, { station_kp: 'kp 12+345', title: '  Weld joint 5  ', remarks: 'r', inspection_at: '' });
  var r = w.rpc('reportCreate', w.vA.token, in_);
  var o = r.data || {};
  check('reportCreate ok', r.ok, J(r));
  var shape = ['report_id', 'report_no', 'display_no', 'rev', 'status', 'company_id', 'vendor_name', 'station_kp', 'loc_type', 'system_package', 'discipline', 'title', 'remarks', 'inspection_at', 'photo_count', 'created_by', 'created_by_name', 'created_at', 'submitted_at', 'updated_at'];
  check('report object has every contract key', shape.every(function (k) { return k in o; }), J(shape.filter(function (k) { return !(k in o); })));
  check('report object does not leak qr_token / folder_id', !('qr_token' in o) && !('folder_id' in o));
  check('DRAFT rev 0, photo_count 0, ids/company from session', o.status === 'DRAFT' && Number(o.rev) === 0 && Number(o.photo_count) === 0 && o.report_id === in_.report_id && o.company_id === 'C_VA' && o.vendor_name === 'Vendor Alpha' && o.created_by === w.vA.id && o.created_by_name === 'Vera Alpha', J(o));
  check('report_no format PR-LOC-DISC-0001, display_no = report_no + -dr', NO_RE.test(o.report_no) && o.report_no.indexOf('PR-KP12+345-') === 0 && /-0001$/.test(o.report_no) && o.display_no === o.report_no + '-dr', J([o.report_no, o.display_no]));
  check('station stored as normalized code, title trimmed, inspection_at defaults to now', o.station_kp === 'KP12+345' && o.title === 'Weld joint 5' && /^2026-12-07T10:00/.test(String(o.inspection_at)), J([o.station_kp, o.title, o.inspection_at]));
  var row = w.row('REPORTS', 'report_id', in_.report_id) || {};
  check('qr_token = 32 hex', /^[0-9a-f]{32}$/.test(row.qr_token), row.qr_token);
  check('REPORT_NOS row: issued, not retired', w.rows('REPORT_NOS').length === 1 && w.rows('REPORT_NOS')[0].report_no === o.report_no && w.rows('REPORT_NOS')[0].issued_by === w.vA.id && !w.rows('REPORT_NOS')[0].retired_at);
  check('COUNTERS key {LOC}|{DISC} = 1', w.rows('COUNTERS').some(function (c) { return /^KP12\+345\|/.test(c.counter_key) && Number(c.value) === 1; }), J(w.rows('COUNTERS')));
  check('EVENT_LOG written for the create', w.rows('EVENT_LOG').some(function (e) { return e.entity_id === in_.report_id; }));

  /* retry */
  var folders = w.drive.creates;
  w.tick();
  var r2 = w.rpc('reportCreate', w.vA.token, in_);
  check('retry same report_id, same user -> same report', r2.ok && r2.data.report_no === o.report_no && r2.data.report_id === o.report_id, J(r2));
  check('retry: one REPORTS row, one number, counter not advanced, no new folder', w.rows('REPORTS').length === 1 && w.rows('REPORT_NOS').length === 1 && Number(w.rows('COUNTERS')[0].value) === 1 && w.drive.creates === folders, J([w.rows('REPORTS').length, w.rows('REPORT_NOS').length, w.drive.creates - folders]));
  var r3 = w.rpc('reportCreate', w.vA.token, Object.assign({}, in_, { title: 'changed', station_kp: 'KP99+999' }));
  check('retry with edited fields still returns the original (no renumber, no overwrite)', r3.ok && r3.data.report_no === o.report_no && w.row('REPORTS', 'report_id', in_.report_id).title === 'Weld joint 5', J(r3));
  var cross = w.rpc('reportCreate', w.vB.token, in_), peer = w.rpc('reportCreate', w.vA2.token, in_);
  check('same id from another company -> Conflict with no data', cross.err === 'Conflict' && !cross.data, J(cross));
  check('same id from a colleague -> Conflict', peer.err === 'Conflict', J(peer));
  check('still one report', w.rows('REPORTS').length === 1);

  /* numbering */
  var D2 = w.disciplines()[1];
  var b = create(w, w.vB, { station_kp: '12+345', discipline: D }).data || {};
  check('same LOC+DISC from another vendor continues the series (0002)', /-0002$/.test(b.report_no), b.report_no);
  var c = create(w, w.vA, { station_kp: 'KP13+000' }).data || {};
  check('different LOC starts at 0001', /KP13\+000.*-0001$/.test(c.report_no), c.report_no);
  if (D2) {
    var d = create(w, w.vA, { discipline: D2 }).data || {};
    check('different DISC starts at 0001', /-0001$/.test(d.report_no) && d.report_no !== o.report_no, d.report_no);
  } else check('MASTER_PKG has at least 2 disciplines', false, J(w.disciplines()));
  var nums = [];
  w.disciplines().forEach(function (disc) { var x = create(w, w.vA, { station_kp: 'BV1.1', discipline: disc }).data || {}; var m = NO_RE.exec(x.report_no || ''); nums.push({ d: disc, c: m && m[2] }); });
  check('every discipline maps to a 3-letter upper-case code', nums.every(function (x) { return /^[A-Z]{3}$/.test(x.c); }), J(nums));
  var clash = nums.filter(function (x, i) { return nums.some(function (y, j) { return j !== i && y.c === x.c; }); });
  check('discipline codes do not collide (note for main if they do)', !clash.length, J(clash));
  var mech = w.disciplines().filter(function (x) { return /^mechanical$/i.test(x); })[0];
  if (mech) check('Mechanical -> MEC', nums.some(function (x) { return x.d === mech && x.c === 'MEC'; }), J(nums));

  /* validation */
  var rows = w.rows('REPORTS').length, nos = w.rows('REPORT_NOS').length;
  [['station_kp', ''], ['station_kp', '   '], ['station_kp', 'ไทยล้วน'], ['discipline', ''], ['discipline', 'Nonsense'], ['title', ''], ['title', '   '],
    ['title', new Array(202).join('t')], ['remarks', new Array(1002).join('r')], ['inspection_at', 'not a date']].forEach(function (t) {
    var o2 = {}; o2[t[0]] = t[1];
    var x = create(w, w.vA, o2);
    check('reportCreate ' + t[0] + ' ' + J(t[1]).slice(0, 20) + ' -> Invalid ' + t[0], invalid(x, t[0]), J(x));
  });
  ['', 'abc', '=1+1'].forEach(function (id) {
    var x = create(w, w.vA, { report_id: id });
    check('reportCreate report_id ' + J(id) + ' refused', !x.ok && /Invalid|BadRequest/.test(x.err), J(x));
  });
  var nodata = w.rpc('reportCreate', w.vA.token);
  check('reportCreate without data -> clean error', !nodata.ok && /Invalid|BadRequest/.test(nodata.err), J(nodata));
  check('refused creates used no row and no number', w.rows('REPORTS').length === rows && w.rows('REPORT_NOS').length === nos);
  var edge = create(w, w.vA, { title: new Array(201).join('t'), remarks: new Array(1001).join('r'), system_package: '' });
  check('title 200 / remarks 1000 accepted', edge.ok, J(edge).slice(0, 100));
  var past = create(w, w.vA, { inspection_at: '2026-12-01T14:30:00+07:00' });
  check('given inspection_at is kept', past.ok && String(past.data.inspection_at).indexOf('2026-12-01T14:30') === 0, J(past.data && past.data.inspection_at));
  var local = create(w, w.vA, { inspection_at: '2026-12-01T14:30' });
  check('inspection_at without offset (datetime-local) is read as Bangkok time', local.ok && Date.parse(local.data.inspection_at) === Date.parse('2026-12-01T14:30:00+07:00'), J(local.data && local.data.inspection_at));
  var inj = create(w, w.vA, { title: '=1+1', remarks: '@x', station_kp: '1-2' });
  var back = inj.ok ? w.rpc('reportGet', w.vA.token, { report_id: inj.data.report_id }).data : {};
  check('formula-like text and station 1-2 read back unchanged', back.title === '=1+1' && back.remarks === '@x' && back.station_kp === '1-2', J(back));
  [['CONTRACTOR', w.ct], ['OWNER', w.ow], ['VIEWER', w.vw], ['ADMIN', w.admin]].forEach(function (t) {
    check('reportCreate by ' + t[0] + ' -> Forbidden', isForbidden(create(w, t[1])));
  });
  w.hooks.lockBusy = true;
  var n0 = w.rows('REPORT_NOS').length, busy = create(w, w.vA);
  w.hooks.lockBusy = false;
  check('lock busy -> Busy, no number burned', busy.err === 'Busy' && w.rows('REPORT_NOS').length === n0, J(busy));
  check('numbers all unique', (function () { var a = w.rows('REPORT_NOS').map(function (x) { return x.report_no; }); return a.length === new Set(a).size; })());
  check('lock released, never double-acquired', w.locks.held === 0 && w.locks.bad === 0, J(w.locks));
});

section('reportUpdate + renumbering', function () {
  var w = world(), D = w.disciplines()[0], D2 = w.disciplines()[1];
  var r1 = create(w, w.vA, { station_kp: 'KP1+000', discipline: D }).data;
  var u = update(w, w.vA, r1, { title: 'Edited', remarks: 'more' });
  check('update title/remarks: ok, same number, updated_at moves', u.ok && u.data.report_no === r1.report_no && u.data.title === 'Edited' && u.data.updated_at !== r1.updated_at, J(u));
  check('unchanged codes: no new REPORT_NOS row, no renumber event', w.rows('REPORT_NOS').length === 1 && !evs(w, 'report_renumber').length);
  var same = update(w, w.vA, u.data, { station_kp: 'kp 1+000' });
  check('same location typed differently does not renumber', same.ok && same.data.report_no === r1.report_no && w.rows('REPORT_NOS').length === 1, J(same));
  var stale = update(w, w.vA, r1, { title: 'stale write' });
  check('stale updated_at -> Conflict, nothing written', stale.err === 'Conflict' && w.row('REPORTS', 'report_id', r1.report_id).title === 'Edited', J(stale));
  var none = update(w, w.vA, same.data, { updated_at: '' });
  check('blank updated_at -> refused', !none.ok, J(none));
  var cur = same.data;
  /* two saves inside one second */
  var x1 = w.rpc('reportUpdate', w.vA.token, { report_id: cur.report_id, station_kp: cur.station_kp, discipline: cur.discipline, title: 'first', system_package: cur.system_package, inspection_at: cur.inspection_at, remarks: cur.remarks, updated_at: cur.updated_at });
  w.tick(5);
  var d1 = { report_id: cur.report_id, station_kp: cur.station_kp, discipline: cur.discipline, title: 'second', system_package: cur.system_package, inspection_at: cur.inspection_at, remarks: cur.remarks, updated_at: x1.data && x1.data.updated_at };
  var x2 = w.rpc('reportUpdate', w.vA.token, d1);
  w.tick(5);
  var x3 = w.rpc('reportUpdate', w.vA.token, Object.assign({}, d1, { title: 'third, from a stale copy' }));
  check('two saves in the same second: the stale one is still a Conflict', x1.ok && x2.ok && x3.err === 'Conflict', J([x1.data && x1.data.updated_at, x2.data && x2.data.updated_at, x3.err]));
  cur = w.rpc('reportGet', w.vA.token, { report_id: r1.report_id }).data;

  var mv = update(w, w.vA, cur, { station_kp: 'KP2+000' });
  check('station change -> new number, 0001 at the new LOC', mv.ok && /KP2\+000.*-0001$/.test(mv.data.report_no) && mv.data.display_no === mv.data.report_no + '-dr', J(mv.data && mv.data.report_no));
  var nos = w.rows('REPORT_NOS');
  var oldRow = nos.filter(function (n) { return n.report_no === r1.report_no; })[0], newRow = nos.filter(function (n) { return n.report_no === mv.data.report_no; })[0];
  check('old number retired, new one live', nos.length === 2 && !!oldRow.retired_at && !!newRow && !newRow.retired_at, J(nos));
  var ev = evs(w, 'report_renumber')[0];
  var det = ev ? JSON.parse(ev.detail) : {};
  check('EVENT_LOG report_renumber {from,to}', ev && det.from === r1.report_no && det.to === mv.data.report_no && ev.entity_id === r1.report_id, J(ev));
  var back = update(w, w.vA, mv.data, { station_kp: 'KP1+000' });
  check('moving back gets a NEW number (0002), retired one never reused', back.ok && /-0002$/.test(back.data.report_no) && back.data.report_no !== r1.report_no, J(back.data && back.data.report_no));
  var other = create(w, w.vB, { station_kp: 'KP2+000', discipline: D }).data;
  check('abandoned number at KP2+000 is not reused by another report', /-0002$/.test(other.report_no), other.report_no);
  if (D2) {
    var dc = update(w, w.vA, back.data, { discipline: D2 });
    check('discipline change -> new number', dc.ok && dc.data.report_no !== back.data.report_no && dc.data.discipline === D2, J(dc));
  }
  var all = w.rows('REPORT_NOS');
  check('exactly one live number per report, all numbers unique', all.filter(function (n) { return n.report_id === r1.report_id && !n.retired_at; }).length === 1 && new Set(all.map(function (n) { return n.report_no; })).size === all.length, J(all));

  cur = w.rpc('reportGet', w.vA.token, { report_id: r1.report_id }).data;
  [['title', ''], ['station_kp', 'ไทย'], ['discipline', 'Nope'], ['remarks', new Array(1002).join('r')], ['inspection_at', 'xx']].forEach(function (t) {
    var o = {}; o[t[0]] = t[1];
    var n0 = w.rows('REPORT_NOS').length, x = update(w, w.vA, cur, o);
    check('reportUpdate ' + t[0] + ' bad -> Invalid, no number burned', invalid(x, t[0]) && w.rows('REPORT_NOS').length === n0, J(x));
  });
  var peer = update(w, w.vA2, cur, { title: 'by colleague' });
  check('colleague of the same company may edit; created_by unchanged', peer.ok && peer.data.created_by === w.vA.id, J(peer));
  cur = peer.data;
  var before = J(w.tabs.REPORTS);
  var cross = update(w, w.vB, cur, { title: 'cross company', station_kp: 'KP9+000' });
  check('other company -> NotFound (no data), nothing changed', cross.err === 'NotFound' && !cross.data && J(w.tabs.REPORTS) === before, J(cross));
  var crossStale = update(w, w.vB, cur, { updated_at: 'old' });
  check('other company with stale updated_at -> NotFound, not Conflict', crossStale.err === 'NotFound', J(crossStale));
  [['CONTRACTOR', w.ct], ['OWNER', w.ow], ['VIEWER', w.vw], ['ADMIN', w.admin]].forEach(function (t) {
    check('reportUpdate by ' + t[0] + ' -> Forbidden', isForbidden(update(w, t[1], cur)));
  });
  check('reportUpdate unknown id -> NotFound', update(w, w.vA, Object.assign({}, cur, { report_id: uuid() })).err === 'NotFound');
  ['PENDING_SINOPEC', 'PENDING_PTT', 'COMPLETED', 'VOID'].forEach(function (st) {
    w.set('REPORTS', 'report_id', cur.report_id, 'status', st);
    var x = update(w, w.vA, cur, { title: 'locked' });
    check('reportUpdate in ' + st + ' -> Conflict', x.err === 'Conflict', J(x));
  });
  w.set('REPORTS', 'report_id', cur.report_id, 'status', 'DRAFT');
  w.set('REPORTS', 'report_id', cur.report_id, 'submitted_at', '2026-12-07T09:00:00+07:00');
  var sub = w.rpc('reportGet', w.vA.token, { report_id: cur.report_id }).data;
  check('after first submit (submitted_at set) display_no has no -dr', sub.display_no === sub.report_no && !/-dr$/.test(sub.display_no), J(sub.display_no));
  w.set('REPORTS', 'report_id', cur.report_id, 'deleted', 'TRUE');
  check('tombstoned report: get NotFound, not listed, update NotFound', w.rpc('reportGet', w.vA.token, { report_id: cur.report_id }).err === 'NotFound' &&
    !w.rpc('reportList', w.vA.token, {}).data.some(function (x) { return x.report_id === cur.report_id; }) && update(w, w.vA, cur).err === 'NotFound');
});

section('visibility + reportList', function () {
  var w = world();
  var a1 = create(w, w.vA, { title: 'Alpha pipe', station_kp: 'KP1+000' }).data;
  var b1 = create(w, w.vB, { title: 'Beta valve', station_kp: 'BV2.1' }).data;
  var a2 = create(w, w.vA2, { title: 'Alpha coating <img src=x>', station_kp: 'S07' }).data;
  function ids(r) { return (r.data || []).map(function (x) { return x.report_id; }); }
  check('VENDOR list: own company only (incl. colleague), newest first', J(ids(w.rpc('reportList', w.vA.token, {}))) === J([a2.report_id, a1.report_id]), J(ids(w.rpc('reportList', w.vA.token, {}))));
  check('other VENDOR sees only theirs', J(ids(w.rpc('reportList', w.vB.token, {}))) === J([b1.report_id]));
  [['CONTRACTOR', w.ct], ['OWNER', w.ow], ['VIEWER', w.vw], ['ADMIN', w.admin]].forEach(function (t) {
    check(t[0] + ' lists all companies', ids(w.rpc('reportList', t[1].token, {})).length === 3);
    var g1 = w.rpc('reportGet', t[1].token, { report_id: b1.report_id });
    check(t[0] + ' can reportGet any company', g1.ok && g1.data.report_id === b1.report_id, J(g1));
  });
  var x = w.rpc('reportGet', w.vA.token, { report_id: b1.report_id });
  check('VENDOR reportGet other company -> NotFound, no data', x.err === 'NotFound' && !x.data && J(x).indexOf('Beta') === -1, J(x));
  check('VENDOR search cannot reach other company (title, number, station)', [b1.report_no, 'Beta', 'BV2.1'].every(function (q) { return ids(w.rpc('reportList', w.vA.token, { text: q })).length === 0; }));
  check('VENDOR cannot widen scope by passing company_id', ids(w.rpc('reportList', w.vA.token, { company_id: 'C_VB' })).indexOf(b1.report_id) === -1);
  var noco = w.addUser('VENDOR', 'ACTIVE', { company_id: '' });
  w.set('REPORTS', 'report_id', b1.report_id, 'company_id', '');
  var nl = w.rpc('reportList', noco.token, {});
  check('VENDOR with blank company_id sees nothing (blank never matches blank)', !nl.ok || nl.data.length === 0, J(nl).slice(0, 200));
  check('... and cannot get a blank-company report', !w.rpc('reportGet', noco.token, { report_id: b1.report_id }).ok);
  w.set('REPORTS', 'report_id', b1.report_id, 'company_id', 'C_VB');
  check('text search: title, case-insensitive', J(ids(w.rpc('reportList', w.ct.token, { text: 'beta VALVE' }))) === J([b1.report_id]));
  check('text search: report number', J(ids(w.rpc('reportList', w.ct.token, { text: a1.report_no.toLowerCase() }))) === J([a1.report_id]));
  check('text search: station', J(ids(w.rpc('reportList', w.ct.token, { text: 'kp1+000' }))) === J([a1.report_id]));
  check('text search is literal (".*" and "(" do not crash or match all)', w.rpc('reportList', w.ct.token, { text: '.*' }).ok && ids(w.rpc('reportList', w.ct.token, { text: '.*' })).length === 0 && w.rpc('reportList', w.ct.token, { text: '(' }).ok);
  check('status filter', ids(w.rpc('reportList', w.ct.token, { status: 'DRAFT' })).length === 3 && ids(w.rpc('reportList', w.ct.token, { status: 'COMPLETED' })).length === 0);
  check('blank filters = no filter', ids(w.rpc('reportList', w.ct.token, { status: '', text: '' })).length === 3);
  check('reportGet unknown / missing id -> NotFound or BadRequest', /NotFound|BadRequest|Invalid/.test(w.rpc('reportGet', w.ct.token, { report_id: 'nope' }).err) && /NotFound|BadRequest|Invalid/.test(w.rpc('reportGet', w.ct.token).err));
  var pen = w.addUser('VENDOR', 'PENDING', { company_id: 'C_VA' });
  check('PENDING: reportList/Get/Create NotActive', ['reportList', 'reportGet', 'reportCreate', 'reportUpdate'].every(function (fn) { return w.rpc(fn, pen.token, { report_id: a1.report_id }).err === 'NotActive'; }));
  check('no session: report RPCs NoSession', ['reportList', 'reportGet', 'reportCreate', 'reportUpdate'].every(function (fn) { return w.rpc(fn, '', {}).err === 'NoSession'; }));
  /* Sheets may hand a date cell back as a Date object */
  var C = w.g.COL_('REPORTS');
  w.tabs.REPORTS.slice(1).forEach(function (r) { ['created_at', 'updated_at', 'inspection_at'].forEach(function (k) { r[C[k]] = new Date(r[C[k]]); }); });
  var dl = w.rpc('reportList', w.vA.token, {});
  check('Date cells come back as strings, order kept', dl.ok && dl.data.every(function (x) { return ['created_at', 'updated_at', 'inspection_at'].every(function (k) { return typeof x[k] === 'string'; }); }) && J(ids(dl)) === J([a2.report_id, a1.report_id]), J(dl).slice(0, 250));
  var gd = w.rpc('reportGet', w.vA.token, { report_id: a1.report_id });
  check('Date cells: update with the value just read is not a false Conflict', gd.ok && update(w, w.vA, gd.data, { title: 'after date' }).ok, J(gd.data && gd.data.updated_at));

  var many = world(), d = many.disciplines()[0];
  for (var i = 0; i < 205; i++) create(many, many.vA, { station_kp: 'KP1+000', discipline: d, title: 't' + i });
  var l = many.rpc('reportList', many.vA.token, {});
  check('reportList max 200, newest first', l.ok && l.data.length === 200 && l.data[0].title === 't204', l.ok ? l.data.length + ' ' + l.data[0].title : J(l));
  check('number keeps 4 digits', /-0205$/.test(l.data[0].report_no), l.data && l.data[0].report_no);
});

section('Drive folders', function () {
  var w = world();
  var r = create(w, w.vA, { station_kp: 'KP1+000' }).data;
  var row = function () { return w.row('REPORTS', 'report_id', r.report_id); };
  var want = 'reports/KP1+000/2026-12/' + r.report_no;
  check('create makes reports/{LOC}/{YYYY-MM}/{report_no} and stores folder_id', !!row().folder_id && w.pathOf(row().folder_id) === want, row().folder_id ? w.pathOf(row().folder_id) : 'no folder_id');
  var fid = row().folder_id, n = w.drive.creates;
  w.resetMemo(); w.g.ensureFolder_(r.report_id); w.resetMemo(); w.g.ensureFolder_(r.report_id);
  check('ensureFolder_ repeated: same folder, nothing new', row().folder_id === fid && w.drive.creates === n, w.drive.creates - n + ' extra creates');
  var r2 = create(w, w.vA, { station_kp: 'KP1+000' }).data;
  var locs = w.kids('REPORTS').filter(function (f) { return f.getName() === 'KP1+000'; });
  check('second report reuses the LOC and month folders', locs.length === 1 && w.kids(locs[0].getId()).length === 1 && w.kids(w.kids(locs[0].getId())[0].getId()).length === 2);
  var mv = update(w, w.vA, r, { station_kp: 'KP2+000' }).data;
  check('renumber moves + renames the folder, same folder_id', row().folder_id === fid && w.pathOf(fid) === 'reports/KP2+000/2026-12/' + mv.report_no, w.pathOf(row().folder_id));

  w.drive.fail = true;
  var c = create(w, w.vA, { station_kp: 'KP3+000' });
  check('Drive error does not fail create', c.ok && !!c.data.report_no, J(c));
  var crow = c.ok ? w.row('REPORTS', 'report_id', c.data.report_id) : {};
  check('... folder_id left blank', c.ok && !crow.folder_id, crow.folder_id);
  var u = update(w, w.vA, mv, { station_kp: 'KP4+000' });
  check('Drive error does not fail update/renumber', u.ok, J(u));
  var threw = null;
  try { w.resetMemo(); w.g.ensureFolder_(r.report_id); } catch (e) { threw = e; }
  check('ensureFolder_ itself never throws on a Drive error', !threw, threw && threw.message);
  check('Drive error is logged somewhere (console or EVENT_LOG)', w.logs.some(function (l) { return /folder|drive/i.test(l); }) || w.rows('EVENT_LOG').some(function (e) { return /folder|drive/i.test(e.action + e.detail); }));
  w.drive.fail = false;
  w.resetMemo(); w.g.ensureFolder_(c.data.report_id);
  check('next call repairs a missing folder', w.row('REPORTS', 'report_id', c.data.report_id).folder_id && w.pathOf(w.row('REPORTS', 'report_id', c.data.report_id).folder_id) === 'reports/KP3+000/2026-12/' + c.data.report_no);
  w.resetMemo(); w.g.ensureFolder_(r.report_id);
  check('next call repairs a missed move/rename', w.pathOf(fid) === 'reports/KP4+000/2026-12/' + u.data.report_no, w.pathOf(fid));
  var c2 = create(w, w.vA, { station_kp: 'KP5+000' });
  var again = w.rpc('reportCreate', w.vA.token, rep(w, { report_id: c2.data.report_id }));
  check('retry of create leaves one folder per report', again.ok && w.kids(w.nodes[w.row('REPORTS', 'report_id', c2.data.report_id).folder_id].parent).length === 1);

  /* two executions at once: while the first is creating the report folder, a second one runs */
  w.drive.fail = true;
  var c3 = create(w, w.vA, { station_kp: 'KP6+000' });
  w.drive.fail = false;
  var held = [], reentered = false, blocked = false;
  w.hooks.beforeCreate = function (name) {
    if (name !== c3.data.report_no || reentered) return;
    reentered = true;
    if (w.locks.held) { blocked = true; return; }             /* a real second execution would wait on the script lock */
    var m = w.g.LOCK_HELD_; w.g.LOCK_HELD_ = false;
    try { w.g.ensureFolder_(c3.data.report_id); } catch (e) { held.push(e.message); }
    w.g.LOCK_HELD_ = m;
  };
  w.resetMemo(); w.g.ensureFolder_(c3.data.report_id);
  w.hooks.beforeCreate = null;
  var made = Object.keys(w.nodes).filter(function (k) { return w.nodes[k].name === c3.data.report_no && !w.nodes[k].trashed; });
  check('two ensureFolder_ calls at once make one folder (by lock or by guard)', reentered && made.length === 1, J({ reentered: reentered, lockHeld: blocked, folders: made.length, errs: held }));
  check('no lock left held', w.locks.held === 0, w.locks.held);
});

section('notifyUser_', function () {
  var w = world(), g = w.g;
  if (typeof g.notifyUser_ !== 'function') return check('notifyUser_ exists', false);
  var user = { user_id: 'u1', line_user_id: 'Uline123', email: 'to@u.test', line_friend: 'TRUE', full_name: 'N' };
  function run(over) {
    var u = Object.assign({}, user, over || {}), n0 = w.tabs.NOTIFY_LOG.length, f0 = w.fetches.length, m0 = w.mails.length, threw = null;
    w.resetMemo();
    try { g.notifyUser_(u, 'user_approved', 'Your PhotoRpt account is active', 'Your PhotoRpt account is active'); } catch (e) { threw = e; }
    var rows = w.rows('NOTIFY_LOG').slice(n0 - 1);
    var by = {}; rows.forEach(function (r) { by[/mail/i.test(r.channel) ? 'email' : /line/i.test(r.channel) ? 'line' : r.channel] = r; });
    return { threw: threw, rows: rows, line: by.line || {}, email: by.email || {}, fetches: w.fetches.slice(f0), mails: w.mails.slice(m0) };
  }
  var r = run();
  check('friend + email: SENT on both, one row per channel', !r.threw && r.rows.length === 2 && r.line.status === 'SENT' && r.email.status === 'SENT', J(r.rows));
  check('NOTIFY_LOG.recipient = user_id', r.rows.every(function (x) { return x.recipient === 'u1'; }), J(r.rows.map(function (x) { return x.recipient; })));
  var f = r.fetches[0] || { opts: {} }, body = {};
  try { body = JSON.parse(f.opts.payload); } catch (e) { /* checked below */ }
  check('LINE push: POST to /v2/bot/message/push with bearer LINE_MSG_TOKEN, JSON to line_user_id', f.url === 'https://api.line.me/v2/bot/message/push' && String(f.opts.method).toLowerCase() === 'post' &&
    (f.opts.headers || {}).Authorization === 'Bearer LINETOKEN-SECRET-123' && /json/.test(f.opts.contentType || '') && body.to === 'Uline123' && body.messages && body.messages[0].type === 'text', J(f).slice(0, 250));
  var lineLink = w.props.EXEC_URL + (w.props.EXEC_URL.indexOf('?') < 0 ? '?' : '&') + 'openExternalBrowser=1';   /* day 7 A */
  check('LINE message ends with EXEC_URL + openExternalBrowser=1', !!(body.messages && body.messages[0].text.trim().slice(-lineLink.length) === lineLink));
  check('email: to the address, subject [PhotoRpt] …, body has EXEC_URL then the day 6 footer', r.mails.length === 1 && r.mails[0].to === 'to@u.test' && r.mails[0].subject.indexOf('[PhotoRpt] ') === 0 && r.mails[0].body.indexOf(w.props.EXEC_URL) !== -1 && r.mails[0].body.trim().slice(-w.g.mailFooter_().length) === w.g.mailFooter_() && r.mails[0].body.indexOf(w.props.EXEC_URL) < r.mails[0].body.indexOf(w.g.mailFooter_()), J(r.mails).slice(0, 120));
  r = run({ line_friend: 'FALSE' });
  check('not a friend -> SKIPPED_NOT_FRIEND, no push, email still sent', !r.threw && r.line.status === 'SKIPPED_NOT_FRIEND' && !r.fetches.length && r.email.status === 'SENT', J(r.rows));
  r = run({ line_friend: false });
  check('boolean false line_friend also skipped', r.line.status === 'SKIPPED_NOT_FRIEND' && !r.fetches.length);
  r = run({ line_friend: true });
  check('boolean true line_friend sends', r.line.status === 'SENT');
  r = run({ email: '' });
  check('no email -> no email send and no email row, LINE still sent', !r.threw && !r.mails.length && r.line.status === 'SENT' && r.rows.length === 1, J(r.rows));
  var tok = w.props.LINE_MSG_TOKEN; w.props.LINE_MSG_TOKEN = '';
  r = run();
  check('no LINE_MSG_TOKEN -> SKIPPED_NO_CONFIG, no push', !r.threw && r.line.status === 'SKIPPED_NO_CONFIG' && !r.fetches.length && r.email.status === 'SENT', J(r.rows));
  w.props.LINE_MSG_TOKEN = '';
  check('not a friend is checked before a missing token', run({ line_friend: 'FALSE' }).line.status === 'SKIPPED_NOT_FRIEND');
  w.props.LINE_MSG_TOKEN = tok;
  w.line.code = 401;
  r = run();
  check('LINE http 401 -> FAILED, last_error mentions 401 only', !r.threw && r.line.status === 'FAILED' && /401/.test(r.line.last_error) && String(r.line.last_error).length < 20, J(r.line));
  w.line.code = 200; w.line.fail = true;
  r = run();
  check('LINE fetch throws -> FAILED with error name only, email still sent', !r.threw && r.line.status === 'FAILED' && r.line.last_error === 'FetchError' && r.email.status === 'SENT', J(r.rows));
  w.line.fail = false; w.mail.fail = true;
  r = run();
  check('MailApp throws -> FAILED with error name only', !r.threw && r.email.status === 'FAILED' && r.email.last_error === 'MailError' && r.line.status === 'SENT', J(r.rows));
  w.mail.fail = false; w.mail.quota = 0;
  r = run();
  check('mail quota 0 -> QUOTA_DEFERRED, nothing sent', !r.threw && r.email.status === 'QUOTA_DEFERRED' && !r.mails.length, J(r.rows));
  w.mail.quota = 100;
  var n0 = w.tabs.NOTIFY_LOG.length, threw = null;
  [null, undefined, {}, { line_friend: 'TRUE' }].forEach(function (u) { try { w.resetMemo(); g.notifyUser_(u, 'e', 's', 't'); } catch (e) { threw = e; } });
  check('notifyUser_ with null / empty user never throws', !threw, threw && threw.message);
  var saved = w.tabs.NOTIFY_LOG; delete w.tabs.NOTIFY_LOG; threw = null;
  try { w.resetMemo(); g.notifyUser_(user, 'e', 's', 't'); } catch (e) { threw = e; }
  w.tabs.NOTIFY_LOG = saved;
  check('notifyUser_ never throws when NOTIFY_LOG is unwritable', !threw, threw && threw.message);
  var dump = J(w.tabs.NOTIFY_LOG) + J(w.tabs.EVENT_LOG);
  check('no token, EXEC_URL or deployment id in NOTIFY_LOG / EVENT_LOG', dump.indexOf('LINETOKEN') === -1 && dump.indexOf('SECRETDEPLOY') === -1 && dump.indexOf('exec.secret') === -1);
  check('no token or EXEC_URL in console logs', J(w.logs).indexOf('LINETOKEN') === -1 && J(w.logs).indexOf('SECRETDEPLOY') === -1, J(w.logs.filter(function (l) { return /LINETOKEN|SECRETDEPLOY/.test(l); })).replace(/LINETOKEN[^ "]*|https:[^ "]*/g, '<redacted>'));

  /* a failing notification must not fail the approval */
  var p = w.addUser('VENDOR', 'PENDING', { company_id: 'C_VA' });
  w.line.fail = true; w.mail.fail = true;
  var ap = w.rpc('userApprove', w.admin.token, { user_id: p.id });
  check('userApprove succeeds when both channels fail', ap.ok && ap.data.status === 'ACTIVE', J(ap));
});

section('runSetup on a Day 1 database (upgrade)', function () {
  var cp = require('child_process'), os = require('os');
  var base = 'e56a81c', root = path.join(__dirname, '..');
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'photorpt-day1-'));
  cp.execFileSync('git', ['-C', root, 'ls-tree', '--name-only', base, 'src/']).toString().split('\n')
    .filter(function (f) { return /\.gs$/.test(f); })
    .forEach(function (f) { fs.writeFileSync(path.join(dir, path.basename(f)), cp.execFileSync('git', ['-C', root, 'show', base + ':' + f])); });
  var old = world({ noSetup: true, src: dir });
  old.runSetup();
  old.tabs.USERS.push(old.g.rowFrom_('USERS', { user_id: 'tp-1', line_user_id: 'Utp', full_name: 'Tp', role: 'ADMIN', status: 'ACTIVE', phone: '0812345678' }));
  old.tabs.COMPANIES.push(old.g.rowFrom_('COMPANIES', { company_id: 'TV', company_name: 'TestVendor', party: 'VENDOR', status: 'ACTIVE' }));
  old.tabs.EVENT_LOG.push(old.g.rowFrom_('EVENT_LOG', { ts: 't', action: 'login' }));
  var before = JSON.parse(J(old.tabs));
  var now = world({ noSetup: true });
  Object.keys(before).forEach(function (n) { now.tabs[n] = JSON.parse(J(before[n])); });
  now.runSetup();
  var added = Object.keys(now.tabs).filter(function (n) { return !before[n]; }).sort();
  check('only the 3 new tabs are added', J(added) === J(['REPORT_NOS', 'REPORT_SIGNERS', 'WATCHERS']), J(added) + ' (had ' + Object.keys(before).length + ')');
  var changed = Object.keys(before).filter(function (n) { return J(now.tabs[n].slice(0, before[n].length)) !== J(before[n]); });
  check('no existing header or row changed in any existing tab', !changed.length, J(changed));
  var grew = Object.keys(before).filter(function (n) { return now.tabs[n].length !== before[n].length; }).sort();
  check('only CONFIG, MASTER_LOC, MASTER_PKG gain rows', J(grew) === J(['CONFIG', 'MASTER_LOC', 'MASTER_PKG']), J(grew));
  check('CONFIG gains exactly photo_max_px, photo_jpeg_q + the four Day 5 pdf_ keys', J(now.tabs.CONFIG.slice(before.CONFIG.length).map(function (r) { return r[0]; }).sort()) ===
    J(['pdf_contract_no', 'pdf_logo_left', 'pdf_logo_right', 'pdf_project', 'photo_jpeg_q', 'photo_max_px']));
  check('no HEADER MISMATCH in the setup log', !now.logs.some(function (l) { return /HEADER MISMATCH/.test(l); }));
  check('seed sizes: MASTER_LOC 38, MASTER_PKG 283', now.rows('MASTER_LOC').length === 38 && now.rows('MASTER_PKG').length === 283, J([now.rows('MASTER_LOC').length, now.rows('MASTER_PKG').length]));
  fs.rmSync(dir, { recursive: true, force: true });
});

section('lock timeout in ensureFolder_ after a successful save', function () {
  var w = world();
  function busyAfterSave() { var n = 0; Object.defineProperty(w.hooks, 'lockBusy', { configurable: true, get: function () { return ++n > 1; } }); }
  function free() { delete w.hooks.lockBusy; }
  busyAfterSave();
  var c = create(w, w.vA, { station_kp: 'KP7+000' });
  free();
  check('create still answers ok and the report is stored', c.ok && !!w.row('REPORTS', 'report_id', c.data.report_id), J(c));
  check('... folder simply left for the next call', !w.row('REPORTS', 'report_id', c.data.report_id).folder_id);
  busyAfterSave();
  var u = update(w, w.vA, c.data, { title: 'saved while folder lock busy' });
  free();
  check('update still answers ok and is stored', u.ok && w.row('REPORTS', 'report_id', c.data.report_id).title === 'saved while folder lock busy', J(u));
  w.resetMemo(); w.g.ensureFolder_(c.data.report_id);
  check('next call creates the folder', !!w.row('REPORTS', 'report_id', c.data.report_id).folder_id);
  check('no lock left held', w.locks.held === 0);
});

console.log('\n' + passes + ' PASS, ' + fails + ' FAIL');
process.exit(fails ? 1 : 0);
