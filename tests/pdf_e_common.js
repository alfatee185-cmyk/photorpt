/*
 * Day 7 REV 02 E (mockup A): a Slides fake that keeps colours / fill / border, and layout checks.
 * eval'ed after the day 5 prelude (needs world5, W, H, PAD, J, textsOf, imagesOf, isGif).
 * Written from docs/contracts/day7-interface.md; no internal names of Pdf.gs.
 */
var NAVY = '#0F2742', INK = '#111827', LABEL = '#64748B', SUB = '#475569', RULE = '#CBD5E1',
  GREEN = '#0B7A4B', GREEN_BG = '#E7F5EE', AMBER = '#92400E', AMBER_BG = '#FEF3C7', FOOTG = '#94A3B8';
var FONT = 'IBM Plex Sans Thai', M34 = 34;

/* ---------- recording Slides fake ---------- */
function realDims(bytes) {
  var b = Buffer.from(bytes.map(function (x) { return x & 255; }));
  var ok = (b[0] === 0x89 && b[1] === 0x50) || b.slice(0, 3).toString() === 'GIF' || (b[0] === 0xff && b[1] === 0xd8 && b[3] === 0xc0);
  return ok ? dims(bytes) : null;
}
function recorder(el, path, base) {
  return new Proxy(function () {}, { get: function (t, k) {
    if (k === 'then' || typeof k === 'symbol') return undefined;
    if (base && base.hasOwnProperty(k)) return base[k];
    return function () {
      el.ops.push({ p: path.concat(k), a: Array.prototype.slice.call(arguments) });
      return recorder(el, path.concat(k), null);
    };
  } });
}
function textApi(el, path) {
  var base = {
    setText: function (v) { el.text = String(v); return textApi(el, path); },
    appendText: function (v) { el.text += String(v); return textApi(el, path); },
    asString: function () { return el.text + '\n'; },
    asRenderedString: function () { return el.text + '\n'; },
    getLength: function () { return el.text.length + 1; },
    isEmpty: function () { return !el.text; },
    getRange: function () { return textApi(el, path); },
    getTextStyle: function () { if (!el.text) throw new Error('The object (…) has no text.'); return recorder(el, path.concat('getTextStyle'), null); }
  };
  return recorder(el, path, base);
}
slidesDoc = function () {
  var doc = { slides: [], saved: false };
  function newSlide() {
    var s = { els: [] };
    function make(o) {
      o.ops = []; s.els.push(o); doc.saved = false;
      var base = {
        getLeft: function () { return o.l; }, getTop: function () { return o.t; },
        getWidth: function () { return o.w; }, getHeight: function () { return o.h; },
        setLeft: function (v) { o.l = v; return api; }, setTop: function (v) { o.t = v; return api; },
        setWidth: function (v) { o.w = v; return api; }, setHeight: function (v) { o.h = v; return api; },
        scaleWidth: function (k) { o.w *= k; return api; }, scaleHeight: function (k) { o.h *= k; return api; },
        getInherentWidth: function () { return o.iw * 0.75; }, getInherentHeight: function () { return o.ih * 0.75; },
        remove: function () { s.els.splice(s.els.indexOf(o), 1); },
        getText: function () { return textApi(o, ['getText']); }
      };
      var api = recorder(o, [], base);
      return api;
    }
    function box(kind, l, t, wd, ht, text) { return make({ kind: kind, l: l || 0, t: t || 0, w: wd === undefined ? 100 : wd, h: ht === undefined ? 20 : ht, text: text || '' }); }
    s.api = chain({
      insertTextBox: function (text, l, t, wd, ht) { return box('text', l, t, wd, ht, String(text)); },
      insertShape: function (type, l, t, wd, ht) { return box('shape', l, t, wd, ht, ''); },
      insertLine: function (cat, x1, y1, x2, y2) { return make({ kind: 'line', l: Math.min(x1, x2), t: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), text: '' }); },
      insertImage: function (src, l, t, wd, ht) {
        if (!src || !src.getBytes) throw new Error('insertImage: not a blob');
        var bytes = src.getBytes(), d = realDims(bytes);
        if (!d) throw new Error('The image is corrupted or unsupported.');
        return make({ kind: 'image', bytes: bytes, iw: d[0], ih: d[1], text: '', l: l || 0, t: t || 0, w: wd === undefined ? d[0] * 0.75 : wd, h: ht === undefined ? d[1] * 0.75 : ht });
      },
      getPageElements: function () { return []; }, getShapes: function () { return []; }, getImages: function () { return []; },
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
};
snapshot = function (doc) {
  return doc.slides.map(function (s) {
    return s.els.map(function (e) {
      var o = { kind: e.kind, l: e.l, t: e.t, w: e.w, h: e.h, text: e.text, size: null, font: '', bold: false, color: null, align: 'START', valign: 'TOP', fill: null, line: null, weight: null, fillSet: false, lineSet: false };
      if (e.kind === 'image') { o.bytes = e.bytes; o.iw = e.iw; o.ih = e.ih; }
      e.ops.forEach(function (op) {
        var last = op.p[op.p.length - 1], p = op.p.join('.'), a = op.a[0], isBorder = /getBorder|getLineFill|^getLineFill/.test(p) || e.kind === 'line';
        if (last === 'setFontSize') o.size = a;
        else if (last === 'setFontFamily' || last === 'setFontFamilyAndWeight') o.font = a;
        else if (last === 'setBold') o.bold = !!a;
        else if (last === 'setForegroundColor') o.color = String(a).toUpperCase();
        else if (last === 'setParagraphAlignment') o.align = String(a);
        else if (last === 'setContentAlignment') o.valign = String(a);
        else if (last === 'setSolidFill') { if (isBorder) { o.line = String(a).toUpperCase(); o.lineSet = true; } else { o.fill = String(a).toUpperCase(); o.fillSet = true; } }
        else if (last === 'setTransparent') { if (isBorder) { o.line = null; o.lineSet = true; } else { o.fill = null; o.fillSet = true; } }
        else if (last === 'setWeight') { o.weight = a; }
      });
      return o;
    });
  });
};

/* ---------- reading a page ---------- */
function V(e) { return e.kind === 'text' ? { l: e.l + PAD, t: e.t + PAD, w: e.w - 2 * PAD, h: e.h - 2 * PAD } : { l: e.l, t: e.t, w: e.w, h: e.h }; }
function inkOf(e) { var v = V(e); v.h = Math.min(v.h, String(e.text).split('\n').length * e.size * 1.2); return v; }
function cross(a, b, tol) { tol = tol === undefined ? 0.5 : tol; return a.l < b.l + b.w - tol && b.l < a.l + a.w - tol && a.t < b.t + b.h - tol && b.t < a.t + a.h - tol; }
function near(a, b, tol) { return Math.abs(a - b) <= (tol === undefined ? 1 : tol); }
function byText(p, s) { return textsOf(p).filter(function (e) { return typeof s === 'string' ? e.text === s : s.test(e.text); }); }
function isSig(e) { return e.kind === 'image' && e.iw === 600 && e.ih === 200; }
function isLogo(e) { return e.kind === 'image' && e.iw === 300 && e.ih === 100; }
function photosE(p) { return imagesOf(p).filter(function (e) { return !isGif(e) && !isSig(e) && !isLogo(e); }); }
/* horizontal rules: a line, or a thin shape */
function hRules(p) {
  return p.filter(function (e) { return (e.kind === 'line' && e.h < 0.5) || (e.kind === 'shape' && e.h <= 2.5 && e.w > 100); })
    .map(function (e) { return { t: e.t, w: e.w, l: e.l, color: e.line || e.fill, weight: e.kind === 'line' ? e.weight : e.h }; });
}
function navyRules(p) { return hRules(p).filter(function (r) { return r.color === NAVY; }).sort(function (a, b) { return a.t - b.t; }); }
function stripTopOf(p) { var r = navyRules(p); return r.length ? r[r.length - 1].t : NaN; }
function footE(p) { return byText(p, /Content ID/)[0]; }

/* every page: header, chip, QR, rules, strip, footer, fonts, margins, overlaps */
function frameE(pages, row) {
  var hash = String(row.content_hash).slice(0, 12), out = [];
  pages.forEach(function (p, n) {
    var tag = 'p' + (n + 1);
    function bad(m) { out.push(tag + ' ' + m); }
    function one(s, size, bold, color, y) {
      var e = byText(p, s)[0];
      if (!e) { bad('missing text ' + s); return null; }
      if (e.size !== size || e.bold !== bold || (color && e.color !== color)) bad(String(s) + ' is ' + e.size + (e.bold ? ' bold ' : ' ') + e.color);
      if (y !== undefined && !near(V(e).t, y, 3)) bad(String(s) + ' y ' + Math.round(V(e).t) + ' want ' + y);
      return e;
    }
    var title = one('Inspection Photo Report', 19, true, NAVY, 37);
    var no = one(row.report_no, 9.5, true, NAVY, 64);
    var rev = one(/^Rev \d+$/, 8.5, false, LABEL);
    if (no && rev && !(near(V(rev).t, V(no).t, 4) && V(rev).l > V(no).l)) bad('Rev n not right of the report no');
    var chipText = one('COMPLETED', 7.5, true, GREEN);
    var chip = p.filter(function (e) { return e.kind === 'shape' && e.fill === GREEN_BG; })[0];
    var qr = imagesOf(p).filter(isGif);
    if (qr.length !== 1 || !near(qr[0].w, 72, 0.1) || !near(qr[0].h, 72, 0.1) || !near(qr[0].t, 22) || !near(qr[0].l + qr[0].w, W - M34)) bad('QR ' + J(qr.map(function (q) { return [q.l, q.t, q.w, q.h].map(Math.round); })));
    if (!chip || !near(chip.w, 80) || !near(chip.h, 18) || (qr[0] && chip.l + chip.w > qr[0].l - 2)) bad('COMPLETED chip box ' + J(chip && [chip.l, chip.t, chip.w, chip.h]));
    if (chip && chipText && !cross(V(chipText), chip, 0)) bad('COMPLETED text not on its box');
    var navy = navyRules(p);
    if (navy.length < 2) bad('navy rules ' + navy.length);
    else {
      if (!near(navy[0].t, 100) || !near(navy[0].w, W - 2 * M34) || !near(navy[0].weight, 1.6, 0.2)) bad('header rule ' + J(navy[0]));
      if (!near(navy[navy.length - 1].weight, 1.6, 0.2) || !near(navy[navy.length - 1].w, W - 2 * M34)) bad('strip rule ' + J(navy[navy.length - 1]));
    }
    if (p.some(function (e) { return e.kind === 'shape' && e.h > 3 && (e.fill === NAVY || e.fill === '#1F3A5F'); })) bad('a navy colour bar');
    if (p.some(function (e) { return e.kind === 'shape' && e.fill === '#F3F4F6'; })) bad('grey photo cells');
    /* sign-off strip */
    var st = stripTopOf(p), parties = ['VENDOR / SUBCONTRACTOR', 'SINOPEC', 'PTT / WTL'].map(function (s) { var e = byText(p, s)[0]; if (!e || e.size !== 6.5 || e.color !== LABEL) bad('party label ' + s); return e; });
    if (parties.every(Boolean)) {
      if (!(V(parties[0]).l < V(parties[1]).l && V(parties[1]).l < V(parties[2]).l && near(V(parties[0]).t, V(parties[2]).t) && V(parties[0]).t > st)) bad('party labels not in 3 columns under the rule');
      var colW = V(parties[1]).l - V(parties[0]).l;
      byText(p, /^(Submitted|Accept|Accept with comment)$/).forEach(function (d) {
        if (!near(d.size, 6.8, 0.05) || !d.bold || d.color !== GREEN || V(d).t < st) bad('decision ' + d.text + ' ' + d.size + ' ' + d.color);
        if (d.align !== 'END' && V(d).l < V(parties[0]).l + 40) bad('decision not on the right: ' + d.text);
      });
      imagesOf(p).filter(isSig).forEach(function (s) {
        var k = Math.max(0, Math.min(2, Math.round((s.l - V(parties[0]).l) / colW)));
        if (s.w > 90.5 || s.h > 30.5) bad('signature ' + Math.round(s.w) + 'x' + Math.round(s.h));
        if (Math.abs((s.w / s.h) / (s.iw / s.ih) - 1) > 0.02) bad('signature stretched');
        if (s.w < 89.5 && s.h < 29.5) bad('signature not as large as fits');
        if (!near(s.l, V(parties[k]).l, 4)) bad('signature not left aligned: ' + Math.round(s.l) + ' vs ' + Math.round(V(parties[k]).l));
      });
    }
    var dividers = p.filter(function (e) { return (e.kind === 'line' && e.w < 0.5 || e.kind === 'shape' && e.w <= 1.5) && e.t >= st - 1 && e.h > 30; });
    if (dividers.length !== 2) bad('column divider lines ' + dividers.length);
    /* footer */
    var f = footE(p), pg = byText(p, new RegExp('^Page ' + (n + 1) + ' of ' + pages.length + '$'))[0];
    if (!f) bad('no footer');
    else {
      var fx = f.text.replace(/\s+/g, ' ').trim();
      if (fx !== row.report_no + ' Rev ' + (Number(row.rev) || 0) + ' Content ID ' + hash) bad('footer left "' + fx + '"');
      if (f.size !== 6.5 || f.color !== FOOTG) bad('footer left ' + f.size + ' ' + f.color);
    }
    if (!pg) bad('no "Page ' + (n + 1) + ' of ' + pages.length + '"');
    else if (pg.size !== 7 || !pg.bold || pg.color !== SUB || (f && !near(V(pg).t, V(f).t, 3)) || (pg.align !== 'END' && V(pg).l < W / 2)) bad('page number ' + pg.size + ' ' + pg.color + ' ' + pg.align);
    /* general */
    textsOf(p).forEach(function (e) {
      if (e.font !== FONT) bad('font "' + e.font + '" on ' + e.text.slice(0, 15));
      if (!e.color) bad('no text colour on ' + e.text.slice(0, 15));
    });
    p.forEach(function (e) {
      var v = e.kind === 'text' ? inkOf(e) : V(e);
      if (v.l < M34 - 1 || v.l + v.w > W - M34 + 1 || v.t < 18 || v.t + v.h > H - 14) bad('outside the margins: ' + e.kind + ' ' + (e.text || '').slice(0, 15) + ' ' + [v.l, v.t, v.w, v.h].map(Math.round));
      if (e.kind === 'shape' && (!e.fillSet || !e.lineSet)) bad('shape without explicit fill and border (Slides draws its default) at ' + Math.round(e.t));
    });
    var tx = textsOf(p);
    tx.forEach(function (a, i) {
      tx.forEach(function (b, j) { if (j > i && cross(inkOf(a), inkOf(b))) bad('texts overlap: ' + a.text.slice(0, 18) + ' / ' + b.text.slice(0, 18)); });
      imagesOf(p).forEach(function (im) {
        if (cross(inkOf(a), im) && !(a.color === AMBER)) bad('text on a picture: ' + a.text.slice(0, 18));
      });
    });
  });
  return out;
}

/* ---------- scenarios ---------- */
var P = [900, 1200], L = [1200, 900];
var LONG_CAP = 'งานเชื่อมแนวท่อส่งก๊าซธรรมชาติช่วง KP12+345 ถึง KP12+500 ตรวจสอบรอยเชื่อมด้วยสายตาก่อนทำ NDT พื้นผิวทำความสะอาดแล้วแต่พบสะเก็ดเชื่อมเล็กน้อยบริเวณด้านล่าง';
var SHORT_CAPS = ['งานเชื่อมแนว W-12 ก่อนทำ NDT ผิวแนวเชื่อมทำความสะอาดแล้ว', 'Nameplate อุปกรณ์ BV5.10', 'เอกสาร ITP และ checklist หน้างาน', 'ตรวจระยะติดตั้งตามแบบ', 'พื้นผิวก่อนลงสี จุดที่ 1', 'พื้นผิวก่อนลงสี จุดที่ 2', 'พื้นผิวหลังเก็บงาน'];
function freshE(w, shapes, o) {
  o = o || {};
  var rep = w.report(w.vA, o.header);
  shapes.forEach(function (s, i) {
    var id = uuid(), cap = o.caps ? o.caps(i) : SHORT_CAPS[i % 7];
    must(up(w, rep, { photo_id: id, b64: jpegWH(s[0], s[1], id), thumb_b64: jpegWH(s[0] / 10, s[1] / 10, 't' + id) }, { caption: cap }));
  });
  var live = w.live(rep);
  live.forEach(function (p, i) { w.set4('PHOTOS', 'photo_id', p.photo_id, 'flag_reason', (o.flags && o.flags[i]) || ''); });
  (o.unreadable || []).forEach(function (i) {
    var row = w.row('PHOTOS', 'photo_id', live[i].photo_id), f = w.files[String(row.thumb_file_id)];
    f.bytes = Array.from(Buffer.from('not a picture at all'));
    Object.keys(w.cache || {}).forEach(function (k) { if (k.indexOf('TH_') !== -1) delete w.cache[k]; });
  });
  must(w.rpc('rfiConfirm', w.vA.token, { report_id: rep.report_id, rfi_no: o.rfi || 'RFI-CIV-0123' }));
  must(w.rpc('reportSignersSet', w.vA.token, { report_id: rep.report_id, sinopec: [w.ct.id], ptt: [w.ow.id] }));
  return rep;
}
function buildE(shapes, o) {
  o = o || {};
  var w = world5();
  Object.keys(o.cfg || {}).forEach(function (k) { w.cfg(k, o.cfg[k]); });
  if (!o.cfg || o.cfg.pdf_project === undefined) w.cfg('pdf_project', 'Fifth Transmission Pipeline Project Phase 2');
  if (o.logos) ['pdf_logo_left', 'pdf_logo_right'].forEach(function (k) {
    var f = w.nodes.SYS.api.createFile(w.g.Utilities.newBlob(Array.from(Buffer.from(pngWH(300, 100, k), 'base64')), 'image/png', k + '.png'));
    w.cfg(k, f.getId());
  });
  if (o.setup) o.setup(w);
  var rep = freshE(w, shapes, o);
  must(submit5(w, rep)); must(sign5(w, rep, w.ct, o.decision || 'ACCEPT', o.comment ? { comment: o.comment } : {})); must(sign5(w, rep, w.ow, 'ACCEPT'));
  if (o.dropPtt) {
    var tab = w.tabs.SIGNATURES, ip = tab[0].indexOf('party'), iv = tab[0].indexOf('voided_at');
    for (var k = 1; k < tab.length; k++) if (String(tab[k][ip]) === 'PTT') tab[k][iv] = '2026-12-12T00:00:00.000Z';
  }
  must(w.pdf('pdfBuild', rep));
  return { w: w, rep: rep, pages: w.pdfPages(rep), row: w.rowR(rep) };
}
function rep_(n, s) { var a = []; for (var i = 0; i < n; i++) a.push(s); return a; }
var LONG_HDR = { station_kp: 'BV5.10 KP123+456 ถึง KP124+000', title: 'ตรวจสอบรอยเชื่อมท่อส่งก๊าซธรรมชาติและการเคลือบผิวป้องกันการกัดกร่อนบริเวณสถานีควบคุม Visual inspection of weld joints and coating repair', system_package: 'SYS-05 Gas Metering and Regulating Station / PKG-283 ระบบวัดปริมาตรก๊าซ', remarks: 'หมายเหตุยาวมาก งานตรวจสอบครั้งนี้ดำเนินการร่วมกับผู้แทนเจ้าของโครงการ พบรายการที่ต้องแก้ไขสามรายการ และจะตรวจซ้ำในสัปดาห์หน้า รวมถึงเอกสารประกอบที่ยังไม่ครบถ้วน' };
var SCEN = {
  portrait7: { shapes: rep_(7, P), cols: 3, pages: 2, o: { flags: ['', '', '', 'no_gps'] } },
  mixed24: { shapes: rep_(6, L).concat(rep_(18, P)), cols: 3, pages: 4, o: { flags: ['old_file', '', '', '', '', '', 'no_gps,clock_skew,old_file', 'brand_new_flag'] } },
  landscape7: { shapes: rep_(7, L), cols: 2, pages: 2, o: { flags: ['', 'low_gps_accuracy'] } },
  half6: { shapes: [L, P, L, P, L, P], cols: 3, pages: 1 },
  mostlyL6: { shapes: [P, L, L, L, P, L], cols: 2, pages: 1 },
  unreadable6: { shapes: rep_(6, L), cols: 3, pages: 1, o: { unreadable: [0, 2, 4] } },
  one: { shapes: [L], cols: 2, pages: 1 },
  long7: { shapes: [P, P, P, L, P, P, P], cols: 3, pages: 2, o: { header: LONG_HDR, rfi: 'RFI-CIV-2026-000123-REV-B-RESUBMITTED', logos: true, cfg: { pdf_project: '5TP2 Fifth Transmission Pipeline Project Phase 2 โครงการท่อส่งก๊าซธรรมชาติบนบกเส้นที่ห้า', pdf_contract_no: 'PTT-5TP2-EPC-2026-000123/A' }, caps: function () { return LONG_CAP; }, flags: ['no_gps,low_gps_accuracy,clock_skew,old_file', 'no_gps', '', 'clock_skew,old_file'], decision: 'ACCEPT_COMMENT', comment: 'แก้ไขแล้ว',
    setup: function (w) {
      w.set4('COMPANIES', 'company_id', 'C_VA', 'company_name', 'บริษัท ผู้รับเหมาช่วงงานท่อและโยธาภาคตะวันออกเฉียงเหนือ จำกัด (มหาชน)');
      w.set4('USERS', 'user_id', w.vA.id, 'full_name', 'Teerachai Pratoomtiuang-Wongsawatdiwattana Na Ayutthaya');
      w.set4('USERS', 'user_id', w.vA.id, 'position', 'Senior Quality Assurance and Quality Control Engineering Manager');
    } } },
  nosig: { shapes: rep_(3, P), cols: 3, pages: 1, o: { dropPtt: true } }
};
