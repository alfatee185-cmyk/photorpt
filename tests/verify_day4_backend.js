/*
 * Offline backend checks for Day 4 (docs/contracts/day4-interface.md REV 05): submit, signatures,
 * reject / revise, content_hash, one-time-code reopen, ADMIN reopen / void, QR.
 * Reuses the GAS fakes of verify_day3_backend.js (everything above its first section).
 * Usage: node tests/verify_day4_backend.js        (exit 1 on any FAIL; NOTE lines never fail)
 * Written from the contract. Internal names used: the day3 ones plus doGet, notifyUser_.
 * "At once" = a second RPC is run from inside the first one, at a point where the first holds no lock.
 * Fakes do NOT reproduce Sheets type coercion, real LockService waiting, real Drive, LINE or mail.
 */
var harness = require('fs').readFileSync(require('path').join(__dirname, 'verify_day3_backend.js'), 'utf8');
eval(harness.slice(0, harness.indexOf('/* ================================================================= */')));

var REASON = 'Wrong joint photo';
var VOID_SENTENCE = 'The report goes back to the vendor and all signatures are cancelled.';

/* ---------- Day 4 world: record mail / LINE / Drive calls and cache TTLs ---------- */

function world4(opt) {
  var w = world(opt), g = w.g;
  w.sent = [];            /* {channel, to, text, subject, lock} */
  w.driveLocked = [];     /* Drive file work done while the lock was held */
  w.fail = { line: false, mail: false };
  w.ttl = {};
  w.cacheWrites = [];
  g.UrlFetchApp = { fetch: function (url, o) {
    if (w.locks.held) w.driveLocked.push('UrlFetch');
    if (/api\.line\.me/.test(url)) {
      var p = JSON.parse(o.payload);
      w.sent.push({ channel: 'line', to: p.to, text: p.messages[0].text, subject: '', lock: w.locks.held });
    }
    return { getResponseCode: function () { return w.fail.line ? 500 : 200; }, getContentText: function () { return '{}'; } };
  } };
  g.MailApp = { getRemainingDailyQuota: function () { return 100; }, sendEmail: function (to, subject, body) {
    if (w.locks.held) w.driveLocked.push('MailApp');
    if (w.fail.mail) throw new Error('Mail error');
    w.sent.push({ channel: 'email', to: to, text: body, subject: subject, lock: w.locks.held });
  } };
  var realCache = g.CacheService.getScriptCache;
  g.CacheService = { getScriptCache: function () {
    var c = realCache(), put = c.put;
    c.put = function (k, v, ttl) { w.ttl[k] = ttl; w.cacheWrites.push({ k: k, v: String(v), ttl: ttl, lock: w.locks.held }); put(k, v, ttl); };
    return c;
  } };
  w.hooks.afterFile = function (f) { watchFile(w, f); if (w.onFile) w.onFile(f); };
  w.set4 = function (tab, key, val, field, v) {
    w.set(tab, key, val, field, v);
    Object.keys(g).forEach(function (k) { if (typeof g[k] === 'function' && g[k]._memo !== undefined) delete g[k]._memo; });
  };
  w.status = function (rep) { return String(w.row('REPORTS', 'report_id', rep.report_id).status); };
  w.rowR = function (rep) { return w.row('REPORTS', 'report_id', rep.report_id); };
  w.sigs = function (rep) { return w.rows('SIGNATURES').filter(function (s) { return s.report_id === rep.report_id; }); };
  w.liveSigs = function (rep) { return w.sigs(rep).filter(function (s) { return !String(s.voided_at); }); };
  w.pngFiles = function () { return Object.keys(w.files).map(function (k) { return w.files[k]; }).filter(function (f) { return /\.png$/i.test(f.name); }); };
  w.livePng = function () { return w.pngFiles().filter(function (f) { return !f.trashed; }); };
  w.events = function (rep, action) {
    return w.rows('EVENT_LOG').filter(function (e) { return String(e.entity_id) === rep.report_id && (!action || e.action === action); });
  };
  w.moved = function (rep, from, to, action) {  /* an EVENT_LOG row with from, to, rev (REV 02: and its action) */
    return w.events(rep, action).some(function (e) {
      try { var d = JSON.parse(e.detail); return d.from === from && d.to === to && d.rev !== undefined; } catch (x) { return false; }
    });
  };
  w.state = function () { return J([w.tabs.REPORTS, w.tabs.SIGNATURES, w.tabs.REPORT_SIGNERS, w.tabs.PHOTOS, w.livePng().length]); };
  return w;
}

function watchFile(w, f) {
  ['setTrashed', 'getBlob', 'setName', 'moveTo'].forEach(function (m) {
    var real = f.api[m];
    f.api[m] = function () { if (w.locks.held) w.driveLocked.push(m + ' ' + f.name); return real.apply(this, arguments); };
  });
  if (f.lockHeld) w.driveLocked.push('createFile ' + f.name);
}

function png(tag, n) {
  var b = Buffer.alloc(n || 300, 3);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]).copy(b);
  b.write(String(tag || ''), 16);
  return b.toString('base64');
}

/* Sign data for user u: the hash is what reportGet shows that user now */
function sd(w, rep, u, over) {
  var got = w.get(rep, u) || w.get(rep, w.admin), id = uuid();
  var d = { report_id: rep.report_id, sig_id: id, content_hash: got && got.content_hash, png_b64: png(id), signer_name: u.row.full_name,
    signer_position: u.row.position, comment: '', reviewed: true, lat: null, lon: null };
  Object.keys(over || {}).forEach(function (k) { if (over[k] === undefined) delete d[k]; else d[k] = over[k]; });
  return d;
}
function sign(w, rep, u, decision, over) {
  w.tick();
  var o = { decision: decision === undefined ? 'ACCEPT' : decision };
  Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; });
  return w.rpc('signSubmit', u.token, sd(w, rep, u, o));
}
function submit(w, rep, u, over) { w.tick(); u = u || w.vA; return w.rpc('reportSubmit', u.token, sd(w, rep, u, over)); }

/* a draft with one photo, an RFI and signers: sinopec ct + ct2, ptt ow */
function ready(w, opt) {
  opt = opt || {};
  var rep = w.report(w.vA);
  if (!opt.noPhoto) must(up(w, rep));
  if (!opt.noRfi) must(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: 'RFI-77' }));
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: rep.report_id,
    sinopec: opt.sinopec || [w.ct.id, w.ct2.id], ptt: opt.ptt || [w.ow.id] }));
  return rep;
}
function at(w, state) {                          /* a report in the wanted state */
  var rep = ready(w);
  if (state === 'DRAFT') return rep;
  must(submit(w, rep));
  if (state === 'PENDING_SINOPEC') return rep;
  must(sign(w, rep, w.ct));
  if (state === 'PENDING_PTT') return rep;
  must(sign(w, rep, w.ow));
  if (state === 'COMPLETED') return rep;
  must(w.rpc('reportVoid', w.admin.token, { report_id: rep.report_id, reason: REASON }));
  return rep;
}
var STATES = ['DRAFT', 'PENDING_SINOPEC', 'PENDING_PTT', 'COMPLETED', 'VOID'];

/* ---------- edit code helpers ---------- */
function msgsTo(w, u) { return w.sent.filter(function (m) { return m.to === u.row.email || m.to === u.row.line_user_id; }); }
function codeOf(w, u) {
  var m = msgsTo(w, u).pop();
  if (!m) return '';
  var hit = m.text.replace(/https?:\S+/g, '').match(/(?:^|[^0-9A-Za-z])(\d{6})(?![0-9A-Za-z])/);
  return hit ? hit[1] : '';
}
function request(w, rep, u, reason) { return w.rpc('editCodeRequest', (u || w.vA).token, { report_id: rep.report_id, reason: reason === undefined ? REASON : reason }); }
function use(w, rep, code, u) { return w.rpc('editCodeUse', (u || w.vA).token, { report_id: rep.report_id, code: code }); }
function wrongCode(codes) { var n = 0; while (codes.indexOf(('00000' + n).slice(-6)) !== -1) n++; return ('00000' + n).slice(-6); }
function recipients(w) { return [w.admin, w.ct, w.ct2]; }

/* ================================================================= */

section('schema and public functions', function () {
  var w = world4(), g = w.g;
  var txt = { REPORTS: ['content_hash'], SIGNATURES: ['signer_name', 'signer_position', 'company', 'comment', 'signed_at', 'content_hash_at_sign', 'voided_at'] };
  Object.keys(txt).forEach(function (t) {
    var miss = txt[t].filter(function (c) { return (g.TEXT_COLS[t] || []).indexOf(c) === -1; });
    check('TEXT_COLS ' + t + ' has the Day 4 columns', !miss.length, 'missing ' + miss.join(','));
  });
  check('no new columns or tabs', Object.keys(g.HEADERS).length === 18 && g.HEADERS.REPORTS.length === 30 && g.HEADERS.SIGNATURES.length === 16);
  var fns = ['reportSubmit', 'signSubmit', 'signatureImages', 'reportReopen', 'reportVoid', 'reportByQr', 'editCodeRequest', 'editCodeUse'];
  var miss = fns.filter(function (f) { return typeof g[f] !== 'function'; });
  check('all 8 Day 4 RPCs exist', !miss.length, miss.join(','));
  ['Workflow', 'EditCode'].forEach(function (n) {
    var file = path.join(SRC, n + '.gs');
    if (!fs.existsSync(file)) { check(n + '.gs exists', false); return; }
    var src = fs.readFileSync(file, 'utf8'), re = /^function (\w+)\s*\(([^)]*)\)\s*\{\s*\n?\s*([^\n]*)/gm, m, bad = [];
    while ((m = re.exec(src))) if (!/_$/.test(m[1]) && !/^return api_\(|^guard_\(/.test(m[3])) bad.push(m[1]);
    check(n + '.gs: every public function starts with the guard', !bad.length, bad.join(','));
    check(n + '.gs: no direct LockService use', !/LockService/.test(src));
    check(n + '.gs has a REV header', /REV\s*:\s*\d/.test(src.slice(0, 600)));
  });
  fns.forEach(function (f) {
    var r = w.rpc(f, 'not.a.token', {});
    check(f + ' without a session -> NoSession', isErr(r, 'NoSession'), J(r));
  });
  var rep = at(w, 'PENDING_SINOPEC'), before = w.state();
  ['NEW', 'PENDING', 'REJECTED', 'DISABLED'].forEach(function (st) {
    var u = w.addUser('CONTRACTOR', st, { company_id: 'C_CT' });
    var bad = fns.filter(function (f) { return !isErr(w.rpc(f, u.token, { report_id: rep.report_id, q: String(w.rowR(rep).qr_token) }), 'NotActive'); });
    check('a ' + st + ' user -> NotActive on all 8', !bad.length, bad.join(','));
  });
  check('... and nothing changed', w.state() === before);
});

section('reportGet / reportList additions', function () {
  var w = world4(), rep = ready(w), got = w.get(rep);
  check('draft: content_hash is 64 hex, signatures []', /^[0-9a-f]{64}$/.test(got.content_hash) && J(got.signatures) === '[]', J([got.content_hash, got.signatures]));
  check('report object has completed_at (blank)', 'completed_at' in got && got.completed_at === '', J(got.completed_at));
  var url, want = w.rowR(rep);
  try { url = new URL(got.qr_url); } catch (e) { url = null; }
  check('qr_url = EXEC_URL?r=..&q=qr_token', !!url && got.qr_url.indexOf('https://exec.secret.test/macros/s/SECRETDEPLOY/exec?r=') === 0 && url.searchParams.get('q') === String(want.qr_token), got.qr_url);
  check('qr_url: "+" is %2B, so r decodes to the report number', !!url && got.qr_url.indexOf('KP12%2B345') !== -1 && url.searchParams.get('r') === String(want.report_no), got.qr_url);
  var list = w.rpc('reportList', w.vA.token, {}).data;
  check('reportList rows have completed_at and no qr_url / signatures', 'completed_at' in list[0] && !('qr_url' in list[0]) && !('signatures' in list[0]), J(Object.keys(list[0])));
  var CAN = ['edit_signers_ptt', 'edit_signers_sinopec', 'pdf_retry', 'reopen', 'request_edit', 'sign', 'submit', 'void'];
  check('can = exactly the 7 Day 4 booleans + Day 5 pdf_retry', got.can && J(Object.keys(got.can).sort()) === J(CAN) && CAN.every(function (k) { return typeof got.can[k] === 'boolean'; }), J(got.can));

  /* what each user may do, per state */
  var who = { creator: w.vA, colleague: w.vA2, ct: w.ct, ctNot: w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Not Picked' }), ow: w.ow, admin: w.admin, viewer: w.vw };
  function expect(name, state) {
    var o = { pdf_retry: false, submit: false, sign: false, edit_signers_sinopec: false, edit_signers_ptt: false, request_edit: false, reopen: false, void: false };
    var pending = state === 'PENDING_SINOPEC' || state === 'PENDING_PTT', owner = name === 'creator' || name === 'admin';
    o.submit = state === 'DRAFT' && (name === 'creator' || name === 'colleague');
    o.sign = (state === 'PENDING_SINOPEC' && name === 'ct') || (state === 'PENDING_PTT' && name === 'ow');
    o.edit_signers_sinopec = owner && (state === 'DRAFT' || state === 'PENDING_SINOPEC');
    o.edit_signers_ptt = owner && (state === 'DRAFT' || pending);
    o.request_edit = name === 'creator' && pending;
    o.reopen = name === 'admin' && (pending || state === 'COMPLETED');
    o.void = name === 'admin' && state !== 'VOID';
    return o;
  }
  STATES.forEach(function (state) {
    var r = at(w, state), bad = [];
    Object.keys(who).forEach(function (n) {
      var q = w.get(r, who[n]), exp = expect(n, state);
      if (!q || !q.can) { bad.push(n + ': no can'); return; }
      Object.keys(exp).forEach(function (k) { if (q.can[k] !== exp[k]) bad.push(n + '.' + k + '=' + q.can[k]); });
    });
    check('can matrix in ' + state, !bad.length, bad.join(' '));
  });
});

section('content_hash', function () {
  var w = world4(), rep = ready(w);
  must(up(w, rep, null, { caption: 'second' }));
  function h() { var q = w.get(rep); return q.content_hash; }
  var base = h();
  check('same data -> same hash, for every viewer', h() === base && w.get(rep, w.ct).content_hash === base && w.get(rep, w.admin).content_hash === base);
  function cell(field, value, tab, key, id) {
    tab = tab || 'REPORTS'; key = key || 'report_id'; id = id || rep.report_id;
    var old = w.row(tab, key, id)[field];
    w.set4(tab, key, id, field, value);
    var out = h();
    w.set4(tab, key, id, field, old);
    return out;
  }
  [['report_no', 'PR-X-1'], ['rev', 5], ['company_id', 'C_VB'], ['vendor_name', 'Other'], ['station_kp', 'KP99+000'], ['system_package', 'Other'],
    ['discipline', 'Other'], ['title', 'Other'], ['remarks', 'Other'], ['inspection_at', '2026-01-01T00:00:00+07:00'], ['rfi_id', 'zz'], ['rfi_no', 'ZZ-1']].forEach(function (c) {
    var x = c[0] === 'company_id' ? (w.set4('REPORTS', 'report_id', rep.report_id, 'company_id', 'C_VB'), w.get(rep, w.admin).content_hash) : cell(c[0], c[1]);
    if (c[0] === 'company_id') w.set4('REPORTS', 'report_id', rep.report_id, 'company_id', 'C_VA');
    check('a different ' + c[0] + ' changes the hash', x !== base, x);
  });
  var row = w.rowR(rep);
  var arr = [row.report_id, row.report_no, 0, row.company_id, row.vendor_name, row.station_kp, row.system_package, row.discipline, row.title, row.remarks, row.inspection_at, row.rfi_id, row.rfi_no]
    .map(function (v, i) { return i === 2 ? v : String(v); });
  w.live(rep).forEach(function (q) { arr.push([String(q.file_id), String(q.caption)]); });
  check('REV 02 hash = SHA-256 of the 13 values (rev a number) then one [file_id, caption] per photo', crypto.createHash('sha256').update(J(arr)).digest('hex') === base, J(arr).slice(0, 200));
  var p = w.live(rep);
  check('a different caption changes the hash', cell('caption', 'edited', 'PHOTOS', 'photo_id', p[0].photo_id) !== base);
  check('a replaced photo file changes the hash', cell('file_id', 'DRVID-other', 'PHOTOS', 'photo_id', p[1].photo_id) !== base);
  [['status', 'PENDING_PTT'], ['updated_at', '2027-01-01T00:00:00.000+07:00'], ['submitted_at', '2026-12-08T00:00:00+07:00'], ['completed_at', '2026-12-08T00:00:00+07:00'],
    ['content_hash', 'abc'], ['photo_count', 9], ['lat', 1], ['folder_id', 'x'], ['pdf_file_id', 'x']].forEach(function (c) {
    check(c[0] + ' is not part of the hash', cell(c[0], c[1]) === base);
  });
  var raw = String(w.rowR(rep).inspection_at);
  var asDate = new w.g.Date(Date.parse(raw));
  check('a Date-typed inspection_at cell gives the same hash', cell('inspection_at', asDate) === base, raw);
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: rep.report_id, sinopec: [w.ct.id], ptt: [w.ow2.id] }));
  check('signers are not part of the hash', h() === base);
  must(w.rpc('photoReorder', w.vA.token, { report_id: rep.report_id, photo_ids: [p[1].photo_id, p[0].photo_id] }));
  var swapped = h();
  check('a new photo order changes the hash', swapped !== base);
  must(w.rpc('photoDelete', w.vA.token, { photo_id: p[1].photo_id }));
  check('a deleted photo changes the hash', h() !== swapped && h() !== base);
});

section('reportSubmit: happy path', function () {
  var w = world4(), rep = ready(w), hash = w.get(rep).content_hash, before = w.rowR(rep);
  var d = sd(w, rep, w.vA, { comment: '=ready', lat: 13.7, lon: 100.5 });
  w.tick();
  var n = w.sent.length, r = w.rpc('reportSubmit', w.vA.token, d);
  check('submit ok -> full report object, PENDING_SINOPEC', r.ok && r.data.status === 'PENDING_SINOPEC' && !!r.data.can && !!r.data.signatures && !!r.data.photos && !!r.data.qr_url, J(r).slice(0, 300));
  var row = w.rowR(rep);
  check('submitted_at set, content_hash stored, updated_at newer', !!String(row.submitted_at) && String(row.content_hash) === hash && String(row.updated_at) > String(before.updated_at), J([row.submitted_at, row.content_hash, row.updated_at]));
  check('display_no has no -dr any more', r.ok && r.data.display_no === r.data.report_no, r.ok && r.data.display_no);
  var s = w.sigs(rep)[0] || {};
  check('one SIGNATURES row: VENDOR / SUBMIT, rev 0, user, company name, hash, comment, place', w.sigs(rep).length === 1 && s.sig_id === d.sig_id && s.party === 'VENDOR' && s.decision === 'SUBMIT' &&
    Number(s.rev) === 0 && s.user_id === w.vA.id && s.company === 'Vendor Alpha' && s.signer_name === 'Vera Alpha' && s.comment === '=ready' && s.content_hash_at_sign === hash &&
    !!String(s.signed_at) && !String(s.voided_at) && Number(s.lat) === 13.7 && Number(s.lon) === 100.5, J(s));
  var f = w.files[s.sig_file_id];
  check('PNG file VENDOR_R0_{8 of sig_id}.png holds the bytes sent', f && !f.trashed && f.name === 'VENDOR_R0_' + d.sig_id.slice(0, 8) + '.png' && Buffer.from(f.bytes.map(function (x) { return x & 255; })).toString('base64') === d.png_b64, f && f.name);
  check('... in signatures/ under the report folder', f && w.nodes[f.parent] && w.nodes[f.parent].name === 'signatures' && w.nodes[f.parent].parent === String(row.folder_id), f && w.nodes[f.parent] && w.nodes[f.parent].name);
  var sig = r.ok ? r.data.signatures[0] : {};
  check('Signature object = exactly the 10 fields, voided false', J(Object.keys(sig).sort()) === J(['comment', 'company', 'decision', 'party', 'rev', 'sig_id', 'signed_at', 'signer_name', 'signer_position', 'voided']) && sig.voided === false && sig.rev === 0, J(sig));
  check('EVENT_LOG row with from, to, rev', w.moved(rep, 'DRAFT', 'PENDING_SINOPEC', 'report_submit'), J(w.events(rep).slice(-2)));
  check('Day 5 outbox: reportSubmit itself sends nothing (no LINE / mail)', w.sent.length === n, J(w.sent.slice(n)));
  check('content is locked: header, photo, RFI -> Conflict',
    isErr(w.rpc('reportUpdate', w.vA.token, { report_id: rep.report_id, station_kp: rep.station_kp, discipline: rep.discipline, title: 'z', system_package: '', inspection_at: '', remarks: '', updated_at: r.data.updated_at }), 'Conflict') &&
    isErr(up(w, rep), 'Conflict') && isErr(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: 'Q' }), 'Conflict'));
  var r2 = ready(w);
  var c = submit(w, r2, w.vA2);
  check('a colleague of the same company is a draft editor and may submit', c.ok && w.sigs(r2)[0].user_id === w.vA2.id, J(c).slice(0, 200));
});

section('reportSubmit: refused', function () {
  var w = world4(), rep = ready(w), before = w.state();
  [[w.ct, 'Forbidden'], [w.ow, 'Forbidden'], [w.vw, 'Forbidden'], [w.admin, 'Forbidden'], [w.vB, 'NotFound']].forEach(function (c) {
    var r = submit(w, rep, c[0]);
    check('submit by ' + c[0].row.full_name + ' -> ' + c[1], isErr(r, c[1]), J(r));
  });
  check('unknown report -> NotFound', isErr(submit(w, { report_id: uuid() }, w.vA, { report_id: uuid(), content_hash: 'x' }), 'NotFound'));
  [[{ sig_id: 'abc' }, 'BadRequest'], [{ sig_id: undefined }, 'BadRequest'], [{ sig_id: 7 }, 'BadRequest']].forEach(function (c) {
    var r = submit(w, rep, w.vA, c[0]);
    check('sig_id ' + J(c[0].sig_id) + ' -> BadRequest', isErr(r, c[1]), J(r));
  });
  var jpg = jpeg(300, 'x'), long101 = new Array(102).join('n');
  [['signer_name', { signer_name: '' }], ['signer_name', { signer_name: '   ' }], ['signer_name', { signer_name: long101 }], ['signer_position', { signer_position: undefined }],
    ['signer_position', { signer_position: long101 }], ['comment', { comment: new Array(1002).join('c') }], ['reviewed', { reviewed: false }], ['reviewed', { reviewed: 'true' }],
    ['reviewed', { reviewed: undefined }], ['png_b64', { png_b64: '' }], ['png_b64', { png_b64: jpg }], ['png_b64', { png_b64: 'data:image/png;base64,' + png('a') }],
    ['png_b64', { png_b64: png('big', 150100) }], ['png_b64', { png_b64: '!!!!' }], ['png_b64', { png_b64: undefined }],
    ['lat|lon', { lat: 13, lon: null }], ['lat|lon', { lat: null, lon: 100 }], ['lat|lon', { lat: 91, lon: 100 }], ['lat|lon', { lat: 13, lon: 181 }], ['lat|lon', { lat: 'x', lon: 100 }]].forEach(function (c) {
    var r = submit(w, rep, w.vA, c[1]);
    check('Invalid ' + c[0] + ' for ' + J(c[1]).slice(0, 45), isErr(r, 'Invalid') && c[0].split('|').indexOf(r.detail) !== -1, J(r));
  });
  var stale = w.get(rep).content_hash;
  check('wrong content_hash -> Conflict', isErr(submit(w, rep, w.vA, { content_hash: 'f'.repeat(64) }), 'Conflict'));
  check('missing content_hash -> refused', submit(w, rep, w.vA, { content_hash: undefined }).ok === false);
  check('all refusals wrote nothing and left no file', w.state() === before && w.pngFiles().filter(function (f) { return !f.trashed; }).length === 0, J(w.livePng().length));
  must(w.rpc('photoUpdate', w.vA.token, { photo_id: w.live(rep)[0].photo_id, caption: 'changed after review' }));
  check('content changed since the modal opened -> Conflict', isErr(submit(w, rep, w.vA, { content_hash: stale }), 'Conflict') && w.status(rep) === 'DRAFT');
  var big = png('edge', 150000);
  check('a PNG of exactly 200,000 base64 chars is accepted', big.length === 200000 && submit(w, rep, w.vA, { png_b64: big }).ok, big.length);

  var o = ready(w, { noPhoto: true, noRfi: true });
  check('REV 02 order: fields before photos', isErr(submit(w, o, w.vA, { signer_name: '' }), 'Invalid', 'signer_name'));
  var o2 = submit(w, o, w.vA, { content_hash: 'x' });
  check('REV 02 order: photos / rfi before content_hash', isErr(o2, 'Invalid', 'photos'), J(o2));
  var o3 = at(w, 'PENDING_SINOPEC'), o4 = submit(w, o3, w.vA, { signer_name: '' });
  check('REV 02 order: state before fields', isErr(o4, 'Conflict'), J(o4));

  var cases = [['photos', { noPhoto: true }], ['rfi', { noRfi: true }], ['sinopec', { sinopec: [] }], ['ptt', { ptt: [] }]];
  cases.forEach(function (c) {
    var r = ready(w, c[1]), res = submit(w, r);
    check('submit without ' + c[0] + ' -> Invalid ' + c[0], isErr(res, 'Invalid', c[0]) && w.status(r) === 'DRAFT' && !w.sigs(r).length, J(res));
  });
  var del = ready(w);
  must(w.rpc('photoDelete', w.vA.token, { photo_id: w.live(del)[0].photo_id }));
  check('only deleted photos -> Invalid photos', isErr(submit(w, del), 'Invalid', 'photos'));
  [['sinopec', { sinopec: [w.ct2.id] }, w.ct2, 'status', 'DISABLED', 'ACTIVE'], ['ptt', {}, w.ow, 'role', 'VIEWER', 'OWNER']].forEach(function (c) {
    var r = ready(w, c[1]);
    w.set4('USERS', 'user_id', c[2].id, c[3], c[4]);
    var res = submit(w, r);
    check('only picked ' + c[0] + ' signer no longer active -> Invalid ' + c[0], isErr(res, 'Invalid', c[0]), J(res));
    w.set4('USERS', 'user_id', c[2].id, c[3], c[5]);
  });
  STATES.slice(1).forEach(function (st) {
    var r = at(w, st), res = submit(w, r);
    check('submit in ' + st + ' -> Conflict', isErr(res, 'Conflict') && w.status(r) === st, J(res));
  });
});

section('signSubmit: wrong role, turn, pick, company', function () {
  var w = world4();
  var notPicked = w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Not Picked CT' });
  var notPickedO = w.addUser('OWNER', 'ACTIVE', { company_id: 'C_OW', full_name: 'Not Picked OW' });
  var users = { vA: w.vA, vA2: w.vA2, vB: w.vB, ct: w.ct, ct2: w.ct2, ctNot: notPicked, ow: w.ow, owNot: notPickedO, admin: w.admin, viewer: w.vw };
  var table = {
    /* role -> Forbidden first, then visibility, state, picked */
    PENDING_SINOPEC: { vA: 'Forbidden', vA2: 'Forbidden', vB: 'Forbidden', ctNot: 'Forbidden', ow: 'Conflict', owNot: 'Conflict', admin: 'Forbidden', viewer: 'Forbidden' },
    PENDING_PTT: { vA: 'Forbidden', ct: 'Conflict', ct2: 'Conflict', ctNot: 'Conflict', owNot: 'Forbidden', admin: 'Forbidden', viewer: 'Forbidden' },
    DRAFT: { vA: 'Forbidden', ct: 'Conflict', ow: 'Conflict', ctNot: 'Conflict', admin: 'Forbidden' },
    COMPLETED: { vA: 'Forbidden', ct: 'Conflict', ow: 'Conflict', admin: 'Forbidden' },
    VOID: { vA: 'Forbidden', ct: 'Conflict', ow: 'Conflict', admin: 'Forbidden' }
  };
  Object.keys(table).forEach(function (st) {
    var rep = at(w, st), before = w.state(), files = w.pngFiles().length, bad = [];
    Object.keys(table[st]).forEach(function (n) {
      var r = sign(w, rep, users[n]);
      if (!isErr(r, table[st][n])) bad.push(n + ' got ' + (r.ok ? 'ok' : r.err) + ' want ' + table[st][n]);
    });
    check('signSubmit in ' + st + ': every wrong caller refused', !bad.length, bad.join('; '));
    check('signSubmit in ' + st + ': nothing written, no file made', w.state() === before && w.pngFiles().length === files);
  });
  var rep = at(w, 'PENDING_SINOPEC');
  w.set4('USERS', 'user_id', w.ow.id, 'role', 'CONTRACTOR');
  var r = sign(w, rep, w.ow);
  check('picked for PTT only, now a CONTRACTOR, at the Sinopec step -> Forbidden', isErr(r, 'Forbidden'), J(r));
  w.set4('USERS', 'user_id', w.ow.id, 'role', 'OWNER');
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: rep.report_id, sinopec: [w.ct.id], ptt: [w.ow.id] }));
  check('removed from the step -> Forbidden', isErr(sign(w, rep, w.ct2), 'Forbidden'));
  w.set4('USERS', 'user_id', w.ct.id, 'status', 'DISABLED');
  check('picked but DISABLED -> NotActive', isErr(sign(w, rep, w.ct), 'NotActive') && w.status(rep) === 'PENDING_SINOPEC');
});

section('signSubmit: input', function () {
  var w = world4(), rep = at(w, 'PENDING_SINOPEC'), before = w.state();
  [[undefined, {}], ['', {}], ['SUBMIT', {}], ['accept', {}], ['APPROVE', {}]].forEach(function (c) {
    var r = sign(w, rep, w.ct, c[0] === undefined ? null : c[0]);
    check('decision ' + J(c[0]) + ' -> Invalid decision', isErr(r, 'Invalid', 'decision'), J(r));
  });
  ['ACCEPT_COMMENT', 'REJECT'].forEach(function (dec) {
    [undefined, '', '   '].forEach(function (cm) {
      var r = sign(w, rep, w.ct, dec, { comment: cm });
      check(dec + ' with comment ' + J(cm) + ' -> Invalid comment', isErr(r, 'Invalid', 'comment'), J(r));
    });
  });
  check('reviewed false -> Invalid reviewed', isErr(sign(w, rep, w.ct, 'ACCEPT', { reviewed: false }), 'Invalid', 'reviewed'));
  check('bad png -> Invalid png_b64', isErr(sign(w, rep, w.ct, 'ACCEPT', { png_b64: jpeg(100) }), 'Invalid', 'png_b64'));
  check('wrong content_hash -> Conflict', isErr(sign(w, rep, w.ct, 'ACCEPT', { content_hash: 'a'.repeat(64) }), 'Conflict'));
  check('nothing written by any of them', w.state() === before);
  check('ACCEPT without a comment is fine', sign(w, rep, w.ct, 'ACCEPT', { comment: '' }).ok);
});

section('signing through to COMPLETED', function () {
  var w = world4(), rep = at(w, 'PENDING_SINOPEC'), hash = w.rowR(rep).content_hash, n = w.sent.length, t0 = String(w.rowR(rep).updated_at);
  var r = sign(w, rep, w.ct2, 'ACCEPT_COMMENT', { comment: 'Check bolt torque' });
  check('Sinopec ACCEPT_COMMENT -> PENDING_PTT', r.ok && r.data.status === 'PENDING_PTT' && w.status(rep) === 'PENDING_PTT', J(r).slice(0, 200));
  var s = w.sigs(rep)[1] || {};
  check('row: party SINOPEC, decision, comment, company, hash at sign', s.party === 'SINOPEC' && s.decision === 'ACCEPT_COMMENT' && s.comment === 'Check bolt torque' && s.company === 'Contractor Co' && s.content_hash_at_sign === hash && Number(s.rev) === 0, J(s));
  check('file SINOPEC_R0_{8}.png', w.files[s.sig_file_id] && w.files[s.sig_file_id].name === 'SINOPEC_R0_' + s.sig_id.slice(0, 8) + '.png');
  check('EVENT_LOG PENDING_SINOPEC -> PENDING_PTT, updated_at newer', w.moved(rep, 'PENDING_SINOPEC', 'PENDING_PTT', 'report_sign') && String(w.rowR(rep).updated_at) > t0);
  var p = sign(w, rep, w.ow);
  var row = w.rowR(rep);
  check('PTT ACCEPT -> COMPLETED with completed_at', p.ok && p.data.status === 'COMPLETED' && !!p.data.completed_at && !!String(row.completed_at), J(p).slice(0, 200));
  check('stored content_hash unchanged; Day 5: one PENDING PDF job, nothing sent inside the sign call', row.content_hash === hash && (w.tabs.JOBS || []).slice(1).length === 1 && w.sent.length === n);
  check('signatures oldest first: VENDOR, SINOPEC, PTT', p.ok && J(p.data.signatures.map(function (x) { return x.party; })) === J(['VENDOR', 'SINOPEC', 'PTT']));
  check('PTT file name', w.livePng().some(function (f) { return /^PTT_R0_[0-9a-f]{8}\.png$/.test(f.name); }));
});

section('idempotent sig_id', function () {
  var w = world4(), rep = ready(w);
  var d = sd(w, rep, w.vA);
  w.tick(); must(w.rpc('reportSubmit', w.vA.token, d));
  function snap() { return J([w.tabs.REPORTS, w.tabs.SIGNATURES, w.tabs.EVENT_LOG, w.pngFiles().length, w.livePng().length]); }
  var s = snap(), r = (w.tick(), w.rpc('reportSubmit', w.vA.token, d));
  check('retried submit -> ok with the current object, nothing written', r.ok && r.data.status === 'PENDING_SINOPEC' && snap() === s, J(r).slice(0, 200));
  var bad = JSON.parse(J(d)); bad.png_b64 = 'x'; bad.reviewed = false; bad.content_hash = 'x'; bad.signer_name = '';
  var r2 = w.rpc('reportSubmit', w.vA.token, bad);
  check('the retry is answered before every input check', r2.ok && snap() === s, J(r2).slice(0, 200));
  var d2 = sd(w, rep, w.ct, { decision: 'ACCEPT' });
  w.tick(); must(w.rpc('signSubmit', w.ct.token, d2));
  must(sign(w, rep, w.ow));
  s = snap();
  var r3 = w.rpc('signSubmit', w.ct.token, d2);
  check('retried signSubmit after the report moved on -> current object (COMPLETED)', r3.ok && r3.data.status === 'COMPLETED' && snap() === s, J(r3).slice(0, 200));
  var other = JSON.parse(J(d2));
  var r4 = w.rpc('signSubmit', w.ct2.token, other);
  check('same sig_id by another user -> Conflict', isErr(r4, 'Conflict') && snap() === s, J(r4));
  var rep2 = at(w, 'PENDING_SINOPEC');
  s = snap();
  var r5 = w.rpc('signSubmit', w.ct.token, sd(w, rep2, w.ct, { decision: 'ACCEPT', sig_id: d2.sig_id }));
  check('same sig_id on another report -> Conflict', isErr(r5, 'Conflict') && snap() === s, J(r5));
  var r6 = w.rpc('signSubmit', w.vB.token, d2);
  check('known sig_id, other company -> refused, no report data', r6.ok === false && /^(NotFound|Forbidden)$/.test(r6.err), J(r6).slice(0, 200));
  var r6b = w.rpc('reportSubmit', w.vB.token, d);
  check('known sig_id, report not visible -> NotFound', isErr(r6b, 'NotFound'), J(r6b).slice(0, 200));

  var rj = at(w, 'PENDING_SINOPEC'), dj = sd(w, rj, w.ct, { decision: 'REJECT', comment: 'redo' });
  w.tick(); must(w.rpc('signSubmit', w.ct.token, dj));
  s = snap();
  var r7 = w.rpc('signSubmit', w.ct.token, dj);
  check('retried REJECT -> current object, rev not raised twice', r7.ok && r7.data.rev === 1 && r7.data.status === 'DRAFT' && snap() === s, J(r7).slice(0, 200));

  /* double tap: the same sig_id arrives twice at once */
  var rr = at(w, 'PENDING_SINOPEC'), dd = sd(w, rr, w.ct, { decision: 'ACCEPT' }), second = null;
  w.onFile = function () { w.onFile = null; second = w.rpc('signSubmit', w.ct.token, dd); };
  var first = w.rpc('signSubmit', w.ct.token, dd);
  w.onFile = null;
  var mine = w.pngFiles().filter(function (f) { return f.name.indexOf(dd.sig_id.slice(0, 8)) !== -1; });
  check('same sig_id twice at once -> both ok, one row, one file kept', second && second.ok && first.ok && w.sigs(rr).filter(function (x) { return x.sig_id === dd.sig_id; }).length === 1 && mine.filter(function (f) { return !f.trashed; }).length === 1,
    J([first.ok || first.err, second && (second.ok || second.err), mine.map(function (f) { return f.trashed; })]));
});

section('two at once', function () {
  function race(name, state, a, b, aData, bData, expectState, fn) {
    var w = world4(), rep = at(w, state), second = null, da, db;
    var ua = w[a], ub = w[b];
    da = sd(w, rep, ua, aData); db = sd(w, rep, ub, bData);
    w.tick();
    w.onFile = function (f) { if (!/\.png$/.test(f.name)) return; w.onFile = null; second = w.rpc(fn || 'signSubmit', ub.token, db); };
    var first = w.rpc(fn || 'signSubmit', ua.token, da);
    w.onFile = null;
    check(name + ': the second to be saved is the one that got there first', !!second && second.ok, J(second || 'second never ran: no file was made before the save').slice(0, 200));
    check(name + ': the other gets Conflict', isErr(first, 'Conflict'), J(first).slice(0, 200));
    var mine = w.pngFiles().filter(function (f) { return f.name.indexOf(da.sig_id.slice(0, 8)) !== -1; });
    check(name + ': the loser\'s file is trashed, the winner\'s kept', mine.length === 1 && mine[0].trashed && w.livePng().some(function (f) { return f.name.indexOf(db.sig_id.slice(0, 8)) !== -1; }), J(mine.map(function (f) { return f.trashed; })));
    check(name + ': one new row only, status ' + expectState, !w.sigs(rep).some(function (x) { return x.sig_id === da.sig_id; }) && w.status(rep) === expectState, w.status(rep));
    check(name + ': no lock nested or left held', w.locks.bad === 0 && w.locks.held === 0, J(w.locks));
  }
  race('two Sinopec signers', 'PENDING_SINOPEC', 'ct', 'ct2', { decision: 'ACCEPT' }, { decision: 'ACCEPT' }, 'PENDING_PTT');
  race('accept vs reject', 'PENDING_SINOPEC', 'ct', 'ct2', { decision: 'ACCEPT' }, { decision: 'REJECT', comment: 'no' }, 'DRAFT');
  race('reject vs accept', 'PENDING_SINOPEC', 'ct', 'ct2', { decision: 'REJECT', comment: 'no' }, { decision: 'ACCEPT' }, 'PENDING_PTT');
  race('two vendors submit', 'DRAFT', 'vA', 'vA2', {}, {}, 'PENDING_SINOPEC', 'reportSubmit');

  /* something else changes the report while the signature file is being written */
  function during(name, state, user, extra, change, wantErr, fn) {
    var w = world4(), rep = at(w, state), d = sd(w, rep, w[user], extra), ran = false;
    w.tick();
    w.onFile = function (f) { if (!/\.png$/.test(f.name)) return; w.onFile = null; ran = true; change(w, rep); };
    var r = w.rpc(fn || 'signSubmit', w[user].token, d);
    w.onFile = null;
    var mine = w.pngFiles().filter(function (f) { return f.name.indexOf(d.sig_id.slice(0, 8)) !== -1; });
    check(name + ' -> ' + wantErr + ', no row, file trashed', ran && isErr(r, wantErr) && !w.sigs(rep).some(function (x) { return x.sig_id === d.sig_id; }) && mine.length === 1 && mine[0].trashed,
      J([ran, r.ok || r.err, mine.map(function (f) { return f.trashed; })]));
  }
  during('signer removed while signing', 'PENDING_SINOPEC', 'ct', { decision: 'ACCEPT' }, function (w, rep) {
    must(w.rpc('reportSignersSet', w.vA.token, { report_id: rep.report_id, sinopec: [w.ct2.id], ptt: [w.ow.id] }));
  }, 'Forbidden');
  during('ADMIN voids while signing', 'PENDING_SINOPEC', 'ct', { decision: 'ACCEPT' }, function (w, rep) {
    must(w.rpc('reportVoid', w.admin.token, { report_id: rep.report_id, reason: REASON }));
  }, 'Conflict');
  during('ADMIN reopens while signing', 'PENDING_PTT', 'ow', { decision: 'ACCEPT' }, function (w, rep) {
    must(w.rpc('reportReopen', w.admin.token, { report_id: rep.report_id, reason: REASON }));
  }, 'Conflict');
  during('a photo arrives while the vendor submits', 'DRAFT', 'vA', {}, function (w, rep) { must(up(w, rep)); }, 'Conflict', 'reportSubmit');
  during('a caption changes while the vendor submits', 'DRAFT', 'vA', {}, function (w, rep) {
    must(w.rpc('photoUpdate', w.vA2.token, { photo_id: w.live(rep)[0].photo_id, caption: 'new' }));
  }, 'Conflict', 'reportSubmit');

  var w = world4(), rep = at(w, 'PENDING_SINOPEC'), d = sd(w, rep, w.ct, { decision: 'ACCEPT' }), before = w.state();
  w.drive.failFileAt = w.drive.fileCalls + 1;
  var r = w.rpc('signSubmit', w.ct.token, d);
  w.drive.failFileAt = 0;
  check('Drive fails to save the PNG -> ServerError, nothing written', isErr(r, 'ServerError') && w.state() === before, J(r));
  w.onFile = function () { w.onFile = null; w.hooks.lockBusy = function () { return true; }; };
  var b = w.rpc('signSubmit', w.ct.token, d);
  w.onFile = null; delete w.hooks.lockBusy;
  check('lock busy at the save step -> Busy, no row, status unchanged', isErr(b, 'Busy') && w.liveSigs(rep).length === 1 && w.status(rep) === 'PENDING_SINOPEC', J(b));
  note('lock busy at the save step also trashes the new PNG (contract only says "refused")', w.livePng().length === 1, w.livePng().length + ' live PNGs');
  var again = w.rpc('signSubmit', w.ct.token, d);
  check('... and the same sig_id then works', again.ok && again.data.status === 'PENDING_PTT', J(again).slice(0, 200));
});

section('reject -> revision', function () {
  [['PENDING_SINOPEC', 'ct', 'SINOPEC'], ['PENDING_PTT', 'ow', 'PTT']].forEach(function (c) {
    var w = world4(), rep = at(w, c[0]), submittedAt = String(w.rowR(rep).submitted_at), n = w.liveSigs(rep).length;
    var signers = J(w.get(rep).signers);
    w.set4('REPORTS', 'report_id', rep.report_id, 'pdf_file_id', 'old-pdf');
    var r = sign(w, rep, w[c[1]], 'REJECT', { comment: 'Weld cap not visible' });
    check(c[2] + ' REJECT -> DRAFT rev 1', r.ok && r.data.status === 'DRAFT' && r.data.rev === 1, J(r).slice(0, 200));
    var row = w.rowR(rep);
    check('content_hash, completed_at, pdf_file_id blank; submitted_at kept', !String(row.content_hash) && !String(row.completed_at) && !String(row.pdf_file_id) && String(row.submitted_at) === submittedAt, J(row));
    check('no -dr on the revision', r.ok && r.data.display_no === r.data.report_no && w.rpc('reportList', w.vA.token, {}).data[0].display_no.indexOf('-dr') === -1, r.ok && r.data.display_no);
    check('every signature voided, the REJECT row written with its comment', w.sigs(rep).length === n + 1 && w.liveSigs(rep).length === 0 && w.sigs(rep).some(function (s) { return s.decision === 'REJECT' && s.comment === 'Weld cap not visible' && s.party === c[2] && Number(s.rev) === 0; }), J(w.sigs(rep)));
    check('reportGet keeps them, voided true, comments kept', r.ok && r.data.signatures.length === n + 1 && r.data.signatures.every(function (s) { return s.voided === true; }) && r.data.signatures[n].comment === 'Weld cap not visible');
    check('signers stay', J(w.get(rep).signers) === signers);
    check('EVENT_LOG report_reject ' + c[0] + ' -> DRAFT', w.moved(rep, c[0], 'DRAFT', 'report_reject'));
    check('content opens again: header (even station), caption, new photo, RFI', w.rpc('reportUpdate', w.vA.token, { report_id: rep.report_id, station_kp: 'KP13+000', discipline: rep.discipline, title: 'v2', system_package: '', inspection_at: '', remarks: '', updated_at: r.data.updated_at }).ok &&
      up(w, rep).ok && w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: 'RFI-78' }).ok);
    check('renumbered revision still has no -dr', w.get(rep).display_no === w.get(rep).report_no && w.get(rep).report_no.indexOf('KP13+000') !== -1, w.get(rep).display_no);
    var s = submit(w, rep);
    check('resubmit -> PENDING_SINOPEC rev 1, new live VENDOR signature R1', s.ok && s.data.status === 'PENDING_SINOPEC' && s.data.rev === 1 && w.liveSigs(rep).length === 1 && Number(w.liveSigs(rep)[0].rev) === 1 &&
      /^VENDOR_R1_/.test(w.files[w.liveSigs(rep)[0].sig_file_id].name), J(s).slice(0, 200));
    check('submitted_at after resubmit is set', !!String(w.rowR(rep).submitted_at));
  });
});

section('sheet edited after submit', function () {
  var edits = [['title', 'REPORTS', 'title', 'edited by hand'], ['caption', 'PHOTOS', 'caption', 'edited by hand'], ['rfi number', 'REPORTS', 'rfi_no', 'X-1'], ['photo removed', 'PHOTOS', 'deleted', 'TRUE']];
  edits.forEach(function (c) {
    var w = world4(), rep = at(w, 'PENDING_SINOPEC');
    if (c[1] === 'REPORTS') w.set4('REPORTS', 'report_id', rep.report_id, c[2], c[3]);
    else w.set4('PHOTOS', 'photo_id', w.live(rep)[0].photo_id, c[2], c[3]);
    var before = w.state(), r = sign(w, rep, w.ct);                      /* the signer sends what reportGet shows now */
    check(c[0] + ' edited in the sheet -> Invalid hash_mismatch', isErr(r, 'Invalid', 'hash_mismatch') && w.state() === before, J(r));
    check(c[0] + ': EVENT_LOG hash_mismatch', w.events(rep, 'hash_mismatch').length >= 1, J(w.events(rep).slice(-3)));
    var rj = sign(w, rep, w.ct, 'REJECT', { comment: 'x' });
    note(c[0] + ': REJECT is refused too, so only ADMIN reopen / edit code gets the report out', rj.ok === false, J(rj).slice(0, 100));
  });
  var w = world4(), rep = at(w, 'PENDING_PTT');
  w.set4('REPORTS', 'report_id', rep.report_id, 'remarks', 'sneaky');
  var r = sign(w, rep, w.ow);
  check('the PTT step checks it too', isErr(r, 'Invalid', 'hash_mismatch') && w.events(rep, 'hash_mismatch').length >= 1 && w.status(rep) === 'PENDING_PTT', J(r));
  must(w.rpc('reportReopen', w.admin.token, { report_id: rep.report_id, reason: REASON }));
  check('ADMIN reopen + resubmit + sign works again', submit(w, rep).ok && sign(w, rep, w.ct).ok && sign(w, rep, w.ow).ok && w.status(rep) === 'COMPLETED');
  var w3 = world4(), r3 = at(w3, 'PENDING_SINOPEC'), stored = String(w3.rowR(r3).content_hash);
  w3.set4('REPORTS', 'report_id', r3.report_id, 'title', 'edited by hand');
  var o = sign(w3, r3, w3.ct, 'ACCEPT', { content_hash: stored });
  check('REV 02 a signer whose page is older than the edit also gets and logs hash_mismatch', isErr(o, 'Invalid', 'hash_mismatch') && w3.events(r3, 'hash_mismatch').length === 1, J(o));

  var w2 = world4(), rp = at(w2, 'PENDING_SINOPEC');
  var asDate = new w2.g.Date(Date.parse(String(w2.rowR(rp).inspection_at)));
  w2.set4('REPORTS', 'report_id', rp.report_id, 'inspection_at', asDate);
  check('inspection_at turned into a Date by Sheets does not block signing', sign(w2, rp, w2.ct).ok);
});

section('reportSignersSet after submit', function () {
  var w = world4(), rep = at(w, 'PENDING_SINOPEC');
  function set(u, sinopec, ptt) { w.tick(); return w.rpc('reportSignersSet', u.token, { report_id: rep.report_id, sinopec: sinopec, ptt: ptt }); }
  var r = set(w.vA, [w.ct.id], [w.ow.id, w.ow2.id]);
  check('PENDING_SINOPEC: creator may change both steps', r.ok && r.data.sinopec.length === 1 && r.data.ptt.length === 2, J(r));
  check('PENDING_SINOPEC: ADMIN too', set(w.admin, [w.ct.id, w.ct2.id], [w.ow.id]).ok);
  [['sinopec', [], [w.ow.id]], ['ptt', [w.ct.id], []]].forEach(function (c) {
    var x = set(w.vA, c[1], c[2]);
    check('after submit an open step cannot be emptied -> Invalid ' + c[0], isErr(x, 'Invalid', c[0]), J(x));
  });
  [[w.vA2, 'Forbidden'], [w.ct, 'Forbidden'], [w.ow, 'Forbidden'], [w.vw, 'Forbidden'], [w.vB, 'NotFound']].forEach(function (c) {
    var x = set(c[0], [w.ct.id], [w.ow.id]);
    check('set after submit by ' + c[0].row.full_name + ' -> ' + c[1], isErr(x, c[1]), J(x));
  });
  must(set(w.vA, [w.ct.id], [w.ow.id]));
  w.set4('USERS', 'user_id', w.ct.id, 'status', 'DISABLED');
  var dead = set(w.vA, [w.ct.id], [w.ow.id, w.ow2.id]);
  check('open step with only an inactive signer -> Invalid sinopec', isErr(dead, 'Invalid', 'sinopec'), J(dead));
  w.set4('USERS', 'user_id', w.ct.id, 'status', 'ACTIVE');
  must(sign(w, rep, w.ct));
  var ok = set(w.vA, [w.ct.id], [w.ow2.id]);
  check('PENDING_PTT: ptt may change, same sinopec list accepted', ok.ok && ok.data.ptt[0].user_id === w.ow2.id, J(ok));
  [[[w.ct.id, w.ct2.id], 'added'], [[], 'emptied'], [[w.ct2.id], 'swapped']].forEach(function (c) {
    var x = set(w.admin, c[0], [w.ow2.id]);
    check('PENDING_PTT: sinopec ' + c[1] + ' -> Invalid sinopec', isErr(x, 'Invalid', 'sinopec'), J(x));
  });
  check('PENDING_PTT: ptt emptied -> Invalid ptt', isErr(set(w.vA, [w.ct.id], []), 'Invalid', 'ptt'));
  w.set4('USERS', 'user_id', w.ct.id, 'status', 'DISABLED');
  check('closed step with a now inactive signer, sent unchanged -> ok', set(w.vA, [w.ct.id], [w.ow.id]).ok);
  w.set4('USERS', 'user_id', w.ct.id, 'status', 'ACTIVE');
  check('the newly picked PTT signer signs; a removed one cannot', isErr(sign(w, rep, w.ow2), 'Forbidden') && sign(w, rep, w.ow).ok);
  check('COMPLETED -> Conflict', isErr(set(w.vA, [w.ct.id], [w.ow.id]), 'Conflict') && isErr(set(w.admin, [w.ct.id], [w.ow.id]), 'Conflict'));
  must(w.rpc('reportVoid', w.admin.token, { report_id: rep.report_id, reason: REASON }));
  check('VOID -> Conflict', isErr(set(w.admin, [w.ct.id], [w.ow.id]), 'Conflict'));
});

section('ADMIN reopen / void', function () {
  var w = world4();
  STATES.forEach(function (st) {
    var rep = at(w, st), before = w.state(), bad = [];
    [w.vA, w.vA2, w.vB, w.ct, w.ow, w.vw].forEach(function (u) {
      ['reportReopen', 'reportVoid'].forEach(function (f) {
        var x = w.rpc(f, u.token, { report_id: rep.report_id, reason: REASON });
        if (!isErr(x, 'Forbidden')) bad.push(f + ' by ' + u.row.full_name + ': ' + J(x).slice(0, 60));
      });
    });
    check('reopen / void in ' + st + ' by non-ADMIN -> Forbidden', !bad.length && w.state() === before, bad.join('; '));
  });
  ['reportReopen', 'reportVoid'].forEach(function (f) {
    var rep = at(w, 'PENDING_SINOPEC'), before = w.state();
    [undefined, '', '   ', new Array(502).join('r')].forEach(function (reason) {
      var x = w.rpc(f, w.admin.token, { report_id: rep.report_id, reason: reason });
      check(f + ' reason ' + J(reason === undefined ? 'missing' : reason).slice(0, 20) + ' -> Invalid reason', isErr(x, 'Invalid', 'reason'), J(x));
    });
    check(f + ': refused calls changed nothing', w.state() === before);
    check(f + ' unknown report -> NotFound', isErr(w.rpc(f, w.admin.token, { report_id: uuid(), reason: REASON }), 'NotFound'));
    check(f + ' accepts 500 chars', w.rpc(f, w.admin.token, { report_id: rep.report_id, reason: new Array(501).join('r') }).ok);
  });
  ['PENDING_SINOPEC', 'PENDING_PTT', 'COMPLETED'].forEach(function (st) {
    var rep = at(w, st);
    var r = (w.tick(), w.rpc('reportReopen', w.admin.token, { report_id: rep.report_id, reason: 'Fix it' }));
    var row = w.rowR(rep);
    check('reopen from ' + st + ' -> DRAFT rev 1, all voided, no -dr, completed_at blank', r.ok && r.data.status === 'DRAFT' && r.data.rev === 1 && w.liveSigs(rep).length === 0 && !String(row.completed_at) && !String(row.content_hash) &&
      r.data.display_no === r.data.report_no && r.data.completed_at === '' && !!String(row.submitted_at), J(r).slice(0, 250));
    check('reopen from ' + st + ': EVENT_LOG from/to/rev and the reason is logged', w.moved(rep, st, 'DRAFT', 'report_reopen') && w.events(rep).some(function (e) { return String(e.detail).indexOf('Fix it') !== -1; }), J(w.events(rep).slice(-2)));
  });
  ['DRAFT', 'VOID'].forEach(function (st) {
    var rep = at(w, st), x = w.rpc('reportReopen', w.admin.token, { report_id: rep.report_id, reason: REASON });
    check('reopen from ' + st + ' -> Conflict', isErr(x, 'Conflict') && w.status(rep) === st, J(x));
  });
  ['DRAFT', 'PENDING_SINOPEC', 'PENDING_PTT', 'COMPLETED'].forEach(function (st) {
    var rep = at(w, st), live = w.liveSigs(rep).length, rev = Number(w.rowR(rep).rev);
    var r = (w.tick(), w.rpc('reportVoid', w.admin.token, { report_id: rep.report_id, reason: REASON }));
    check('void from ' + st + ' -> VOID, signatures kept live, rev unchanged', r.ok && r.data.status === 'VOID' && w.liveSigs(rep).length === live && Number(w.rowR(rep).rev) === rev && w.moved(rep, st, 'VOID', 'report_void'), J(r).slice(0, 200));
  });
  var v = at(w, 'VOID');
  check('void a VOID report -> Conflict', isErr(w.rpc('reportVoid', w.admin.token, { report_id: v.report_id, reason: REASON }), 'Conflict'));
  check('VOID: submit, photo upload, edit code -> Conflict', isErr(submit(w, v), 'Conflict') && isErr(up(w, v), 'Conflict') && isErr(request(w, v), 'Conflict'));
});

section('signatureImages', function () {
  var w = world4(), rep = at(w, 'PENDING_PTT');
  var live = w.liveSigs(rep);
  [w.vA, w.vA2, w.ct, w.ct2, w.ow, w.ow2, w.admin, w.vw].forEach(function (u) {
    var r = w.rpc('signatureImages', u.token, { report_id: rep.report_id });
    check('signatureImages for ' + u.row.full_name + ': {sig_id: png} of both live signatures', r.ok && J(Object.keys(r.data).sort()) === J(live.map(function (s) { return s.sig_id; }).sort()) &&
      live.every(function (s) { return Buffer.from(r.data[s.sig_id], 'base64')[1] === 0x50; }), J(r).slice(0, 150));
  });
  check('other company -> NotFound', isErr(w.rpc('signatureImages', w.vB.token, { report_id: rep.report_id }), 'NotFound'));
  w.files[live[0].sig_file_id].gone = true;
  var r = w.rpc('signatureImages', w.vA.token, { report_id: rep.report_id });
  check('an unreadable file is left out', r.ok && J(Object.keys(r.data)) === J([live[1].sig_id]), J(r).slice(0, 150));
  must(w.rpc('reportReopen', w.admin.token, { report_id: rep.report_id, reason: REASON }));
  var e = w.rpc('signatureImages', w.vA.token, { report_id: rep.report_id });
  check('voided signatures are not served', e.ok && J(e.data) === '{}', J(e).slice(0, 150));
});

section('reportList to_sign', function () {
  var w = world4();
  var d = at(w, 'DRAFT'), s = at(w, 'PENDING_SINOPEC'), p = at(w, 'PENDING_PTT'), c = at(w, 'COMPLETED'), v = at(w, 'VOID');
  function ids(u, extra) {
    var q = { to_sign: true };
    Object.keys(extra || {}).forEach(function (k) { q[k] = extra[k]; });
    var r = w.rpc('reportList', u.token, q);
    return r.ok ? r.data.map(function (x) { return x.report_id; }).sort() : J(r);
  }
  check('Sinopec signer sees only the Sinopec step', J(ids(w.ct)) === J([s.report_id]), J(ids(w.ct)));
  check('PTT signer sees only the PTT step', J(ids(w.ow)) === J([p.report_id]), J(ids(w.ow)));
  [w.ow2, w.vA, w.admin, w.vw].forEach(function (u) { check('to_sign for ' + u.row.full_name + ' (not picked) is empty', J(ids(u)) === '[]', J(ids(u))); });
  check('without to_sign the list is as before', w.rpc('reportList', w.ct.token, {}).data.length === 5);
  check('text filter still applies', J(ids(w.ct, { text: 'no-such-text' })) === '[]');
  w.set4('USERS', 'user_id', w.ct.id, 'role', 'VIEWER');
  check('a picked signer who lost the role sees nothing to sign', J(ids(w.ct)) === '[]', J(ids(w.ct)));
  w.set4('USERS', 'user_id', w.ct.id, 'role', 'CONTRACTOR');
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: s.report_id, sinopec: [w.ct2.id], ptt: [w.ow.id] }));
  check('a removed signer sees nothing', J(ids(w.ct)) === '[]' && J(ids(w.ct2)) === J([s.report_id]));
});

section('edit code: request', function () {
  var w = world4();
  var rep = at(w, 'PENDING_SINOPEC');
  var boss2 = w.addUser('ADMIN', 'ACTIVE', { company_id: 'C_CT', full_name: 'Second Admin' });
  w.addUser('ADMIN', 'DISABLED', { company_id: 'C_CT', full_name: 'Old Admin' });
  var n = w.sent.length, ev = w.events(rep).length;
  [[w.vA2, 'Forbidden'], [w.ct, 'Forbidden'], [w.ow, 'Forbidden'], [w.vw, 'Forbidden'], [w.admin, 'Forbidden'], [w.vB, 'NotFound']].forEach(function (c) {
    var x = request(w, rep, c[0]);
    check('editCodeRequest by ' + c[0].row.full_name + ' -> ' + c[1], isErr(x, c[1]), J(x));
  });
  [undefined, '', '  ', new Array(502).join('r')].forEach(function (reason) {
    var x = w.rpc('editCodeRequest', w.vA.token, { report_id: rep.report_id, reason: reason });
    check('request reason ' + J(reason === undefined ? 'missing' : reason).slice(0, 20) + ' -> Invalid reason', isErr(x, 'Invalid', 'reason'), J(x));
  });
  check('no message, no event from the refused calls', w.sent.length === n && w.events(rep).length === ev);
  var r = request(w, rep);
  check('request -> {sent_to, sent_by, ttl_s: 600} (day 6)', r.ok && J(Object.keys(r.data).sort()) === J(['sent_by', 'sent_to', 'ttl_s']) && r.data.ttl_s === 600, J(r));
  var want = ['Admin Person', 'Anan Sinopec', 'Second Admin', 'Somsak Sinopec'];
  check('recipients = every ACTIVE ADMIN + active picked signers of the current step', r.ok && J(r.data.sent_to.slice().sort()) === J(want), J(r.data && r.data.sent_to));
  check('nothing to the PTT signer, the vendor or the disabled admin', !msgsTo(w, w.ow).length && !msgsTo(w, w.vA).length && w.sent.length - n === 4, w.sent.length - n);   /* day 6: LINE first, so 4 LINE and no mail */
  var codes = [w.admin, boss2, w.ct, w.ct2].map(function (u) { return codeOf(w, u); });
  check('each has their own 6-digit code', codes.every(function (c) { return /^\d{6}$/.test(c); }) && codes.filter(function (c, i) { return codes.indexOf(c) === i; }).length === 4, J(codes.map(function (c) { return c.length; })));
  var two = msgsTo(w, w.ct).slice(-2);
  check('day 6: the code comes once, by LINE, and no email is sent', two.length === 1 && two[0].channel === 'line' && two[0].text.indexOf(codes[2]) !== -1 && !w.sent.slice(n).some(function (x) { return x.channel === 'email'; }));
  var m = msgsTo(w, w.ct).pop(), row = w.rowR(rep);
  check('message names report no, vendor, requester, reason', [String(row.report_no), 'Vendor Alpha', 'Vera Alpha', REASON].every(function (x) { return m.text.indexOf(x) !== -1; }), m.text.replace(/\d{6}/g, '######').replace(/https?:\S+/g, '[url]'));
  check('message: "valid 10 minutes" and what giving the code does', /valid (for )?10 minutes/i.test(m.text) && m.text.indexOf(VOID_SENTENCE) !== -1);
  check('REV 02 the message links to the report (qr_url)', m.text.indexOf(w.get(rep).qr_url) !== -1);
  check('subject holds no code', w.sent.slice(n).every(function (x) { return !/\d{6}/.test(x.subject); }));
  var logs = w.rows('NOTIFY_LOG').filter(function (x) { return x.event === 'edit_code'; });
  check('NOTIFY_LOG: one edit_code row per channel and person', logs.length === 8 && logs.filter(function (x) { return x.channel === 'email' && x.status === 'SKIPPED_LINE_SENT'; }).length === 4, logs.length);
  var e = w.events(rep, 'edit_code_request')[0];
  check('EVENT_LOG edit_code_request holds the reason and recipient ids', e && e.detail.indexOf(REASON) !== -1 && [w.admin, boss2, w.ct, w.ct2].every(function (u) { return e.detail.indexOf(u.id) !== -1; }), e && e.detail.slice(0, 200));
  check('messages are sent outside the lock', w.sent.slice(n).every(function (x) { return !x.lock; }));
  var keys = w.cacheWrites.filter(function (c) { return c.v.indexOf(REASON) !== -1; });
  check('the request is kept in CacheService for 600 s', keys.length >= 1 && keys.every(function (c) { return c.ttl === 600; }), J(keys.map(function (c) { return c.ttl; })));
  check('the cache holds no code', Object.keys(w.cache).every(function (k) { return codes.every(function (c) { return !new RegExp('(^|[^0-9a-f])' + c + '($|[^0-9a-f])').test(w.cache[k]); }); }));
  STATES.filter(function (x) { return !/PENDING/.test(x); }).forEach(function (st) {
    var rp = at(w, st), x = request(w, rp);
    check('request in ' + st + ' -> Conflict', isErr(x, 'Conflict'), J(x));
  });
  var ptt = at(w, 'PENDING_PTT');
  n = w.sent.length;
  var rp = request(w, ptt);
  check('at the PTT step: admins + PTT signers only', rp.ok && J(rp.data.sent_to.slice().sort()) === J(['Admin Person', 'Pim Owner', 'Second Admin']), J(rp.data && rp.data.sent_to));
});

section('edit code: use', function () {
  [['PENDING_SINOPEC', 'ct2'], ['PENDING_PTT', 'ow'], ['PENDING_SINOPEC', 'admin']].forEach(function (c) {
    var w = world4(), rep = at(w, c[0]), submittedAt = String(w.rowR(rep).submitted_at);
    must(request(w, rep));
    var code = codeOf(w, w[c[1]]);
    w.tick(60000);
    var r = use(w, rep, ' ' + code.slice(0, 3) + ' ' + code.slice(3) + ' ');
    check(c[0] + ': code of ' + c[1] + ' (with spaces) -> revision rev 1, full object', r.ok && r.data.status === 'DRAFT' && r.data.rev === 1 && !!r.data.can && w.liveSigs(rep).length === 0 &&
      r.data.display_no === r.data.report_no && !String(w.rowR(rep).content_hash) && String(w.rowR(rep).submitted_at) === submittedAt && w.moved(rep, c[0], 'DRAFT', 'edit_code_use'), J(r).slice(0, 200));
    var e = w.events(rep, 'edit_code_use')[0], d = e ? e.detail : '';
    check(c[0] + ': edit_code_use logs allowed_by and reason', d.indexOf('allowed_by') !== -1 && d.indexOf(w[c[1]].id) !== -1 && d.indexOf(REASON) !== -1, d);
    var again = use(w, rep, code);
    check(c[0] + ': a code works once (report no longer pending -> Conflict)', isErr(again, 'Conflict') && Number(w.rowR(rep).rev) === 1, J(again));
    must(submit(w, rep));
    var after = use(w, rep, code);
    check(c[0] + ': ... also after the next submit -> Invalid code_expired', isErr(after, 'Invalid', 'code_expired') && Number(w.rowR(rep).rev) === 1, J(after));
  });
  var w = world4(), rep = at(w, 'PENDING_SINOPEC');
  check('no request yet -> Invalid code_expired', isErr(use(w, rep, '123456'), 'Invalid', 'code_expired'));
  must(request(w, rep));
  var code = codeOf(w, w.ct), before = w.state();
  [[w.vA2, 'Forbidden'], [w.ct, 'Forbidden'], [w.admin, 'Forbidden'], [w.vw, 'Forbidden'], [w.vB, 'NotFound']].forEach(function (c) {
    var x = use(w, rep, code, c[0]);
    check('editCodeUse by ' + c[0].row.full_name + ' with a real code -> ' + c[1], isErr(x, c[1]), J(x));
  });
  var codes = recipients(w).map(function (u) { return codeOf(w, u); });
  var x = use(w, rep, wrongCode(codes));
  check('wrong code -> Invalid code', isErr(x, 'Invalid', 'code'), J(x));
  check('EVENT_LOG edit_code_wrong', w.events(rep, 'edit_code_wrong').length === 1);
  ['', 'abcdef', code + '1', code.slice(1), null].forEach(function (c) {
    var y = use(w, rep, c);
    check('code ' + J(c === code + '1' ? 'seven digits' : c === code.slice(1) ? 'five digits' : c) + ' -> Invalid', y.ok === false && y.err === 'Invalid', J(y));
  });
  check('wrong tries changed nothing', w.state() === before);

  var w2 = world4(), r2 = at(w2, 'PENDING_SINOPEC');
  must(request(w2, r2));
  var good = codeOf(w2, w2.ct), cs = recipients(w2).map(function (u) { return codeOf(w2, u); }), out = [];
  for (var i = 0; i < 4; i++) out.push(use(w2, r2, wrongCode(cs)));
  check('4 wrong tries -> Invalid code each', out.every(function (y) { return isErr(y, 'Invalid', 'code'); }), J(out));
  check('... the right code still works after 4', use(w2, r2, good).ok);
  var w3 = world4(), r3 = at(w3, 'PENDING_SINOPEC');
  must(request(w3, r3));
  var good3 = codeOf(w3, w3.ct), cs3 = recipients(w3).map(function (u) { return codeOf(w3, u); });
  for (var j = 0; j < 5; j++) use(w3, r3, wrongCode(cs3));
  var dead = use(w3, r3, good3);
  check('the 5th wrong try cancels the request: right code -> code_expired', isErr(dead, 'Invalid', 'code_expired') && w3.status(r3) === 'PENDING_SINOPEC', J(dead));
  var admins = use(w3, r3, codeOf(w3, w3.admin));
  check('... for every recipient\'s code', isErr(admins, 'Invalid', 'code_expired'), J(admins));

  var wn = world4(), rn = at(wn, 'PENDING_SINOPEC');
  must(request(wn, rn));
  var gn = codeOf(wn, wn.ct);
  ['', 'abcdef', '12345', '1234567', null].forEach(function (c) { use(wn, rn, c); });
  var nd = use(wn, rn, gn);
  check('REV 02 five entries that are not 6 digits also cancel the request', isErr(nd, 'Invalid', 'code_expired') && wn.status(rn) === 'PENDING_SINOPEC', J(nd));

  var w4 = world4(), r4 = at(w4, 'PENDING_SINOPEC');
  must(request(w4, r4));
  w4.tick(599000);
  check('still valid after 9 min 59 s', use(w4, r4, codeOf(w4, w4.ct)).ok);
  var w5 = world4(), r5 = at(w5, 'PENDING_SINOPEC');
  must(request(w5, r5));
  w5.tick(601000);                                          /* the fake cache never drops it: time must be checked */
  var late = use(w5, r5, codeOf(w5, w5.ct));
  check('expired after 10 minutes even when the cache still has it', isErr(late, 'Invalid', 'code_expired') && w5.status(r5) === 'PENDING_SINOPEC', J(late));
  var w6 = world4(), r6 = at(w6, 'PENDING_SINOPEC');
  must(request(w6, r6));
  var c6 = codeOf(w6, w6.ct);
  Object.keys(w6.cache).forEach(function (k) { if (!/^(S_|U_|R_)/.test(k)) delete w6.cache[k]; });
  check('cache lost -> code_expired', isErr(use(w6, r6, c6), 'Invalid', 'code_expired'));
});

section('edit code: replaced, cancelled, owner changed', function () {
  var w = world4(), rep = at(w, 'PENDING_SINOPEC');
  must(request(w, rep));
  var old = codeOf(w, w.ct);
  w.tick(61000);
  must(request(w, rep));
  var now = codeOf(w, w.ct);
  if (old !== now) {
    var x = use(w, rep, old);
    check('a new request replaces the old one', x.ok === false && x.err === 'Invalid' && w.status(rep) === 'PENDING_SINOPEC', J(x));
  }
  check('the new code works', use(w, rep, now).ok);

  function afterwards(name, change) {
    var w2 = world4(), r = at(w2, 'PENDING_SINOPEC');
    must(request(w2, r));
    var code = codeOf(w2, w2.ct);
    var codeAdmin = codeOf(w2, w2.admin);
    w2.tick();
    change(w2, r);
    var rev = Number(w2.rowR(r).rev), st = w2.status(r);
    var y = use(w2, r, code);
    check(name + ': the old code does nothing', y.ok === false && /^(Invalid|Conflict)$/.test(y.err) && Number(w2.rowR(r).rev) === rev && w2.status(r) === st, J(y));
    return { w: w2, r: r, code: code, codeAdmin: codeAdmin, res: y };
  }
  var a = afterwards('owner removed from the signers', function (w2, r) {
    must(w2.rpc('reportSignersSet', w2.vA.token, { report_id: r.report_id, sinopec: [w2.ct2.id], ptt: [w2.ow.id] }));
  });
  check('... answered code_expired', isErr(a.res, 'Invalid', 'code_expired'), J(a.res));
  var b = afterwards('owner DISABLED', function (w2) { w2.set4('USERS', 'user_id', w2.ct.id, 'status', 'DISABLED'); });
  check('... answered code_expired', isErr(b.res, 'Invalid', 'code_expired'), J(b.res));
  var c = afterwards('owner changed role', function (w2) { w2.set4('USERS', 'user_id', w2.ct.id, 'role', 'VIEWER'); });
  check('... answered code_expired', isErr(c.res, 'Invalid', 'code_expired'), J(c.res));
  var d = afterwards('status moved to PENDING_PTT', function (w2, r) { must(sign(w2, r, w2.ct2)); });
  check('... answered code_expired', isErr(d.res, 'Invalid', 'code_expired'), J(d.res));
  var e = afterwards('rejected and resubmitted (same status, new rev)', function (w2, r) { must(sign(w2, r, w2.ct2, 'REJECT', { comment: 'x' })); must(submit(w2, r)); });
  check('... answered code_expired', isErr(e.res, 'Invalid', 'code_expired'), J(e.res));
  var f = afterwards('ADMIN reopened and resubmitted', function (w2, r) { must(w2.rpc('reportReopen', w2.admin.token, { report_id: r.report_id, reason: REASON })); must(submit(w2, r)); });
  check('... answered code_expired, also for the admin code', isErr(f.res, 'Invalid', 'code_expired') && isErr(use(f.w, f.r, f.codeAdmin), 'Invalid', 'code_expired'), J(f.res));
  afterwards('ADMIN voided', function (w2, r) { must(w2.rpc('reportVoid', w2.admin.token, { report_id: r.report_id, reason: REASON })); });

  var w7 = world4(), r7 = at(w7, 'PENDING_SINOPEC');
  must(request(w7, r7));
  w7.set4('USERS', 'user_id', w7.admin.id, 'role', 'VIEWER');
  check('an admin who is no longer ADMIN: code_expired', isErr(use(w7, r7, codeOf(w7, w7.admin)), 'Invalid', 'code_expired') && w7.status(r7) === 'PENDING_SINOPEC');

  /* the same code twice at once */
  var w8 = world4(), r8 = at(w8, 'PENDING_SINOPEC');
  must(request(w8, r8));
  var code8 = codeOf(w8, w8.ct), ran = false, second;
  w8.hooks.afterRead = function () { if (ran || w8.locks.held) return; ran = true; second = use(w8, r8, code8); };
  var first = use(w8, r8, code8);
  w8.hooks.afterRead = null;
  if (!ran) second = use(w8, r8, code8);
  check('the same code twice at once -> exactly one succeeds, rev 1', (first.ok ? 1 : 0) + (second.ok ? 1 : 0) === 1 && Number(w8.rowR(r8).rev) === 1, J([first.ok || first.detail, second.ok || second.detail]));
  var w9 = world4(), r9 = at(w9, 'PENDING_SINOPEC');
  must(request(w9, r9));
  var from = w9.cacheWrites.length;
  use(w9, r9, wrongCode(recipients(w9).map(function (u) { return codeOf(w9, u); })));
  var counted = w9.cacheWrites.slice(from).filter(function (q) { return !/^(S_|U_|R_)/.test(q.k); });
  check('a wrong try is counted under the lock', counted.length >= 1 && counted.every(function (q) { return q.lock > 0; }), J(counted.map(function (q) { return q.lock; })));
});

section('edit code: rate limits', function () {
  var w = world4(), rep = at(w, 'PENDING_SINOPEC'), other = at(w, 'PENDING_SINOPEC');
  must(request(w, rep));
  var code = codeOf(w, w.ct), n = w.sent.length;
  w.tick(59000);
  var x = request(w, rep);
  check('again after 59 s -> Invalid too_soon, nothing sent', isErr(x, 'Invalid', 'too_soon') && w.sent.length === n, J(x));
  check('another report is not limited by this one', request(w, other).ok);
  w.tick(2000);
  check('after 61 s -> ok (2nd)', request(w, rep).ok);
  w.tick(61000);
  check('3rd in the hour -> ok', request(w, rep).ok);
  w.tick(61000);
  var y = request(w, rep);
  check('4th in the hour -> Invalid too_soon', isErr(y, 'Invalid', 'too_soon'), J(y));
  w.tick(3600000);
  check('an hour later -> ok', request(w, rep).ok);
  var w2 = world4(), r2 = at(w2, 'PENDING_SINOPEC');
  must(request(w2, r2));
  var c2 = codeOf(w2, w2.ct);
  request(w2, r2);
  check('a too_soon request leaves the first code usable', use(w2, r2, c2).ok);
  must(submit(w2, r2));
  var z = request(w2, r2);
  check('the 60 s limit is per report, also across revisions', isErr(z, 'Invalid', 'too_soon'), J(z));
});

section('edit code: delivery', function () {
  var w = world4(), rep = at(w, 'PENDING_SINOPEC');
  w.set4('USERS', 'user_id', w.ct.id, 'line_friend', 'FALSE');
  w.set4('USERS', 'user_id', w.ct.id, 'email', '');
  w.set4('USERS', 'user_id', w.ct2.id, 'line_friend', 'FALSE');
  var r = request(w, rep);
  check('sent_to lists only people with at least one channel SENT', r.ok && J(r.data.sent_to.slice().sort()) === J(['Admin Person', 'Anan Sinopec']), J(r.data));
  var w2 = world4(), r2 = at(w2, 'PENDING_SINOPEC');
  w2.fail.line = true; w2.fail.mail = true;
  var x = request(w2, r2);
  check('every channel fails -> ok with sent_to []', x.ok && J(x.data.sent_to) === '[]', J(x));
  var w3 = world4(), r3 = at(w3, 'PENDING_SINOPEC');
  w3.fail.line = true;
  var y = request(w3, r3);
  check('LINE down, email works -> all listed', y.ok && y.data.sent_to.length === 3, J(y.data));
  var u = w3.row('USERS', 'user_id', w3.ct.id);
  var ret = w3.g.notifyUser_(u, 'qa', 'S', 'text with SECRETWORD', { log_text: 'logged text', link: 'https://l.test/x' });
  var row = w3.rows('NOTIFY_LOG').slice(-1)[0], m = w3.sent.slice(-1)[0];
  check('notifyUser_ 5th argument: log_text is logged, link replaces EXEC_URL, returns true', ret === true && row.payload === 'logged text' && m.text.indexOf('SECRETWORD') !== -1 && m.text.indexOf('https://l.test/x') !== -1 && m.text.indexOf('SECRETDEPLOY') === -1, J([ret, row.payload]));
  w3.fail.mail = true;
  check('notifyUser_ returns false when nothing was SENT', w3.g.notifyUser_(u, 'qa', 'S', 't') === false);
});

section('edit code: no code or hash in logs', function () {
  var w = world4(), rep = at(w, 'PENDING_SINOPEC'), codes = [], hashes = [];
  function collect() {
    recipients(w).forEach(function (u) { var c = codeOf(w, u); if (c) codes.push(c); });
    Object.keys(w.cache).forEach(function (k) { if (/^(S_|U_|R_)/.test(k)) return; (w.cache[k].match(/[0-9a-f]{64}/g) || []).forEach(function (h) { hashes.push(h); }); });
  }
  w.fail.line = true;
  must(request(w, rep));
  collect();
  w.fail.line = false;
  use(w, rep, wrongCode(codes));
  use(w, rep, codes[1] + '9');
  w.tick(61000);
  must(request(w, rep));
  collect();
  must(use(w, rep, codeOf(w, w.ct)));
  var places = { EVENT_LOG: J(w.tabs.EVENT_LOG), NOTIFY_LOG: J(w.tabs.NOTIFY_LOG), console: w.logs.join('\n') };
  check('codes and cache hashes were collected', codes.length === 6 && hashes.length >= 3, J([codes.length, hashes.length]));
  Object.keys(places).forEach(function (k) {
    var hit = codes.concat(hashes).filter(function (c) { return new RegExp('(^|[^0-9A-Za-z])' + c + '($|[^0-9A-Za-z])').test(places[k]); });
    check('no code or code hash in ' + k, !hit.length, hit.length + ' found');
  });
  check('NOTIFY_LOG holds no EXEC_URL', places.NOTIFY_LOG.indexOf('SECRETDEPLOY') === -1);
});

section('QR', function () {
  var w = world4(), rep = ready(w);
  var url = new URL(w.get(rep).qr_url), q = url.searchParams.get('q');
  function by(u, token) { return w.rpc('reportByQr', u.token, { q: token === undefined ? q : token }); }
  [w.vA, w.vA2, w.ct, w.ow, w.admin, w.vw].forEach(function (u) {
    var r = by(u);
    check('reportByQr by ' + u.row.full_name + ' -> {report_id}', r.ok && J(r.data) === J({ report_id: rep.report_id }), J(r));
  });
  check('other company -> NotFound', isErr(by(w.vB), 'NotFound'));
  ['', 'nope', q.slice(0, -1), q.toUpperCase() === q ? q.toLowerCase() : q.toUpperCase(), null].forEach(function (t) {
    var r = w.rpc('reportByQr', w.admin.token, { q: t });
    check('q ' + (t === null ? 'null' : t === '' ? 'blank' : 'wrong') + ' -> NotFound', isErr(r, 'NotFound'), J(r));
  });
  var other = w.report();
  w.set4('REPORTS', 'report_id', other.report_id, 'qr_token', '');
  check('a blank q never matches a blank qr_token cell', isErr(by(w.admin, ''), 'NotFound'));
  var oldNo = w.get(rep).report_no, got = w.get(rep);
  must(w.rpc('reportUpdate', w.vA.token, { report_id: rep.report_id, station_kp: 'KP50+000', discipline: rep.discipline, title: got.title, system_package: '', inspection_at: '', remarks: '', updated_at: got.updated_at }));
  var after = new URL(w.get(rep).qr_url);
  check('renumbered: the token is the same, r is the new number', w.get(rep).report_no !== oldNo && after.searchParams.get('q') === q && after.searchParams.get('r') === w.get(rep).report_no);
  var r = w.rpc('reportByQr', w.ct.token, { q: q, r: oldNo });
  check('a QR made before the renumber still opens the report (r is ignored)', r.ok && r.data.report_id === rep.report_id, J(r));
  must(w.rpc('reportVoid', w.admin.token, { report_id: rep.report_id, reason: REASON }));
  check('a VOID report still opens by QR', by(w.ct).ok);
  w.set4('REPORTS', 'report_id', rep.report_id, 'deleted', 'TRUE');
  check('deleted report -> NotFound', isErr(by(w.admin), 'NotFound'));
  var boot = null;
  w.g.HtmlService = { XFrameOptionsMode: { ALLOWALL: 1 }, createTemplateFromFile: function () {
    var t = { evaluate: function () { boot = JSON.parse(t.bootJson); var o = {}; ['setTitle', 'setXFrameOptionsMode', 'addMetaTag'].forEach(function (k) { o[k] = function () { return o; }; }); return o; } };
    return t;
  } };
  w.g.doGet({ parameter: { r: url.searchParams.get('r'), q: q } });
  check('doGet keeps r (with "+") and q in boot.pending', boot && boot.pending.q === q && boot.pending.r === url.searchParams.get('r'), J(boot && boot.pending && Object.keys(boot.pending)));
});

section('locks, privacy', function () {
  var w = world4(), rep = at(w, 'PENDING_SINOPEC');
  w.driveLocked.length = 0;
  w.replies.length = 0;
  var all = [];
  function call(fn, u, d) { var r = w.rpc(fn, u.token, d); all.push([fn, J(r)]); return r; }
  call('signatureImages', w.ct, { report_id: rep.report_id });
  call('editCodeRequest', w.vA, { report_id: rep.report_id, reason: REASON });
  call('signSubmit', w.ct, sd(w, rep, w.ct, { decision: 'ACCEPT' }));
  call('signSubmit', w.ow, sd(w, rep, w.ow, { decision: 'REJECT', comment: 'again' }));
  call('reportSubmit', w.vA, sd(w, rep, w.vA));
  var d = sd(w, rep, w.ct, { decision: 'ACCEPT' });
  w.onFile = function () { w.onFile = null; w.rpc('reportVoid', w.admin.token, { report_id: rep.report_id, reason: REASON }); };
  call('signSubmit', w.ct, d);
  w.onFile = null;
  var rep2 = at(w, 'COMPLETED');
  call('reportReopen', w.admin, { report_id: rep2.report_id, reason: REASON });
  call('reportByQr', w.ct, { q: String(w.rowR(rep2).qr_token) });
  call('reportGet', w.ct, { report_id: rep2.report_id });
  call('reportList', w.ct, { to_sign: true });
  check('no Drive file, mail or LINE call while the lock is held', !w.driveLocked.length, J(w.driveLocked.slice(0, 5)));
  check('no lock nested or left held', w.locks.bad === 0 && w.locks.held === 0, J(w.locks));
  var rows = w.rows('SIGNATURES');
  var secrets = rows.map(function (s) { return s.sig_file_id; }).concat(['DRVID', '@secret.test', '08999', 'Uline', 'sig_file_id', 'folder_id', 'qr_token', 'content_hash_at_sign', 'LINETOKEN']);
  var bad = all.filter(function (x) { return secrets.some(function (s) { return s && x[1].replace(/https:\/\/exec\.secret\.test[^"]*/g, '').indexOf(s) !== -1; }); });
  check('no file id, email, phone or LINE id in ' + all.length + ' replies', !bad.length, bad.length && bad[0][0] + ' ' + bad[0][1].slice(0, 200));
  var errs = all.filter(function (x) { return /"ok":false/.test(x[1]) && /stack|Error:|DRVID/.test(x[1]); });
  check('errors carry no stack or ids', !errs.length, J(errs.slice(0, 1)));
});

/* ---------- half-finished writes (REV 04 / 05) ---------- */

/* w.fail4 = {tab, kind}: 'all' = any write to the tab, 'update' = only writes to rows that exist (appends work) */
function breakable(w) {
  var real = w.g.SpreadsheetApp;
  w.fail4 = null;
  w.g.SpreadsheetApp = { flush: real.flush, openById: function (id) {
    var ss = real.openById(id), get = ss.getSheetByName;
    ss.getSheetByName = function (n) {
      var sh = get(n);
      if (!sh) return sh;
      var range = sh.getRange;
      sh.getRange = function (r) {
        var rg = range.apply(sh, arguments), existing = r <= w.tabs[n].length;
        ['setValues', 'setValue'].forEach(function (m) {
          var f = rg[m];
          rg[m] = function () {
            if (w.fail4 && w.fail4.tab === n && (w.fail4.kind === 'all' || existing)) throw new Error('Service error: Spreadsheets');
            return f.apply(this, arguments);
          };
        });
        return rg;
      };
      return sh;
    };
    return ss;
  } };
  return w;
}
function failing(w, tab, kind, fn) { w.fail4 = { tab: tab, kind: kind }; try { return fn(); } finally { w.fail4 = null; } }

/* live = voided_at blank AND rev = the report's rev */
function current(w, rep, party) {
  var rev = Number(w.rowR(rep).rev);
  return w.sigs(rep).filter(function (s) { return !String(s.voided_at) && Number(s.rev) === rev && (!party || s.party === party); });
}

var CASES = [
  { name: 'Sinopec accept', state: 'PENDING_SINOPEC', u: 'ct', other: 'ct2', party: 'SINOPEC', fn: 'signSubmit', extra: { decision: 'ACCEPT' }, to: 'PENDING_PTT', rev: 0 },
  { name: 'PTT accept', state: 'PENDING_PTT', u: 'ow', other: 'ow2', party: 'PTT', fn: 'signSubmit', extra: { decision: 'ACCEPT_COMMENT', comment: 'ok but' }, to: 'COMPLETED', rev: 0 },
  { name: 'Sinopec reject', state: 'PENDING_SINOPEC', u: 'ct', other: 'ct2', party: 'SINOPEC', fn: 'signSubmit', extra: { decision: 'REJECT', comment: 'redo' }, to: 'DRAFT', rev: 1 },
  { name: 'vendor submit', state: 'DRAFT', u: 'vA', other: 'vA2', party: 'VENDOR', fn: 'reportSubmit', extra: {}, to: 'PENDING_SINOPEC', rev: 0 }
];

function orphan(c) {                       /* the row is written, the status change fails */
  var w = breakable(world4()), rep = at(w, 'DRAFT');
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: rep.report_id, sinopec: [w.ct.id, w.ct2.id], ptt: [w.ow.id, w.ow2.id] }));
  if (c.state !== 'DRAFT') must(submit(w, rep));
  if (c.state === 'PENDING_PTT') must(sign(w, rep, w.ct));
  w.tick();
  var d = sd(w, rep, w[c.u], c.extra);
  var r = failing(w, 'REPORTS', 'all', function () { return w.rpc(c.fn, w[c.u].token, d); });
  return { w: w, rep: rep, d: d, res: r };
}

CASES.forEach(function (c) {
  section('half-finished ' + c.name, function () {
    var o = orphan(c), w = o.w, rep = o.rep;
    var rows = w.sigs(rep).filter(function (s) { return s.sig_id === o.d.sig_id; });
    check('the failed write is reported as an error, status unchanged', o.res.ok === false && w.status(rep) === c.state && Number(w.rowR(rep).rev) === 0, J([o.res.ok || o.res.err, w.status(rep)]));
    check('setup: one row stayed behind and its file is kept', rows.length === 1 && w.files[rows[0].sig_file_id] && !w.files[rows[0].sig_file_id].trashed, J(rows.length));
    check('lock released', w.locks.held === 0);
    var n = w.sigs(rep).length, files = w.pngFiles().length;
    w.tick();
    var again = w.rpc(c.fn, w[c.u].token, o.d);
    check('retry, same sig_id -> the step is finished: ' + c.to + ' rev ' + c.rev, again.ok && again.data.status === c.to && w.status(rep) === c.to && Number(w.rowR(rep).rev) === c.rev, J(again.ok ? [again.data.status, again.data.rev] : again));
    check('... no second row, no second file kept', w.sigs(rep).length === n && w.livePng().filter(function (f) { return f.name.indexOf(o.d.sig_id.slice(0, 8)) !== -1; }).length === 1 && w.pngFiles().length === files, J([w.sigs(rep).length, n, w.pngFiles().length, files]));
    check('... EVENT_LOG from / to', w.moved(rep, c.state, c.to), J(w.events(rep).slice(-2)));
    if (c.to === 'COMPLETED') check('... completed_at set', !!String(w.rowR(rep).completed_at));
    if (c.party === 'VENDOR') check('... submitted_at and content_hash set', !!String(w.rowR(rep).submitted_at) && String(w.rowR(rep).content_hash) === o.d.content_hash);
    if (c.to === 'DRAFT') check('... every signature voided', current(w, rep).length === 0 && w.liveSigs(rep).length === 0, J(w.liveSigs(rep).length));
    else check('... one live signature for ' + c.party, current(w, rep, c.party).length === 1);
    var snap = w.state(), third = w.rpc(c.fn, w[c.u].token, o.d);
    check('a further retry changes nothing', third.ok && w.state() === snap, J(third.ok || third));

    /* the stored decision wins, not what the retry sends */
    var o2 = orphan(c);
    if (c.party !== 'VENDOR') {
      var changed = JSON.parse(J(o2.d));
      changed.decision = c.extra.decision === 'REJECT' ? 'ACCEPT' : 'REJECT'; changed.comment = 'changed my mind';
      var r2 = o2.w.rpc(c.fn, o2.w[c.u].token, changed);
      check('retry with another decision: the stored one is applied', r2.ok && o2.w.status(o2.rep) === c.to && o2.w.sigs(o2.rep).filter(function (s) { return s.sig_id === o2.d.sig_id; })[0].decision === c.extra.decision, J(r2.ok ? r2.data.status : r2));
    }

    /* someone else signs instead */
    var o3 = orphan(c), w3 = o3.w;
    var other = (w3.tick(), w3.rpc(c.fn, w3[c.other].token, sd(w3, o3.rep, w3[c.other], c.party === 'VENDOR' ? {} : { decision: 'ACCEPT' })));
    var next = c.party === 'VENDOR' ? 'PENDING_SINOPEC' : c.party === 'SINOPEC' ? 'PENDING_PTT' : 'COMPLETED';
    check('another signer of the party signs instead -> ' + next, other.ok && w3.status(o3.rep) === next, J(other.ok ? other.data.status : other));
    var old = w3.row('SIGNATURES', 'sig_id', o3.d.sig_id);
    check('... the orphan got voided_at; one live ' + c.party + ' signature', !!String(old.voided_at) && current(w3, o3.rep, c.party).length === 1 && current(w3, o3.rep, c.party)[0].user_id === w3[c.other].id, J([old.voided_at, current(w3, o3.rep, c.party).length]));
    var snap3 = w3.state(), late = w3.rpc(c.fn, w3[c.u].token, o3.d);
    check('... then the first signer\'s retry writes nothing', late.ok && w3.state() === snap3, J(late.ok || late));

    /* the other one fails too: the first orphan is voided while the report still waits */
    var o4 = orphan(c), w4_ = o4.w;
    w4_.tick();
    var d4 = sd(w4_, o4.rep, w4_[c.other], c.party === 'VENDOR' ? {} : { decision: 'ACCEPT' });
    failing(w4_, 'REPORTS', 'all', function () { return w4_.rpc(c.fn, w4_[c.other].token, d4); });
    check('two orphans in a row: still one live ' + c.party + ' signature', current(w4_, o4.rep, c.party).length === 1 && current(w4_, o4.rep, c.party)[0].sig_id === d4.sig_id, J(current(w4_, o4.rep, c.party).length));
    var r4 = w4_.rpc(c.fn, w4_[c.u].token, o4.d);
    check('retry of a voided orphan while the report still waits for that party -> Conflict', isErr(r4, 'Conflict') && w4_.status(o4.rep) === c.state, J(r4.ok ? r4.data.status : r4));
  });
});

section('half-finished: the normal checks still apply to the repair', function () {
  var o = orphan(CASES[0]), w = o.w;
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: o.rep.report_id, sinopec: [w.ct2.id], ptt: [w.ow.id] }));
  var r = w.rpc('signSubmit', w.ct.token, o.d);
  check('signer removed since -> refused, status unchanged', r.ok === false && w.status(o.rep) === 'PENDING_SINOPEC', J(r.ok ? r.data.status : r));
  var o2 = orphan(CASES[0]), w2 = o2.w;
  w2.set4('REPORTS', 'report_id', o2.rep.report_id, 'title', 'edited by hand');
  var r2 = w2.rpc('signSubmit', w2.ct.token, o2.d);
  check('content edited since -> not finished', r2.ok === false && w2.status(o2.rep) === 'PENDING_SINOPEC', J(r2.ok ? r2.data.status : r2));
  var o3 = orphan(CASES[3]), w3 = o3.w;
  must(w3.rpc('photoUpdate', w3.vA.token, { photo_id: w3.live(o3.rep)[0].photo_id, caption: 'changed after the failed submit' }));
  var r3 = w3.rpc('reportSubmit', w3.vA.token, o3.d);
  check('vendor changed a caption since the failed submit -> not submitted, and not reported as done', r3.ok === false && w3.status(o3.rep) === 'DRAFT', J(r3.ok ? r3.data.status : r3));
  var d3b = JSON.parse(J(o3.d)); d3b.content_hash = w3.get(o3.rep).content_hash;
  var r3b = w3.rpc('reportSubmit', w3.vA.token, d3b);
  check('REV 05 same sig_id with the NEW content_hash -> Conflict (the stored signature was for the old content)', isErr(r3b, 'Conflict') && w3.status(o3.rep) === 'DRAFT', J(r3b.ok ? r3b.data.status : r3b));
  w3.tick();
  var s = submit(w3, o3.rep);
  check('... a new submit works and leaves one live VENDOR signature', s.ok && current(w3, o3.rep, 'VENDOR').length === 1, J(s.ok || s));
  var o4 = orphan(CASES[0]), w4_ = o4.w;
  must(w4_.rpc('reportReopen', w4_.admin.token, { report_id: o4.rep.report_id, reason: REASON }));
  check('ADMIN reopen over an orphan voids it too', current(w4_, o4.rep).length === 0 && !!String(w4_.row('SIGNATURES', 'sig_id', o4.d.sig_id).voided_at));
  var o5 = orphan(CASES[0]), w5 = o5.w;
  must(w5.rpc('reportVoid', w5.admin.token, { report_id: o5.rep.report_id, reason: REASON }));
  check('REV 05 reportVoid keeps every signature row, the orphan included', current(w5, o5.rep).length === 2);
});

section('half-finished revise (REV 05: report row first)', function () {
  var how = {
    reopen: function (w, rep) { return w.rpc('reportReopen', w.admin.token, { report_id: rep.report_id, reason: REASON }); },
    reject: function (w, rep) { return sign(w, rep, w.ct2, 'REJECT', { comment: 'x' }); },
    'edit code': function (w, rep) { must(request(w, rep)); return use(w, rep, codeOf(w, w.ct)); }
  };
  Object.keys(how).forEach(function (name) {
    var w = breakable(world4()), rep = at(w, 'PENDING_SINOPEC'), before = current(w, rep).length;
    var r = failing(w, 'REPORTS', 'all', function () { return how[name](w, rep); });
    check(name + ', report write fails -> error, still pending, the vendor signature not voided', r.ok === false && w.status(rep) === 'PENDING_SINOPEC' && current(w, rep, 'VENDOR').length === before && w.locks.held === 0, J([r.ok || r.err, current(w, rep).length]));
    if (name === 'reopen') check(name + ': a second try works', how[name](w, rep).ok && w.status(rep) === 'DRAFT' && current(w, rep).length === 0);
    if (name === 'edit code') { var same = use(w, rep, codeOf(w, w.ct)); check(name + ': the SAME code still works after the failed write', same.ok && w.status(rep) === 'DRAFT' && Number(w.rowR(rep).rev) === 1, J(same.ok || same)); }

    var w2 = breakable(world4()), rp = at(w2, 'PENDING_PTT');
    var tryIt = name === 'reject' ? function () { return sign(w2, rp, w2.ow, 'REJECT', { comment: 'x' }); }
      : name === 'edit code' ? function () { must(request(w2, rp)); var c = codeOf(w2, w2.ow); return use(w2, rp, c); }
        : function () { return how[name](w2, rp); };
    var r2 = failing(w2, 'SIGNATURES', 'update', tryIt);
    check(name + ', stamping voided_at fails -> the call still succeeds: DRAFT rev 1', r2.ok && w2.status(rp) === 'DRAFT' && Number(w2.rowR(rp).rev) === 1, J(r2.ok ? r2.data.status : r2));
    var got = w2.get(rp);
    check(name + ': readers treat the old-rev rows as voided', got.signatures.length >= 2 && got.signatures.every(function (s) { return s.voided === true; }), J(got.signatures.map(function (s) { return s.voided; })));
    var img = w2.rpc('signatureImages', w2.vA.token, { report_id: rp.report_id });
    check(name + ': signatureImages gives none of them', img.ok && J(img.data) === '{}', J(img.ok ? Object.keys(img.data) : img));
    var s = submit(w2, rp);
    check(name + ': the next submit stamps the left-over rows', s.ok && w2.liveSigs(rp).length === 1 && Number(w2.liveSigs(rp)[0].rev) === 1, J([s.ok || s, w2.liveSigs(rp).length]));
  });
});

console.log('\n' + passes + ' passed, ' + fails + ' failed, ' + notes + ' note(s)');
process.exit(fails ? 1 : 0);
