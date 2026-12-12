/*
 * Offline backend checks for Day 5 (docs/contracts/day5-interface.md REV 03): outbox notices, watchers,
 * archived PDF + JOBS, sweep trigger, setup.
 * Reuses the GAS fakes of verify_day3_backend.js and the helpers of verify_day4_backend.js.
 * Usage: node tests/verify_day5_backend.js [filter]   (exit 1 on any FAIL; NOTE lines never fail)
 * Written from the contract. Internal names used: sweep, runSetup, qrUrl_.
 * The Slides fake records what is drawn (text, boxes, images). It cannot show how text wraps,
 * whether Sarabun renders Thai, or what the real PDF export looks like: that is the device gate.
 * The QR picture is NOT decoded here: the phone scan on the checklist proves it.
 */
var d4 = require('fs').readFileSync(require('path').join(__dirname, 'verify_day4_backend.js'), 'utf8');
eval(d4.slice(0, d4.indexOf("\nsection('schema")));

eval(d4.slice(d4.indexOf('function breakable'), d4.indexOf('/* live = voided_at blank AND rev')));

var ONLY = process.argv[2] || '';
var realSection = section;
section = function (name, fn) { if (!ONLY || name.indexOf(ONLY) !== -1) realSection(name, fn); };

var UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
var SLIDES_MIME = 'application/vnd.google-apps.presentation';
var W = 595, H = 842, MARGIN = 34;

/* ---------- images with real header dimensions, so "not stretched" can be checked ---------- */

function jpegWH(wd, ht, tag) {
  var head = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 8, ht >> 8, ht & 255, wd >> 8, wd & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  var b = Buffer.alloc(600, 7);
  head.copy(b);
  b.write(String(tag || ''), 40);
  b[598] = 0xff; b[599] = 0xd9;
  return b.toString('base64');
}
function pngWH(wd, ht, tag) {
  var b = Buffer.alloc(300, 3);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b);
  b.writeUInt32BE(wd, 16); b.writeUInt32BE(ht, 20);
  b.write(String(tag || ''), 40);
  return b.toString('base64');
}
function dims(bytes) {
  var b = Buffer.from(bytes.map(function (x) { return x & 255; }));
  if (b[0] === 0x89 && b[1] === 0x50) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.slice(0, 3).toString() === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (var i = 2; i < b.length - 9;) {
      if (b[i] !== 0xff) break;
      if (b[i + 1] === 0xc0 || b[i + 1] === 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return [100, 100];
}

/* ---------- Slides fake ---------- */

function chain(rec) {                       /* any unknown setter / getter keeps chaining */
  var p = new Proxy(function () {}, {
    get: function (t, k) {
      if (k === 'then' || typeof k === 'symbol') return undefined;
      if (rec && rec.hasOwnProperty(k)) return rec[k];
      return function () { return p; };
    }
  });
  return p;
}

function textObj(el) {
  function style() {
    function need() { if (!el.text) throw new Error('The object (…) has no text.'); }   /* as real Slides */
    var s = chain({
      setFontSize: function (n) { need(); el.size = n; return s; },
      setFontFamily: function (f) { need(); el.font = f; return s; },
      setFontFamilyAndWeight: function (f) { need(); el.font = f; return s; }
    });
    return s;
  }
  var t = chain({
    setText: function (v) { el.text = String(v); return t; },
    appendText: function (v) { el.text += String(v); return t; },
    insertText: function (at, v) { el.text = el.text.slice(0, at) + v + el.text.slice(at); return t; },
    asString: function () { return el.text + '\n'; },
    asRenderedString: function () { return el.text + '\n'; },
    getLength: function () { return el.text.length + 1; },
    isEmpty: function () { return !el.text; },
    getRange: function () { return t; },
    getTextStyle: style
  });
  return t;
}

function boxApi(el, extra) {
  var base = {
    getLeft: function () { return el.l; }, getTop: function () { return el.t; },
    getWidth: function () { return el.w; }, getHeight: function () { return el.h; },
    setLeft: function (v) { el.l = v; return api; }, setTop: function (v) { el.t = v; return api; },
    setWidth: function (v) { el.w = v; return api; }, setHeight: function (v) { el.h = v; return api; }
  };
  Object.keys(extra || {}).forEach(function (k) { base[k] = extra[k]; });
  var api = chain(base);
  return api;
}

function slidesDoc() {
  var doc = { slides: [], saved: false };
  function newSlide() {
    var s = { els: [] };
    function add(el) { s.els.push(el); doc.saved = false; return el; }
    function textEl(kind, l, t, wd, ht, text) {
      var el = add({ kind: kind, l: l || 0, t: t || 0, w: wd || 100, h: ht || 20, text: text || '', size: null, font: '' });
      return boxApi(el, { getText: function () { return textObj(el); } });
    }
    s.api = chain({
      insertTextBox: function (text, l, t, wd, ht) { return textEl('text', l, t, wd, ht, String(text)); },
      insertShape: function (type, l, t, wd, ht) { return textEl('shape', l, t, wd, ht, ''); },
      insertTable: function (rows, cols, l, t, wd, ht) {
        var table = add({ kind: 'table', l: l || 0, t: t || 0, w: wd || 500, h: ht || rows * 20, cells: [] });
        for (var r = 0; r < rows; r++) {
          table.cells.push([]);
          for (var c = 0; c < cols; c++) table.cells[r].push({ kind: 'cell', text: '', size: null, font: '' });
        }
        return boxApi(table, {
          getCell: function (r, c) { var el = table.cells[r][c]; return chain({ getText: function () { return textObj(el); } }); },
          getNumRows: function () { return rows; }, getNumColumns: function () { return cols; }
        });
      },
      insertImage: function (src, l, t, wd, ht) {
        if (!src || !src.getBytes) throw new Error('insertImage: not a blob');
        var bytes = src.getBytes(), d = dims(bytes);
        var el = add({ kind: 'image', bytes: bytes, iw: d[0], ih: d[1], l: l || 0, t: t || 0, w: wd === undefined ? d[0] * 0.75 : wd, h: ht === undefined ? d[1] * 0.75 : ht });
        return boxApi(el, { getInherentWidth: function () { return el.iw * 0.75; }, getInherentHeight: function () { return el.ih * 0.75; },
          scaleWidth: function (k) { el.w *= k; return this; }, scaleHeight: function (k) { el.h *= k; return this; } });
      },
      getPageElements: function () { return []; },
      getShapes: function () { return []; },
      getImages: function () { return []; },
      remove: function () { doc.slides.splice(doc.slides.indexOf(s), 1); }
    });
    return s;
  }
  doc.slides.push(newSlide());
  doc.api = chain({
    getSlides: function () { return doc.slides.map(function (s) { return s.api; }); },
    appendSlide: function () { var s = newSlide(); doc.slides.push(s); doc.saved = false; return s.api; },
    insertSlide: function (at) { var s = newSlide(); doc.slides.splice(at, 0, s); doc.saved = false; return s.api; },
    getPageWidth: function () { return W; }, getPageHeight: function () { return H; },
    saveAndClose: function () { doc.saved = true; }
  });
  return doc;
}

function snapshot(doc) {                    /* plain data copy of what the export would contain */
  return doc.slides.map(function (s) {
    return s.els.map(function (e) {
      var o = {};
      Object.keys(e).forEach(function (k) { o[k] = k === 'cells' ? e.cells.map(function (r) { return r.map(function (c) { return { text: c.text, size: c.size, font: c.font }; }); }) : e[k]; });
      return o;
    });
  });
}
function textsOf(page) {
  var out = [];
  page.forEach(function (e) {
    if (e.cells) e.cells.forEach(function (r) { r.forEach(function (c) { if (c.text) out.push(c); }); });
    else if (e.text) out.push(e);
  });
  return out;
}
function pageText(page) { return textsOf(page).map(function (e) { return e.text; }).join('\n'); }
function imagesOf(page) { return page.filter(function (e) { return e.kind === 'image'; }); }
function isGif(e) { return Buffer.from(e.bytes.slice(0, 3).map(function (x) { return x & 255; })).toString() === 'GIF'; }
function bytesB64(bytes) { return Buffer.from(bytes.map(function (x) { return x & 255; })).toString('base64'); }

/* ---------- Day 5 world ---------- */

function world5(opt) {
  var w = world4(opt), g = w.g;
  w.mail = []; w.line = []; w.tg = [];
  w.net = { lineCode: 200, mailFail: false, quota: 100, attachFail: false };
  w.docs = {}; w.pdfs = {}; w.exports = []; w.unsaved = 0; w.created = {};

  g.UrlFetchApp = { fetch: function (url, o) {
    o = o || {};
    if (w.locks.held) w.driveLocked.push('UrlFetch');
    if (/api\.line\.me/.test(url)) {
      var p = JSON.parse(o.payload);
      var m = { to: p.to, text: p.messages[0].text, headers: o.headers || {}, mute: o.muteHttpExceptions };
      if (w.onSend) w.onSend('line', m);
      var code = typeof w.net.lineCode === 'function' ? w.net.lineCode(m) : w.net.lineCode;
      if (code === 'throw') throw new Error('Address unavailable: ' + url);
      w.line.push(m);
      w.sent.push({ channel: 'line', to: p.to, text: m.text, subject: '', lock: w.locks.held });
      return { getResponseCode: function () { return code; }, getContentText: function () { return '{}'; } };
    }
    if (/api\.telegram\.org/.test(url)) w.tg.push(String((o.payload || {}).text));
    var ex = url.match(/presentation\/d\/([^\/]+)\/export/);
    if (ex) { var b = exportPdf(ex[1]); return { getResponseCode: function () { return 200; }, getBlob: function () { return b; } }; }
    return { getResponseCode: function () { return 200; }, getContentText: function () { return '{}'; } };
  } };
  g.MailApp = {
    getRemainingDailyQuota: function () { return w.net.quota; },
    sendEmail: function (a, b, c, d) {
      var m = typeof a === 'object' ? a : { to: a, subject: b, body: c };
      var o = typeof a === 'object' ? a : (d || {});
      if (w.locks.held) w.driveLocked.push('MailApp');
      if (w.onSend) w.onSend('email', m);
      if (w.net.mailFail) throw new Error('Mail error: ' + m.to);
      if (w.net.attachFail && o.attachments && o.attachments.length) throw new Error('Attachment too large');
      var rec = { to: m.to, subject: m.subject, body: m.body, attachments: (o.attachments || []).map(function (x) { return { name: x.getName(), bytes: x.getBytes() }; }) };
      w.mail.push(rec);
      w.sent.push({ channel: 'email', to: m.to, text: m.body, subject: m.subject, lock: w.locks.held });
      w.net.quota--;
    }
  };

  function exportPdf(id) {
    var doc = w.docs[id];
    if (!doc) throw new Error('no presentation ' + id);
    if (!doc.saved) w.unsaved++;
    var snap = snapshot(doc);
    w.exports.push(snap);
    var bytes = Array.from(Buffer.from('%PDF-fake-' + w.exports.length));
    var blob = g.Utilities.newBlob(bytes, 'application/pdf', 'export.pdf');
    w.pdfs[bytesB64(bytes)] = snap;
    return blob;
  }
  g.SlidesApp = {
    openById: function (id) {
      if (!w.docs[id]) throw new Error('No item with the given ID');
      if (w.onOpen) w.onOpen(id);
      return w.docs[id].api;
    },
    ShapeType: chain({ TEXT_BOX: 'TEXT_BOX', RECTANGLE: 'RECTANGLE' }),
    PredefinedLayout: chain({ BLANK: 'BLANK' }),
    LineCategory: chain({ STRAIGHT: 'STRAIGHT' }),
    ParagraphAlignment: chain({ CENTER: 'CENTER', START: 'START', END: 'END' }),
    ContentAlignment: chain({ TOP: 'TOP', MIDDLE: 'MIDDLE', BOTTOM: 'BOTTOM' }),
    AutofitType: chain({ NONE: 'NONE' })
  };

  function decorate(f) {
    w.created[f.id] = w.clock.now;
    f.api.getDateCreated = function () { return new g.Date(w.created[f.id]); };
    f.api.getLastUpdated = f.api.getDateCreated;
    f.api.getUrl = function () { return 'https://drive.test/' + f.id; };
    f.api.makeCopy = function (a, b) {
      var name = typeof a === 'string' ? a : f.name, dest = typeof a === 'string' ? b : a;
      if (w.locks.held) w.driveLocked.push('makeCopy ' + name);
      var copy = (dest || w.nodes[f.parent].api).createFile(g.Utilities.newBlob(f.bytes, f.type, name));
      w.docs[copy.getId()] = slidesDoc();
      return copy;
    };
    f.api.getAs = function (type) {
      if (type !== 'application/pdf' || !w.docs[f.id]) throw new Error('Converting from ' + f.type + ' to ' + type + ' is not supported.');
      return exportPdf(f.id);
    };
  }
  var before = w.hooks.afterFile;
  w.hooks.afterFile = function (f) { decorate(f); before(f); };

  w.template = w.nodes.SYS.api.createFile(g.Utilities.newBlob([1, 2, 3], SLIDES_MIME, 'PhotoRpt-A4'));
  w.docs[w.template.getId()] = slidesDoc();
  w.setup = function () {
    w.who.active = w.who.effective;
    try { w.rpc('runSetup'); } finally { w.who.active = ''; }
  };
  w.setup();

  /* ---- helpers ---- */
  w.nlog = function (rep) {
    return w.rows('NOTIFY_LOG').filter(function (n) { return !rep || String(n.report_id) === rep.report_id; });
  };
  w.mark = function () { return (w.tabs.NOTIFY_LOG || [[]]).length - 1; };
  w.since = function (n) { return w.nlog().slice(n); };
  w.jobs = function (rep) { return w.rows('JOBS').filter(function (j) { return String(j.report_id) === rep.report_id; }); };
  w.flush = function (rep, u) { w.tick(); return w.rpc('notifyFlush', (u || w.admin).token, { report_id: rep.report_id }); };
  w.sweep = function () {
    var t = w.triggers.filter(function (x) { return x.getHandlerFunction() === 'sweep'; })[0];
    w.tick();
    return w.rpc('sweep', { triggerUid: t ? t.getUniqueId() : 'none' });
  };
  w.sweepLater = function (min) { w.tick((min === undefined ? 6 : min) * 60000); return w.sweep(); };
  w.pdf = function (fn, rep, u) { w.tick(); return w.rpc(fn, (u || w.vA).token, { report_id: rep.report_id }); };
  w.pdfFiles = function () { return w.liveFiles().filter(function (f) { return /\.pdf$/i.test(f.name); }); };
  w.tmpFiles = function () { return w.liveFiles().filter(function (f) { return /^tmp_pdf_/.test(f.name); }); };
  w.pdfPages = function (rep) {
    var f = w.files[String(w.rowR(rep).pdf_file_id)];
    return f ? w.pdfs[bytesB64(f.bytes)] : null;
  };
  var byId = [w.admin, w.vA, w.vA2, w.vB, w.ct, w.ct2, w.ow, w.ow2, w.vw];
  w.names = function (rows) {            /* "Name:event" per user, once each, sorted */
    var out = {};
    rows.forEach(function (n) {
      if (n.channel === 'telegram') return;
      var u = byId.filter(function (x) { return x.id === String(n.recipient); })[0];
      out[(u ? u.row.full_name.split(' ')[0] : String(n.recipient)) + ':' + n.event] = true;
    });
    return Object.keys(out).sort().join(' ');
  };
  return w;
}

function who_(list) { return list.slice().sort().join(' '); }
function photoUp(w, rep, wd, ht, caption, meta) {
  var id = uuid(), m = { caption: caption };
  Object.keys(meta || {}).forEach(function (k) { m[k] = meta[k]; });
  return must(up(w, rep, { photo_id: id, b64: jpegWH(wd, ht, id), thumb_b64: jpegWH(40, 30, 't' + id) }, m));
}
function fresh(w, opt) {                 /* ready() with real-sized photos */
  opt = opt || {};
  var rep = w.report(w.vA, opt.header);
  var list = opt.photos || [[1280, 960, 'Joint 12']];
  list.forEach(function (p) { photoUp(w, rep, p[0], p[1], p[2], p[3]); });
  must(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: 'RFI-77' }));
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: rep.report_id, sinopec: [w.ct.id, w.ct2.id], ptt: [w.ow.id] }));
  return rep;
}
function submit5(w, rep, over) { var o = { png_b64: pngWH(600, 200, uuid()) }; Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; }); return submit(w, rep, w.vA, o); }
function sign5(w, rep, u, decision, over) { var o = { png_b64: pngWH(600, 200, uuid()) }; Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; }); return sign(w, rep, u, decision, o); }
function done(w, opt) {                   /* a COMPLETED report with its PDF job still PENDING */
  var rep = fresh(w, opt);
  must(submit5(w, rep)); must(sign5(w, rep, w.ct)); must(sign5(w, rep, w.ow));
  return rep;
}
function reasonCall(w, fn, rep) { w.tick(); return w.rpc(fn, w.admin.token, { report_id: rep.report_id, reason: REASON }); }
function watch(w, u, type, value) { return w.rpc('watcherSave', w.admin.token, { user_id: u.id, scope_type: type, scope_value: value || '' }); }

/* ================================================================= */

section('setup, schema, public names', function () {
  var w = world5(), g = w.g;
  var txt = { NOTIFY_LOG: ['recipient', 'payload', 'last_error', 'created_at', 'sent_at'], JOBS: ['last_error', 'created_at', 'updated_at'], WATCHERS: ['created_at'] };
  Object.keys(txt).forEach(function (t) {
    var miss = txt[t].filter(function (c) { return (g.TEXT_COLS[t] || []).indexOf(c) === -1; });
    check('TEXT_COLS ' + t + ' has the Day 5 columns', !miss.length, miss.join(','));
  });
  check('no new columns or tabs', Object.keys(g.HEADERS).length === 18 && g.HEADERS.NOTIFY_LOG.length === 11 && g.HEADERS.JOBS.length === 8 && g.HEADERS.WATCHERS.length === 7);
  ['pdf_project', 'pdf_contract_no', 'pdf_logo_left', 'pdf_logo_right'].forEach(function (k) {
    var row = w.row('CONFIG', 'key', k);
    check('CONFIG ' + k + ' seeded blank', row && String(row.value) === '', J(row));
  });
  check('A4_TEMPLATE_ID found in _system and stored', w.props.A4_TEMPLATE_ID === w.template.getId(), w.props.A4_TEMPLATE_ID);
  var mine = w.triggers.filter(function (t) { return t.getHandlerFunction() === 'sweep'; });
  check('one sweep trigger, every 5 minutes, and no other trigger', mine.length === 1 && mine[0].every === 5 && w.triggers.length === 1, J(w.triggers.map(function (t) { return [t.getHandlerFunction(), t.every]; })));
  w.setup();
  check('runSetup again: still one trigger', w.triggers.length === 1);
  w.props.A4_TEMPLATE_ID = 'KEEP-ME';
  w.setup();
  check('a set A4_TEMPLATE_ID is never changed', w.props.A4_TEMPLATE_ID === 'KEEP-ME', w.props.A4_TEMPLATE_ID);
  delete w.props.A4_TEMPLATE_ID;
  w.nodes.SYS.api.createFile(g.Utilities.newBlob([1], SLIDES_MIME, 'PhotoRpt-A4'));
  w.logs.length = 0;
  w.setup();
  check('two templates: none stored, WARN, setup goes on', !w.props.A4_TEMPLATE_ID && /WARN.*A4|A4.*WARN/i.test(w.logs.join('\n')) && /runSetup/.test(w.logs.join('\n')), w.logs.join(' | ').slice(-300));
  Object.keys(w.files).forEach(function (k) { if (w.files[k].name === 'PhotoRpt-A4') w.files[k].trashed = true; });
  w.logs.length = 0;
  w.setup();
  check('no template: WARN, setup goes on', !w.props.A4_TEMPLATE_ID && /A4/.test(w.logs.join('\n')), w.logs.join(' | ').slice(-300));

  var fns = ['notifyFlush', 'watcherList', 'watcherSave', 'watcherDelete', 'pdfBuild', 'pdfStatus', 'pdfGet', 'pdfEmail'];
  var miss = fns.concat(['sweep']).filter(function (f) { return typeof g[f] !== 'function'; });
  check('all Day 5 server functions exist', !miss.length, miss.join(','));
  fns.forEach(function (f) { var r = w.rpc(f, 'not.a.token', {}); check(f + ' without a session -> NoSession', isErr(r, 'NoSession'), J(r)); });
  ['Notices', 'Notify', 'Watchers', 'Pdf'].forEach(function (n) {
    var file = path.join(SRC, n + '.gs');
    if (!fs.existsSync(file)) { check(n + '.gs exists', false); return; }
    var src = fs.readFileSync(file, 'utf8'), re = /^function (\w+)\s*\(([^)]*)\)\s*\{\s*\n?\s*([^\n]*)/gm, m, bad = [];
    while ((m = re.exec(src))) if (!/_$/.test(m[1]) && m[1] !== 'sweep' && !/^return api_\(|^guard_\(/.test(m[3])) bad.push(m[1]);
    check(n + '.gs: public functions start with the guard', !bad.length, bad.join(','));
    check(n + '.gs: no direct LockService use; REV header', !/LockService/.test(src) && /REV\s*:\s*\d/.test(src.slice(0, 600)));
  });
  var qr = path.join(SRC, 'QrLib.gs');
  if (!fs.existsSync(qr)) check('QrLib.gs exists', false);
  else {
    var box = {}; vm.createContext(box);
    var own = Object.getOwnPropertyNames(box);
    vm.runInContext(fs.readFileSync(qr, 'utf8'), box);
    var added = Object.getOwnPropertyNames(box).filter(function (k) { return own.indexOf(k) === -1; });
    check('QrLib.gs adds exactly one global, ending in _', added.length === 1 && /_$/.test(added[0]), added.join(','));
    var text = fs.readFileSync(qr, 'utf8');
    check('QrLib.gs keeps the MIT licence note and has a REV header', /MIT/.test(text) && /Kazuhiko Arase/i.test(text) && /REV\s*:\s*\d/.test(text.slice(0, 900)));
  }
});

section('sweep: who may run it', function () {
  var w = world5(), rep = fresh(w);
  must(submit5(w, rep));
  function pending() { return w.nlog(rep).filter(function (n) { return n.status === 'PENDING'; }).length; }
  var n = pending();
  check('setup: notices are waiting', n > 0, J(w.nlog(rep)));
  var t = w.triggers[0].getUniqueId();
  [undefined, {}, { triggerUid: '' }, { triggerUid: 'TRG-999' }, 'x', { triggerUid: undefined }].forEach(function (e) {
    w.tick(10 * 60000);
    var r = w.rpc('sweep', e);
    check('sweep(' + J(e) + ') from the web does nothing', pending() === n && !w.line.length && !w.mail.length && !(r && r.data), J([pending(), r]));
  });
  w.rpc('sweep', { triggerUid: t });
  check('sweep with the trigger id sends', pending() === 0 && w.line.length > 0, J([pending(), w.line.length]));
  must(sign5(w, rep, w.ct));
  w.who.active = w.who.effective; w.tick(); w.rpc('sweep'); w.who.active = '';
  check('sweep from the editor sends', pending() === 0, pending());
});

section('queue: rows saved with the status change', function () {
  var w = world5(), rep = fresh(w, { header: { title: 'Weld = inspection' } });
  w.set4('USERS', 'user_id', w.ct2.id, 'line_friend', 'FALSE');
  w.set4('USERS', 'user_id', w.ct.id, 'email', '');
  var m = w.mark(), writes = w.writes.length, sent = w.sent.length;
  must(submit5(w, rep));
  var rows = w.since(m), nw = w.writes.slice(writes).filter(function (x) { return x.tab === 'NOTIFY_LOG'; });
  check('nothing is sent inside reportSubmit', w.sent.length === sent, J(w.sent.slice(sent)));
  check('all rows in one write, under the lock', nw.length === 1 && nw[0].lock > 0, J(nw));
  check('notify_id UUID, report_id set, attempts 0, sent_at blank', rows.length === 3 && rows.every(function (r) { return UUID_RE.test(r.notify_id) && r.report_id === rep.report_id && Number(r.attempts) === 0 && !String(r.sent_at) && String(r.created_at); }), J(rows));
  var by = rows.map(function (r) { return (r.recipient === w.ct.id ? 'ct' : r.recipient === w.ct2.id ? 'ct2' : '?') + ':' + r.channel + ':' + r.status; }).sort();
  check('per user: line PENDING or SKIPPED_NOT_FRIEND; email only with an address', J(by) === J(['ct2:email:PENDING', 'ct2:line:SKIPPED_NOT_FRIEND', 'ct:line:PENDING']), J(by));
  var p = String((rows[0] || {}).payload), row = w.rowR(rep);
  check('payload: report no in the first line, vendor, station, RFI, title', p.split('\n')[0].indexOf(row.report_no) !== -1 && ['Vendor Alpha', 'KP12+345', 'RFI-77', 'Weld = inspection'].every(function (s) { return p.indexOf(s) !== -1; }), p);
  check('payload has no link, no QR token, no EXEC_URL', rows.every(function (r) { return !/https?:|SECRETDEPLOY/.test(r.payload) && String(r.payload).indexOf(String(row.qr_token)) === -1; }), p);
  check('payload <= 3000', rows.every(function (r) { return String(r.payload).length <= 3000; }));

  var wl = breakable(world5()), repl = fresh(wl);
  wl.logs.length = 0;
  failing(wl, 'NOTIFY_LOG', 'all', function () { return submit5(wl, repl); });
  check('REV 03/8: a lost notice is logged to console and EVENT_LOG notice_lost', wl.logs.length > 0 && wl.rows('EVENT_LOG').some(function (e) { return e.action === 'notice_lost'; }), J(wl.logs.slice(0, 3)));

  var w2 = breakable(world5()), rep2 = fresh(w2);
  var r = failing(w2, 'NOTIFY_LOG', 'all', function () { return submit5(w2, rep2); });
  check('a failing NOTIFY_LOG write never fails the submit', r.ok && w2.status(rep2) === 'PENDING_SINOPEC' && w2.locks.held === 0, J(r.ok || r));
  must(sign5(w2, rep2, w2.ct));
  var r2 = failing(w2, 'JOBS', 'all', function () { return sign5(w2, rep2, w2.ow); });
  check('a failing JOBS write never fails the final signature', r2.ok && w2.status(rep2) === 'COMPLETED' && !w2.jobs(rep2).length, J(r2.ok || r2));
  check('REV 03/4: COMPLETED with no file and no job -> pdf PENDING, never NONE', w2.get(rep2).pdf && w2.get(rep2).pdf.status === 'PENDING' && w2.pdf('pdfStatus', rep2).data.status === 'PENDING', J(w2.get(rep2).pdf));
  w2.sweepLater(1);
  check('... the sweep then makes the missing job', w2.jobs(rep2).length === 1, J(w2.jobs(rep2)));
  var n = w2.jobs(rep2).length;
  w2.sweepLater(1);
  check('... once', w2.jobs(rep2).length === n);
  var w3 = breakable(world5()), rep3 = fresh(w3);
  must(submit5(w3, rep3)); must(sign5(w3, rep3, w3.ct));
  failing(w3, 'JOBS', 'all', function () { return sign5(w3, rep3, w3.ow); });
  var b = w3.pdf('pdfBuild', rep3);
  check('REV 03/4: pdfBuild makes a missing job and builds', b.ok && b.data.status === 'READY' && w3.jobs(rep3).length === 1, J([b, w3.jobs(rep3).length]));
});

section('who gets what', function () {
  var w = world5(), rep = fresh(w), m = w.mark();
  function got() { var s = w.names(w.since(m)); m = w.mark(); return s; }
  must(submit5(w, rep));
  check('submit -> await_sign to the picked Sinopec signers only', got() === who_(['Anan:await_sign', 'Somsak:await_sign']), w.names(w.since(0)));
  must(sign5(w, rep, w.ct, 'ACCEPT_COMMENT', { comment: 'bolt torque' }));
  var rows = w.since(m);
  check('Sinopec accept -> await_sign PTT; step_done vendor submitter + the other Sinopec signer', got() === who_(['Pim:await_sign', 'Vera:step_done', 'Anan:step_done']), w.names(rows));
  must(sign5(w, rep, w.ow));
  check('PTT accept queues no notice yet (waits for the PDF); one PDF job PENDING, attempts 0', got() === '' && w.jobs(rep).length === 1 && w.jobs(rep)[0].type === 'PDF' && w.jobs(rep)[0].status === 'PENDING' && Number(w.jobs(rep)[0].attempts) === 0, J([w.since(m), w.jobs(rep)]));
  must(w.pdf('pdfBuild', rep, w.ow));
  var comp = w.nlog(rep).filter(function (r) { return r.event === 'completed'; });
  check('PDF ready -> completed to submitter, all picked signers, every signer (acting one too)', w.names(comp) === who_(['Vera:completed', 'Anan:completed', 'Somsak:completed', 'Pim:completed']), w.names(comp));

  var r1 = fresh(w); must(submit5(w, r1)); m = w.mark();
  must(sign5(w, r1, w.ct, 'REJECT', { comment: 'Photo 1 is blurred' }));
  rows = w.since(m);
  check('Sinopec reject -> vendor submitter only, with the comment', got() === 'Vera:rejected' && rows.every(function (r) { return String(r.payload).indexOf('Photo 1 is blurred') !== -1; }), w.names(rows));

  var r2 = fresh(w); must(submit5(w, r2)); must(sign5(w, r2, w.ct2)); m = w.mark();
  must(sign5(w, r2, w.ow, 'REJECT', { comment: 'No weld ID' }));
  check('PTT reject -> vendor submitter + the Sinopec signer who signed', got() === who_(['Anan:rejected', 'Vera:rejected']), w.names(w.since(0).slice(-6)));

  var r3 = fresh(w);
  w.tick(); must(w.rpc('reportSubmit', w.vA2.token, sd(w, r3, w.vA2))); m = w.mark();
  must(reasonCall(w, 'reportReopen', r3));
  rows = w.since(m);
  check('reopen -> the vendor SUBMITTER (not the creator), with the reason', got() === 'Alan:reopened' && rows.every(function (r) { return String(r.payload).indexOf(REASON) !== -1; }), w.names(rows));

  var r4 = fresh(w); must(submit5(w, r4)); m = w.mark();
  must(reasonCall(w, 'reportVoid', r4));
  rows = w.since(m);
  check('void -> vendor submitter, with the reason', got() === 'Vera:voided' && rows.every(function (r) { return String(r.payload).indexOf(REASON) !== -1; }), w.names(rows));

  var r5 = fresh(w); must(submit5(w, r5)); must(sign5(w, r5, w.ct, 'REJECT', { comment: 'x' })); m = w.mark();
  must(reasonCall(w, 'reportVoid', r5));
  check('REV 03/3: void of a rejected draft revision still tells the vendor submitter', got() === 'Vera:voided', w.names(w.since(0).slice(-3)));
  var nd = fresh(w); m = w.mark();
  must(reasonCall(w, 'reportVoid', nd));
  check('REV 03/3: void of a never-submitted draft -> the creator', got() === 'Vera:voided', w.names(w.since(0).slice(-3)));
  var rv = fresh(w); must(submit5(w, rv)); m = w.mark();
  must(sign5(w, rv, w.ct, 'REJECT', { comment: 'x' }));
  check('REV 03/3: rejected text carries the OLD rev', w.since(m).every(function (r) { return /Rev 0\b/.test(String(r.payload).split('\n')[0]); }), w.since(m)[0] && w.since(m)[0].payload);
  must(submit5(w, rv)); m = w.mark();
  must(reasonCall(w, 'reportReopen', rv));
  check('REV 03/3: reopened text carries the rev before Revise', w.since(m).every(function (r) { return /Rev 1\b/.test(String(r.payload).split('\n')[0]); }), w.since(m)[0] && w.since(m)[0].payload);
  must(submit5(w, rv)); m = w.mark();
  check('first line has the report no and Rev n', w.since(0).slice(-4).every(function (r) { var l = String(r.payload).split('\n')[0]; return l.indexOf(w.rowR(rv).report_no) !== -1 && /Rev 2\b/.test(l); }), w.since(0).slice(-1)[0].payload);

  /* REV 03/10: a cancelled COMPLETED report goes to the whole completed list */
  ['reportReopen', 'reportVoid'].forEach(function (fn) {
    var rc = done(w); must(w.pdf('pdfBuild', rc)); var from = w.mark();
    must(reasonCall(w, fn, rc));
    var ev = fn === 'reportVoid' ? 'voided' : 'reopened';
    var list = w.since(from);
    check(fn + ' of a COMPLETED report -> submitter + all picked signers + signers', w.names(list) === who_(['Vera:' + ev, 'Somsak:' + ev, 'Anan:' + ev, 'Pim:' + ev]), w.names(list));
    check('... the text says the PDF is no longer valid', list.length && list.every(function (r) { return /PDF/.test(r.payload) && /no longer valid|not valid|cancel/i.test(r.payload) && String(r.payload).indexOf(REASON) !== -1; }), list[0] && list[0].payload);
  });
  m = w.mark();

  /* REV 03/8: nobody left to sign */
  w.props.TELEGRAM_BOT_TOKEN = 't'; w.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  var st = fresh(w); must(submit5(w, st));
  w.set4('USERS', 'user_id', w.ow.id, 'status', 'DISABLED');
  w.tg.length = 0; m = w.mark();
  must(sign5(w, st, w.ct));
  var al = w.since(m).filter(function (r) { return r.event === 'admin_alert' && r.channel !== 'telegram'; });
  check('REV 03/8: PTT step with no active signer -> admin_alert to ADMINs + Telegram', al.length > 0 && al.every(function (r) { return r.recipient === w.admin.id; }) && w.tg.length === 1, J([w.names(w.since(m)), w.tg]));
  w.set4('USERS', 'user_id', w.ow.id, 'status', 'ACTIVE');
  m = w.mark();

  var r7 = fresh(w);
  w.set4('USERS', 'user_id', w.ct2.id, 'status', 'DISABLED'); m = w.mark();
  must(submit5(w, r7));
  check('a picked signer who is no longer active gets nothing', got() === 'Somsak:await_sign');
  w.set4('USERS', 'user_id', w.ct2.id, 'status', 'ACTIVE');

  /* signer added after submit */
  var ct3 = w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Newsig Three' });
  var r8 = fresh(w); must(submit5(w, r8)); m = w.mark();
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: r8.report_id, sinopec: [w.ct.id, w.ct2.id, ct3.id], ptt: [w.ow.id] }));
  rows = w.since(m); m = w.mark();
  check('added to the current step -> await_sign to the new signer only', rows.length > 0 && rows.every(function (r) { return r.recipient === ct3.id && r.event === 'await_sign'; }), w.names(rows));
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: r8.report_id, sinopec: [w.ct.id, w.ct2.id, ct3.id], ptt: [w.ow.id, w.ow2.id] }));
  check('added to a later step -> nothing yet', got() === '', w.names(w.since(0).slice(-4)));
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: r8.report_id, sinopec: [w.ct.id], ptt: [w.ow.id, w.ow2.id] }));
  check('removing signers sends nothing', got() === '');
  var r9 = fresh(w); m = w.mark();
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: r9.report_id, sinopec: [w.ct.id, ct3.id], ptt: [w.ow.id] }));
  check('signers changed while DRAFT -> nothing', got() === '');
});

section('watchers: RPC', function () {
  var w = world5();
  function list() { return w.rpc('watcherList', w.admin.token, {}); }
  check('empty list', J(list().data) === '[]', J(list()));
  [w.vA, w.ct, w.ow, w.vw].forEach(function (u) {
    var bad = ['watcherList', 'watcherSave', 'watcherDelete'].filter(function (f) { return !isErr(w.rpc(f, u.token, { user_id: w.vw.id, scope_type: 'ALL', scope_value: '', watch_id: 'x' }), 'Forbidden'); });
    check(u.row.role + ' -> Forbidden on all three', !bad.length, bad.join(','));
  });
  var a = watch(w, w.vw, 'ALL', 'ignored');
  check('save ALL: value blank, row returned', a.ok && a.data.scope_type === 'ALL' && !a.data.scope_value && a.data.user_id === w.vw.id, J(a));
  check('row fields = the contract', a.ok && J(Object.keys(a.data).sort()) === J(['active', 'company_name', 'full_name', 'scope_label', 'scope_type', 'scope_value', 'user_id', 'watch_id']) && a.data.active === true && a.data.full_name === 'Vic Viewer' && a.data.company_name === 'Owner Co' && !!a.data.scope_label, J(a.data));
  var again = watch(w, w.vw, 'ALL');
  check('same live row -> that row, nothing written', again.ok && again.data.watch_id === a.data.watch_id && w.rows('WATCHERS').length === 1, J(again));
  ['VENDOR', 'SINOPEC', 'PTT'].forEach(function (s) { var r = watch(w, w.ct, 'STEP', s); check('STEP ' + s + ' ok', r.ok && r.data.scope_value === s, J(r)); });
  [['STEP', 'QA'], ['STEP', ''], ['COMPANY', 'C_CT'], ['COMPANY', 'nope'], ['COMPANY', ''], ['', ''], ['SOMETHING', '']].forEach(function (c) {
    var r = watch(w, w.ct2, c[0], c[1]);
    check('save ' + J(c) + ' -> Invalid', isErr(r, 'Invalid'), J(r));
  });
  var off = w.addUser('CONTRACTOR', 'DISABLED', { company_id: 'C_CT' });
  check('user not ACTIVE -> Invalid user_id', isErr(watch(w, off, 'ALL'), 'Invalid', 'user_id'));
  check('unknown user -> Invalid user_id', isErr(watch(w, { id: uuid() }, 'ALL'), 'Invalid', 'user_id'));
  ['ALL', 'STEP'].forEach(function (t) { var r = watch(w, w.vB, t, t === 'STEP' ? 'PTT' : ''); check('a VENDOR user, ' + t + ' -> Invalid scope_type', isErr(r, 'Invalid', 'scope_type'), J(r)); });
  check('a VENDOR user, another company -> Invalid scope_type', isErr(watch(w, w.vB, 'COMPANY', 'C_VA'), 'Invalid', 'scope_type'));
  check('a VENDOR user, own company ok', watch(w, w.vB, 'COMPANY', 'C_VB').ok);
  var names = list().data.map(function (x) { return x.full_name; });
  check('list sorted by name, no private fields', J(names) === J(names.slice().sort()) && !/@secret|08999|Uline/.test(J(list().data)), J(names));
  w.set4('USERS', 'user_id', w.vw.id, 'status', 'DISABLED');
  check('a disabled watcher shows active false', list().data.filter(function (x) { return x.user_id === w.vw.id; })[0].active === false);
  var d = w.rpc('watcherDelete', w.admin.token, { watch_id: a.data.watch_id });
  check('delete: tombstone, gone from the list', d.ok && String(w.row('WATCHERS', 'watch_id', a.data.watch_id).deleted).toUpperCase() === 'TRUE' && !list().data.some(function (x) { return x.watch_id === a.data.watch_id; }), J(d));
  check('delete again / unknown -> NotFound', isErr(w.rpc('watcherDelete', w.admin.token, { watch_id: a.data.watch_id }), 'NotFound') && isErr(w.rpc('watcherDelete', w.admin.token, { watch_id: 'x' }), 'NotFound'));
  var acts = w.rows('EVENT_LOG').map(function (e) { return e.action; });
  check('EVENT_LOG watcher_save and watcher_delete', acts.indexOf('watcher_save') !== -1 && acts.indexOf('watcher_delete') !== -1);
});

section('watchers: copies', function () {
  var w = world5();
  var all = w.vw, comp = w.vB, step = w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Stepper One' });
  var stepP = w.addUser('OWNER', 'ACTIVE', { company_id: 'C_OW', full_name: 'Stepper Ptt' });
  var stepV = w.addUser('VIEWER', 'ACTIVE', { company_id: 'C_OW', full_name: 'Stepper Ven' });
  must(watch(w, all, 'ALL'));
  must(watch(w, w.vA2, 'COMPANY', 'C_VA'));
  must(watch(w, comp, 'COMPANY', 'C_VB'));
  must(watch(w, step, 'STEP', 'SINOPEC'));
  must(watch(w, stepP, 'STEP', 'PTT'));
  must(watch(w, stepV, 'STEP', 'VENDOR'));
  must(watch(w, w.ct, 'ALL'));                /* also a direct signer */
  must(watch(w, w.admin, 'ALL'));             /* acts below */
  var M = {};
  M[all.id] = 'all'; M[w.vA2.id] = 'compA'; M[comp.id] = 'compB'; M[step.id] = 'sSin'; M[stepP.id] = 'sPtt'; M[stepV.id] = 'sVen'; M[w.ct.id] = 'ct'; M[w.admin.id] = 'admin';
  function fyi(rows) {
    var out = {};
    rows.forEach(function (r) { if (/^fyi/.test(r.event) && M[r.recipient]) out[M[r.recipient]] = true; });
    return Object.keys(out).sort().join(' ');
  }
  var rep = fresh(w), m = w.mark();
  must(submit5(w, rep));
  var rows = w.since(m); m = w.mark();
  check('submit: ALL, COMPANY own, STEP signed (VENDOR) and waiting (SINOPEC); not PTT, not the other company', fyi(rows) === 'admin all compA sSin sVen', fyi(rows));
  check('direct wins over FYI: the picked signer gets only await_sign', rows.filter(function (r) { return r.recipient === w.ct.id; }).every(function (r) { return r.event === 'await_sign'; }));
  var f = rows.filter(function (r) { return /^fyi/.test(r.event); });
  check('REV 03/5: watcher event fyi_await_sign', f.length && f.every(function (r) { return r.event === 'fyi_await_sign'; }), J(f.map(function (r) { return r.event; })));
  check('watcher copy: second line "FYI (watcher)"', f.length && f.every(function (r) { return String(r.payload).split('\n')[1] === 'FYI (watcher)'; }), f.length && f[0].payload);
  check('one row per user and channel', rows.length === new Set(rows.map(function (r) { return r.recipient + r.channel; })).size);
  must(sign5(w, rep, w.ct2));
  rows = w.since(m); m = w.mark();
  check('Sinopec accept: STEP SINOPEC (signed) and PTT (waiting); not STEP VENDOR', fyi(rows) === 'admin all compA sPtt sSin', fyi(rows));
  check('direct wins: ct gets step_done, not FYI', rows.filter(function (r) { return r.recipient === w.ct.id; }).every(function (r) { return r.event === 'step_done'; }), w.names(rows));
  must(sign5(w, rep, w.ow, 'REJECT', { comment: 'x' }));
  rows = w.since(m); m = w.mark();
  check('REV 03/5: watcher event fyi_rejected', rows.filter(function (r) { return /^fyi/.test(r.event); }).every(function (r) { return r.event === 'fyi_rejected'; }));
  check('rejected: every STEP watcher (ct is not a direct recipient here, so gets the FYI)', fyi(rows) === 'admin all compA ct sPtt sSin sVen', fyi(rows));
  must(submit5(w, rep)); must(sign5(w, rep, w.ct2)); must(sign5(w, rep, w.ow)); m = w.mark();
  must(w.pdf('pdfBuild', rep));
  rows = w.since(m); m = w.mark();
  check('REV 03/5: watcher event fyi_completed', rows.filter(function (r) { return /^fyi/.test(r.event); }).every(function (r) { return r.event === 'fyi_completed'; }));
  check('completed: every STEP watcher', fyi(rows) === 'admin all compA sPtt sSin sVen', w.names(rows));
  w.flush(rep);
  var viewerMail = w.mail.filter(function (x) { return x.to === all.row.email && /complet/i.test(x.subject); });
  check('a watcher\'s completed mail has the PDF attached', viewerMail.length === 1 && viewerMail[0].attachments.length === 1, J(viewerMail.map(function (x) { return [x.subject, x.attachments.length]; })));

  m = w.mark(); must(reasonCall(w, 'reportVoid', rep));
  var cx = w.since(m).filter(function (r) { return /^fyi/.test(r.event); });
  check('REV 03/10: voiding a COMPLETED report -> fyi_cancelled to the watchers', fyi(w.since(m)) === 'admin all compA sPtt sSin sVen' || fyi(w.since(m)) === 'all compA sPtt sSin sVen', fyi(w.since(m)));
  check('... event fyi_cancelled, second line "FYI (watcher)"', cx.length && cx.every(function (r) { return r.event === 'fyi_cancelled' && String(r.payload).split('\n')[1] === 'FYI (watcher)'; }), J(cx.slice(0, 2)));

  var r2 = fresh(w); must(submit5(w, r2)); m = w.mark();
  var ct3 = w.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Late Signer' });
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: r2.report_id, sinopec: [w.ct.id, ct3.id], ptt: [w.ow.id] }));
  check('signer added: no watcher copy', fyi(w.since(m)) === '', fyi(w.since(m)));
  m = w.mark(); must(reasonCall(w, 'reportVoid', r2));
  check('voided: no watcher copy', fyi(w.since(m)) === '', fyi(w.since(m)));
  var r3 = fresh(w); must(submit5(w, r3)); m = w.mark();
  must(request(w, r3));
  check('edit_code: no watcher', w.since(m).every(function (r) { return !/^fyi/.test(r.event) && [all.id, step.id, stepV.id].indexOf(r.recipient) === -1; }), w.names(w.since(m)));

  w.set4('USERS', 'user_id', all.id, 'status', 'DISABLED');
  w.set4('USERS', 'user_id', w.vA2.id, 'company_id', 'C_VB');   /* may no longer see company A */
  var r4 = fresh(w); m = w.mark(); must(submit5(w, r4));
  check('a disabled watcher and one who may no longer see the report get nothing', fyi(w.since(m)) === 'admin sSin sVen', fyi(w.since(m)));
});

section('flush: sending', function () {
  var w = world5(), rep = fresh(w), other = fresh(w);
  must(submit5(w, rep)); must(submit5(w, other));
  w.driveLocked.length = 0;
  var r = w.flush(rep, w.vA);
  var mine = w.nlog(rep);
  check('notifyFlush -> {sent, left}; all of this report SENT', r.ok && r.data.sent === 4 && r.data.left === 0 && mine.every(function (n) { return n.status === 'SENT' && Number(n.attempts) === 1 && String(n.sent_at); }), J([r, mine.map(function (n) { return n.status; })]));
  check('only this report', w.nlog(other).every(function (n) { return n.status === 'PENDING'; }));
  check('nothing sent under the lock', !w.driveLocked.length, J(w.driveLocked.slice(0, 3)));
  var url = w.g.qrUrl_(w.rowR(rep));
  check('message = text + report link', w.line.length === 2 && w.line.every(function (m) { return m.text.indexOf(url) !== -1; }) && w.mail.every(function (m) { return m.body.indexOf(url) !== -1; }), J(w.line[0] && w.line[0].text));
  check('LINE retry key = notify_id', J(w.line.map(function (m) { return m.headers['X-Line-Retry-Key']; }).sort()) === J(mine.filter(function (n) { return n.channel === 'line'; }).map(function (n) { return n.notify_id; }).sort()), J(w.line.map(function (m) { return m.headers['X-Line-Retry-Key']; })));
  check('subject = "[PhotoRpt] " + first line', w.mail.every(function (m) { return m.subject === '[PhotoRpt] ' + m.body.split('\n')[0] && m.subject.length <= 161; }), J(w.mail[0] && w.mail[0].subject));
  var n = w.line.length + w.mail.length;
  var r2 = w.flush(rep, w.vA);
  check('flush again sends nothing', r2.ok && r2.data.sent === 0 && w.line.length + w.mail.length === n, J(r2));
  check('another vendor -> NotFound, nothing sent', isErr(w.flush(other, w.vB), 'NotFound') && w.nlog(other).every(function (x) { return x.status === 'PENDING'; }));
  check('a viewer who may see it may flush', w.flush(other, w.vw).ok);
  check('NOTIFY_LOG never holds a link or token', w.nlog().every(function (x) { return !/https?:|SECRETDEPLOY|LINETOKEN/.test(x.payload + x.last_error); }));

  var many = world5(), big = fresh(many), ids = [];
  for (var i = 0; i < 10; i++) { var u = many.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Bulk ' + i }); ids.push(u.id); }
  for (var j = 0; j < 14; j++) must(watch(many, many.addUser('VIEWER', 'ACTIVE', { company_id: 'C_OW', full_name: 'W ' + j }), 'ALL'));
  must(many.rpc('reportSignersSet', many.vA.token, { report_id: big.report_id, sinopec: ids, ptt: [many.ow.id] }));
  must(submit5(many, big));
  var claims = [];
  many.onSend = function () { claims.push(many.nlog(big).filter(function (x) { return x.status === 'SENDING'; }).length); };
  var rb = many.flush(big);
  many.onSend = null;
  check('48 rows: all sent in one call, never more than 20 claimed at once', rb.ok && rb.data.sent === 48 && rb.data.left === 0 && Math.max.apply(null, claims) <= 20, J([rb.data, Math.max.apply(null, claims)]));

  var race = world5(), rr = fresh(race);
  must(submit5(race, rr));
  var nested = false;
  race.onSend = function () { if (!nested) { nested = true; race.flush(rr); race.sweep(); } };
  race.flush(rr);
  race.onSend = null;
  check('a second flush and a sweep during the sending send nothing twice', race.line.length === 2 && race.mail.length === 2, J([race.line.length, race.mail.length]));
});

section('flush: failures and retry', function () {
  var w = world5(), rep = fresh(w);
  must(submit5(w, rep));
  w.net.lineCode = 500; w.net.mailFail = true;
  var r = w.flush(rep);
  var rows = w.nlog(rep);
  check('send errors: FAILED, attempts 1, left counted, call still ok', r.ok && r.data.sent === 0 && rows.every(function (n) { return n.status === 'FAILED' && Number(n.attempts) === 1; }), J([r, rows.map(function (n) { return n.status; })]));
  check('last_error = HTTP status or error name only', rows.every(function (n) { return /^(http 500|Error)$/.test(n.last_error); }), J(rows.map(function (n) { return n.last_error; })));
  var n = w.line.length;
  w.flush(rep);
  check('notifyFlush does not retry FAILED rows', w.line.length === n);
  w.sweep();
  check('the sweep retries each FAILED row once', w.line.length === n + 2 && w.nlog(rep).every(function (x) { return Number(x.attempts) === 2; }), J([w.line.length - n, w.nlog(rep).map(function (x) { return x.attempts; })]));
  w.sweep(); w.sweep(); w.sweep();
  check('at most 3 attempts', w.line.length === n + 4 && w.nlog(rep).every(function (x) { return Number(x.attempts) === 3 && x.status === 'FAILED'; }), J([w.line.length - n, w.nlog(rep).map(function (x) { return x.attempts; })]));

  var w2 = world5(), r2 = fresh(w2);
  must(submit5(w2, r2));
  w2.net.lineCode = 500; w2.net.mailFail = true; w2.flush(r2);
  w2.tick(49 * 3600000);
  w2.net.lineCode = 200; w2.net.mailFail = false;
  var before = w2.line.length;
  w2.sweep();
  check('FAILED older than 48 h is not retried', w2.line.length === before && w2.nlog(r2).every(function (x) { return x.status === 'FAILED'; }), J(w2.nlog(r2).map(function (x) { return x.status; })));

  var w3 = world5(), r3 = fresh(w3);
  must(submit5(w3, r3));
  w3.net.lineCode = 409; w3.flush(r3);
  check('LINE 409 counts as SENT', w3.nlog(r3).filter(function (x) { return x.channel === 'line'; }).every(function (x) { return x.status === 'SENT'; }), J(w3.nlog(r3).map(function (x) { return x.status; })));
  var w3b = world5(), r3b = fresh(w3b);
  must(submit5(w3b, r3b));
  w3b.net.lineCode = 'throw';
  var res = w3b.flush(r3b);
  check('a fetch that throws -> FAILED, name only, mails still sent', res.ok && w3b.nlog(r3b).every(function (x) { return x.channel === 'line' ? x.status === 'FAILED' && !/http:|https:|api\.line/.test(x.last_error) : x.status === 'SENT'; }), J(w3b.nlog(r3b).map(function (x) { return [x.channel, x.status, x.last_error]; })));

  var w4_ = world5(), r4 = fresh(w4_);
  must(submit5(w4_, r4));
  var rows4 = w4_.nlog(r4);
  function force(id, status, attempts, minAgo) {
    w4_.set4('NOTIFY_LOG', 'notify_id', id, 'status', status);
    w4_.set4('NOTIFY_LOG', 'notify_id', id, 'attempts', attempts);
    w4_.set4('NOTIFY_LOG', 'notify_id', id, 'sent_at', w4_.g.nowIso_(new w4_.g.Date(w4_.clock.now - minAgo * 60000)));
  }
  force(rows4[0].notify_id, 'SENDING', 1, 11);
  force(rows4[1].notify_id, 'SENDING', 1, 5);
  force(rows4[2].notify_id, 'SENDING', 3, 11);
  force(rows4[3].notify_id, 'SENT', 1, 11);
  w4_.sweep();
  var st = w4_.nlog(r4).map(function (x) { return x.status; });
  check('SENDING older than 10 min is claimed again; younger is left; at 3 attempts -> FAILED', J(st) === J(['SENT', 'SENDING', 'FAILED', 'SENT']) && w4_.line.length + w4_.mail.length === 1, J([st, w4_.line.length + w4_.mail.length]));
});

section('flush: stale, never-retried, account notices', function () {
  var w = world5(), rep = fresh(w);
  must(submit5(w, rep));                      /* await_sign ct, ct2 stay PENDING */
  must(sign5(w, rep, w.ct));
  w.flush(rep);
  var rows = w.nlog(rep);
  check('await_sign for a step already signed -> SKIPPED_STALE; PTT one goes', rows.filter(function (x) { return x.event === 'await_sign' && x.recipient !== w.ow.id; }).every(function (x) { return x.status === 'SKIPPED_STALE'; }) &&
    rows.filter(function (x) { return x.recipient === w.ow.id; }).every(function (x) { return x.status === 'SENT'; }), J(rows.map(function (x) { return x.event + ':' + x.status; })));

  var r2 = fresh(w); must(submit5(w, r2));
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: r2.report_id, sinopec: [w.ct.id], ptt: [w.ow.id] }));
  w.set4('USERS', 'user_id', w.ct.id, 'status', 'DISABLED');
  w.flush(r2);
  check('removed from the step, or no longer ACTIVE -> SKIPPED_STALE', w.nlog(r2).every(function (x) { return x.status === 'SKIPPED_STALE'; }), J(w.nlog(r2).map(function (x) { return x.status; })));
  w.set4('USERS', 'user_id', w.ct.id, 'status', 'ACTIVE');

  var r3 = fresh(w); must(submit5(w, r3)); must(sign5(w, r3, w.ct, 'REJECT', { comment: 'x' }));
  w.set4('USERS', 'user_id', w.vA.id, 'company_id', 'C_VB');
  w.flush(r3);
  check('may no longer see the report -> SKIPPED_STALE', w.nlog(r3).filter(function (x) { return x.event === 'rejected'; }).every(function (x) { return x.status === 'SKIPPED_STALE'; }), J(w.nlog(r3).map(function (x) { return x.event + ':' + x.status; })));
  w.set4('USERS', 'user_id', w.vA.id, 'company_id', 'C_VA');

  /* REV 03/2: completed notices that went stale */
  var w5 = world5(), r5 = done(w5);
  must(w5.pdf('pdfBuild', r5));
  w5.set4('NOTIFY_LOG', 'event', 'completed', 'status', 'PENDING');
  must(reasonCall(w5, 'reportVoid', r5));
  w5.mail.length = 0;
  w5.sweep();
  check('REV 03/2: "completed" is SKIPPED_STALE after the report was voided', w5.nlog(r5).filter(function (x) { return x.event === 'completed'; }).every(function (x) { return x.status === 'SKIPPED_STALE'; }) && !w5.mail.some(function (x) { return /complet/i.test(x.subject) && !/void|cancel/i.test(x.subject); }), J(w5.nlog(r5).map(function (x) { return x.event + ':' + x.status; })));

  var w5b = world5(), r5b = done(w5b);
  must(w5b.pdf('pdfBuild', r5b));
  var oldIds = w5b.nlog(r5b).filter(function (x) { return x.event === 'completed'; }).map(function (x) { return x.notify_id; });
  oldIds.forEach(function (id) { w5b.set4('NOTIFY_LOG', 'notify_id', id, 'status', 'PENDING'); });
  must(reasonCall(w5b, 'reportReopen', r5b));
  must(submit5(w5b, r5b)); must(sign5(w5b, r5b, w5b.ct)); must(sign5(w5b, r5b, w5b.ow)); must(w5b.pdf('pdfBuild', r5b));
  w5b.sweep();
  check('REV 03/2: a rev 0 "completed" row is stale after rev 1 completed (no wrong PDF)', oldIds.every(function (id) { return w5b.row('NOTIFY_LOG', 'notify_id', id).status === 'SKIPPED_STALE'; }), J(oldIds.map(function (id) { return w5b.row('NOTIFY_LOG', 'notify_id', id).status; })));

  var w5c = world5(), r5c = fresh(w5c);
  must(watch(w5c, w5c.vw, 'ALL'));
  must(submit5(w5c, r5c));
  var rev0 = w5c.nlog(r5c).map(function (x) { return x.notify_id; });
  must(sign5(w5c, r5c, w5c.ct, 'REJECT', { comment: 'x' })); w5c.tick(); must(submit5(w5c, r5c));
  w5c.flush(r5c);
  check('REV 03/2: rev 0 await_sign (and its FYI) is stale after reject + resubmit', rev0.every(function (id) { return w5c.row('NOTIFY_LOG', 'notify_id', id).status === 'SKIPPED_STALE'; }), J(rev0.map(function (id) { var x = w5c.row('NOTIFY_LOG', 'notify_id', id); return x.event + ':' + x.status; })));
  check('... the rev 1 await_sign is sent', w5c.nlog(r5c).filter(function (x) { return x.event === 'await_sign' && rev0.indexOf(x.notify_id) === -1; }).every(function (x) { return x.status === 'SENT'; }));
  check('... the reject notice is still sent (no content stale check)', w5c.nlog(r5c).filter(function (x) { return x.event === 'rejected'; }).every(function (x) { return x.status === 'SENT'; }));

  /* edit_code, telegram, pdf_email are never retried */
  var w6 = world5(), r6 = fresh(w6);
  must(submit5(w6, r6)); w6.flush(r6);
  w6.net.lineCode = 500; w6.net.mailFail = true;
  must(request(w6, r6));
  w6.props.TELEGRAM_BOT_TOKEN = 't'; w6.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  var codes = w6.nlog().filter(function (x) { return x.event === 'edit_code'; });
  w6.net.lineCode = 200; w6.net.mailFail = false;
  var nl = w6.line.length, nm = w6.mail.length;
  w6.sweepLater(1);
  check('failed edit_code rows are never re-sent', codes.length > 0 && w6.line.length === nl && w6.mail.length === nm, J([codes.length, w6.line.length - nl, w6.mail.length - nm]));

  /* account notices written by notifyUser_ are retried, link = EXEC_URL */
  var w7 = world5(), p = w7.addUser('VENDOR', 'PENDING', { company_id: 'C_VA', full_name: 'New Person' });
  w7.net.lineCode = 500; w7.net.mailFail = true;
  w7.tick(); must(w7.rpc('userApprove', w7.admin.token, { user_id: p.id }));
  w7.net.lineCode = 200; w7.net.mailFail = false;
  w7.line.length = 0; w7.mail.length = 0;
  w7.sweepLater(1);
  check('a failed account notice is retried, link = EXEC_URL', w7.line.length === 1 && w7.mail.length === 1 && w7.mail[0].body.indexOf(w7.props.EXEC_URL) !== -1 && /account/i.test(w7.mail[0].subject), J([w7.line.length, w7.mail.length]));
  var q = w7.addUser('VENDOR', 'PENDING', { company_id: 'C_VA', full_name: 'Other Person' });
  w7.net.lineCode = 500; w7.net.mailFail = true;
  w7.tick(); must(w7.rpc('userReject', w7.admin.token, { user_id: q.id }));
  w7.net.lineCode = 200; w7.net.mailFail = false; w7.line.length = 0; w7.mail.length = 0;
  w7.sweepLater(1);
  check('"not approved" is retried although the user is not ACTIVE', w7.line.length === 1 && w7.mail.length === 1, J([w7.line.length, w7.mail.length]));
});

section('flush: mail quota', function () {
  var w = world5(), rep = fresh(w);
  must(submit5(w, rep));
  w.props.TELEGRAM_BOT_TOKEN = 't'; w.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  w.net.quota = 10;
  w.flush(rep);
  var mails = w.nlog(rep).filter(function (x) { return x.channel === 'email'; });
  check('quota 10 -> mail QUOTA_DEFERRED, no attempt used; LINE still goes (day 6 E: plus the admin alert by LINE)', !w.mail.length && w.line.filter(function (m) { return m.to !== w.admin.row.line_user_id; }).length === 2 && mails.every(function (x) { return x.status === 'QUOTA_DEFERRED' && Number(x.attempts) === 0; }), J(mails.map(function (x) { return [x.status, x.attempts]; })));
  check('one Telegram admin notice', w.tg.length === 1, J(w.tg));
  w.sweep(); w.sweep();
  check('sweeps keep deferring: no attempt used, no second Telegram the same day', !w.mail.length && w.nlog(rep).filter(function (x) { return x.channel === 'email'; }).every(function (x) { return x.status === 'QUOTA_DEFERRED' && Number(x.attempts) === 0; }) && w.tg.length === 1, J([w.tg.length]));
  w.tick(30 * 3600000);
  w.net.quota = 12;
  w.sweep();
  check('quota back -> sent, even after a day', w.mail.length === 2 && w.net.quota === 10, J([w.mail.length, w.net.quota]));
  var r2 = fresh(w); must(submit5(w, r2)); w.net.quota = 11; w.mail.length = 0; w.flush(r2);
  check('quota 11: one mail goes, the next is deferred', w.mail.length === 1 && w.net.quota === 10, J([w.mail.length, w.net.quota]));
  w.net.quota = 5;
  var r3 = fresh(w); must(submit5(w, r3)); w.mail.length = 0;
  var rq = request(w, r3);
  w.net.lineCode = 500; w.mail.length = 0; w.tick(61000); rq = request(w, r3);
  check('edit codes still mail inside the reserve (day 6: when LINE does not get through)', rq.ok && w.mail.length === 3, J([rq.ok || rq, w.mail.length]));
});

section('PDF: build, files, notices', function () {
  var w = world5(), rep = done(w);
  var got = w.get(rep);
  check('reportGet: pdf PENDING, can.pdf_retry false', got.pdf && got.pdf.status === 'PENDING' && got.can.pdf_retry === false && J(Object.keys(got.pdf)) === J(['status']), J([got.pdf, got.can]));
  var d = fresh(w);
  check('a draft: pdf NONE', w.get(d).pdf.status === 'NONE');
  check('pdfGet before it is ready -> Conflict', isErr(w.pdf('pdfGet', rep), 'Conflict'));
  check('pdfBuild / pdfGet on a draft -> Conflict; pdfStatus NONE', isErr(w.pdf('pdfBuild', d), 'Conflict') && isErr(w.pdf('pdfGet', d), 'Conflict') && w.pdf('pdfStatus', d).data.status === 'NONE');
  ['pdfBuild', 'pdfStatus', 'pdfGet', 'pdfEmail'].forEach(function (f) { check(f + ' for another vendor company -> NotFound', isErr(w.pdf(f, rep, w.vB), 'NotFound')); });
  var writes = w.writes.length;
  w.driveLocked.length = 0;
  var r = w.pdf('pdfBuild', rep, w.vw);
  check('pdfBuild by anyone who may see it -> {status: READY}', r.ok && J(r.data) === J({ status: 'READY' }), J(r));
  var row = w.rowR(rep), f = w.files[String(row.pdf_file_id)];
  check('file {report_no}_R0.pdf in the report folder', f && f.name === row.report_no + '_R0.pdf' && f.parent === String(row.folder_id), f && [f.name, f.parent, row.folder_id].join(' '));
  check('only the pdf_file_id cell of REPORTS is written', !onlyCells(w, writes, ['pdf_file_id']).length, J(onlyCells(w, writes, ['pdf_file_id'])));
  check('job DONE, attempts 1', w.jobs(rep).length === 1 && w.jobs(rep)[0].status === 'DONE' && Number(w.jobs(rep)[0].attempts) === 1, J(w.jobs(rep)));
  check('the Slides copy is trashed, the template is not', !w.tmpFiles().length && !w.files[w.template.getId()].trashed, J(w.tmpFiles().map(function (x) { return x.name; })));
  var copies = Object.keys(w.files).map(function (k) { return w.files[k]; }).filter(function (x) { return /^tmp_pdf_/.test(x.name); });
  check('the copy was named tmp_pdf_{job_id} in _system', copies.length === 1 && copies[0].name === 'tmp_pdf_' + w.jobs(rep)[0].job_id && copies[0].parent === 'SYS', J(copies.map(function (x) { return [x.name, x.parent]; })));
  check('exported after saveAndClose', w.unsaved === 0);
  check('no Drive file work, mail or LINE under the lock', !w.driveLocked.length, J(w.driveLocked.slice(0, 4)));
  var comp = w.nlog(rep).filter(function (x) { return x.event === 'completed'; });
  check('completed queued and flushed by the build', comp.length === 8 && comp.every(function (x) { return x.status === 'SENT'; }), J(comp.map(function (x) { return x.status; })));
  var mails = w.mail.filter(function (x) { return /complet/i.test(x.subject); });
  check('completed mails carry the PDF', mails.length === 4 && mails.every(function (x) { return x.attachments.length === 1 && /\.pdf$/.test(x.attachments[0].name) && bytesB64(x.attachments[0].bytes) === bytesB64(f.bytes); }), J(mails.map(function (x) { return x.attachments.length; })));
  var again = w.pdf('pdfBuild', rep);
  check('pdfBuild again: READY, no second file, no second notice', again.ok && again.data.status === 'READY' && w.pdfFiles().length === 1 && w.nlog(rep).filter(function (x) { return x.event === 'completed'; }).length === 8 && w.exports.length === 1, J([again, w.pdfFiles().length, w.exports.length]));
  check('reportGet pdf READY', w.get(rep).pdf.status === 'READY');
  var g = w.pdf('pdfGet', rep, w.ow);
  check('pdfGet -> {name, b64} of the file', g.ok && J(Object.keys(g.data).sort()) === J(['b64', 'name']) && g.data.name === f.name && g.data.b64 === bytesB64(f.bytes), J(g.ok ? g.data.name : g));
  w.sweepLater(30);
  check('sweeps after DONE make no job, no file, no notice', w.jobs(rep).length === 1 && w.pdfFiles().length === 1 && w.nlog(rep).filter(function (x) { return x.event === 'completed'; }).length === 8);

  /* attach failure */
  var w2 = world5(), r2 = done(w2);
  w2.net.attachFail = true;
  must(w2.pdf('pdfBuild', r2));
  var m2 = w2.mail.filter(function (x) { return /complet/i.test(x.subject); });
  check('attachment refused -> the mail is sent without it', m2.length === 4 && m2.every(function (x) { return !x.attachments.length; }) && w2.nlog(r2).filter(function (x) { return x.event === 'completed' && x.channel === 'email'; }).every(function (x) { return x.status === 'SENT'; }), J(m2.length));

  /* two at once, and a sweep during a build */
  var w3 = world5(), r3 = done(w3), inner = null;
  w3.onOpen = function () { if (!inner) { inner = w3.pdf('pdfBuild', r3, w3.ct); w3.sweep(); } };
  var out = w3.pdf('pdfBuild', r3);
  w3.onOpen = null;
  check('a second pdfBuild during the build answers RUNNING and builds nothing', inner && inner.ok && inner.data.status === 'RUNNING' && out.ok && out.data.status === 'READY' && w3.pdfFiles().length === 1 && w3.exports.length === 1, J([inner, out, w3.exports.length]));

  /* reopened / voided while building */
  ['reportReopen', 'reportVoid'].forEach(function (fn) {
    var w4_ = world5(), r4 = done(w4_), hit = false;
    w4_.onOpen = function () { if (!hit) { hit = true; reasonCall(w4_, fn, r4); } };
    var o = w4_.pdf('pdfBuild', r4);
    w4_.onOpen = null;
    check(fn + ' during the build: no pdf_file_id, the new PDF trashed, no completed notice', !String(w4_.rowR(r4).pdf_file_id) && !w4_.pdfFiles().length && !w4_.nlog(r4).some(function (x) { return /completed/.test(x.event); }) && !w4_.tmpFiles().length, J([o, w4_.rowR(r4).pdf_file_id, w4_.pdfFiles().length]));
    w4_.sweepLater(10);
    check(fn + ': the job ends CANCELLED', w4_.jobs(r4)[0].status === 'CANCELLED', J(w4_.jobs(r4)));
  });
  var w5 = world5(), r5 = done(w5);
  must(reasonCall(w5, 'reportReopen', r5));
  w5.sweepLater(10);
  check('reopened before any build: job CANCELLED, nothing built', w5.jobs(r5)[0].status === 'CANCELLED' && !w5.exports.length, J(w5.jobs(r5)));
  must(submit5(w5, r5)); must(sign5(w5, r5, w5.ct)); must(sign5(w5, r5, w5.ow));
  must(w5.pdf('pdfBuild', r5));
  check('revision 1 completes: file _R1.pdf and completed again', w5.pdfFiles().length === 1 && /_R1\.pdf$/.test(w5.pdfFiles()[0].name) && w5.nlog(r5).some(function (x) { return x.event === 'completed'; }), J(w5.pdfFiles().map(function (x) { return x.name; })));
  var old = w5.pdfFiles()[0].id;
  must(reasonCall(w5, 'reportReopen', r5));
  must(submit5(w5, r5)); must(sign5(w5, r5, w5.ct)); w5.tick(60000); must(sign5(w5, r5, w5.ow));
  var m = w5.mark();
  must(w5.pdf('pdfBuild', r5));
  check('revision 2: _R2.pdf, the R1 file is kept, completed queued once more', !w5.files[old].trashed && w5.pdfFiles().length === 2 && w5.since(m).some(function (x) { return x.event === 'completed'; }), J(w5.pdfFiles().map(function (x) { return x.name; })));
});

section('PDF: sweep and failures', function () {
  var w = world5(), rep = done(w);
  w.sweepLater(1);
  check('a fresh PENDING job is left to the client', w.jobs(rep)[0].status === 'PENDING' && !w.exports.length);
  var rep2 = done(w);
  w.sweepLater(6);
  check('older than 5 min: the sweep builds ONE per run', w.exports.length === 1, w.exports.length);
  w.sweep();
  check('the next run builds the other', w.exports.length === 2 && w.jobs(rep)[0].status === 'DONE' && w.jobs(rep2)[0].status === 'DONE', J([w.jobs(rep)[0].status, w.jobs(rep2)[0].status]));

  var w2 = world5(), r2 = done(w2);
  w2.props.TELEGRAM_BOT_TOKEN = 't'; w2.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  var photo = w2.files[String(w2.live(r2)[0].file_id)];
  photo.gone = true;
  var o = w2.pdf('pdfBuild', r2);
  check('unreadable photo: an error, job back to PENDING, no PDF, copy trashed', o.ok && o.data.status === 'PENDING' && w2.jobs(r2)[0].status === 'PENDING' && Number(w2.jobs(r2)[0].attempts) === 1 && !w2.pdfFiles().length && !w2.tmpFiles().length, J([o, w2.jobs(r2)]));
  check('no notice yet', !w2.nlog(r2).some(function (x) { return x.event === 'completed'; }));
  check('last_error is a name, no id or URL', !/DRVID|http/.test(w2.jobs(r2)[0].last_error) && !!w2.jobs(r2)[0].last_error, w2.jobs(r2)[0].last_error);
  w2.sweepLater(1);
  check('a job with attempts > 0 is retried by the next sweep', Number(w2.jobs(r2)[0].attempts) === 2, J(w2.jobs(r2)));
  w2.sweepLater(1);
  var comp = w2.nlog(r2).filter(function (x) { return x.event === 'completed'; });
  check('REV 03/8: PDF finally failed -> admin_alert to every ACTIVE ADMIN', w2.nlog(r2).some(function (x) { return x.event === 'admin_alert' && x.recipient === w2.admin.id; }), J(w2.nlog(r2).map(function (x) { return x.event; })));
  check('3rd error -> FAILED, Telegram, completed without PDF', w2.jobs(r2)[0].status === 'FAILED' && w2.tg.length === 1 && comp.length > 0 && comp.every(function (x) { return x.payload.indexOf('The PDF is not ready yet.') !== -1; }), J([w2.jobs(r2)[0].status, w2.tg, comp.length]));
  w2.sweep(); w2.sweepLater(10);
  check('... sent without attachment, and queued only once', w2.mail.filter(function (x) { return /complet/i.test(x.subject); }).every(function (x) { return !x.attachments.length; }) && w2.nlog(r2).filter(function (x) { return x.event === 'completed'; }).length === comp.length && w2.jobs(r2).length === 1, J(w2.jobs(r2).length));
  var admin = w2.get(r2, w2.admin), vendor = w2.get(r2, w2.vA);
  check('pdf FAILED; can.pdf_retry only for ADMIN', admin.pdf.status === 'FAILED' && admin.can.pdf_retry === true && vendor.can.pdf_retry === false, J([admin.pdf, admin.can.pdf_retry, vendor.can.pdf_retry]));
  photo.gone = false;
  var v = w2.pdf('pdfBuild', r2, w2.vA);
  check('pdfBuild by non-ADMIN on FAILED does not restart', (!v.ok || v.data.status === 'FAILED') && w2.jobs(r2)[0].status === 'FAILED' && !w2.pdfFiles().length, J(v));
  var m = w2.mark();
  var a = w2.pdf('pdfBuild', r2, w2.admin);
  check('ADMIN restarts it: READY', a.ok && a.data.status === 'READY' && w2.pdfFiles().length === 1, J(a));
  var ready_ = w2.since(m).filter(function (x) { return x.event === 'pdf_ready'; });
  check('REV 03/1: ADMIN restart queues pdf_ready to the completed list', w2.names(ready_) === who_(['Vera:pdf_ready', 'Somsak:pdf_ready', 'Anan:pdf_ready', 'Pim:pdf_ready']), w2.names(w2.since(m)));
  check('... sent, with the attachment', ready_.every(function (x) { return w2.row('NOTIFY_LOG', 'notify_id', x.notify_id).status === 'SENT'; }) && w2.mail.filter(function (x) { return x.attachments.length === 1; }).length === 4, J(w2.mail.map(function (x) { return x.attachments.length; })));

  var w3 = world5(), r3 = done(w3);
  var sig = w3.liveSigs(r3)[0];
  w3.files[sig.sig_file_id].gone = true;
  var o3 = w3.pdf('pdfBuild', r3);
  check('unreadable signature: error, never a blank box', o3.ok && o3.data.status === 'PENDING' && !w3.pdfFiles().length, J(o3));

  var w4_ = world5(), r4 = done(w4_);
  w4_.set4('REPORTS', 'report_id', r4.report_id, 'title', 'edited by hand');
  var o4 = w4_.pdf('pdfBuild', r4);
  check('stored hash != computed -> FAILED hash_mismatch at once', w4_.jobs(r4)[0].status === 'FAILED' && w4_.jobs(r4)[0].last_error === 'hash_mismatch' && !w4_.pdfFiles().length, J([o4, w4_.jobs(r4)]));

  var w5 = world5(), r5 = done(w5);
  w5.set4('JOBS', 'report_id', r5.report_id, 'status', 'RUNNING');
  w5.set4('JOBS', 'report_id', r5.report_id, 'attempts', 1);
  w5.set4('JOBS', 'report_id', r5.report_id, 'updated_at', w5.g.nowIso_());
  w5.sweepLater(5);
  check('RUNNING younger than 10 min is left alone', w5.jobs(r5)[0].status === 'RUNNING' && !w5.exports.length, J(w5.jobs(r5)));
  w5.sweepLater(8); w5.sweep();
  check('RUNNING older than 10 min counts as an error and is built again', w5.jobs(r5)[0].status === 'DONE', J(w5.jobs(r5)));
  var w5b = world5(), r5b = done(w5b);
  w5b.set4('JOBS', 'report_id', r5b.report_id, 'status', 'RUNNING');
  w5b.set4('JOBS', 'report_id', r5b.report_id, 'attempts', 3);
  w5b.set4('JOBS', 'report_id', r5b.report_id, 'updated_at', w5b.g.nowIso_());
  w5b.sweepLater(11); w5b.sweep();
  check('a 3rd attempt that died -> FAILED and completed without PDF', w5b.jobs(r5b)[0].status === 'FAILED' && w5b.nlog(r5b).some(function (x) { return x.event === 'completed'; }), J(w5b.jobs(r5b)));

  var w6 = world5();
  w6.nodes.SYS.api.createFile(w6.g.Utilities.newBlob([1], SLIDES_MIME, 'tmp_pdf_old'));
  w6.tick(61 * 60000);
  w6.nodes.SYS.api.createFile(w6.g.Utilities.newBlob([1], SLIDES_MIME, 'tmp_pdf_new'));
  w6.sweep();
  check('sweep trashes tmp_pdf_* older than 1 h only, never the template', J(w6.tmpFiles().map(function (x) { return x.name; })) === J(['tmp_pdf_new']) && !w6.files[w6.template.getId()].trashed, J(w6.tmpFiles().map(function (x) { return x.name; })));

  var w7 = world5(), r7 = done(w7);
  delete w7.props.A4_TEMPLATE_ID;
  var o7 = w7.pdf('pdfBuild', r7);
  check('no template: the call does not crash, job not DONE', (o7.ok ? o7.data.status !== 'READY' : o7.err !== undefined) && w7.jobs(r7)[0].status !== 'DONE' && w7.jobs(r7)[0].status !== 'RUNNING', J([o7, w7.jobs(r7)]));
});

section('PDF: pdfEmail', function () {
  var w = world5(), rep = done(w);
  check('not ready -> refused', isErr(w.pdf('pdfEmail', rep), 'Conflict'), J(w.pdf('pdfEmail', rep)));
  must(w.pdf('pdfBuild', rep));
  w.tick(61000); w.mail.length = 0;
  var m = w.mark();
  var r = w.pdf('pdfEmail', rep, w.ct);
  check('mails the PDF to the caller\'s own address -> {sent: true}', r.ok && J(r.data) === J({ sent: true }) && w.mail.length === 1 && w.mail[0].to === w.ct.row.email && w.mail[0].attachments.length === 1, J([r, w.mail.map(function (x) { return x.to; })]));
  var row = w.since(m)[0];
  check('NOTIFY_LOG event pdf_email, no link', row && row.event === 'pdf_email' && row.recipient === w.ct.id && !/https?:/.test(row.payload), J(row));
  var soon = w.pdf('pdfEmail', rep, w.ct);
  check('again within 60 s -> Invalid too_soon', isErr(soon, 'Invalid', 'too_soon') && w.mail.length === 1, J(soon));
  check('another user is not blocked', w.pdf('pdfEmail', rep, w.ow).ok);
  w.tick(61000);
  check('after 60 s it works again', w.pdf('pdfEmail', rep, w.ct).ok && w.mail.length === 3, w.mail.length);
  w.set4('USERS', 'user_id', w.vA2.id, 'email', '');
  check('no address -> Invalid email', isErr(w.pdf('pdfEmail', rep, w.vA2), 'Invalid', 'email'));
  w.tick(61000);
  w.net.mailFail = true;
  var f = w.pdf('pdfEmail', rep, w.ct);
  check('mail error -> {sent: false}', f.ok && f.data.sent === false, J(f));
  w.net.mailFail = false; w.mail.length = 0;
  w.sweepLater(1);
  check('a failed pdf_email is never retried', !w.mail.length, w.mail.length);
  w.tick(61000); w.net.quota = 10; w.mail.length = 0;
  var q = w.pdf('pdfEmail', rep, w.ct);
  check('REV 03/9: 10 mails left -> {sent: false}, nothing sent', q.ok && q.data.sent === false && !w.mail.length, J([q, w.mail.length]));
  w.net.quota = 100; w.sweepLater(1);
  check('... and it is not claimed later', !w.mail.length, w.mail.length);
});

/* ---- PDF layout (contract day6 REV 03 section G + corrections). Fake Slides: text boxes carry 7.2 pt padding on every side. ---- */
var PAD = 7.2, FOOT_H = 10;
function vis(e) { return e.kind === 'text' ? { l: e.l + PAD, t: e.t + PAD, w: e.w - 2 * PAD, h: e.h - 2 * PAD } : { l: e.l, t: e.t, w: e.w, h: e.h }; }
function isFull(e) { return e.kind === 'shape' && e.l < 1 && e.w > W - 1; }                 /* the navy band */
function stripBoxes(p) { return p.filter(function (e) { return e.kind === 'shape' && Math.abs(e.h - 72) < 0.5 && e.w > 100 && e.w < 250; }); }
function footerOf(p, hash) { return textsOf(p).filter(function (e) { return e.text.indexOf(hash) !== -1; })[0]; }
function cellsOf(p) { return p.filter(function (e) { return e.kind === 'shape' && e.w > 200 && e.w < 300 && e.h > 100; }); }
function photosOf(p) { return imagesOf(p).filter(function (e) { return !isGif(e) && e.h > 27; }); }
function sigsOf(p) { return imagesOf(p).filter(function (e) { return !isGif(e) && e.h <= 27 && e.iw === 600; }); }
function pageProblems(pages, row) {
  var hash = String(row.content_hash).slice(0, 12), out = [];
  pages.forEach(function (p, n) {
    var tag = 'p' + (n + 1), band = p.filter(isFull)[0], f = footerOf(p, hash), qrs = imagesOf(p).filter(isGif), strip = stripBoxes(p);
    if (!band || Math.abs(band.t) > 0.5 || band.h < 25) out.push(tag + ' no header band');
    if (!textsOf(p).some(function (e) { return e.text === 'INSPECTION PHOTO REPORT'; })) out.push(tag + ' no title');
    if (qrs.length !== 1 || qrs[0].w < 72 - 0.01 || Math.abs(qrs[0].w - qrs[0].h) > 0.5) out.push(tag + ' QR ' + J(qrs.map(function (q) { return [q.w, q.h]; })));
    if (strip.length !== 3) out.push(tag + ' sign-off boxes ' + strip.length);
    if (!f || !new RegExp('Page ' + (n + 1) + ' ?/ ?' + pages.length + '\\b').test(f.text) || f.text.indexOf(row.report_no) === -1 || !/Rev \d+/.test(f.text)) out.push(tag + ' footer ' + (f && f.text));
    if (!f || !strip.length) return;
    var fv = vis(f), stripTop = Math.min.apply(null, strip.map(function (s) { return s.t; })), stripBot = Math.max.apply(null, strip.map(function (s) { return s.t + s.h; }));
    if (stripBot > fv.t + 0.5) out.push(tag + ' strip overlaps footer');
    p.forEach(function (e) {
      var v = vis(e);
      if (e === f || e === band) return;
      var inStrip = v.t >= stripTop - 0.5;                                       /* strip box, its texts, its signature */
      if (inStrip) { if (v.t + v.h > fv.t + 0.5 && e.kind !== 'text') out.push(tag + ' strip item hits footer'); }
      else if (v.t + v.h > stripTop + 0.5) out.push(tag + ' ' + e.kind + ' crosses strip: ' + (e.text || '').slice(0, 25) + ' ' + [v.t, v.h].map(Math.round));
    });
    if (fv.t + fv.h > H - 20) out.push(tag + ' footer too low');
  });
  return out;
}

section('PDF: page frame, photo grid, sign-off strip', function () {
  var w = world5(), photos = [], sizes = [[1280, 960], [960, 1280], [1280, 720], [800, 800], [1280, 300], [300, 1280]];
  for (var i = 0; i < 14; i++) photos.push([sizes[i % 6][0], sizes[i % 6][1], 'Caption number ' + (i + 1) + ' แนวเชื่อม', i === 2 ? { lat: null, lon: null, accuracy_m: null } : {}]);
  var title = 'T'; while (title.length < 195) title += ' หัวข้อ long'; title = title.slice(0, 196) + ' END';
  var rep = fresh(w, { photos: photos, header: { title: title, remarks: 'Remarks short ข้อความ', system_package: '' } });
  w.cfg('pdf_project', '5TP2 Pipeline'); w.cfg('pdf_contract_no', 'CT-001');
  must(submit5(w, rep, { comment: 'vendor note' })); must(sign5(w, rep, w.ct, 'ACCEPT_COMMENT', { comment: 'Sinopec says tighten' })); must(sign5(w, rep, w.ow));
  must(w.pdf('pdfBuild', rep));
  var pages = w.pdfPages(rep), row = w.rowR(rep);
  if (!pages) { check('a PDF was made', false); return; }
  check('14 photos -> ceil(14/6) = 3 pages (comments fit on the last one)', pages.length === 3, pages.length);
  var prob = pageProblems(pages, row);
  check('every page: header band, title, one QR >= 72 pt square, 3 sign-off boxes, footer "Page x / y"; nothing crosses strip/footer', !prob.length, prob.slice(0, 5).join(' ; '));
  var hashN = String(row.content_hash).slice(0, 12);
  check('footer: report no, Rev 0, 12 of the hash, on every page', pages.every(function (p) { var f = footerOf(p, hashN); return f && /Rev 0\b/.test(f.text); }));
  var p1 = pageText(pages[0]);
  var need = ['INSPECTION PHOTO REPORT', row.report_no, '5TP2 Pipeline', 'RFI-77', 'KP12+345', 'Vendor Alpha', row.discipline, 'Remarks short ข้อความ'];
  var miss = need.filter(function (s) { return p1.indexOf(s) === -1; });
  check('page 1 header holds the key fields', !miss.length, 'missing: ' + miss.join(' | '));
  note('pdf_contract_no is not shown anywhere (contract section G lists no such field)', pages.some(function (p) { return pageText(p).indexOf('CT-001') !== -1; }));
  check('every page repeats the same header fields (no separate cover)', pages.every(function (p) { var t = pageText(p); return t.indexOf(row.report_no) !== -1 && t.indexOf('KP12+345') !== -1 && t.indexOf('RFI-77') !== -1; }));
  check('blank System / Package: row left out (contract: only when set); other blank fields would show "-"', p1.indexOf('System / Package') === -1);
  check('long "Inspection item" is shrunk/clipped, not overflowing its area', prob.length === 0 && pages.every(function (p) { return textsOf(p).every(function (e) { return e.text.length < 400; }); }));
  check('dates are dd MMM yyyy HH:mm', /\b\d{2} Dec 2026 \d{2}:\d{2}\b/.test(pages.map(pageText).join('\n')) && !/2026-12-\d\dT/.test(pages.map(pageText).join('\n')));
  /* sign-off strip: all three, on every page, with images that keep their shape */
  var perPage = pages.map(function (p) { return sigsOf(p).length; });
  check('three signature images on every page', J(perPage) === J([3, 3, 3]), J(perPage));
  var badSig = [];
  pages.forEach(function (p, n) { sigsOf(p).forEach(function (s) { if (Math.abs((s.w / s.h) / (s.iw / s.ih) - 1) > 0.02 || s.h > 26.01) badSig.push('p' + (n + 1) + ' ' + Math.round(s.w) + 'x' + Math.round(s.h)); }); });
  check('signatures: <= 26 pt high, shape kept', !badSig.length, badSig.join(','));
  var strip1 = stripBoxes(pages[0]).sort(function (a, b) { return a.l - b.l; });
  check('3 equal boxes side by side, inside the margins', Math.abs(strip1[0].w - strip1[1].w) < 0.5 && Math.abs(strip1[1].w - strip1[2].w) < 0.5 && strip1[0].l >= MARGIN - 0.5 && strip1[2].l + strip1[2].w <= W - MARGIN + 0.5 && strip1[0].l + strip1[0].w <= strip1[1].l && strip1[1].l + strip1[1].w <= strip1[2].l, J(strip1.map(function (s) { return [s.l, s.w]; })));
  var st = pages[0].filter(function (e) { return e.kind === 'text' && vis(e).t >= strip1[0].t; }).map(function (e) { return e.text; }).join('\n');
  check('strip text: party labels, names, position · company, decision in words', ['Vendor / Subcontractor', 'Sinopec', 'PTT / WTL', 'Vera Alpha', 'Somsak Sinopec', 'Pim Owner', 'Contractor Co', 'Owner Co'].every(function (s) { return st.indexOf(s) !== -1; }) && /Accept w(ith|\/) ?comment/i.test(st), st.slice(0, 400));
  /* photo grid */
  var live = w.live(rep), all = [];
  pages.forEach(function (p) { photosOf(p).forEach(function (e) { all.push(e); }); });
  check('photos per page = 6, 6, 2', J(pages.map(function (p) { return photosOf(p).length; })) === J([6, 6, 2]), J(pages.map(function (p) { return photosOf(p).length; })));
  check('the full-size photo files, in seq order', J(all.map(function (e) { return bytesB64(e.bytes); })) === J(live.map(function (p) { return bytesB64(w.files[p.file_id].bytes); })));
  var squash = all.filter(function (e) { return Math.abs((e.w / e.h) / (e.iw / e.ih) - 1) > 0.02; });
  check('no photo is stretched or cropped (ratio kept)', !squash.length, J(squash.map(function (e) { return [Math.round(e.w), Math.round(e.h), e.iw, e.ih]; })));
  var out = [];
  pages.forEach(function (p, n) {
    var cells = cellsOf(p);
    if (cells.length !== photosOf(p).length) out.push('p' + (n + 1) + ' cells ' + cells.length);
    photosOf(p).forEach(function (e, k) {
      var c = cells.filter(function (c) { return e.l >= c.l - 0.5 && e.t >= c.t - 0.5 && e.l + e.w <= c.l + c.w + 0.5 && e.t + e.h <= c.t + c.h + 0.5; });
      if (c.length !== 1) out.push('p' + (n + 1) + ' photo ' + (k + 1) + ' not inside exactly 1 cell');
    });
    cells.forEach(function (a, i) { cells.forEach(function (b, j) { if (j > i && a.l < b.l + b.w - 0.5 && b.l < a.l + a.w - 0.5 && a.t < b.t + b.h - 0.5 && b.t < a.t + a.h - 0.5) out.push('p' + (n + 1) + ' cells overlap'); }); });
  });
  check('every photo sits inside its own cell; cells do not overlap; 2 x 3 grid', !out.length, out.slice(0, 4).join(' ; '));
  var c1 = cellsOf(pages[0]), cols = {}, rowsT = {};
  c1.forEach(function (c) { cols[Math.round(c.l)] = 1; rowsT[Math.round(c.t)] = 1; });
  check('grid is 2 columns x 3 rows', Object.keys(cols).length === 2 && Object.keys(rowsT).length === 3, J([Object.keys(cols), Object.keys(rowsT)]));
  var offc = [];
  pages.forEach(function (p) { photosOf(p).forEach(function (e) { var c = cellsOf(p).filter(function (c) { return e.l >= c.l - 0.5 && e.t >= c.t - 0.5 && e.l + e.w <= c.l + c.w + 0.5 && e.t + e.h <= c.t + c.h + 0.5; })[0]; if (c && (Math.abs((e.l + e.w / 2) - (c.l + c.w / 2)) > 1 || Math.abs((e.t + e.h / 2) - (c.t + c.h / 2)) > 1)) offc.push(1); }); });
  check('photos are centred in their cell', !offc.length, offc.length);
  var outside = [];
  pages.forEach(function (p, n) {
    p.forEach(function (e) { if (isFull(e)) return; var v = vis(e); if (v.l < MARGIN - 1 || v.t < 0 || v.l + v.w > W - MARGIN + 1 || v.t + v.h > H + 0.5) outside.push('p' + (n + 1) + ' ' + e.kind + ' ' + [v.l, v.t, v.w, v.h].map(Math.round).join(',')); });
  });
  check('every element inside the side margins (the navy band is full width by design)', !outside.length, outside.slice(0, 5).join(' ; '));
  var band = pages[0].filter(isFull)[0];
  check('the band is full width', band && Math.abs(band.w - W) < 1);
  var caps = pages.map(pageText).join('\n');
  var missCap = photos.map(function (p, i) { return caps.indexOf('#' + (i + 1)) === -1 || caps.indexOf(p[2]) === -1 ? i + 1 : 0; }).filter(Boolean);
  check('"#n" and caption under every photo', !missCap.length, J(missCap));
  var order = photos.map(function (p, i) { return textsOf(pages[Math.floor(i / 6)]).some(function (e) { return e.text === '#' + (i + 1); }); });
  check('#n is on the page of its photo', order.every(Boolean), J(order));
  /* day 7 D: the date / GPS line under a photo is gone (it is burned into the picture); flags are checked in verify_day7 */
  check('no date / GPS line under the photos; the one photo without GPS says "No GPS" once', !/±/.test(caps.split('Comments')[0].replace(/^Location.*$/gm, '')) && !/Dec 2026 \d{2}:\d{2} · \d/.test(caps) && (caps.match(/No GPS/g) || []).length === 1, caps.slice(0, 300));
  var capBelow = [];
  pages.forEach(function (p, n) { photosOf(p).forEach(function (e, k) { var t = textsOf(p).filter(function (x) { return x.text === '#' + (n * 6 + k + 1); })[0]; if (!t || vis(t).t < e.t + e.h - 0.5) capBelow.push(n * 6 + k + 1); }); });
  check('the caption line is below its photo', !capBelow.length, J(capBelow));
  var fonts = [];
  pages.forEach(function (p) { textsOf(p).forEach(function (e) { if (e.font !== 'Sarabun') fonts.push(e.text.slice(0, 20)); }); });
  check('every text uses Sarabun', !fonts.length, fonts.slice(0, 4).join(' | '));
  var small = [];
  pages.forEach(function (p) { textsOf(p).forEach(function (e) { if (!e.size || e.size < 6) small.push(e.text.slice(0, 20) + ':' + e.size); }); });
  note('every text has a readable font size (>= 6)', !small.length, small.slice(0, 4).join(' | '));
  /* comments on the last page only */
  var cm = pages.map(function (p) { var t = pageText(p); return /Sinopec says tighten/.test(t) && /vendor note/.test(t) && /Comments/.test(t); });
  check('Comments (both signer comments) on the last page only', J(cm) === J([false, false, true]), J(cm));
  check('Comment lines read "Party — name: comment"', /Sinopec — Somsak Sinopec: Sinopec says tighten/.test(pageText(pages[2])), pageText(pages[2]).slice(-300));
  var lastNotes = textsOf(pages[2]).filter(function (e) { return /Sinopec says tighten|vendor note|^Comments$/.test(e.text); }).map(vis);
  var low = Math.max.apply(null, stripBoxes(pages[2]).map(function (s) { return s.t; }));
  check('... above the strip, and not on top of the photos of that page', lastNotes.every(function (v) { return v.t + v.h <= low + 0.5 && cellsOf(pages[2]).every(function (c) { return v.t >= c.t + c.h - 0.5 || v.t + v.h <= c.t + 0.5; }); }));
});

section('PDF: page count, missing signature, clipping, comment overflow', function () {
  [[1, 1], [6, 1], [7, 2], [12, 2], [13, 3], [24, 4]].forEach(function (x) {
    var w = world5(), ph = [];
    for (var i = 0; i < x[0]; i++) ph.push([1280, 960, 'p' + i]);
    var rep = done(w, { photos: ph });
    must(w.pdf('pdfBuild', rep));
    var pages = w.pdfPages(rep);
    check(x[0] + ' photos (no comments) -> ' + x[1] + ' page(s)', pages && pages.length === x[1], pages && pages.length);
    if (pages) { var pr = pageProblems(pages, w.rowR(rep)); check('... every page has the frame', !pr.length, pr.slice(0, 3).join(' ; ')); }
  });
  /* missing signature: void PTT's live signature row, then build */
  var m = world5(), mr = done(m);
  var T = m.tabs.SIGNATURES, hd = T[0], ip = hd.indexOf('party'), iv = hd.indexOf('voided_at');
  for (var k = 1; k < T.length; k++) if (String(T[k][ip]) === 'PTT') T[k][iv] = '2026-12-12T00:00:00.000Z';
  must(m.pdf('pdfBuild', mr));
  var mp = m.pdfPages(mr);
  if (!mp) check('a PDF was made without the PTT signature', false);
  else {
    var sg = stripBoxes(mp[0]).sort(function (a, b) { return a.l - b.l; }), s3 = sg[2];
    var dash = textsOf(mp[0]).filter(function (e) { var v = vis(e); return /^[—–-]$/.test(e.text) && v.l >= s3.l - 0.5 && v.l + v.w <= s3.l + s3.w + 0.5 && v.t >= s3.t; });
    check('missing signature -> empty box with "—"; 2 signature images', dash.length === 1 && sigsOf(mp[0]).length === 2, J([dash.length, sigsOf(mp[0]).length]));
    check('... the box is still there, the frame is intact', sg.length === 3 && !pageProblems(mp, m.rowR(mr)).length);
  }

  /* long text: remarks, comments, caption, title */
  var w = world5();
  function tokens(p, n) { var out = [], s = ''; for (var i = 0; s.length < n; i++) { var t = p + ('000' + i).slice(-3); if (s.length + t.length + 1 > n) break; s += (i ? ' ' : '') + t; out.push(t); } return { s: s, list: out }; }
  var rem = tokens('rem', 1000), c1 = tokens('vcm', 1000), c2 = tokens('scm', 1000), c3 = tokens('pcm', 1000), longCap = tokens('cap', 199);
  var rep = fresh(w, { photos: [[1280, 960, longCap.s]], header: { remarks: rem.s } });
  must(submit5(w, rep)); must(sign5(w, rep, w.ct2, 'REJECT', { comment: 'OLDREJECT comment' }));
  must(submit5(w, rep, { comment: c1.s }));
  must(sign5(w, rep, w.ct, 'ACCEPT_COMMENT', { comment: c2.s })); must(sign5(w, rep, w.ow, 'ACCEPT_COMMENT', { comment: c3.s }));
  var logo = w.nodes.SYS.api.createFile(w.g.Utilities.newBlob(Array.from(Buffer.from(pngWH(300, 100, 'logoL'), 'base64')), 'image/png', 'logo.png'));
  w.cfg('pdf_logo_left', logo.getId()); w.cfg('pdf_logo_right', 'DRVID-missing');
  var r = w.pdf('pdfBuild', rep);
  check('an unreadable logo is skipped and logged, the PDF is made', r.ok && r.data.status === 'READY' && /logo/i.test(w.logs.join('\n') + J(w.rows('EVENT_LOG'))), J(r));
  var pages = w.pdfPages(rep);
  if (!pages) { check('a PDF was made', false); return; }
  var all = pages.map(pageText).join('\n');
  check('1 photo + 3 x 1000 chars of comments + 1000 chars of remarks -> extra frame pages (photo stays on page 1)', pages.length > 1 && photosOf(pages[0]).length === 1 && pages.slice(1).every(function (p) { return !photosOf(p).length; }), pages.length + ' pages');
  var pr2 = pageProblems(pages, w.rowR(rep));
  check('every page incl. the extra ones has the full frame, nothing crosses the strip/footer', !pr2.length, pr2.slice(0, 4).join(' ; '));
  var onlyHere = pages.slice(1).every(function (p) { return pageText(p).indexOf('INSPECTION PHOTO REPORT') !== -1 && pageText(p).indexOf(w.rowR(rep).report_no) !== -1; });
  check('extra pages repeat the header', onlyHere);
  check('the readable logo is on every page, keeping its shape', pages.every(function (p) { return imagesOf(p).some(function (e) { return e.iw === 300 && e.ih === 100 && Math.abs(e.w / e.h - 3) < 0.06; }); }));
  check('earlier revision: no reject comment, no rev 0 signer', all.indexOf('OLDREJECT') === -1 && all.indexOf('Anan Sinopec') === -1);
  check('Rev 1 in the footer', pages.every(function (p) { return /Rev 1\b/.test(pageText(p)); }));
  [['full remarks', rem], ['vendor comment', c1], ['Sinopec comment', c2], ['PTT comment', c3]].forEach(function (x) {
    var miss = x[1].list.filter(function (t) { return all.indexOf(t) === -1; });
    check('nothing cut: every word of the ' + x[0] + ' is in the PDF (last/extra pages)', !miss.length, miss.length + ' missing, first ' + miss[0]);
  });
  var hdrRem = textsOf(pages[0]).filter(function (e) { return e.text.indexOf('rem000') !== -1 && vis(e).t < 200; })[0];
  check('header Remarks = one line, ends with "…", not the whole text', hdrRem && /…$/.test(hdrRem.text) && hdrRem.text.indexOf('rem' + ('000' + (rem.list.length - 1)).slice(-3)) === -1 && hdrRem.text.indexOf('\n') === -1, hdrRem && hdrRem.text.slice(-40));
  var capEl = textsOf(pages[0]).filter(function (e) { return e.text.indexOf('cap000') !== -1; })[0];
  check('199-char caption: at most 2 lines, ends with "…"', capEl && capEl.text.split('\n').length <= 2 && /…$/.test(capEl.text), capEl && J(capEl.text.slice(-30)));
  check('notes only after the photo area: not on the strip/footer (see frame check)', !pr2.length);
});

section('REV 02 pdf_head; REV 03/6 sweep time limit; REV 03/7 stale RUNNING', function () {
  var w = world5(), rep = fresh(w);
  check('pdf_head blank by default', J(w.get(rep).pdf_head) === J({ project: '', contract_no: '' }), J(w.get(rep).pdf_head));
  w.cfg('pdf_project', 'Project X'); w.cfg('pdf_contract_no', '007');
  check('pdf_head from CONFIG, as strings', J(w.get(rep).pdf_head) === J({ project: 'Project X', contract_no: '007' }), J(w.get(rep).pdf_head));

  var w2 = world5(), r2 = done(w2);
  w2.tick(6 * 60000);
  var r3 = fresh(w2); must(submit5(w2, r3));                  /* 4 rows to send */
  w2.onSend = function () { w2.tick(30000); };               /* 2 min of sending */
  w2.sweep();
  w2.onSend = null;
  check('sweep: more than 90 s of sending -> no PDF in this run', !w2.exports.length && w2.jobs(r2)[0].status === 'PENDING', J([w2.exports.length, w2.jobs(r2)[0].status]));
  w2.sweep();
  check('... the next run builds it', w2.exports.length === 1, w2.exports.length);

  var w3 = world5(), r4 = fresh(w3), ids = [];
  for (var i = 0; i < 10; i++) ids.push(w3.addUser('CONTRACTOR', 'ACTIVE', { company_id: 'C_CT', full_name: 'Slow ' + i }).id);
  for (var j = 0; j < 14; j++) must(watch(w3, w3.addUser('VIEWER', 'ACTIVE', { company_id: 'C_OW', full_name: 'V ' + j }), 'ALL'));
  must(w3.rpc('reportSignersSet', w3.vA.token, { report_id: r4.report_id, sinopec: ids, ptt: [w3.ow.id] }));
  must(submit5(w3, r4));                                      /* 48 rows */
  var start = 0;
  w3.onSend = function () { w3.tick(30000); };
  w3.sweep();
  w3.onSend = null;
  var left = w3.nlog(r4).filter(function (x) { return x.status === 'PENDING'; }).length;
  var stuck = w3.nlog(r4).filter(function (x) { return x.status === 'SENDING'; }).length;
  check('sweep stops sending after about 3 min and leaves nothing half-claimed', left > 0 && stuck === 0, J({ pending: left, sending: stuck, sent: w3.line.length + w3.mail.length }));

  var w4_ = world5(), r5 = done(w4_);
  w4_.set4('JOBS', 'report_id', r5.report_id, 'status', 'RUNNING');
  w4_.set4('JOBS', 'report_id', r5.report_id, 'attempts', 3);
  w4_.set4('JOBS', 'report_id', r5.report_id, 'updated_at', w4_.g.nowIso_());
  w4_.props.TELEGRAM_BOT_TOKEN = 't'; w4_.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  w4_.sweepLater(11);
  check('REV 03/7: a dead 3rd attempt runs the final-failure steps (Telegram, admin_alert, completed)', w4_.jobs(r5)[0].status === 'FAILED' && w4_.tg.length === 1 && w4_.nlog(r5).some(function (x) { return x.event === 'admin_alert'; }) && w4_.nlog(r5).some(function (x) { return x.event === 'completed'; }), J([w4_.jobs(r5)[0].status, w4_.tg.length]));
});

section('races: reopen + new completion during a build; lost result writes', function () {
  var w = world5(), rep = done(w), hit = false;
  w.onOpen = function () {
    if (hit) return;
    hit = true;
    must(reasonCall(w, 'reportReopen', rep));
    must(submit5(w, rep)); must(sign5(w, rep, w.ct)); w.tick(); must(sign5(w, rep, w.ow));
  };
  var o = w.pdf('pdfBuild', rep);
  w.onOpen = null;
  check('rev 0 build finishing after rev 1 completed stores nothing', !String(w.rowR(rep).pdf_file_id) && !w.pdfFiles().length && !w.nlog(rep).some(function (x) { return x.event === 'completed'; }), J([o, w.pdfFiles().map(function (f) { return f.name; })]));
  check('... old job CANCELLED, new job PENDING', J(w.jobs(rep).map(function (j) { return j.status; })) === J(['CANCELLED', 'PENDING']), J(w.jobs(rep).map(function (j) { return j.status; })));
  must(w.pdf('pdfBuild', rep));
  check('... the next build makes _R1.pdf', w.pdfFiles().length === 1 && /_R1\.pdf$/.test(w.pdfFiles()[0].name), J(w.pdfFiles().map(function (f) { return f.name; })));

  var w2 = world5(), r2 = done(w2);
  w2.props.TELEGRAM_BOT_TOKEN = 't'; w2.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  w2.set4('JOBS', 'report_id', r2.report_id, 'attempts', 2);
  w2.onOpen = function () { w2.onOpen = null; must(reasonCall(w2, 'reportReopen', r2)); throw new Error('Service error: Slides'); };
  w2.pdf('pdfBuild', r2);
  check('3rd try fails while reopened: no "completed" notice for the dead completion', !w2.nlog(r2).some(function (x) { return /completed|pdf_ready/.test(x.event); }) && !w2.tmpFiles().length, J(w2.nlog(r2).map(function (x) { return x.event; })));
  check('... and no "PDF could not be made" Telegram for a reopened report', !w2.tg.some(function (t) { return /PDF/.test(t); }), J(w2.tg));

  var w3 = breakable(world5()), r3 = fresh(w3);
  must(submit5(w3, r3));
  w3.onSend = function () { w3.fail4 = { tab: 'NOTIFY_LOG', kind: 'all' }; };
  var res = w3.flush(r3);
  w3.onSend = null; w3.fail4 = null;
  var keys = w3.line.map(function (m) { return m.headers['X-Line-Retry-Key']; }).sort();
  check('result write fails: the call errors, rows stay SENDING, lock released', !res.ok && w3.nlog(r3).every(function (x) { return x.status === 'SENDING'; }) && w3.locks.held === 0, J([res, w3.nlog(r3).map(function (x) { return x.status; })]));
  w3.sweepLater(1);
  check('... not re-sent within 10 minutes', w3.line.length === 2 && w3.mail.length === 2, J([w3.line.length, w3.mail.length]));
  w3.net.lineCode = 409;
  w3.sweepLater(11);
  check('... re-sent after 10 min with the SAME LINE retry keys, then SENT', w3.line.length === 4 && J(w3.line.slice(2).map(function (m) { return m.headers['X-Line-Retry-Key']; }).sort()) === J(keys) && w3.nlog(r3).every(function (x) { return x.status === 'SENT'; }), J(w3.nlog(r3).map(function (x) { return x.status; })));

  var w4_ = world5(), r4 = done(w4_);
  must(w4_.pdf('pdfBuild', r4));
  var page1 = w4_.pdfPages(r4)[0], gif = imagesOf(page1).filter(isGif)[0];
  function qrOf(url) { var q = w4_.g.qrLib_()(0, 'M'); q.addData(url); q.make(); return { b64: q.createDataURL(8, 32).split(',')[1], n: q.getModuleCount() }; }
  var want = qrOf(w4_.g.qrUrl_(w4_.rowR(r4)));
  check('QR on the page = library output for this report qr_url, level M (picture not decoded)', bytesB64(gif.bytes) === want.b64);
  check('QR quiet zone: picture is (modules + 8) x 8 px', gif.iw === (want.n + 8) * 8 && gif.ih === gif.iw, J([gif.iw, want.n]));
});

section('time budget: a slow build sends nothing itself', function () {
  var w = world5(), rep = done(w);
  w.onOpen = function () { w.onOpen = null; w.tick(160000); };
  var n = w.line.length + w.mail.length;
  must(w.pdf('pdfBuild', rep));
  var mine = function () { return w.nlog(rep).filter(function (x) { return x.event === 'completed'; }); };
  check('build over 150 s: PDF stored, "completed" rows left PENDING, nothing sent in this run', !!String(w.rowR(rep).pdf_file_id) && mine().length > 0 && mine().every(function (x) { return x.status === 'PENDING' || x.status === 'SKIPPED_NOT_FRIEND'; }) && w.line.length + w.mail.length === n, J([mine().map(function (x) { return x.status; }), w.line.length + w.mail.length - n]));
  w.sweepLater();
  check('... the next sweep sends them', mine().every(function (x) { return x.status !== 'PENDING' && x.status !== 'SENDING'; }) && w.line.length + w.mail.length > n, J(mine().map(function (x) { return x.status; })));
});

/* ---------- REV 04 test switch (T36) ---------- */
var FNS = ['testVendor', 'testSinopec', 'testPtt', 'testAdmin', 'testEnd'];
var ROLE_OF, C_SI, C_PT;
function switchWorld() {
  var w = world5();
  w.addCompany('C_TV', 'TestVendor', 'TESTV', 'VENDOR');
  var seeded = function (n) { return String(w.rows('COMPANIES').filter(function (c) { return String(c.company_name) === n; })[0].company_id); };
  C_SI = seeded('Sinopec'); C_PT = seeded('PTT');                /* runSetup seeds these two */
  ROLE_OF = { testVendor: ['VENDOR', 'VENDOR', 'C_TV'], testSinopec: ['CONTRACTOR', 'CONTRACTOR', C_SI], testPtt: ['OWNER', 'OWNER', C_PT], testAdmin: ['ADMIN', 'OWNER', C_PT], testEnd: ['ADMIN', 'OWNER', C_PT] };
  w.set('USERS', 'user_id', w.admin.id, 'email', 'boss@x.test');
  w.set('USERS', 'user_id', w.admin.id, 'party', 'OWNER');
  w.set('USERS', 'user_id', w.admin.id, 'company_id', C_PT);
  w.me = w.admin;
  w.run = function (fn, active, arg) {
    w.tick();
    w.who.active = active === undefined ? w.who.effective : active;
    try { var r = w.rpc(fn, arg); return r && r.ok === false ? String(r.err).split('\n')[0] : null; }
    finally { w.who.active = ''; }
  };
  w.user = function (id) { return w.rows('USERS').filter(function (u) { return String(u.user_id) === id; })[0]; };
  w.users = function (id) { return w.rows('USERS').filter(function (u) { return String(u.user_id) === id; }).length; };
  w.rs = function (rep, uid) { return w.rows('REPORT_SIGNERS').filter(function (x) { return String(x.report_id) === rep.report_id && String(x.user_id) === uid && String(x.deleted).toUpperCase() !== 'TRUE'; }); };
  w.state = function () { return J([w.tabs.USERS, w.tabs.REPORT_SIGNERS, w.tabs.REPORTS, w.tabs.WATCHERS, w.tabs.EVENT_LOG]); };
  return w;
}
function mine(w, opt) {                    /* a report of the tester (who must be VENDOR now), ready to submit */
  var rep = w.report(w.me);
  must(up(w, rep, {}, {}, w.me));
  must(w.rpc('rfiConfirm', w.me.token, { report_id: rep.report_id, rfi_no: 'RFI-77' }));
  must(w.rpc('reportSignersSet', w.me.token, { report_id: rep.report_id, sinopec: ['test-sinopec'], ptt: ['test-ptt'] }));
  return rep;
}
function mySubmit(w, rep) { return submit(w, rep, w.me, { png_b64: pngWH(600, 200, uuid()) }); }
function mySign(w, rep, decision, over) { var o = { png_b64: pngWH(600, 200, uuid()) }; Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; }); return sign(w, rep, w.me, decision, o); }

section('test switch: who may run it', function () {
  var w = switchWorld();
  check('five public functions, none takes an argument', FNS.every(function (f) { return typeof w.g[f] === 'function' && w.g[f].length === 0; }), J(FNS.map(function (f) { return typeof w.g[f] + '/' + (w.g[f] && w.g[f].length); })));
  must(w.rpc('watcherList', w.me.token, {}));
  var before = w.state();
  var callers = [['anonymous web-app call', ''], ['another signed-in Google user', 'someone@else.test']];
  callers.forEach(function (c) {
    FNS.forEach(function (f) { w.run(f, c[1], w.me.token); w.run(f, c[1]); });
    check(c[0] + ': all five change nothing (no row, no event)', w.state() === before);
  });
  check('... and made no test user', !w.user('test-sinopec') && !w.user('test-ptt'));
});

section('test switch: the tester', function () {
  var cases = [['no tester (email not in ADMIN_EMAILS)', function (w) { w.set('USERS', 'user_id', w.me.id, 'email', 'x@x.test'); }],
    ['two candidates', function (w) { w.set('USERS', 'user_id', w.vA.id, 'email', 'boss@x.test'); }],
    ['only match has no line_user_id', function (w) { w.set('USERS', 'user_id', w.me.id, 'line_user_id', ''); }],
    ['only match is deleted', function (w) { w.set('USERS', 'user_id', w.me.id, 'deleted', 'TRUE'); }]];
  cases.forEach(function (c) {
    var w = switchWorld(); c[1](w);
    var before = w.state(), threw = FNS.every(function (f) { return !!w.run(f); });
    check(c[0] + ': all five throw, nothing changed', threw && w.state() === before);
  });
  var w2 = switchWorld();
  w2.set('COMPANIES', 'company_id', 'C_TV', 'status', 'DISABLED');
  var u0 = J(w2.user(w2.me.id));
  check('TestVendor not ACTIVE: testVendor throws, tester unchanged', !!w2.run('testVendor') && J(w2.user(w2.me.id)) === u0);
  w2.set('COMPANIES', 'company_id', C_SI, 'company_name', 'Renamed');
  check('Sinopec company not found: testSinopec throws, tester unchanged', !!w2.run('testSinopec') && J(w2.user(w2.me.id)) === u0);
});

section('test switch: roles, test users, reruns, other people', function () {
  var w = switchWorld();
  var others = function () { return J(w.rows('USERS').filter(function (u) { return [w.me.id, 'test-sinopec', 'test-ptt'].indexOf(String(u.user_id)) === -1; })); };
  var o0 = others(), mark = w.writes.length, logMark = w.logs.length;
  must(w.rpc('watcherList', w.me.token, {}));
  check('testVendor runs from the editor', !w.run('testVendor'));
  check('works at once: the old session is no longer ADMIN', isErr(w.rpc('watcherList', w.me.token, {}), 'Forbidden'));
  FNS.slice(0, 4).concat(FNS.slice(0, 4)).forEach(function (f) {
    var e = w.run(f), u = w.user(w.me.id), want = ROLE_OF[f];
    check(f + ' sets role / party / company, status stays ACTIVE', !e && u.role === want[0] && u.party === want[1] && String(u.company_id) === want[2] && u.status === 'ACTIVE', J([String(e), u.role, u.party, u.company_id]));
  });
  var si = w.user('test-sinopec'), pt = w.user('test-ptt');
  check('two test users, never doubled', w.users('test-sinopec') === 1 && w.users('test-ptt') === 1);
  check('their names, roles, ACTIVE', si.full_name === 'TEST Sinopec signer' && si.role === 'CONTRACTOR' && si.status === 'ACTIVE' && pt.full_name === 'TEST PTT signer' && pt.role === 'OWNER' && pt.status === 'ACTIVE', J([si, pt]));
  check('no line_user_id, no LINE, the tester email', [si, pt].every(function (u) { return !String(u.line_user_id) && String(u.line_friend).toUpperCase() !== 'TRUE' && String(u.email).replace(/^'/, '') === 'boss@x.test'; }), J([si, pt]));
  check('no other user row changed', others() === o0);
  check('every write under the lock', w.writes.slice(mark).filter(function (x) { return /USERS|REPORT_SIGNERS|WATCHERS/.test(x.tab) && !x.lock; }).length === 0 && w.locks.held === 0);
  check('EVENT_LOG test_switch written', w.rows('EVENT_LOG').filter(function (e) { return J(e).indexOf('test_switch') !== -1; }).length >= 9);
  var said = w.logs.slice(logMark).join('\n');
  check('log has no email, user id, LINE id or company id', !/@|test-sinopec|test-ptt|Uline|C_TV/.test(said) && [w.me.id, C_SI, C_PT].every(function (x) { return said.indexOf(x) === -1; }), said.slice(0, 400));
});

section('test switch: signer rows, whole run, testEnd', function () {
  var w = switchWorld(), foreign = fresh(w);
  must(submit5(w, foreign));                                    /* someone else's report, waiting for Sinopec */
  if (w.run('testVendor')) throw new Error('testVendor failed');
  var a = mine(w), b = mine(w), d = mine(w);
  must(mySubmit(w, a)); must(mySubmit(w, b));
  var fr = J(w.rows('REPORT_SIGNERS').filter(function (x) { return String(x.report_id) === foreign.report_id; }));
  var rep0 = J(w.tabs.REPORTS);
  w.run('testPtt');
  check('testPtt adds nothing while the reports wait for Sinopec', !w.rs(a, w.me.id).length && !w.rs(b, w.me.id).length);
  w.run('testSinopec'); w.run('testSinopec');
  check('testSinopec: tester picked once on each waiting own report', [a, b].every(function (r) { var x = w.rs(r, w.me.id); return x.length === 1 && x[0].step === 'SINOPEC'; }), J([w.rs(a, w.me.id), w.rs(b, w.me.id)]));
  check('... not on the draft, not on the other vendor report; no report row changed', !w.rs(d, w.me.id).length && J(w.rows('REPORT_SIGNERS').filter(function (x) { return String(x.report_id) === foreign.report_id; })) === fr && J(w.tabs.REPORTS) === rep0);
  check('tester can sign as Sinopec', mySign(w, a).ok && mySign(w, b, 'REJECT', { comment: 'redo' }).ok);
  w.run('testPtt');
  check('testPtt: picked on the one now waiting for PTT only', w.rs(a, w.me.id).filter(function (x) { return x.step === 'PTT'; }).length === 1 && !w.rs(b, w.me.id).some(function (x) { return x.step === 'PTT'; }));
  check('tester can sign as PTT -> COMPLETED', mySign(w, a).ok && w.rowR(a).status === 'COMPLETED', J(w.rowR(a).status));
  w.run('testVendor');
  var again = mySubmit(w, b);
  check('rejected report resubmits although the tester is still in its Sinopec list', again.ok, J(again));
  var code = w.rpc('editCodeRequest', w.me.token, { report_id: b.report_id, reason: 'fix' });
  check('edit code request reaches TEST Sinopec signer by mail', code.ok && w.mail.some(function (m) { return m.to === 'boss@x.test' && /Code: \d{6}/.test(m.body); }), J(code));
  w.run('testAdmin');
  must(w.rpc('watcherSave', w.me.token, { user_id: 'test-sinopec', scope_type: 'ALL', scope_value: '' }));
  must(w.rpc('reportSignersSet', w.me.token, { report_id: foreign.report_id, sinopec: [w.ct.id, w.ct2.id], ptt: [w.ow.id] }));
  w.run('testVendor');
  var owners = J(w.rows('USERS').filter(function (u) { return [w.me.id, 'test-sinopec', 'test-ptt'].indexOf(String(u.user_id)) === -1; }));
  var reps = J(w.tabs.REPORTS), nSig = J(w.tabs.SIGNATURES);
  var e = w.run('testEnd'), u = w.user(w.me.id);
  check('testEnd from VENDOR: tester ADMIN / OWNER / PTT / ACTIVE, not deleted', !e && u.role === 'ADMIN' && u.party === 'OWNER' && String(u.company_id) === C_PT && u.status === 'ACTIVE' && String(u.deleted).toUpperCase() !== 'TRUE', J([String(e), u]));
  check('... and works as ADMIN at once with the same session', w.rpc('watcherList', w.me.token, {}).ok && w.rpc('userList', w.me.token, {}).ok);
  check('test users DISABLED + deleted', ['test-sinopec', 'test-ptt'].every(function (id) { var x = w.user(id); return x.status === 'DISABLED' && String(x.deleted).toUpperCase() === 'TRUE'; }));
  check('tester and test signer rows gone from own reports', [a, b, d].every(function (r) { return !w.rs(r, w.me.id).length && !w.rs(r, 'test-sinopec').length && !w.rs(r, 'test-ptt').length; }));
  check('other vendor report signers untouched; reports and signatures stay; other users unchanged', w.rs(foreign, w.ct.id).length === 1 && w.rs(foreign, w.ow.id).length === 1 && J(w.tabs.REPORTS) === reps && J(w.tabs.SIGNATURES) === nSig && J(w.rows('USERS').filter(function (x) { return [w.me.id, 'test-sinopec', 'test-ptt'].indexOf(String(x.user_id)) === -1; })) === owners);
  check('REV 05: testEnd leaves no live watcher row of a test user', !w.rows('WATCHERS').some(function (x) { return /^test-/.test(String(x.user_id)) && String(x.deleted).toUpperCase() !== 'TRUE'; }));
  var e2 = w.run('testEnd');
  check('testEnd twice is harmless', !e2 && w.user(w.me.id).role === 'ADMIN', String(e2));
  w.run('testVendor');
  check('a later test call revives the two users, still one row each', w.users('test-sinopec') === 1 && w.users('test-ptt') === 1 && ['test-sinopec', 'test-ptt'].every(function (id) { var x = w.user(id); return x.status === 'ACTIVE' && String(x.deleted).toUpperCase() !== 'TRUE'; }));
});

section('privacy and locks', function () {
  var w = world5(), rep = done(w);
  w.replies.length = 0; w.logs.length = 0;
  var out = [];
  function call(fn, u, d) { w.tick(); out.push(fn + ' ' + J(w.rpc(fn, u.token, d || { report_id: rep.report_id }))); }
  call('pdfStatus', w.vA); call('pdfBuild', w.vA); call('notifyFlush', w.vA); call('pdfEmail', w.vA);
  must(watch(w, w.vw, 'ALL'));
  call('watcherList', w.admin, {});
  var all = out.join('\n');
  check('replies hold no file id, mail address, phone, LINE id or token', !/DRVID|@secret|08999|Uline|LINETOKEN/.test(all), all.match(/.{0,60}(DRVID|@secret|08999|Uline|LINETOKEN).{0,40}/) && all.match(/.{0,60}(DRVID|@secret|08999|Uline|LINETOKEN).{0,40}/)[0]);
  var logs = w.logs.join('\n');
  check('console logs hold no token, EXEC_URL, QR token or address', !/LINETOKEN|SECRETDEPLOY|@secret/.test(logs) && logs.indexOf(String(w.rowR(rep).qr_token)) === -1, logs.slice(0, 300));
  check('no lock nested or left held', w.locks.bad === 0 && w.locks.held === 0, J(w.locks));
});

console.log('\n' + passes + ' passed, ' + fails + ' failed, ' + notes + ' note(s)');
process.exit(fails ? 1 : 0);
