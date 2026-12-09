/*
 * Offline backend checks for Day 3 (docs/contracts/day3-interface.md REV 02): photos, RFI, signers.
 * Loads src/*.gs into a node vm with in-memory GAS fakes (Sheets, Drive folders + files, cache, lock).
 * Usage: node tests/verify_day3_backend.js        (exit 1 on any FAIL; NOTE lines never fail)
 * Written from the contract. Internal names used: COL_, objFrom_, rowFrom_, createSession_.
 * "At once" = a second RPC is run from inside the first one, at a point where the first holds no lock.
 * Fakes do NOT reproduce Sheets type coercion, real LockService waiting, real Drive or real timings.
 */
process.env.TZ = 'Asia/Bangkok';                  /* = appsscript.json timeZone */
var fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
var SRC = process.env.PHOTORPT_SRC || path.join(__dirname, '..', 'src'), fails = 0, passes = 0, notes = 0;
var J = JSON.stringify;

function check(name, ok, info) {
  if (ok) passes++; else fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (!ok && info !== undefined ? '  — ' + String(info).slice(0, 300) : ''));
}
function note(name, ok, info) {                   /* worth knowing, not fixed by the contract */
  if (ok) return;
  notes++;
  console.log('NOTE  ' + name + (info !== undefined ? '  — ' + String(info).slice(0, 300) : ''));
}
function section(name, fn) {
  console.log('\n== ' + name);
  try { fn(); } catch (e) { check(name + ': section crashed', false, e && e.stack); }
}
function uuid() { return crypto.randomUUID(); }

function world(opt) {
  opt = opt || {};
  var tabs = {}, cache = {}, hooks = {}, logs = [], locks = { held: 0, bad: 0 }, writes = [], cacheCfg = { fail: false };
  var clock = { now: Date.parse('2026-12-08T03:00:00.000Z') }, triggers = [];
  var props = { SESSION_HMAC_SECRET: 'test-secret', EXEC_URL: 'https://exec.secret.test/macros/s/SECRETDEPLOY/exec', DB_ID: 'db',
    LINE_LOGIN_CHANNEL_ID: 'lid', LINE_LOGIN_CHANNEL_SECRET: 's', LINE_MSG_TOKEN: 'LINETOKEN-SECRET-123',
    ADMIN_EMAILS: 'boss@x.test', ROOT_FOLDER_ID: 'ROOT', SYSTEM_FOLDER_ID: 'SYS', BACKUP_FOLDER_ID: 'BAK',
    RFI_FOLDER_ID: 'RFI', REPORTS_FOLDER_ID: 'REPORTS' };

  /* ---- Drive fake: folders and files in one tree ---- */
  var nodes = {}, files = {}, seq = 0, drive = { fail: false, failFileAt: 0, fileCalls: 0 };
  function die() { if (drive.fail) throw new Error('Service error: Drive'); }
  function iter(list) { var i = 0; return { hasNext: function () { return i < list.length; }, next: function () { return list[i++]; } }; }
  function blob(bytes, type, name) {
    var b = { bytes: bytes, type: type || '', name: name || '' };
    return { getBytes: function () { return b.bytes.slice(); }, getContentType: function () { return b.type; },
      getName: function () { return b.name; }, setName: function (n) { b.name = n; return this; },
      setContentType: function (t) { b.type = t; return this; } };
  }
  function fileNode(parent, bl) {
    die();
    drive.fileCalls++;
    if (drive.failFileAt && drive.fileCalls === drive.failFileAt) throw new Error('Service error: Drive');
    var f = { id: 'DRVID-file-' + (++seq), name: bl.getName(), parent: parent, bytes: bl.getBytes(), type: bl.getContentType(), trashed: false, lockHeld: locks.held };
    f.api = {
      getId: function () { return f.id; }, getName: function () { return f.name; },
      setName: function (x) { f.name = x; return f.api; },
      getBlob: function () { die(); if (f.gone) throw new Error('No item with the given ID'); return blob(f.bytes.slice(), f.type, f.name); },
      getSize: function () { return f.bytes.length; }, getMimeType: function () { return f.type; },
      isTrashed: function () { return f.trashed; }, setTrashed: function (v) { f.trashed = v; return f.api; },
      moveTo: function (dest) { f.parent = dest.getId(); return f.api; },
      setDescription: function () { return f.api; }
    };
    files[f.id] = f;
    if (hooks.afterFile) hooks.afterFile(f);
    return f.api;
  }
  function node(id, name, parent) {
    var n = { id: id, name: name, parent: parent, trashed: false };
    n.api = {
      getId: function () { return n.id; },
      getName: function () { die(); return n.name; },
      setName: function (x) { die(); n.name = x; return n.api; },
      createFolder: function (x) { die(); if (hooks.beforeFolder) hooks.beforeFolder(x); return node('DRVID-dir-' + (++seq), x, n.id).api; },
      createFile: function (a) { return fileNode(n.id, a); },
      getFolders: function () { die(); return iter(kids(n.id)); },
      getFoldersByName: function (x) {
        die();
        var found = kids(n.id).filter(function (f) { return f.getName() === x; });
        if (hooks.afterLookup) hooks.afterLookup(x);
        return iter(found);
      },
      getFiles: function () { die(); return iter(filesIn(n.id).map(function (f) { return f.api; })); },
      getFilesByName: function (x) { die(); return iter(filesIn(n.id).filter(function (f) { return f.name === x; }).map(function (f) { return f.api; })); },
      getParents: function () { die(); return iter(n.parent ? [nodes[n.parent].api] : []); },
      moveTo: function (dest) { die(); n.parent = dest.getId(); return n.api; },
      isTrashed: function () { return n.trashed; },
      setTrashed: function (v) { n.trashed = v; return n.api; }
    };
    nodes[id] = n;
    return n;
  }
  function kids(id) { return Object.keys(nodes).filter(function (k) { return nodes[k].parent === id && !nodes[k].trashed; }).map(function (k) { return nodes[k].api; }); }
  function filesIn(id) { return Object.keys(files).filter(function (k) { return files[k].parent === id && !files[k].trashed; }).map(function (k) { return files[k]; }); }
  node('MYDRIVE', 'My Drive', null); node('ROOT', 'PhotoRpt', 'MYDRIVE'); node('SYS', '_system', 'ROOT');
  node('BAK', 'backups', 'SYS'); node('RFI', '_rfi', 'ROOT'); node('REPORTS', 'reports', 'ROOT');

  function sheet(name) {
    var rows = tabs[name];
    function lit(v) { return typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v; }
    return {
      getName: function () { return name; },
      getDataRange: function () { return { getValues: function () {
        var v = rows.map(function (r) { return r.slice(); });
        if (hooks.afterRead) hooks.afterRead(name);
        return v;
      } }; },
      getLastRow: function () { return rows.length; },
      getMaxRows: function () { return Math.max(1000, rows.length); },
      getLastColumn: function () { return rows[0] ? rows[0].length : 1; },
      insertRowsAfter: function () {}, setFrozenRows: function () {},
      getRange: function (r, c, nr, nc) {
        return {
          getValues: function () { var o = []; for (var i = 0; i < (nr || 1); i++) { var src = rows[r - 1 + i] || [], ln = []; for (var j = 0; j < (nc || 1); j++) ln.push(src[c - 1 + j] === undefined ? '' : src[c - 1 + j]); o.push(ln); } return o; },
          getValue: function () { return this.getValues()[0][0]; },
          setFontWeight: function () { return this; },
          setValues: function (v) { writes.push({ tab: name, row: r, col: c - 1, n: v[0].length, lock: locks.held }); v.forEach(function (row, i) { var cur = rows[r - 1 + i] ? rows[r - 1 + i].slice() : []; row.forEach(function (x, j) { cur[c - 1 + j] = lit(x); }); rows[r - 1 + i] = cur; }); return this; },
          setValue: function (v) { writes.push({ tab: name, row: r, col: c - 1, n: 1, lock: locks.held }); rows[r - 1][c - 1] = lit(v); return this; },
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
  function signed(buf) { return Array.from(buf).map(function (b) { return b > 127 ? b - 256 : b; }); }  /* GAS bytes are signed */
  function cacheCheck() { if (cacheCfg.fail) throw new Error('Cache service error'); }
  function cachePut(k, v) { cacheCheck(); if (String(v).length > 102400) throw new Error('Argument too large: value'); cache[k] = String(v); }
  var isThumbKey = function () {};

  var g = {
    Date: FakeDate,
    Session: { getActiveUser: function () { return { getEmail: function () { return who.active; } }; },
      getEffectiveUser: function () { return { getEmail: function () { return who.effective; } }; } },
    DriveApp: { getRootFolder: function () { return nodes.MYDRIVE.api; },
      getFolderById: function (id) { die(); if (!nodes[id]) throw new Error('No item with the given ID'); return nodes[id].api; },
      getFileById: function (id) { die(); if (!files[id] || files[id].gone) { if (nodes[id] || id === 'ss') return { moveTo: function () {} }; throw new Error('No item with the given ID'); } return files[id].api; },
      createFile: function (a) { return fileNode('MYDRIVE', a); } },
    ScriptApp: { getProjectTriggers: function () { return triggers.slice(); }, getService: function () { return { getUrl: function () { return ''; } }; },
      newTrigger: function (fn) {                  /* Day 5: runSetup installs the sweep trigger */
        var every = 0, b = { timeBased: function () { return b; }, everyMinutes: function (m) { every = m; return b; },
          everyDays: function () { return b; }, atHour: function () { return b; },
          create: function () {
            var id = 'TRG-' + (triggers.length + 1), t = { getHandlerFunction: function () { return fn; }, getUniqueId: function () { return id; }, every: every };
            triggers.push(t);
            return t;
          } };
        return b;
      } },
    Logger: { log: function () { logs.push([].join.call(arguments, ' ')); } },
    console: { log: function () { logs.push([].join.call(arguments, ' ')); }, warn: function () { logs.push([].join.call(arguments, ' ')); }, error: function () { logs.push([].join.call(arguments, ' ')); } },
    PropertiesService: { getScriptProperties: function () { return { getProperties: function () { return props; },
      getProperty: function (k) { return props.hasOwnProperty(k) ? props[k] : null; }, setProperty: function (k, v) { props[k] = v; } }; } },
    CacheService: { getScriptCache: function () { return {
      /* session / user cache keys keep working when cacheCfg.fail is set (those are older code) */
      get: function (k) { if (!/^(S_|U_|R_|SPK_)/.test(k)) cacheCheck(); return cache.hasOwnProperty(k) ? cache[k] : null; },
      getAll: function (ks) { cacheCheck(); var o = {}; ks.forEach(function (k) { if (cache.hasOwnProperty(k)) o[k] = cache[k]; }); return o; },
      put: function (k, v) { if (!/^(S_|U_|R_|SPK_)/.test(k)) cachePut(k, v); else cache[k] = v; },
      putAll: function (o) { Object.keys(o).forEach(function (k) { cachePut(k, o[k]); }); },
      remove: function (k) { delete cache[k]; },
      removeAll: function (ks) { ks.forEach(function (k) { delete cache[k]; }); } }; } },
    LockService: { getScriptLock: function () { return {
      tryLock: function () { if (hooks.lockBusy && hooks.lockBusy()) return false; if (locks.held) locks.bad++; locks.held++; return true; },
      waitLock: function () { locks.held++; },
      releaseLock: function () { locks.held--; } }; } },
    SpreadsheetApp: { flush: function () {}, openById: function () { return {
      getSheetByName: function (n) { return tabs[n] ? sheet(n) : null; },
      insertSheet: function (n) { tabs[n] = []; return sheet(n); }, setSpreadsheetTimeZone: function () {},
      getSheets: function () { return Object.keys(tabs).map(sheet); }, deleteSheet: function () {} }; } },
    Utilities: {
      getUuid: function () { return crypto.randomUUID(); },
      sleep: function () {},
      newBlob: function (data, type, name) { return blob(typeof data === 'string' ? signed(Buffer.from(data)) : Array.from(data), type, name); },
      base64Decode: function (s) {
        s = String(s);
        if (s.length % 4 !== 0 || !/^[A-Za-z0-9+\/]*={0,2}$/.test(s)) throw new Error('Could not decode string.');
        return signed(Buffer.from(s, 'base64'));
      },
      base64Encode: function (b) { return typeof b === 'string' ? Buffer.from(b).toString('base64') : Buffer.from(b.map(function (x) { return x & 255; })).toString('base64'); },
      formatDate: function (d, tz, pat) {
        var s = new RealDate(d.getTime() + 25200000).toISOString();     /* Asia/Bangkok */
        var map = { yyyy: s.slice(0, 4), MM: s.slice(5, 7), dd: s.slice(8, 10), HH: s.slice(11, 13), mm: s.slice(14, 16), ss: s.slice(17, 19), SSS: s.slice(20, 23), XXX: '+07:00', Z: '+0700' };
        return String(pat || "yyyy-MM-dd'T'HH:mm:ssXXX").replace(/'([^']*)'|yyyy|SSS|XXX|MM|dd|HH|mm|ss|Z/g, function (m, q) { return q !== undefined ? q : map[m]; });
      },
      computeHmacSha256Signature: function (s, k) { return Array.from(crypto.createHmac('sha256', k).update(s).digest()); },
      computeDigest: function (a, s) { return Array.from(crypto.createHash('sha256').update(s).digest()); },
      DigestAlgorithm: {}, Charset: {}
    },
    MailApp: { getRemainingDailyQuota: function () { return 100; }, sendEmail: function () {} },
    UrlFetchApp: { fetch: function () { return { getResponseCode: function () { return 200; }, getContentText: function () { return '{}'; } }; } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (t) { return { text: t, setMimeType: function () { return this; } }; } },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 1 } }
  };
  vm.createContext(g);
  fs.readdirSync(SRC).filter(function (f) { return /\.gs$/.test(f); }).forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), g, { filename: f });
  });

  function resetMemo() {                            /* every google.script.run call is a fresh execution */
    Object.keys(g).forEach(function (k) { if (typeof g[k] === 'function' && g[k]._memo !== undefined) delete g[k]._memo; });
  }
  var w = { g: g, tabs: tabs, cache: cache, cacheCfg: cacheCfg, hooks: hooks, logs: logs, locks: locks, writes: writes, clock: clock,
    nodes: nodes, files: files, drive: drive, kids: kids, filesIn: filesIn, replies: [], triggers: triggers, props: props, who: who };
  w.tick = function (ms) { clock.now += ms === undefined ? 2000 : ms; };
  w.rpc = function (fn, token, data) {
    resetMemo();
    if (typeof g[fn] !== 'function') return { ok: false, err: 'MISSING_FUNCTION ' + fn };
    var r;
    try { r = g[fn](token, data); } catch (e) { r = { ok: false, err: 'THREW ' + (e && e.stack) }; }
    if (/^(photo|rfi|signer|report)/.test(fn)) w.replies.push([fn, J(r)]);
    return r;
  };
  w.rows = function (tab) { return (tabs[tab] || []).slice(1).map(function (r) { return g.objFrom_(tab, r); }); };
  w.row = function (tab, key, val) { return w.rows(tab).filter(function (r) { return String(r[key]) === String(val); })[0] || null; };
  w.set = function (tab, key, val, field, v) {
    var C = g.COL_(tab), t = tabs[tab];
    for (var i = 1; i < t.length; i++) if (String(t[i][C[key]]) === String(val)) t[i][C[field]] = v;
    Object.keys(cache).forEach(function (k) { if (k.indexOf('U_') === 0) delete cache[k]; });
  };
  w.cfg = function (key, value) { w.set('CONFIG', 'key', key, 'value', value); resetMemo(); };
  w.addCompany = function (id, name, short_, party) {
    tabs.COMPANIES.push(g.rowFrom_('COMPANIES', { company_id: id, company_name: name, short_code: short_, party: party, status: 'ACTIVE' }));
    resetMemo();
  };
  var nUser = 0;
  w.addUser = function (role, status, extra) {
    var id = uuid(), n = ++nUser;
    var o = { user_id: id, line_user_id: 'Uline' + id, display_name: 'D' + n, full_name: 'Name ' + n,
      position: 'Pos ' + n, party: role === 'VIEWER' || role === 'ADMIN' ? '' : role, role: role, status: status,
      email: 'mail' + n + '@secret.test', phone: '08999' + ('00000' + n).slice(-5), line_friend: 'TRUE' };
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    tabs.USERS.push(g.rowFrom_('USERS', o));
    resetMemo();
    return { id: id, token: g.createSession_(id, 'LINE'), row: o };
  };

  who.active = who.effective; g.runSetup(); who.active = ''; resetMemo();
  w.addCompany('C_VA', 'Vendor Alpha', 'VALPHA', 'VENDOR');
  w.addCompany('C_VB', 'Vendor Beta', 'VBETA', 'VENDOR');
  w.addCompany('C_CT', 'Contractor Co', 'CTCO', 'CONTRACTOR');
  w.addCompany('C_OW', 'Owner Co', 'OWCO', 'OWNER');
  w.admin = w.addUser('ADMIN', 'ACTIVE', { company_id: 'C_CT', full_name: 'Admin Person' });
  w.vA = w.addUser('VENDOR', 'ACTIVE', { company_id: 'C_VA', full_name: 'Vera Alpha' });
  w.vA2 = w.addUser('VENDOR', 'ACTIVE', { company_id: 'C_VA', full_name: 'Alan Alpha' });
  w.vB = w.addUser('VENDOR', 'ACTIVE', { company_id: 'C_VB', full_name: 'Ben Beta' });
  w.ct = w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Somsak Sinopec' });
  w.ct2 = w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Anan Sinopec' });
  w.ow = w.addUser('OWNER', 'ACTIVE', { company_id: 'C_OW', full_name: 'Pim Owner' });
  w.ow2 = w.addUser('OWNER', 'ACTIVE', { company_id: 'C_OW', full_name: 'Boon Owner' });
  w.vw = w.addUser('VIEWER', 'ACTIVE', { company_id: 'C_OW', full_name: 'Vic Viewer' });
  w.disc = String(w.rows('MASTER_PKG')[0].discipline);
  w.report = function (u, over) {
    w.tick();
    var d = { report_id: uuid(), station_kp: 'KP12+345', discipline: w.disc, title: 'Weld inspection', system_package: '', inspection_at: '', remarks: '' };
    Object.keys(over || {}).forEach(function (k) { d[k] = over[k]; });
    var r = w.rpc('reportCreate', (u || w.vA).token, d);
    if (!r.ok) throw new Error('reportCreate failed ' + J(r));
    return r.data;
  };
  w.get = function (rep, u) { return w.rpc('reportGet', (u || w.vA).token, { report_id: rep.report_id }).data; };
  w.live = function (rep) {
    return w.rows('PHOTOS').filter(function (p) { return p.report_id === rep.report_id && String(p.deleted).toUpperCase() !== 'TRUE'; })
      .sort(function (a, b) { return a.seq - b.seq; });
  };
  w.liveFiles = function () { return Object.keys(files).filter(function (k) { return !files[k].trashed; }).map(function (k) { return files[k]; }); };
  w.snap = function () { return J([tabs.REPORTS, tabs.PHOTOS, tabs.RFI, tabs.REPORT_SIGNERS, Object.keys(files).map(function (k) { return [k, files[k].trashed]; })]); };
  return w;
}

function jpeg(n, tag) {
  var b = Buffer.alloc(n || 600, 7);
  b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xe0;
  b.write(String(tag || ''), 8);
  return b.toString('base64');
}
var PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64');
function iso(ms) { return new Date(ms).toISOString(); }
function payload(w, rep, over, metaOver) {
  var id = (over && over.photo_id) || uuid();
  var meta = { caption: 'Joint 12', lat: 13.7, lon: 100.5, accuracy_m: 8, captured_at: iso(w.clock.now - 5000), sent_at: iso(w.clock.now), file_age_s: 3, ua: 'TestUA' };
  Object.keys(metaOver || {}).forEach(function (k) { if (metaOver[k] === undefined) delete meta[k]; else meta[k] = metaOver[k]; });
  var d = { photo_id: id, report_id: rep.report_id, b64: jpeg(900, id), thumb_b64: jpeg(300, 't' + id), meta: meta };
  Object.keys(over || {}).forEach(function (k) { d[k] = over[k]; });
  return d;
}
function up(w, rep, over, metaOver, u) { w.tick(); return w.rpc('photoUpload', (u || w.vA).token, payload(w, rep, over, metaOver)); }
function must(r) { if (!r.ok) throw new Error('expected ok, got ' + J(r)); return r.data; }
var PHOTO_KEYS = ['accuracy_m', 'bytes', 'captured_at', 'caption', 'flags', 'lat', 'lon', 'photo_id', 'received_at', 'report_id', 'seq'].sort();
function isErr(r, e, detail) { return !!r && r.ok === false && r.err === e && (detail === undefined || r.detail === detail); }
function evCount(w) { return (w.tabs.EVENT_LOG || []).length; }
function onlyCells(w, from, allowed) {          /* every REPORTS write since `from` stays inside the allowed columns */
  var C = w.g.COL_('REPORTS'), ok = allowed.map(function (k) { return C[k]; });
  return w.writes.slice(from).filter(function (x) { return x.tab === 'REPORTS'; }).filter(function (x) {
    for (var c = x.col; c < x.col + x.n; c++) if (ok.indexOf(c) === -1) return true;
    return !x.lock;
  });
}

/* ================================================================= */

section('schema', function () {
  var w = world(), g = w.g;
  var txt = { PHOTOS: ['caption', 'captured_at_device', 'received_at_server', 'device_ua', 'flag_reason'], RFI: ['rfi_title', 'confirmed_by'] };
  Object.keys(txt).forEach(function (t) {
    var miss = txt[t].filter(function (c) { return (g.TEXT_COLS[t] || []).indexOf(c) === -1; });
    check('TEXT_COLS ' + t + ' has the Day 3 columns', !miss.length, 'missing ' + miss.join(','));
  });
  check('PHOTOS / RFI / REPORT_SIGNERS columns unchanged', J(g.HEADERS.PHOTOS) === J('photo_id report_id seq file_id thumb_file_id caption lat lon accuracy_m captured_at_device received_at_server clock_skew_s device_ua bytes source flag_reason deleted'.split(' ')) &&
    J(g.HEADERS.RFI) === J('rfi_id rfi_no rfi_title image_file_id ocr_raw ocr_engine source confirmed_by created_at deleted'.split(' ')) &&
    J(g.HEADERS.REPORT_SIGNERS) === J('rs_id report_id step user_id added_by added_at deleted'.split(' ')) && g.HEADERS.REPORTS.length === 30);
  var fns = ['photoUpload', 'photoUpdate', 'photoReorder', 'photoDelete', 'photoThumbs', 'photoGet', 'rfiSearch', 'rfiConfirm', 'signerCandidates', 'reportSignersSet'];
  var miss = fns.filter(function (f) { return typeof g[f] !== 'function'; });
  check('all 10 Day 3 RPCs exist', !miss.length, miss.join(','));
  ['Photos', 'Rfi', 'Signers'].forEach(function (n) {
    var file = path.join(SRC, n + '.gs');
    if (!fs.existsSync(file)) { check(n + '.gs exists', false); return; }
    var src = fs.readFileSync(file, 'utf8'), re = /^function (\w+)\s*\(([^)]*)\)\s*\{\s*\n?\s*([^\n]*)/gm, m, bad = [];
    while ((m = re.exec(src))) if (!/_$/.test(m[1]) && !/^return api_\(|^guard_\(/.test(m[3])) bad.push(m[1]);
    check(n + '.gs: every public function starts with the guard', !bad.length, bad.join(','));
    check(n + '.gs: no direct LockService use', !/LockService/.test(src));
    check(n + '.gs has a REV header', /REV\s*:\s*\d/.test(src.slice(0, 600)));
  });
});

section('report object + reportGet', function () {
  var w = world(), rep = w.report();
  var keys = ['rfi_id', 'rfi_no', 'lat', 'lon'];
  check('reportCreate result has rfi_id, rfi_no, lat, lon (null)', keys.every(function (k) { return k in rep; }) && rep.lat === null && rep.lon === null && !rep.rfi_id && !rep.rfi_no, J(rep));
  var got = w.get(rep);
  check('reportGet: photos [], rfi null, empty signers', J(got.photos) === '[]' && got.rfi === null && got.signers && J(got.signers.sinopec) === '[]' && J(got.signers.ptt) === '[]', J(got));
  check('reportGet: limits are numbers from CONFIG', got.limits && got.limits.max_photos === 24 && got.limits.photo_max_px === 1280 && got.limits.photo_jpeg_q === 0.7, J(got.limits));
  w.cfg('max_photos', '5'); w.cfg('photo_max_px', '1000');
  var l = w.get(rep).limits;
  check('limits follow CONFIG changes', l.max_photos === 5 && l.photo_max_px === 1000, J(l));
  w.tick();
  var up_ = w.rpc('reportUpdate', w.vA.token, { report_id: rep.report_id, station_kp: rep.station_kp, discipline: rep.discipline, title: 'x', system_package: '', inspection_at: '', remarks: '', updated_at: rep.updated_at });
  var list = w.rpc('reportList', w.vA.token, {});
  check('reportUpdate and reportList objects carry rfi_id, rfi_no, lat, lon', up_.ok && keys.every(function (k) { return k in up_.data; }) && list.ok && keys.every(function (k) { return k in list.data[0]; }), J(up_) + J(list.data[0]));
});

section('photoUpload: who may upload', function () {
  var w = world(), rep = w.report(), before = w.snap();
  var cases = [['CONTRACTOR', w.ct, 'Forbidden'], ['OWNER', w.ow, 'Forbidden'], ['VIEWER', w.vw, 'Forbidden'], ['ADMIN', w.admin, 'Forbidden'], ['other vendor company', w.vB, 'NotFound']];
  cases.forEach(function (c) {
    var r = up(w, rep, null, null, c[1]);
    check('photoUpload by ' + c[0] + ' -> ' + c[2], isErr(r, c[2]), J(r));
  });
  ['PENDING', 'DISABLED', 'REJECTED', 'NEW'].forEach(function (st) {
    var u = w.addUser('VENDOR', st, { company_id: 'C_VA' });
    check('photoUpload by ' + st + ' -> NotActive', isErr(up(w, rep, null, null, u), 'NotActive'));
  });
  check('photoUpload without a session -> NoSession', isErr(w.rpc('photoUpload', '', payload(w, rep)), 'NoSession'));
  check('photoUpload on an unknown report -> NotFound', isErr(up(w, { report_id: uuid() }), 'NotFound'));
  check('refused uploads changed nothing and made no files', w.snap() === before);
  check('a colleague of the same vendor company may upload', up(w, rep, null, null, w.vA2).ok);
  ['PENDING_SINOPEC', 'COMPLETED', 'REJECTED'].forEach(function (st) {
    w.set('REPORTS', 'report_id', rep.report_id, 'status', st);
    check('photoUpload while ' + st + ' -> Conflict', isErr(up(w, rep), 'Conflict'));
  });
});

section('photoUpload: stored data', function () {
  var w = world(), rep = w.report(), id = uuid(), before = w.row('REPORTS', 'report_id', rep.report_id);
  var d = payload(w, rep, { photo_id: id }, { captured_at: '2026-12-07T23:30:45.000Z', ua: new Array(500).join('u'), caption: '  Joint 12 weld  ' });
  var wr = w.writes.length, ev = evCount(w);
  var r = w.rpc('photoUpload', w.vA.token, d), p = r.data || {};
  check('upload ok', r.ok === true, J(r));
  check('Photo has exactly the contract keys (no Drive ids)', J(Object.keys(p).sort()) === J(PHOTO_KEYS), J(Object.keys(p)));
  check('seq 1, numbers as numbers, flags []', p.seq === 1 && p.lat === 13.7 && p.lon === 100.5 && p.accuracy_m === 8 && J(p.flags) === '[]' && p.bytes === Buffer.from(d.b64, 'base64').length && p.report_id === rep.report_id, J(p));
  check('captured_at / received_at are readable times', Date.parse(p.captured_at) === Date.parse(d.meta.captured_at) && !isNaN(Date.parse(p.received_at)), J([p.captured_at, p.received_at]));
  var row = w.row('PHOTOS', 'photo_id', id) || {};
  check('row: source capture_input, device_ua cut to 300, clock_skew_s whole seconds', row.source === 'capture_input' && String(row.device_ua).length === 300 && Number(row.clock_skew_s) === Math.round(Number(row.clock_skew_s)) && row.clock_skew_s !== '', J([row.source, String(row.device_ua).length, row.clock_skew_s]));
  var file = w.files[row.file_id] || {}, thumb = w.files[row.thumb_file_id] || {};
  var folderId = w.row('REPORTS', 'report_id', rep.report_id).folder_id;
  var dirName = function (f) { return f.parent && w.nodes[f.parent] ? [w.nodes[f.parent].name, w.nodes[f.parent].parent] : []; };
  check('files are in <report folder>/photos and /thumbs', J(dirName(file)) === J(['photos', folderId]) && J(dirName(thumb)) === J(['thumbs', folderId]), J([dirName(file), dirName(thumb), folderId]));
  var name = '20261208-063045_' + id.slice(0, 8) + '.jpg';
  check('file name = captured time in +07 + first 8 of photo_id', file.name === name && thumb.name === name, J([file.name, thumb.name, name]));
  check('file bytes are the sent bytes, type image/jpeg', file.bytes && Buffer.from(file.bytes.map(function (x) { return x & 255; })).toString('base64') === d.b64 && thumb.bytes && Buffer.from(thumb.bytes.map(function (x) { return x & 255; })).toString('base64') === d.thumb_b64 && file.type === 'image/jpeg', file.type);
  check('both files created without holding the lock', file.lockHeld === 0 && thumb.lockHeld === 0, J([file.lockHeld, thumb.lockHeld]));
  var after = w.row('REPORTS', 'report_id', rep.report_id);
  check('REPORTS photo_count 1, lat/lon set', Number(after.photo_count) === 1 && Number(after.lat) === 13.7 && Number(after.lon) === 100.5, J([after.photo_count, after.lat, after.lon]));
  check('REPORTS.updated_at untouched', String(after.updated_at) === String(before.updated_at), J([before.updated_at, after.updated_at]));
  var bad = onlyCells(w, wr, ['photo_count', 'lat', 'lon']);
  check('upload writes only photo_count / lat / lon in REPORTS, under the lock', !bad.length, J(bad));
  check('EVENT_LOG row written', evCount(w) > ev && w.rows('EVENT_LOG').slice(ev - 1).some(function (e) { return e.actor_user_id === w.vA.id; }));
  var got = w.get(rep);
  check('reportGet returns the photo, lat/lon numbers, photo_count', got.photos.length === 1 && got.photos[0].photo_id === id && J(Object.keys(got.photos[0]).sort()) === J(PHOTO_KEYS) && got.lat === 13.7 && got.lon === 100.5 && got.photo_count === 1, J(got).slice(0, 300));
  check('a header save with the updated_at read before the upload still works', w.rpc('reportUpdate', w.vA.token, { report_id: rep.report_id, station_kp: rep.station_kp, discipline: rep.discipline, title: 'after photo', system_package: '', inspection_at: '', remarks: '', updated_at: rep.updated_at }).ok);
  check('the header save kept photo_count / lat / lon', Number(w.row('REPORTS', 'report_id', rep.report_id).photo_count) === 1 && w.get(rep).lat === 13.7);
  var thumbCached = Object.keys(w.cache).some(function (k) { return w.cache[k] === d.thumb_b64 || String(w.cache[k]).indexOf(d.thumb_b64) !== -1; });
  check('thumb put in the cache at upload', thumbCached, J(Object.keys(w.cache)));
  ['=1+1', '+66 weld', '007', '1-2', '@x'].forEach(function (cap) {
    var x = up(w, rep, null, { caption: cap });
    var back = x.ok && w.get(rep).photos.filter(function (q) { return q.photo_id === x.data.photo_id; })[0];
    check('caption ' + J(cap) + ' comes back unchanged', x.ok && x.data.caption === cap && back.caption === cap, J(x));
  });
  var second = w.liveFiles().filter(function (f) { return dirName(f)[0] === 'photos'; });
  check('one photos folder and one thumbs folder', w.kids(folderId).map(function (f) { return f.getName(); }).sort().join() === 'photos,thumbs' && second.length === 6, J(w.kids(folderId).map(function (f) { return f.getName(); })));
});

section('photoUpload: idempotent', function () {
  var w = world(), rep = w.report(), other = w.report(), id = uuid(), d = payload(w, rep, { photo_id: id });
  var first = must(w.rpc('photoUpload', w.vA.token, d));
  var state = w.snap(), ev = evCount(w);
  w.tick(600000);
  var again = w.rpc('photoUpload', w.vA.token, d);
  check('same id again -> the stored Photo (even with an old sent_at), nothing written', again.ok && J(again.data) === J(first) && w.snap() === state && evCount(w) === ev, J(again));
  w.cfg('max_photos', '1');
  check('known id at max_photos -> still the stored Photo', w.rpc('photoUpload', w.vA.token, d).ok);
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'PENDING_SINOPEC');
  var late = w.rpc('photoUpload', w.vA.token, d);
  check('known id after submit -> still the stored Photo (before the DRAFT check)', late.ok && late.data.photo_id === id, J(late));
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'DRAFT'); w.cfg('max_photos', '24');
  check('known id on another report -> Conflict', isErr(w.rpc('photoUpload', w.vA.token, payload(w, other, { photo_id: id })), 'Conflict'));
  var leak = w.rpc('photoUpload', w.vB.token, d);
  check('another company sending that id + report -> NotFound, no photo data', isErr(leak, 'NotFound') && !leak.data, J(leak));
  var bRep = w.report(w.vB);
  var leak2 = w.rpc('photoUpload', w.vB.token, payload(w, bRep, { photo_id: id }));
  check("another company reusing the id on its own report -> Conflict, no photo data", isErr(leak2, 'Conflict') && !leak2.data, J(leak2));
  must(w.rpc('photoDelete', w.vA.token, { photo_id: id }));
  state = w.snap();
  var gone = w.rpc('photoUpload', w.vA.token, d);
  check('known but deleted -> {photo_id, deleted:true}, nothing written', gone.ok && J(gone.data) === J({ photo_id: id, deleted: true }) && w.snap() === state, J(gone));
  check('photo_id compared safely: same id in upper case does not add a second photo', (function () {
    var x = w.rpc('photoUpload', w.vA.token, payload(w, rep, { photo_id: id.toUpperCase() }));
    return !x.ok || x.data.deleted === true || w.live(rep).length <= 1;
  }()));
});

section('photoUpload: validation', function () {
  var w = world(), rep = w.report(), before = w.snap();
  [undefined, '', 'abc', '123', 5, null, '../../x', uuid() + 'x'].forEach(function (bad) {
    var d = payload(w, rep); d.photo_id = bad;
    var r = w.rpc('photoUpload', w.vA.token, d);
    check('photo_id ' + J(bad) + ' -> BadRequest', isErr(r, 'BadRequest'), J(r));
  });
  function bad(label, over, meta, field) {
    var r = up(w, rep, over, meta);
    var fields = [].concat(field);
    check(label + ' -> Invalid ' + fields.join('/'), isErr(r, 'Invalid') && fields.indexOf(r.detail) !== -1, J(r));
  }
  bad('caption missing', null, { caption: undefined }, 'caption');
  bad('caption blank', null, { caption: '   ' }, 'caption');
  bad('caption 201 chars', null, { caption: new Array(202).join('x') }, 'caption');
  bad('caption not a string', null, { caption: { a: 1 } }, 'caption');
  bad('b64 missing', { b64: '' }, null, 'b64');
  bad('b64 over 2,000,000 chars', { b64: jpeg(1500003) }, null, 'b64');
  bad('b64 with a data: prefix', { b64: 'data:image/jpeg;base64,' + jpeg() }, null, 'b64');
  bad('b64 not base64', { b64: '!!!!not base64!!!!' }, null, 'b64');
  bad('b64 is a PNG', { b64: PNG }, null, 'b64');
  bad('thumb missing', { thumb_b64: undefined }, null, 'thumb_b64');
  bad('thumb over 95,000 chars', { thumb_b64: jpeg(72000) }, null, 'thumb_b64');
  bad('thumb is a PNG', { thumb_b64: PNG }, null, 'thumb_b64');
  bad('captured_at missing', null, { captured_at: undefined }, 'captured_at');
  bad('captured_at junk', null, { captured_at: 'yesterday' }, 'captured_at');
  bad('sent_at missing', null, { sent_at: undefined }, 'sent_at');
  bad('sent_at junk', null, { sent_at: 'x' }, 'sent_at');
  bad('lat 90.1', null, { lat: 90.1 }, 'lat');
  bad('lat -90.1', null, { lat: -90.1 }, 'lat');
  bad('lon 180.1', null, { lon: 180.1 }, 'lon');
  bad('lon -181', null, { lon: -181 }, 'lon');
  bad('accuracy -1', null, { accuracy_m: -1 }, 'accuracy_m');
  bad('lat without lon / accuracy', null, { lon: null, accuracy_m: null }, ['lat', 'lon', 'accuracy_m']);
  bad('lat + lon without accuracy', null, { accuracy_m: null }, ['lat', 'lon', 'accuracy_m']);
  bad('accuracy without a position', null, { lat: null, lon: null }, ['lat', 'lon', 'accuracy_m']);
  bad('lat is text', null, { lat: 'north' }, 'lat');
  [[{ lat: null }, 'lat'], [{ lon: null }, 'lon'], [{ accuracy_m: null }, 'accuracy_m'], [{ lon: null, accuracy_m: null }, 'lon'], [{ lat: null, lon: null }, 'lat']].forEach(function (c) {
    var x = up(w, rep, null, c[0]);
    check('REV 02 partial GPS ' + J(c[0]) + ' -> Invalid ' + c[1] + ' (first missing)', isErr(x, 'Invalid', c[1]), J(x));
  });
  var noMeta = payload(w, rep); delete noMeta.meta;
  var r = w.rpc('photoUpload', w.vA.token, noMeta);
  check('no meta -> Invalid or BadRequest, not a crash', isErr(r, 'Invalid') || isErr(r, 'BadRequest'), J(r));
  var r2 = w.rpc('photoUpload', w.vA.token, undefined);
  check('no data at all -> a clean error', r2.ok === false && /^(Invalid|BadRequest|NotFound)$/.test(r2.err), J(r2));
  check('no invalid upload left a row or a file', w.snap() === before, w.liveFiles().length);
  check('boundaries ok: lat 90, lon -180, accuracy 0', up(w, rep, null, { lat: 90, lon: -180, accuracy_m: 0 }).ok);
  var zero = up(w, rep, null, { lat: 0, lon: 0, accuracy_m: 0 });
  check('lat/lon 0 is a real fix, not "no GPS"', zero.ok && zero.data.lat === 0 && zero.data.lon === 0 && J(zero.data.flags) === '[]', J(zero));
  check('caption of 200 chars ok', up(w, rep, null, { caption: new Array(201).join('x') }).ok);
  var big = up(w, rep, { b64: jpeg(1499997), thumb_b64: jpeg(71200) }, null);
  check('b64 just under 2,000,000 and thumb just under 95,000 accepted', big.ok, J(big).slice(0, 200));
});

section('photoUpload: flags', function () {
  var w = world(), rep = w.report();
  function flags(meta, label, want) {
    w.tick();
    var m = {};
    Object.keys(meta).forEach(function (k) { m[k] = typeof meta[k] === 'function' ? meta[k]() : meta[k]; });
    var r = w.rpc('photoUpload', w.vA.token, payload(w, rep, null, m));
    var got = r.ok ? r.data.flags.slice().sort() : null;
    check(label + ' -> ' + J(want), r.ok && J(got) === J(want.slice().sort()), J(r));
    return r.data || {};
  }
  flags({ sent_at: function () { return iso(w.clock.now - 301000); } }, 'sent_at 301 s behind', ['clock_skew']);
  flags({ sent_at: function () { return iso(w.clock.now + 301000); } }, 'sent_at 301 s ahead', ['clock_skew']);
  flags({ sent_at: function () { return iso(w.clock.now - 300000); } }, 'sent_at exactly 300 s', []);
  flags({ captured_at: function () { return iso(w.clock.now - 5 * 3600000); } }, 'captured 5 h ago but sent now (queued)', []);
  var off = flags({ sent_at: function () { return new Date(w.clock.now + 25200000).toISOString().replace('Z', '+07:00'); } }, 'sent_at with +07:00 offset', []);
  var s = w.row('PHOTOS', 'photo_id', off.photo_id);
  check('clock_skew_s ~0 for an exact clock', s && Math.abs(Number(s.clock_skew_s)) <= 1, s && s.clock_skew_s);
  flags({ lat: null, lon: null, accuracy_m: null }, 'no fix', ['no_gps']);
  flags({ accuracy_m: 50.5 }, 'accuracy 50.5 m', ['low_gps_accuracy']);
  flags({ accuracy_m: 50 }, 'accuracy exactly 50 m', []);
  flags({ file_age_s: 121 }, 'file_age_s 121', ['old_file']);
  flags({ file_age_s: 120 }, 'file_age_s 120', []);
  flags({ file_age_s: undefined }, 'file_age_s missing', []);
  var all = flags({ lat: null, lon: null, accuracy_m: null, file_age_s: 9999, sent_at: function () { return iso(w.clock.now - 3600000); } }, 'several at once', ['clock_skew', 'no_gps', 'old_file']);
  var row = w.row('PHOTOS', 'photo_id', all.photo_id);
  check('flag_reason is comma-joined', row && String(row.flag_reason).split(',').map(function (x) { return x.trim(); }).sort().join() === 'clock_skew,no_gps,old_file', row && row.flag_reason);
  w.cfg('clock_skew_flag_s', '10'); w.cfg('gps_accuracy_flag_m', '5');
  flags({ sent_at: function () { return iso(w.clock.now - 11000); }, accuracy_m: 6 }, 'thresholds from CONFIG', ['clock_skew', 'low_gps_accuracy']);
  w.cfg('clock_skew_flag_s', '300');
  var ahead = must(up(w, rep, null, { sent_at: iso(w.clock.now + 2000 + 90000) })), behind = must(up(w, rep, null, { sent_at: iso(w.clock.now + 2000 - 90000) }));
  var sk = [Number(w.row('PHOTOS', 'photo_id', ahead.photo_id).clock_skew_s), Number(w.row('PHOTOS', 'photo_id', behind.photo_id).clock_skew_s)];
  check('REV 02 clock_skew_s is signed: + = phone ahead', sk[0] === 90 && sk[1] === -90, J(sk));
  var z = must(up(w, rep, null, { captured_at: '2026-12-07T23:30:45Z' }));
  check('REV 02 captured_at stored and returned as +07:00', z.captured_at === '2026-12-08T06:30:45+07:00' && w.row('PHOTOS', 'photo_id', z.photo_id).captured_at_device === '2026-12-08T06:30:45+07:00', z.captured_at);
  var g = w.get(rep);
  var noGps = g.photos.filter(function (p) { return p.flags.indexOf('no_gps') !== -1; })[0];
  check('photo without GPS: lat/lon/accuracy_m are null in reportGet', noGps && noGps.lat === null && noGps.lon === null && noGps.accuracy_m === null, J(noGps));
});

section('report lat / lon average, max_photos', function () {
  var w = world(), rep = w.report();
  must(up(w, rep, null, { lat: null, lon: null, accuracy_m: null }));
  var g = w.get(rep);
  check('only no-GPS photos -> report lat/lon null', g.lat === null && g.lon === null, J([g.lat, g.lon]));
  var a = must(up(w, rep, null, { lat: 10, lon: 100 })), b = must(up(w, rep, null, { lat: 12, lon: 102 }));
  g = w.get(rep);
  check('average of the photos that have GPS', Math.abs(g.lat - 11) < 1e-6 && Math.abs(g.lon - 101) < 1e-6, J([g.lat, g.lon]));
  must(w.rpc('photoDelete', w.vA.token, { photo_id: a.photo_id }));
  g = w.get(rep);
  check('average recomputed after delete', g.lat === 12 && g.lon === 102, J([g.lat, g.lon]));
  must(w.rpc('photoDelete', w.vA.token, { photo_id: b.photo_id }));
  g = w.get(rep);
  check('blank again when no live photo has GPS', g.lat === null && g.lon === null && g.photo_count === 1, J([g.lat, g.lon, g.photo_count]));
  w.cfg('max_photos', '3');
  must(up(w, rep)); var third = must(up(w, rep));
  var before = w.snap(), r = up(w, rep);
  check('over max_photos -> Invalid max_photos, no row, no file', isErr(r, 'Invalid', 'max_photos') && w.snap() === before, J(r));
  must(w.rpc('photoDelete', w.vA.token, { photo_id: third.photo_id }));
  var again = up(w, rep);
  check('deleted photos do not count; new seq = last + 1', again.ok && again.data.seq === 3, J(again));
});

section('photoUpload: at once', function () {
  function during(w, fn) {                       /* run fn once, right after the first photo file is created */
    var done = false, out = {};
    w.hooks.afterFile = function () { if (done || w.locks.held) return; done = true; out.r = fn(); };
    return out;
  }
  var w = world(), rep = w.report(), d = payload(w, rep);
  var inner = during(w, function () { return w.rpc('photoUpload', w.vA.token, d); });
  var outer = w.rpc('photoUpload', w.vA.token, d);
  check('same photo twice at once: both answer ok with the same photo', outer.ok && inner.r && inner.r.ok && outer.data.photo_id === d.photo_id && J(outer.data) === J(inner.r.data), J([outer, inner.r]));
  check('same photo twice at once: one row, photo_count 1, 2 live files (the extra 2 trashed)', w.live(rep).length === 1 && w.rows('PHOTOS').length === 1 && w.get(rep).photo_count === 1 && w.liveFiles().length === 2 && Object.keys(w.files).length === 4,
    J([w.rows('PHOTOS').length, w.liveFiles().length, Object.keys(w.files).length]));
  var row = w.live(rep)[0];
  check('the row points at the files that were kept', w.files[row.file_id] && !w.files[row.file_id].trashed && !w.files[row.thumb_file_id].trashed);

  w = world(); rep = w.report();
  inner = during(w, function () { return w.rpc('photoUpload', w.vA2.token, payload(w, rep)); });
  outer = w.rpc('photoUpload', w.vA.token, payload(w, rep));
  var seqs = w.live(rep).map(function (p) { return Number(p.seq); });
  check('two different photos at once: seq 1,2, photo_count 2', outer.ok && inner.r.ok && J(seqs) === '[1,2]' && w.get(rep).photo_count === 2 && w.liveFiles().length === 4, J([seqs, outer, inner.r]));

  w = world(); rep = w.report(); w.cfg('max_photos', '1');
  inner = during(w, function () { return w.rpc('photoUpload', w.vA.token, payload(w, rep)); });
  outer = w.rpc('photoUpload', w.vA.token, payload(w, rep));
  check('max reached while the files were made -> Invalid max_photos, own files trashed', isErr(outer, 'Invalid', 'max_photos') && inner.r.ok && w.live(rep).length === 1 && w.liveFiles().length === 2, J([outer, w.liveFiles().length]));

  w = world(); rep = w.report(); d = payload(w, rep);
  inner = during(w, function () { var x = w.rpc('photoUpload', w.vA.token, d); w.rpc('photoDelete', w.vA.token, { photo_id: d.photo_id }); return x; });
  outer = w.rpc('photoUpload', w.vA.token, d);
  check('stored and deleted while the files were made -> {deleted:true}, not brought back', outer.ok && outer.data.deleted === true && w.live(rep).length === 0 && w.rows('PHOTOS').length === 1 && w.get(rep).photo_count === 0, J(outer));
  check('... and the late files are trashed (the first, tombstoned ones stay)', w.liveFiles().length === 2 && Object.keys(w.files).length === 4, J([w.liveFiles().length, Object.keys(w.files).length]));

  w = world(); rep = w.report();
  during(w, function () { w.set('REPORTS', 'report_id', rep.report_id, 'status', 'PENDING_SINOPEC'); });
  outer = w.rpc('photoUpload', w.vA.token, payload(w, rep));
  check('report left DRAFT while the files were made -> Conflict, no row, files trashed', isErr(outer, 'Conflict') && w.rows('PHOTOS').length === 0 && w.liveFiles().length === 0, J([outer, w.liveFiles().length]));
  check('... and the status was not written back', w.row('REPORTS', 'report_id', rep.report_id).status === 'PENDING_SINOPEC');

  w = world(); rep = w.report();
  during(w, function () { w.set('REPORTS', 'report_id', rep.report_id, 'deleted', 'TRUE'); });
  outer = w.rpc('photoUpload', w.vA.token, payload(w, rep));
  check('report deleted while the files were made -> NotFound, files trashed', isErr(outer, 'NotFound') && w.rows('PHOTOS').length === 0 && w.liveFiles().length === 0, J(outer));

  w = world(); rep = w.report();
  inner = during(w, function () {
    w.tick();
    return w.rpc('reportUpdate', w.vA.token, { report_id: rep.report_id, station_kp: 'BV5.8', discipline: rep.discipline, title: 'renamed', system_package: '', inspection_at: '', remarks: 'kept', updated_at: rep.updated_at });
  });
  outer = w.rpc('photoUpload', w.vA.token, payload(w, rep));
  var r2 = w.row('REPORTS', 'report_id', rep.report_id);
  check('header save + renumber while uploading: both succeed, header and new number kept', inner.r.ok && outer.ok && r2.title === 'renamed' && r2.remarks === 'kept' && r2.report_no === inner.r.data.report_no && r2.updated_at === inner.r.data.updated_at && Number(r2.photo_count) === 1, J([inner.r.ok, outer.ok, r2.title, r2.report_no]));
  var pf = w.live(rep)[0];
  check('... the photo sits under the moved report folder', pf && w.nodes[w.files[pf.file_id].parent].parent === r2.folder_id);

  /* the photos / thumbs folders: a second upload slips in after a folder lookup made without the lock */
  ['photos', 'thumbs'].forEach(function (name) {
    var wx = world(), rx = wx.report(), ran = false, second;
    wx.hooks.afterLookup = function (n) { if (ran || n !== name || wx.locks.held) return; ran = true; second = wx.rpc('photoUpload', wx.vA.token, payload(wx, rx)); };
    var first = wx.rpc('photoUpload', wx.vA.token, payload(wx, rx));
    var folder = wx.row('REPORTS', 'report_id', rx.report_id).folder_id;
    var same = wx.kids(folder).filter(function (f) { return f.getName() === name; }).length;
    check('two uploads at once make only one "' + name + '" folder', first.ok && (!ran || second.ok) && same === 1, J([first.ok, same, ran]));
    check('... and no lock was nested or left held', wx.locks.bad === 0 && wx.locks.held === 0, J(wx.locks));
  });
  check('no lock nested or left held', w.locks.bad === 0 && w.locks.held === 0, J(w.locks));
});

section('photoUpload: failures', function () {
  var w = world(), rep = w.report();
  w.set('REPORTS', 'report_id', rep.report_id, 'folder_id', '');
  var r = up(w, rep);
  check('blank folder_id -> folder made, upload ok', r.ok && !!w.row('REPORTS', 'report_id', rep.report_id).folder_id, J(r));
  w = world(); rep = w.report();
  w.set('REPORTS', 'report_id', rep.report_id, 'folder_id', '');
  w.drive.fail = true;
  r = up(w, rep);
  check('blank folder_id and Drive down -> ServerError, no row', isErr(r, 'ServerError') && !w.rows('PHOTOS').length && w.locks.held === 0, J(r));
  w.drive.fail = false;
  [1, 2].forEach(function (n) {
    var wx = world(), rx = wx.report(), d = payload(wx, rx);
    wx.drive.failFileAt = n;
    var x = wx.rpc('photoUpload', wx.vA.token, d);
    check('Drive error on file ' + n + ' -> ServerError, no row, lock free', isErr(x, 'ServerError') && !wx.rows('PHOTOS').length && wx.locks.held === 0, J(x));
    note('Drive error on file ' + n + ' leaves an orphan file in the report folder', wx.liveFiles().length === 0, wx.liveFiles().length + ' live file(s)');
    wx.drive.failFileAt = 0;
    check('... the retry then succeeds', wx.rpc('photoUpload', wx.vA.token, d).ok);
  });
  w = world(); rep = w.report();
  var made = false;
  w.hooks.afterFile = function () { made = true; };
  w.hooks.lockBusy = function () { return made && Object.keys(w.files).length >= 2; };
  var d2 = payload(w, rep);
  r = w.rpc('photoUpload', w.vA.token, d2);
  check('lock busy for the second check -> Busy (client retries), no row', isErr(r, 'Busy') && !w.rows('PHOTOS').length, J(r));
  note('Busy at the second check leaves orphan files; every retry adds 2 more', w.liveFiles().length === 0, w.liveFiles().length + ' live file(s)');
  w.hooks.lockBusy = null;
  check('... the retry then succeeds, once', w.rpc('photoUpload', w.vA.token, d2).ok && w.live(rep).length === 1);
  w = world(); rep = w.report();
  w.cacheCfg.fail = true;
  r = up(w, rep);
  check('cache error at upload is ignored', r.ok, J(r));
  var t = w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: [r.data && r.data.photo_id] });
  check('cache error at thumb read is ignored', t.ok && !!t.data[r.data.photo_id], J(t).slice(0, 200));
});

section('photoUpdate', function () {
  var w = world(), rep = w.report(), p = must(up(w, rep)), before = w.row('REPORTS', 'report_id', rep.report_id).updated_at;
  var wr = w.writes.length, ev = evCount(w);
  var r = w.rpc('photoUpdate', w.vA.token, { photo_id: p.photo_id, caption: '  =New caption ' });
  check('re-caption ok, Photo returned', r.ok && r.data.caption === '=New caption' && J(Object.keys(r.data).sort()) === J(PHOTO_KEYS) && w.get(rep).photos[0].caption === '=New caption', J(r));
  check('re-caption: EVENT_LOG, updated_at untouched, REPORTS not rewritten', evCount(w) > ev && w.row('REPORTS', 'report_id', rep.report_id).updated_at === before && !onlyCells(w, wr, ['photo_count', 'lat', 'lon']).length);
  check('other columns of the photo row kept', (function () { var q = w.row('PHOTOS', 'photo_id', p.photo_id); return q.seq == 1 && !!q.file_id && !!q.thumb_file_id && Number(q.lat) === 13.7 && q.source === 'capture_input'; }()));
  var snap = w.snap();
  [['', 'blank'], ['   ', 'spaces'], [new Array(202).join('x'), '201 chars'], [undefined, 'missing']].forEach(function (c) {
    var x = w.rpc('photoUpdate', w.vA.token, { photo_id: p.photo_id, caption: c[0] });
    check('caption ' + c[1] + ' -> Invalid caption', isErr(x, 'Invalid', 'caption'), J(x));
  });
  [[w.ct, 'Forbidden'], [w.ow, 'Forbidden'], [w.vw, 'Forbidden'], [w.admin, 'Forbidden'], [w.vB, 'NotFound']].forEach(function (c) {
    var x = w.rpc('photoUpdate', c[0].token, { photo_id: p.photo_id, caption: 'hack' });
    check('photoUpdate by ' + c[0].row.full_name + ' -> ' + c[1], isErr(x, c[1]), J(x));
  });
  check('unknown photo -> NotFound', isErr(w.rpc('photoUpdate', w.vA.token, { photo_id: uuid(), caption: 'x' }), 'NotFound'));
  check('nothing changed by the refused calls', w.snap() === snap);
  var p2 = must(up(w, rep));
  must(w.rpc('photoDelete', w.vA.token, { photo_id: p2.photo_id }));
  var x2 = w.rpc('photoUpdate', w.vA.token, { photo_id: p2.photo_id, caption: 'zombie' });
  check('REV 02 re-caption of a deleted photo -> NotFound', isErr(x2, 'NotFound'), J(x2));
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'PENDING_SINOPEC');
  check('photoUpdate while not DRAFT -> Conflict', isErr(w.rpc('photoUpdate', w.vA.token, { photo_id: p.photo_id, caption: 'x' }), 'Conflict'));
});

section('photoReorder', function () {
  var w = world(), rep = w.report(), other = w.report();
  var ids = [1, 2, 3, 4].map(function (i) { return must(up(w, rep, null, { caption: 'c' + i })).photo_id; });
  var foreign = must(up(w, other)).photo_id;
  var names = ids.map(function (id) { return w.files[w.row('PHOTOS', 'photo_id', id).file_id].name; });
  var upd = w.row('REPORTS', 'report_id', rep.report_id).updated_at, wr = w.writes.length, ev = evCount(w);
  var order = [ids[2], ids[0], ids[3], ids[1]];
  var r = w.rpc('photoReorder', w.vA.token, { report_id: rep.report_id, photo_ids: order });
  check('reorder ok -> Photo[] in the new order, seq 1..4', r.ok && J(r.data.map(function (p) { return p.photo_id; })) === J(order) && J(r.data.map(function (p) { return p.seq; })) === '[1,2,3,4]', J(r).slice(0, 300));
  check('reportGet follows the new order', J(w.get(rep).photos.map(function (p) { return p.photo_id; })) === J(order));
  check('files not renamed', J(ids.map(function (id) { return w.files[w.row('PHOTOS', 'photo_id', id).file_id].name; })) === J(names));
  check('reorder: EVENT_LOG, updated_at untouched, no header cells written', evCount(w) > ev && w.row('REPORTS', 'report_id', rep.report_id).updated_at === upd && !onlyCells(w, wr, ['photo_count', 'lat', 'lon']).length);
  var snap = w.snap();
  var bad = { 'one missing': order.slice(1), 'one extra unknown': order.concat([uuid()]), 'duplicate': [order[0], order[0], order[2], order[3]],
    'duplicate added': order.concat([order[0]]), "another report's photo": order.slice(0, 3).concat([foreign]), 'empty list': [] };
  Object.keys(bad).forEach(function (k) {
    var x = w.rpc('photoReorder', w.vA.token, { report_id: rep.report_id, photo_ids: bad[k] });
    check('reorder with ' + k + ' -> Conflict', isErr(x, 'Conflict'), J(x));
  });
  var x = w.rpc('photoReorder', w.vA.token, { report_id: rep.report_id });
  check('reorder without photo_ids -> a clean refusal', x.ok === false && /^(Conflict|BadRequest|Invalid)$/.test(x.err), J(x));
  [[w.ct, 'Forbidden'], [w.admin, 'Forbidden'], [w.vw, 'Forbidden'], [w.vB, 'NotFound']].forEach(function (c) {
    var y = w.rpc('photoReorder', c[0].token, { report_id: rep.report_id, photo_ids: order });
    check('photoReorder by ' + c[0].row.full_name + ' -> ' + c[1], isErr(y, c[1]), J(y));
  });
  check('refused reorders changed nothing', w.snap() === snap);
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'PENDING_SINOPEC');
  check('reorder while not DRAFT -> Conflict', isErr(w.rpc('photoReorder', w.vA.token, { report_id: rep.report_id, photo_ids: order }), 'Conflict'));
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'DRAFT');
  must(w.rpc('photoDelete', w.vA.token, { photo_id: order[0] }));
  check('reorder with a deleted id (stale client) -> Conflict', isErr(w.rpc('photoReorder', w.vA.token, { report_id: rep.report_id, photo_ids: order }), 'Conflict'));
});

section('photoDelete', function () {
  var w = world(), rep = w.report();
  var ids = [1, 2, 3].map(function () { return must(up(w, rep)).photo_id; });
  var files = w.liveFiles().length, upd = w.row('REPORTS', 'report_id', rep.report_id).updated_at, wr = w.writes.length, ev = evCount(w);
  var r = w.rpc('photoDelete', w.vA.token, { photo_id: ids[1] });
  check('delete -> Photo[] left, seq closed up', r.ok && J(r.data.map(function (p) { return [p.photo_id, p.seq]; })) === J([[ids[0], 1], [ids[2], 2]]), J(r).slice(0, 300));
  var row = w.row('PHOTOS', 'photo_id', ids[1]);
  check('tombstone: row kept with deleted=TRUE, files stay in Drive', row && String(row.deleted).toUpperCase() === 'TRUE' && w.liveFiles().length === files, J([row && row.deleted, w.liveFiles().length]));
  check('delete: photo_count 2, updated_at untouched, only own cells, EVENT_LOG', w.get(rep).photo_count === 2 && w.row('REPORTS', 'report_id', rep.report_id).updated_at === upd && !onlyCells(w, wr, ['photo_count', 'lat', 'lon']).length && evCount(w) > ev);
  var snap = w.snap();
  var again = w.rpc('photoDelete', w.vA.token, { photo_id: ids[1] });
  check('already deleted -> same answer, no error, nothing written', again.ok && J(again.data) === J(r.data) && w.snap() === snap, J(again).slice(0, 200));
  [[w.ct, 'Forbidden'], [w.ow, 'Forbidden'], [w.admin, 'Forbidden'], [w.vw, 'Forbidden'], [w.vB, 'NotFound']].forEach(function (c) {
    var x = w.rpc('photoDelete', c[0].token, { photo_id: ids[0] });
    check('photoDelete by ' + c[0].row.full_name + ' -> ' + c[1], isErr(x, c[1]), J(x));
  });
  var leak = w.rpc('photoDelete', w.vB.token, { photo_id: ids[1] });
  check('another company deleting an already-deleted id -> NotFound, no list', isErr(leak, 'NotFound') && !leak.data, J(leak));
  check('unknown photo -> NotFound', isErr(w.rpc('photoDelete', w.vA.token, { photo_id: uuid() }), 'NotFound'));
  check('refused deletes changed nothing', w.snap() === snap);
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'PENDING_SINOPEC');
  check('delete while not DRAFT -> Conflict', isErr(w.rpc('photoDelete', w.vA.token, { photo_id: ids[0] }), 'Conflict') && w.live(rep).length === 2);
  check('REV 02 deleting an already deleted photo on a non-DRAFT report -> Conflict', isErr(w.rpc('photoDelete', w.vA.token, { photo_id: ids[1] }), 'Conflict'));
  check('REV 02 photoUpdate of a deleted photo on a non-DRAFT report -> Conflict', isErr(w.rpc('photoUpdate', w.vA.token, { photo_id: ids[1], caption: 'x' }), 'Conflict'));
});

section('photoThumbs / photoGet', function () {
  var w = world(), rep = w.report(), mine = [], sent = {};
  for (var i = 0; i < 7; i++) { var d = payload(w, rep); w.tick(); must(w.rpc('photoUpload', w.vA.token, d)); mine.push(d.photo_id); sent[d.photo_id] = d; }
  var bRep = w.report(w.vB), bd = payload(w, bRep);
  must(w.rpc('photoUpload', w.vB.token, bd));
  var r = w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: mine.slice(0, 6) });
  check('6 thumbs as {photo_id: b64}', r.ok && Object.keys(r.data).length === 6 && mine.slice(0, 6).every(function (id) { return r.data[id] === sent[id].thumb_b64; }), J(r).slice(0, 200));
  [w.admin, w.ct, w.ow, w.vw, w.vA2].forEach(function (u) {
    var x = w.rpc('photoThumbs', u.token, { report_id: rep.report_id, photo_ids: [mine[0]] });
    var y = w.rpc('photoGet', u.token, { photo_id: mine[0] });
    check('photoThumbs + photoGet allowed for ' + u.row.full_name, x.ok && x.data[mine[0]] === sent[mine[0]].thumb_b64 && y.ok && y.data.b64 === sent[mine[0]].b64 && y.data.photo_id === mine[0], J(x).slice(0, 100) + J(y).slice(0, 100));
  });
  check('photoGet returns only {photo_id, b64}', J(Object.keys(w.rpc('photoGet', w.vA.token, { photo_id: mine[0] }).data).sort()) === J(['b64', 'photo_id']));
  check('photoThumbs: other company -> NotFound', isErr(w.rpc('photoThumbs', w.vB.token, { report_id: rep.report_id, photo_ids: [mine[0]] }), 'NotFound'));
  check('photoGet: other company -> NotFound', isErr(w.rpc('photoGet', w.vB.token, { photo_id: mine[0] }), 'NotFound'));
  var cross = w.rpc('photoThumbs', w.vB.token, { report_id: bRep.report_id, photo_ids: [mine[0], bd.photo_id] });
  check("asking for another company's photo through one's own report gives nothing of it", cross.ok && !cross.data[mine[0]] && cross.data[bd.photo_id] === bd.thumb_b64, J(cross).slice(0, 300));
  var unk = w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: [uuid(), mine[1]] });
  check('unknown id left out', unk.ok && Object.keys(unk.data).join() === mine[1], J(unk).slice(0, 200));
  [[], mine.slice(0, 7), 'x', undefined].forEach(function (list) {
    var x = w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: list });
    check('photoThumbs with ' + (Array.isArray(list) ? list.length + ' ids' : J(list)) + ' -> refused', isErr(x, 'BadRequest'), J(x).slice(0, 100));
  });
  Object.keys(w.cache).forEach(function (k) { if (!/^(S_|U_|R_|SPK_)/.test(k)) delete w.cache[k]; });
  var row = w.row('PHOTOS', 'photo_id', mine[2]);
  w.files[row.thumb_file_id].gone = true;
  var part = w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: [mine[2], mine[3]] });
  check('unreadable thumb left out, the rest returned', part.ok && Object.keys(part.data).join() === mine[3], J(part).slice(0, 200));
  var row3 = w.row('PHOTOS', 'photo_id', mine[3]);
  w.files[row3.thumb_file_id].gone = true;
  var cached = w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: [mine[3]] });
  check('a thumb is cached at first read', cached.ok && cached.data[mine[3]] === sent[mine[3]].thumb_b64, J(cached).slice(0, 200));
  var leak = w.rpc('photoThumbs', w.vB.token, { report_id: bRep.report_id, photo_ids: [mine[3]] });
  check('cached thumbs are still scoped to the report', leak.ok && !leak.data[mine[3]], J(leak).slice(0, 200));
  w.files[w.row('PHOTOS', 'photo_id', mine[4]).file_id].gone = true;
  var g = w.rpc('photoGet', w.vA.token, { photo_id: mine[4] });
  check('photoGet with an unreadable file -> clean error', g.ok === false && /^(NotFound|ServerError)$/.test(g.err), J(g));
  check('photoGet unknown -> NotFound', isErr(w.rpc('photoGet', w.vA.token, { photo_id: uuid() }), 'NotFound'));
  must(w.rpc('photoDelete', w.vA.token, { photo_id: mine[0] }));
  var delT = w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: [mine[0]] });
  check('deleted photo: no thumb, photoGet NotFound', delT.ok && !delT.data[mine[0]] && isErr(w.rpc('photoGet', w.vA.token, { photo_id: mine[0] }), 'NotFound'), J(delT).slice(0, 200));
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'COMPLETED');
  check('thumbs still readable when not DRAFT', w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: [mine[1]] }).ok);
});

section('rfiConfirm', function () {
  var w = world(), rep = w.report(), rep2 = w.report(w.vA2), upd = w.row('REPORTS', 'report_id', rep.report_id).updated_at;
  var wr = w.writes.length, ev = evCount(w);
  var r = w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: '  RFI-5TP2   001 ', rfi_title: 'Backfill' });
  check('new number: {rfi_id, rfi_no, rfi_title, format_ok}', r.ok && J(Object.keys(r.data).sort()) === J(['format_ok', 'rfi_id', 'rfi_no', 'rfi_title']) && r.data.rfi_no === 'RFI-5TP2 001' && r.data.rfi_title === 'Backfill' && r.data.format_ok === true, J(r));
  var row = w.row('RFI', 'rfi_id', r.data.rfi_id), rr = w.row('REPORTS', 'report_id', rep.report_id);
  check('RFI row source MANUAL, confirmed_by, created_at', row && row.source === 'MANUAL' && row.confirmed_by === w.vA.id && !!row.created_at, J(row));
  check('report linked, updated_at untouched, only rfi cells written, EVENT_LOG', rr.rfi_id === r.data.rfi_id && rr.rfi_no === 'RFI-5TP2 001' && rr.updated_at === upd && !onlyCells(w, wr, ['rfi_id', 'rfi_no']).length && evCount(w) > ev, J(onlyCells(w, wr, ['rfi_id', 'rfi_no'])));
  var g = w.get(rep);
  check('reportGet.rfi + rfi_id / rfi_no', g.rfi && J(Object.keys(g.rfi).sort()) === J(['rfi_id', 'rfi_no', 'rfi_title']) && g.rfi.rfi_title === 'Backfill' && g.rfi_no === 'RFI-5TP2 001' && g.rfi_id === r.data.rfi_id, J(g.rfi));
  var same = w.rpc('rfiConfirm', w.vA.token, { report_id: rep2.report_id, rfi_no: 'rfi-5tp2001', rfi_title: 'Other title' });
  check('same number ignoring case and spaces -> same row, title kept', same.ok && same.data.rfi_id === r.data.rfi_id && same.data.rfi_title === 'Backfill' && same.data.rfi_no === 'RFI-5TP2 001' && w.rows('RFI').length === 1, J([same, w.rows('RFI').length]));
  check('the report stores the number as in the RFI row', w.row('REPORTS', 'report_id', rep2.report_id).rfi_no === 'RFI-5TP2 001', w.row('REPORTS', 'report_id', rep2.report_id).rfi_no);
  var b1 = must(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: '007' }));
  check('"007" stays text; blank title', b1.rfi_no === '007' && b1.rfi_title === '' && w.row('REPORTS', 'report_id', rep.report_id).rfi_no === '007' && w.get(rep).rfi.rfi_no === '007', J(b1));
  var b2 = must(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: '007', rfi_title: '=Filled' }));
  check('blank title filled later, same row', b2.rfi_id === b1.rfi_id && b2.rfi_title === '=Filled' && w.get(rep).rfi.rfi_title === '=Filled' && w.rows('RFI').length === 2, J(b2));
  var back = must(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_id: r.data.rfi_id }));
  check('by rfi_id replaces the earlier link', back.rfi_id === r.data.rfi_id && back.rfi_no === 'RFI-5TP2 001' && back.format_ok === true && w.get(rep).rfi.rfi_id === r.data.rfi_id, J(back));
  var snap = w.snap();
  [[{ rfi_no: '' }, 'rfi_no'], [{ rfi_no: '   ' }, 'rfi_no'], [{ rfi_no: new Array(62).join('9') }, 'rfi_no'], [{ rfi_no: 'A1', rfi_title: new Array(202).join('t') }, 'rfi_title'], [{}, 'rfi_no']].forEach(function (c) {
    var d = c[0]; d.report_id = rep.report_id;
    var x = w.rpc('rfiConfirm', w.vA.token, d);
    check('rfiConfirm bad ' + c[1] + ' (' + J(c[0]).slice(0, 40) + ') -> Invalid', isErr(x, 'Invalid', c[1]), J(x));
  });
  check('unknown rfi_id -> NotFound', isErr(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_id: uuid() }), 'NotFound'));
  [[w.ct, 'Forbidden'], [w.ow, 'Forbidden'], [w.vw, 'Forbidden'], [w.admin, 'Forbidden'], [w.vB, 'NotFound']].forEach(function (c) {
    var x = w.rpc('rfiConfirm', c[0].token, { report_id: rep.report_id, rfi_no: 'HACK' });
    check('rfiConfirm by ' + c[0].row.full_name + ' -> ' + c[1], isErr(x, c[1]), J(x));
  });
  check('refused calls made no RFI row and changed no report', w.snap() === snap);
  check('60-char number and 200-char title accepted', w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: new Array(61).join('7'), rfi_title: new Array(201).join('t') }).ok);
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'PENDING_SINOPEC');
  check('rfiConfirm while not DRAFT -> Conflict', isErr(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: 'LATE' }), 'Conflict') && !w.row('RFI', 'rfi_no', 'LATE'));
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'DRAFT');
  function fmt(re, no) { w.cfg('rfi_no_regex', re); var x = w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: no }); return x.ok ? x.data.format_ok : J(x); }
  check('regex match -> format_ok true', fmt('^RFI-\\d+$', 'RFI-9') === true);
  check('regex mismatch -> format_ok false but saved', fmt('^RFI-\\d+$', 'WRONG-9') === false && w.get(rep).rfi_no === 'WRONG-9');
  check('broken regex -> format_ok true', fmt('([', 'ANY-1') === true);
  check('blank regex -> format_ok true', fmt('', 'ANY-2') === true);
});

section('rfiConfirm: one row per number, header save in between', function () {
  var w = world(), rep = w.report(), rep2 = w.report(w.vA2), ran = false, second;
  w.hooks.afterRead = function (tab) { if (ran || tab !== 'RFI' || w.locks.held) return; ran = true; second = w.rpc('rfiConfirm', w.vA2.token, { report_id: rep2.report_id, rfi_no: 'rfi 1' }); };
  var first = w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: 'RFI 1' });
  w.hooks.afterRead = null;
  if (!ran) second = w.rpc('rfiConfirm', w.vA2.token, { report_id: rep2.report_id, rfi_no: 'rfi 1' });
  check('two calls at once -> one RFI row, both linked to it', first.ok && second.ok && w.rows('RFI').length === 1 && first.data.rfi_id === second.data.rfi_id, J([w.rows('RFI').length, first, second]));
  check('no lock nested or left held', w.locks.bad === 0 && w.locks.held === 0, J(w.locks));
  var r = w.row('REPORTS', 'report_id', rep.report_id);
  w.tick();
  check('header save with the old updated_at still works after RFI', w.rpc('reportUpdate', w.vA.token, { report_id: rep.report_id, station_kp: rep.station_kp, discipline: rep.discipline, title: 't2', system_package: '', inspection_at: '', remarks: '', updated_at: rep.updated_at }).ok);
  check('header save keeps the RFI link', w.row('REPORTS', 'report_id', rep.report_id).rfi_no === r.rfi_no && !!w.get(rep).rfi);
});

section('rfiSearch + reportList by rfi_no', function () {
  var w = world(), a = w.report(), b = w.report(w.vB);
  function conf(u, rep, no, title) { w.tick(); return must(w.rpc('rfiConfirm', u.token, { report_id: rep.report_id, rfi_no: no, rfi_title: title })); }
  var old = conf(w.vA, a, 'AAA-OLD', 'old alpha');          /* later replaced: still "confirmed by" company A */
  var cur = conf(w.vA, a, 'AAA-NEW', 'Trench works');
  var beta = conf(w.vB, b, 'BBB-1', 'beta secret');
  function nos(u, text) { var x = w.rpc('rfiSearch', u.token, text === undefined ? {} : { text: text }); return x.ok ? x.data.map(function (q) { return q.rfi_no; }) : J(x); }
  check('VENDOR sees only its company (linked or confirmed), newest first', J(nos(w.vA)) === J(['AAA-NEW', 'AAA-OLD']), J(nos(w.vA)));
  check('colleague in the same company sees the same', J(nos(w.vA2)) === J(nos(w.vA)));
  check('other company sees only its own', J(nos(w.vB)) === J(['BBB-1']), J(nos(w.vB)));
  check('ADMIN sees all, newest first', J(nos(w.admin)) === J(['BBB-1', 'AAA-NEW', 'AAA-OLD']), J(nos(w.admin)));
  var res = w.rpc('rfiSearch', w.vA.token, {}).data;
  check('rows are exactly {rfi_id, rfi_no, rfi_title}', res.every(function (q) { return J(Object.keys(q).sort()) === J(['rfi_id', 'rfi_no', 'rfi_title']); }), J(res[0]));
  check('text matches number (any case)', J(nos(w.vA, 'aaa-new')) === J(['AAA-NEW']), J(nos(w.vA, 'aaa-new')));
  check('text matches title', J(nos(w.vA, 'trench')) === J(['AAA-NEW']), J(nos(w.vA, 'trench')));
  check('text cannot reach another company', J(nos(w.vA, 'beta')) === '[]' && J(nos(w.vA, 'BBB')) === '[]');
  [w.ct, w.ow, w.vw].forEach(function (u) { check('rfiSearch by ' + u.row.full_name + ' -> Forbidden', isErr(w.rpc('rfiSearch', u.token, {}), 'Forbidden')); });
  check('by rfi_id of another company -> NotFound, no link', isErr(w.rpc('rfiConfirm', w.vA.token, { report_id: a.report_id, rfi_id: beta.rfi_id }), 'NotFound') && w.get(a).rfi.rfi_id === cur.rfi_id);
  check('by rfi_id replaced earlier but confirmed by own company -> ok', w.rpc('rfiConfirm', w.vA2.token, { report_id: a.report_id, rfi_id: old.rfi_id }).ok);
  var shared = conf(w.vA, a, 'bbb-1', '');
  check('typing a number another company used reuses that one row', shared.rfi_id === beta.rfi_id && w.rows('RFI').filter(function (q) { return /bbb-1/i.test(q.rfi_no); }).length === 1, J(shared));
  check('... and it then shows up for both companies', nos(w.vA).indexOf('BBB-1') !== -1 && nos(w.vB).indexOf('BBB-1') !== -1);
  var list = w.rpc('reportList', w.vA.token, { text: 'bbb-1' });
  check('reportList text matches rfi_no (own company only)', list.ok && list.data.length === 1 && list.data[0].report_id === a.report_id && list.data[0].rfi_no === 'BBB-1', J(list).slice(0, 300));
  check('reportList by rfi_no for ADMIN finds both', w.rpc('reportList', w.admin.token, { text: 'BBB-1' }).data.length === 2);
  w.set('REPORTS', 'report_id', b.report_id, 'deleted', 'TRUE');
  w.set('RFI', 'rfi_id', beta.rfi_id, 'confirmed_by', w.vA.id);
  check('link through a deleted report does not count', nos(w.vB).indexOf('BBB-1') === -1, J(nos(w.vB)));
  for (var i = 0; i < 25; i++) conf(w.vA, a, 'MANY-' + i, '');
  var many = w.rpc('rfiSearch', w.vA.token, {}).data;
  check('max 20, newest first', many.length === 20 && many[0].rfi_no === 'MANY-24' && many[19].rfi_no === 'MANY-5', J([many.length, many[0], many[19]]));
});

section('signerCandidates', function () {
  var w = world();
  w.addUser('CONTRACTOR', 'DISABLED', { company_id: 'C_CT', full_name: 'Gone Disabled' });
  w.addUser('OWNER', 'PENDING', { company_id: 'C_OW', full_name: 'Gone Pending' });
  w.addUser('OWNER', 'ACTIVE', { company_id: 'C_OW', full_name: 'Gone Deleted', deleted: 'TRUE' });
  var r = w.rpc('signerCandidates', w.vA.token, {});
  var names = function (k) { return r.ok ? r.data[k].map(function (u) { return u.full_name; }) : J(r); };
  check('sinopec = ACTIVE CONTRACTOR users by name', J(names('sinopec')) === J(['Anan Sinopec', 'Somsak Sinopec']), J(names('sinopec')));
  check('ptt = ACTIVE OWNER users by name', J(names('ptt')) === J(['Boon Owner', 'Pim Owner']), J(names('ptt')));
  var all = r.ok ? r.data.sinopec.concat(r.data.ptt) : [];
  check('rows are exactly user_id, full_name, position, company_name', all.length && all.every(function (u) { return J(Object.keys(u).sort()) === J(['company_name', 'full_name', 'position', 'user_id']); }), J(all[0]));
  check('company_name filled', all.length && all[0].company_name === 'Contractor Co');
  check('no email / phone / LINE id', !/secret\.test|08999|Uline/.test(J(r)), J(r).slice(0, 300));
  check('ADMIN may list', w.rpc('signerCandidates', w.admin.token, {}).ok);
  [w.ct, w.ow, w.vw].forEach(function (u) { check('signerCandidates by ' + u.row.full_name + ' -> Forbidden', isErr(w.rpc('signerCandidates', u.token, {}), 'Forbidden')); });
});

section('reportSignersSet', function () {
  var w = world(), rep = w.report();
  function set(u, sinopec, ptt, report) { w.tick(); return w.rpc('reportSignersSet', u.token, { report_id: (report || rep).report_id, sinopec: sinopec, ptt: ptt }); }
  function liveRows() { return w.rows('REPORT_SIGNERS').filter(function (x) { return String(x.deleted).toUpperCase() !== 'TRUE'; }); }
  var upd = w.row('REPORTS', 'report_id', rep.report_id).updated_at, wr = w.writes.length, ev = evCount(w);
  var r = set(w.vA, [w.ct.id, w.ct.id], [w.ow.id]);
  check('creator sets signers; repeats dropped', r.ok && r.data.sinopec.length === 1 && r.data.ptt.length === 1 && liveRows().length === 2, J(r));
  var s = r.ok ? r.data.sinopec[0] : {};
  check('Signer = {user_id, full_name, position, company_name, active:true}', J(Object.keys(s).sort()) === J(['active', 'company_name', 'full_name', 'position', 'user_id']) && s.active === true && s.company_name === 'Contractor Co' && s.full_name === 'Somsak Sinopec', J(s));
  var rows = liveRows();
  check('rows: step SINOPEC / PTT, added_by, added_at', rows.map(function (x) { return x.step; }).sort().join() === 'PTT,SINOPEC' && rows.every(function (x) { return x.added_by === w.vA.id && x.added_at && x.rs_id; }), J(rows));
  check('updated_at untouched, no REPORTS header cells, EVENT_LOG', w.row('REPORTS', 'report_id', rep.report_id).updated_at === upd && !onlyCells(w, wr, []).length && evCount(w) > ev);
  var g = w.get(rep);
  check('reportGet.signers matches', J(g.signers) === J(r.data), J(g.signers));
  var keep = rows.filter(function (x) { return x.user_id === w.ct.id; })[0], dropped = rows.filter(function (x) { return x.user_id === w.ow.id; })[0];
  ev = evCount(w);
  var r2 = set(w.vA, [w.ct.id, w.ct2.id], [w.ow2.id]);
  var after = w.rows('REPORT_SIGNERS');
  var kept = after.filter(function (x) { return x.rs_id === keep.rs_id; })[0], gone = after.filter(function (x) { return x.rs_id === dropped.rs_id; })[0];
  check('diff: unchanged row untouched, removed tombstoned, added appended', r2.ok && J(kept) === J(keep) && String(gone.deleted).toUpperCase() === 'TRUE' && after.length === 4 && liveRows().length === 3, J(after));
  var log = w.rows('EVENT_LOG').slice(ev - 1).map(function (e) { return String(e.detail); }).join(' ');
  check('EVENT_LOG holds added and removed ids', log.indexOf(w.ct2.id) !== -1 && log.indexOf(w.ow2.id) !== -1 && log.indexOf(w.ow.id) !== -1, log.slice(0, 300));
  var snap = w.snap(), evSame = evCount(w);
  var same = set(w.vA, [w.ct2.id, w.ct.id], [w.ow2.id]);
  check('same lists again (other order) -> no row changes', same.ok && w.snap() === snap, J(same));
  check('REV 02 no change -> no EVENT_LOG row', evCount(w) === evSame);
  check('same-company vendor who is not the creator -> Forbidden', isErr(set(w.vA2, [], []), 'Forbidden'));
  check('other company vendor -> NotFound', isErr(set(w.vB, [], []), 'NotFound'));
  [w.ct, w.ow, w.vw].forEach(function (u) { check('reportSignersSet by ' + u.row.full_name + ' -> Forbidden', isErr(set(u, [], []), 'Forbidden')); });
  var dis = w.addUser('CONTRACTOR', 'DISABLED', { company_id: 'C_CT' });
  var delu = w.addUser('OWNER', 'ACTIVE', { company_id: 'C_OW', deleted: 'TRUE' });
  [[[w.ow.id], [], 'sinopec', 'an OWNER in sinopec'], [[], [w.ct.id], 'ptt', 'a CONTRACTOR in ptt'], [[w.vA.id], [], 'sinopec', 'a VENDOR'], [[dis.id], [], 'sinopec', 'a DISABLED user'],
    [[], [delu.id], 'ptt', 'a deleted user'], [[uuid()], [], 'sinopec', 'an unknown id'], [[], [w.admin.id], 'ptt', 'the ADMIN']].forEach(function (c) {
    var x = set(w.vA, c[0], c[1]);
    check('adding ' + c[3] + ' -> Invalid ' + c[2], isErr(x, 'Invalid', c[2]), J(x));
  });
  var x1 = set(w.vA, 'abc', []), x2 = set(w.vA, [], undefined);
  check('non-list input -> Invalid, nothing removed', isErr(x1, 'Invalid', 'sinopec') && isErr(x2, 'Invalid', 'ptt'), J([x1, x2]));
  var eleven = [];
  for (var i = 0; i < 11; i++) eleven.push(w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT' }).id);
  check('11 signers on one step -> Invalid', isErr(set(w.vA, eleven, []), 'Invalid', 'sinopec'));
  check('refused calls changed nothing', J(w.rows('REPORT_SIGNERS')) === J(after));
  check('10 signers accepted', set(w.vA, eleven.slice(0, 10), []).ok && liveRows().length === 10);
  set(w.vA, [w.ct.id], [w.ow.id]);
  w.set('USERS', 'user_id', w.ct.id, 'status', 'DISABLED');
  w.set('USERS', 'user_id', w.ow.id, 'role', 'VIEWER');
  var g2 = w.get(rep);
  check('no longer ACTIVE / wrong role -> active:false in reportGet', g2.signers.sinopec[0].active === false && g2.signers.ptt[0].active === false && g2.signers.sinopec[0].full_name === 'Somsak Sinopec', J(g2.signers));
  var stay = set(w.vA, [w.ct.id, w.ct2.id], [w.ow.id]);
  check('already picked inactive signers may stay', stay.ok && stay.data.sinopec.length === 2 && stay.data.ptt.length === 1, J(stay));
  set(w.vA, [w.ct2.id], [w.ow.id]);
  check('once removed, an inactive user cannot be re-added', isErr(set(w.vA, [w.ct2.id, w.ct.id], [w.ow.id]), 'Invalid', 'sinopec'));
  check('ADMIN may set signers', set(w.admin, [w.ct2.id], [w.ow2.id]).ok && liveRows().some(function (q) { return q.added_by === w.admin.id; }));
  check('empty lists allowed while DRAFT', set(w.vA, [], []).ok && liveRows().length === 0);
  var re = set(w.vA, [w.ct2.id], []);
  check('re-adding after removal appends a new row', re.ok && liveRows().length === 1 && w.rows('REPORT_SIGNERS').filter(function (q) { return q.user_id === w.ct2.id; }).length >= 2);
  var seen = [w.ct2, w.ow2, w.vw, w.admin, w.vA2].every(   /* ct is disabled by now */function (u) { var q = w.get(rep, u); return q && q.signers.sinopec.length === 1; });
  check('everyone who may see the report sees the signers', seen);
  w.set('REPORTS', 'report_id', rep.report_id, 'status', 'COMPLETED');   /* Day 4: PENDING_* is now editable */
  check('COMPLETED -> Conflict for creator and ADMIN', isErr(set(w.vA, [], []), 'Conflict') && isErr(set(w.admin, [], []), 'Conflict') && liveRows().length === 1);
  check('unknown report -> NotFound', isErr(set(w.vA, [], [], { report_id: uuid() }), 'NotFound'));

  var w2 = world(), rp = w2.report(), ran = false, second;
  var body = { report_id: rp.report_id, sinopec: [w2.ct.id], ptt: [w2.ow.id] };
  w2.hooks.afterRead = function (tab) { if (ran || tab !== 'REPORT_SIGNERS' || w2.locks.held) return; ran = true; second = w2.rpc('reportSignersSet', w2.admin.token, body); };
  var first = w2.rpc('reportSignersSet', w2.vA.token, body);
  w2.hooks.afterRead = null;
  if (!ran) second = w2.rpc('reportSignersSet', w2.admin.token, body);
  check('two saves at once -> no duplicate signer rows', first.ok && second.ok && w2.rows('REPORT_SIGNERS').length === 2, J(w2.rows('REPORT_SIGNERS').length));
  w2.tick();
  check('header save with the old updated_at still works after signers', w2.rpc('reportUpdate', w2.vA.token, { report_id: rp.report_id, station_kp: rp.station_kp, discipline: rp.discipline, title: 't2', system_package: '', inspection_at: '', remarks: '', updated_at: rp.updated_at }).ok);
});

section('nothing private reaches the client', function () {
  var w = world(), rep = w.report(), p = must(up(w, rep)), p2 = must(up(w, rep));
  w.rpc('photoUpdate', w.vA.token, { photo_id: p.photo_id, caption: 'x' });
  w.rpc('photoReorder', w.vA.token, { report_id: rep.report_id, photo_ids: [p2.photo_id, p.photo_id] });
  w.rpc('photoThumbs', w.vA.token, { report_id: rep.report_id, photo_ids: [p.photo_id] });
  w.rpc('photoGet', w.ct.token, { photo_id: p.photo_id });
  w.rpc('photoDelete', w.vA.token, { photo_id: p2.photo_id });
  w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: 'R1' });
  w.rpc('rfiSearch', w.vA.token, {});
  w.rpc('signerCandidates', w.vA.token, {});
  w.rpc('reportSignersSet', w.vA.token, { report_id: rep.report_id, sinopec: [w.ct.id], ptt: [w.ow.id] });
  w.rpc('reportGet', w.ct.token, { report_id: rep.report_id });
  w.rpc('reportList', w.vA.token, {});
  var bad = w.replies.filter(function (x) {            /* Day 4: reportGet carries qr_url (app link + QR token), nothing else may */
    return /DRVID|folder_id|file_id|qr_token|secret\.test|08999|Uline|line_user_id|confirmed_by|SECRET/.test(x[1].replace(/"qr_url":"[^"]*"/g, ''));
  });
  check('no Drive id, QR token, email, phone or LINE id in ' + w.replies.length + ' replies', !bad.length, bad.length && bad[0][0] + ' ' + bad[0][1].slice(0, 250));
  var errs = w.replies.filter(function (x) { return /"ok":false/.test(x[1]) && /stack|Error:|DRVID/.test(x[1]); });
  check('errors carry no stack or ids', !errs.length, J(errs.slice(0, 1)));
});

console.log('\n' + passes + ' passed, ' + fails + ' failed, ' + notes + ' note(s)');
process.exit(fails ? 1 : 0);
