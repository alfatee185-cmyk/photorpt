/*
 * Offline checks for Day 7 REV 02 section E: the PDF look (mockup A) and testPdfLook().
 * Usage: node tests/verify_day7_pdf.js [filter]     PDF_DUMP=<dir> also writes each scenario's page items as JSON
 * (verify_day7_pdf_png.py draws them with the real font). Fake Slides: it cannot show how Slides wraps or renders.
 */
var fs7 = require('fs'), path7 = require('path');
var d5 = fs7.readFileSync(path7.join(__dirname, 'verify_day5_backend.js'), 'utf8');
eval(d5.slice(0, d5.indexOf("section('setup, schema, public names'")));
var PAD = 7.2;
eval(fs7.readFileSync(path7.join(__dirname, 'pdf_e_common.js'), 'utf8'));
var SRCDIR = process.env.PHOTORPT_SRC || path7.join(__dirname, '..', 'src');
var DUMP = process.env.PDF_DUMP || '';
var built = {};
function get(name) {
  if (!built[name]) {
    built[name] = buildE(SCEN[name].shapes, SCEN[name].o);
    if (DUMP && built[name].pages) fs7.writeFileSync(path7.join(DUMP, name + '.json'), JSON.stringify(built[name].pages.map(function (p) {
      return p.map(function (e) { var o = {}; Object.keys(e).forEach(function (k) { if (k !== 'bytes') o[k] = e[k]; }); if (e.bytes && isGif(e)) o.gif = bytesB64(e.bytes); return o; });
    })));
  }
  return built[name];
}

/* "cell" of a photo page set: the size a photo of the majority shape gets */
function grid(b, name) {
  var sc = SCEN[name], out = { sizes: [], probs: [], cx: {}, rows: {} }, i = 0;
  b.pages.forEach(function (p, n) {
    photosE(p).forEach(function (e) { out.sizes.push({ e: e, page: n, i: i++, p: p }); });
  });
  return out;
}

Object.keys(SCEN).forEach(function (name) {
  section('E: ' + name, function () {
    var sc = SCEN[name], b = get(name);
    if (!b.pages) { check('a PDF was made', false); return; }
    /* grid size from the constant: tp may change the landscape grid (rows x cols) */
    var G = (b.w.g.PDF_GRIDS || {})[sc.cols === 3 ? 'portrait' : 'landscape'] || { cols: sc.cols, rows: 6 / sc.cols };
    var per = G.cols * G.rows, wantPages = Math.max(1, Math.ceil(sc.shapes.length / per));
    check('grid constant: portrait 3 x 2; landscape 2 columns', sc.cols === 3 ? G.cols === 3 && G.rows === 2 : G.cols === 2, J(G));
    check('pages = ' + wantPages, b.pages.length === wantPages, b.pages.length);
    var fr = frameE(b.pages, b.row);
    check('every page: header, chip, QR 72, rules, strip, footer, font, margins, no overlap', !fr.length, fr.length + ': ' + fr.slice(0, 6).join(' ; '));
    var g = grid(b, name);
    check('all photos drawn, in order', g.sizes.length === sc.shapes.length && g.sizes.every(function (x) { return bytesB64(x.e.bytes) === bytesB64(b.w.files[b.w.live(b.rep)[x.i].file_id].bytes); }), g.sizes.length + ' of ' + sc.shapes.length);
    if (g.sizes.length !== sc.shapes.length) return;
    check(per + ' per page', b.pages.every(function (p, n) { return photosE(p).length === Math.min(per, sc.shapes.length - per * n); }), J(b.pages.map(function (p) { return photosE(p).length; })));
    var sq = g.sizes.filter(function (x) { return Math.abs((x.e.w / x.e.h) / (x.e.iw / x.e.ih) - 1) > 0.01; });
    check('no photo stretched or cropped', !sq.length, sq.length);
    /* the cell: one width and one height per report, from the largest photo of each direction */
    var cellW = Math.max.apply(null, g.sizes.map(function (x) { return x.e.w; })), cellH = Math.max.apply(null, g.sizes.map(function (x) { return x.e.h; }));
    var byShape = {};
    g.sizes.forEach(function (x) { (byShape[x.e.iw + 'x' + x.e.ih] = byShape[x.e.iw + 'x' + x.e.ih] || []).push(x.e); });
    check('same shape = same size on every page', Object.keys(byShape).every(function (k) { return byShape[k].every(function (e) { return near(e.w, byShape[k][0].w, 0.5) && near(e.h, byShape[k][0].h, 0.5); }); }), J(Object.keys(byShape).map(function (k) { return byShape[k].map(function (e) { return Math.round(e.w) + 'x' + Math.round(e.h); }); })));
    var cx = {}, cy = {};
    g.sizes.forEach(function (x) { cx[Math.round(x.e.l + x.e.w / 2)] = 1; cy[Math.round(x.e.t + x.e.h / 2)] = 1; });
    var cols = Object.keys(cx).map(Number).sort(function (a, b) { return a - b; }), rows = Object.keys(cy).map(Number).sort(function (a, b) { return a - b; });
    var tops = {};
    g.sizes.forEach(function (x) { tops[Math.round(x.e.t)] = 1; });
    if (sc.shapes.length >= per) check('grid is ' + sc.cols + ' columns x ' + G.rows + ' rows, every photo top-aligned in its row', cols.length === sc.cols && Object.keys(tops).length === G.rows, J([cols, Object.keys(tops)]));
    /* cells are full columns (gutter 12); a photo limited by height is narrower and centred left-right in its column */
    var pitchW = (W - 2 * M34 - (sc.cols - 1) * 12) / sc.cols, mis = [];
    g.sizes.forEach(function (x) {
      var c = x.e.l + x.e.w / 2, want = M34 + (x.i % sc.cols) * (pitchW + 12) + pitchW / 2;
      if (!near(c, want, 1.5)) mis.push((x.i + 1) + ': centre ' + Math.round(c) + ' want ' + Math.round(want));
      if (x.e.w > pitchW + 0.5) mis.push((x.i + 1) + ': wider than the column');
    });
    check('each photo centred in its column (gutter 12), order left to right', !mis.length, mis.slice(0, 4).join(' ; '));
    var st = [], cap = [];
    g.sizes.forEach(function (x) {
      var p = x.p, e = x.e, num = byText(p, (x.i + 1 < 10 ? '0' : '') + (x.i + 1))[0];
      if (e.t < navyRules(p)[0].t + 30 || e.t + e.h > stripTopOf(p) - 8) st.push(x.i + 1);
      var framed = (e.line === RULE && near(e.weight, 0.5, 0.05)) || p.some(function (s) { return s.kind === 'shape' && s.line === RULE && near(s.weight, 0.5, 0.05) && s.fill === null && near(s.l, e.l) && near(s.t, e.t) && near(s.w, e.w) && near(s.h, e.h); });
      if (!framed) cap.push((x.i + 1) + ' no 0.5 ' + RULE + ' border around the photo');
      if (!num) { cap.push((x.i + 1) + ' no number'); return; }
      if (num.size !== 8 || !num.bold || num.color !== NAVY) cap.push((x.i + 1) + ' number style ' + num.size + ' ' + num.color);
      var gap = V(num).t - (e.t + e.h);
      var blind = ((sc.o && sc.o.unreadable) || []).indexOf(x.i) !== -1;   /* shape unknown at layout time */
      if (blind && gap > 8) note('unreadable thumbnail: caption right under photo ' + (x.i + 1), false, Math.round(gap) + ' pt below');
      else if (gap < -0.5 || gap > 8) cap.push((x.i + 1) + ' number ' + Math.round(gap) + ' pt below the photo (right under it)');
      var c = textsOf(p).filter(function (t) { return t !== num && near(V(t).t, V(num).t, 1.5) && V(t).l > V(num).l && V(t).l < V(num).l + 30; })[0];
      var want = sc.o && sc.o.caps ? sc.o.caps(x.i) : SHORT_CAPS[x.i % 7];
      if (!c) { cap.push((x.i + 1) + ' no caption'); return; }
      var lines = c.text.split('\n');
      if (c.size !== 8 || c.bold || c.color !== INK || lines.length > 2) cap.push((x.i + 1) + ' caption style/lines ' + lines.length);
      var got = lines.join('').replace(/\s/g, ''), all = want.replace(/\s/g, '');
      if (!(got === all || (/…$/.test(got) && all.indexOf(got.slice(0, -1)) === 0))) cap.push((x.i + 1) + ' caption "' + got.slice(0, 30) + '"');
    });
    check('photos between the details and the sign strip', !st.length, J(st));
    check('border, "01" number and caption (max 2 lines, "…") under each photo', !cap.length, cap.slice(0, 5).join(' ; '));
    /* flag chips */
    var flags = (sc.o && sc.o.flags) || [], words = { no_gps: 'No GPS', low_gps_accuracy: 'GPS not accurate', clock_skew: 'Phone clock is wrong', old_file: 'Older photo' }, ch = [], nChip = 0;
    g.sizes.forEach(function (x) {
      var e = x.e, want = (flags[x.i] || '').split(',').filter(Boolean).map(function (k) { return words[k] || k; }).join(', ');
      var boxes = x.p.filter(function (s) { return s.kind === 'shape' && s.fill === AMBER_BG && cross(s, e, 0); });
      var txt = textsOf(x.p).filter(function (t) { return t.color === AMBER && cross(inkOf(t), e, 0); });
      if (!want) { if (boxes.length || txt.length) ch.push((x.i + 1) + ': chip without a flag'); return; }
      nChip++;
      var got = txt.map(function (t) { return t.text; }).join(' ').replace(/\s+/g, ' ');
      if (boxes.length !== 1 || !txt.length) { ch.push((x.i + 1) + ': no chip'); return; }
      var bx = boxes[0];
      if (got !== want && !(/…$/.test(got) && want.indexOf(got.slice(0, -1).trim()) === 0)) ch.push((x.i + 1) + ': words "' + got + '"');
      if (/…$/.test(got)) ch.push((x.i + 1) + ': NOTE words clipped "' + got + '"');
      if (txt.some(function (t) { return !near(t.size, 6.5, 0.05) || !t.bold; })) ch.push((x.i + 1) + ': chip text style');
      if (bx.l < e.l - 0.5 || bx.l + bx.w > e.l + e.w + 0.5 || bx.t < e.t - 0.5) ch.push((x.i + 1) + ': chip outside the photo');
      if (e.l + e.w - (bx.l + bx.w) > 8 || bx.t - e.t > 8) ch.push((x.i + 1) + ': chip not at the top right');
      if (bx.t + bx.h > e.t + e.h * 0.75) ch.push((x.i + 1) + ': chip reaches the burned-in stamp');
      txt.forEach(function (t) { var v = inkOf(t); if (v.l < bx.l - 1 || v.l + v.w > bx.l + bx.w + 1 || v.t < bx.t - 1 || v.t + v.h > bx.t + bx.h + 2) ch.push((x.i + 1) + ': chip text outside its box'); });
    });
    var amber = b.pages.reduce(function (s, p) { return s + p.filter(function (e) { return e.kind === 'shape' && e.fill === AMBER_BG; }).length; }, 0);
    check('amber chip only on flagged photos, top right, above the stamp', !ch.length && amber === nChip, ch.slice(0, 5).join(' ; ') + ' boxes ' + amber + '/' + nChip);
    var all = b.pages.map(pageText).join('\n');
    check('no date / GPS line under a photo', !/±/.test(all), '');
  });
});

section('E: same photo size on every page, between reports too', function () {
  var a = photosE(get('landscape7').pages[1])[0], o = photosE(get('one').pages[0])[0], f = photosE(get('landscape7').pages[0])[0];
  check('1-photo report and the lone 7th photo are not enlarged', a && o && f && near(a.w, f.w, 0.5) && near(o.w, f.w, 0.5) && near(o.h, f.h, 0.5), J([f, a, o].map(function (e) { return e && [Math.round(e.w), Math.round(e.h)]; })));
  var lone = photosE(get('portrait7').pages[1])[0], first = photosE(get('portrait7').pages[0])[0];
  check('7th portrait photo: same size and same top-left cell as photo 1', lone && near(lone.w, first.w, 0.5) && near(lone.h, first.h, 0.5) && near(lone.l, first.l, 0.5) && near(lone.t, first.t, 0.5));
});

section('E: details block', function () {
  var b = get('portrait7'), p = b.pages[0], need = ['STATION / KP', 'DISCIPLINE', 'INSPECTION DATE', 'VENDOR / SUB', 'INSPECTION ITEM', 'RFI NO', 'LOCATION'];
  var lab = need.map(function (s) { return byText(p, s)[0]; });
  check('the 7 labels, 6 pt grey', lab.every(function (e) { return e && e.size === 6 && e.color === LABEL; }), J(need.filter(function (s, i) { return !lab[i] || lab[i].size !== 6; })));
  if (lab.every(Boolean)) {
    var x = lab.map(function (e) { return V(e).l; }), y = lab.map(function (e) { return V(e).t; }), q = (W - 2 * M34) / 4;
    check('row 1 = 4 equal columns', [0, 1, 2, 3].every(function (k) { return near(x[k] - M34, k * q, 8) && near(y[k], y[0]); }), J(x.slice(0, 4).map(Math.round)));
    check('row 2: item (2 columns), RFI, location, 27 below', near(x[4], x[0]) && near(x[5], x[2]) && near(x[6], x[3]) && near(y[4] - y[0], 27, 2) && near(y[5], y[4]) && near(y[6], y[4]), J([x.slice(4).map(Math.round), y[4] - y[0]]));
  }
  check('project name upper case, 7.5 grey, y 26', byText(p, 'FIFTH TRANSMISSION PIPELINE PROJECT PHASE 2').some(function (e) { return e.size === 7.5 && e.color === LABEL && near(V(e).t, 26, 3); }));
  var val = byText(p, 'RFI-CIV-0123')[0];
  check('values 9 bold ink', val && val.size === 9 && val.bold && val.color === INK, J(val && [val.size, val.bold, val.color]));
  var s = pageText(p);
  check('SYSTEM / PACKAGE and CONTRACT NO absent when not set; no logos', s.indexOf('CONTRACT NO') === -1 && s.indexOf('SYSTEM / PACKAGE') === -1 && !imagesOf(p).some(isLogo));
  var lp = get('long7').pages[0], ls = pageText(lp);
  check('set: CONTRACT NO, SYSTEM / PACKAGE, both logos (<= 22 high, shape kept, left of the chip)', ls.indexOf('CONTRACT NO') !== -1 && ls.indexOf('SYSTEM / PACKAGE') !== -1 && get('long7').pages.every(function (p) {
    var lg = imagesOf(p).filter(isLogo), chip = p.filter(function (e) { return e.fill === GREEN_BG; })[0];
    return lg.length === 2 && lg.every(function (e) { return e.h <= 22.5 && Math.abs(e.w / e.h - 3) < 0.06 && chip && e.l + e.w <= chip.l + 0.5; });
  }), J(imagesOf(lp).filter(isLogo).map(function (e) { return [e.l, e.t, e.w, e.h].map(Math.round); })));
  check('long values are clipped with "…"', textsOf(lp).filter(function (e) { return /…$/.test(e.text) && V(e).t < 200; }).length >= 2, textsOf(lp).filter(function (e) { return /…$/.test(e.text); }).map(function (e) { return e.text.slice(-20); }).join(' | '));
  check('REMARKS: one line in the details, full text on the last page', byText(lp, 'REMARKS').length === 1 && pageText(get('long7').pages[1]).replace(/\s/g, '').indexOf('เอกสารประกอบที่ยังไม่ครบถ้วน') !== -1);
});

section('E: missing signature, names, comments', function () {
  var b = get('nosig'), p = b.pages[0];
  check('missing PTT signature -> "—", 2 signature images', byText(p, '—').length === 1 && imagesOf(p).filter(isSig).length === 2 && V(byText(p, '—')[0] || { l: 0, t: 0, w: 0, h: 0, kind: 'x' }).t > stripTopOf(p), J([byText(p, '—').length, imagesOf(p).filter(isSig).length]));
  var a = get('portrait7').pages[0];
  check('name 8.5 bold; "Position, Company" 7; date and time 7', byText(a, 'Somsak Sinopec').some(function (e) { return e.size === 8.5 && e.bold; }) && byText(a, /^.+, Contractor Co$/).some(function (e) { return e.size === 7; }) && byText(a, /^\d{2} Dec 2026 \d{2}:\d{2}$/).filter(function (e) { return e.size === 7 && V(e).t > stripTopOf(a); }).length === 3, pageText(a).slice(-250));
});

section('E: static', function () {
  var pdf = fs7.readFileSync(path7.join(SRCDIR, 'Pdf.gs'), 'utf8');
  check("one constant PDF_FONT = 'IBM Plex Sans Thai'", /var PDF_FONT = 'IBM Plex Sans Thai'/.test(pdf) && pdf.split('IBM Plex').length === 2 && pdf.indexOf('Sarabun') === -1 || /var PDF_FONT = 'IBM Plex Sans Thai'/.test(pdf) && !/setFontFamily\('/.test(pdf), 'see Pdf.gs');
});

/* ---------- wrapping / clipping (qa: long Thai was clipped too early) ---------- */
['segmenter', 'no segmenter'].forEach(function (mode) { section('E: wrap and clip, ' + mode, function () {
  var b = get('portrait7'), g = b.w.g;
  g.PDF_SEG = mode === 'segmenter' ? undefined : null;
  check('mode in force: ' + mode, !!g.thaiSegmenter_() === (mode === 'segmenter'));
  var TH = 'งานเชื่อมแนวท่อส่งก๊าซธรรมชาติช่วงนี้ตรวจสอบรอยเชื่อมด้วยสายตาก่อนทำการทดสอบพื้นผิวทำความสะอาดแล้วแต่พบสะเก็ดเชื่อมเล็กน้อยบริเวณด้านล่างของท่อและต้องแก้ไขให้เรียบร้อยก่อนส่งมอบงานให้ผู้ว่าจ้าง';
  var EN = ['inspection', 'nameplate', 'checklist', 'Vendor', 'PKG-283', 'BV5.10', 'coating'];
  var texts = [TH, 'BV5 ' + TH, 'จุดที่ 1 ' + TH, TH.slice(0, 60) + ' nameplate ' + TH.slice(60), 'ตรวจ inspection checklist ของงาน coating บริเวณ PKG-283 และ BV5.10 ' + TH + ' Vendor ' + TH,
    LONG_CAP, 'พิกัด 14.104251, 100.496803 ช่วง KP12+345 ถึง KP12+500 ' + TH, 'ที่นี่มีน้ำค้างอยู่ที่ฝั่งซ้ายเมื่อเช้านี้ ' + TH, 'ก่อนลงสี 😀 หลังลงสี ' + TH, 'short', ''];
  var bad = { lost: [], wide: [], mark: [], lead: [], word: [], thin: [], early: [], clip: [] };
  [[8, 160 - 18], [8, 250 - 18], [8, 527], [9, 125], [6.5, 100]].forEach(function (z) {
    var size = z[0], w = z[1], room = w * 0.94;
    texts.forEach(function (t, ti) {
      [false, true].forEach(function (bold) {
        var tag = ti + '@' + size + '/' + w + (bold ? 'b' : ''), one = t.replace(/\s+/g, ' ').trim();
        var lines = g.wrapText_(one, size, w, bold);
        if (lines.join('').replace(/ /g, '') !== one.replace(/ /g, '')) bad.lost.push(tag);
        lines.forEach(function (l, i) {
          if (g.textWidth_(l, size, bold) > room + 0.01) bad.wide.push(tag + ':' + i);
          if (/^[ัิ-ฺ็-๎ะาำๅ\uDC00-\uDFFF]/.test(l)) bad.mark.push(tag + ':' + i + ' starts ' + l.slice(0, 6));
          if (i < lines.length - 1 && /[เ-ไ\uD800-\uDBFF]$/.test(l)) bad.lead.push(tag + ':' + i);
          if (i < lines.length - 1 && !/^[!-~]/.test(lines[i + 1]) && g.textWidth_(l, size, bold) < 0.6 * room - 0.01) bad.thin.push(tag + ':' + i + ' ' + Math.round(100 * g.textWidth_(l, size, bold) / room) + '% "' + l + '"');
        });
        EN.forEach(function (word) {
          var want = one.split(word).length - 1, got = lines.join('\n').split(word).length - 1;
          if (got !== want && g.textWidth_(word, size, bold) < room * 0.4) bad.word.push(tag + ' ' + word);
        });
        [1, 2].forEach(function (max) {
          var c = g.clipText_(t, size, w, max, bold);
          if (c.lines.length > max) bad.clip.push(tag + ' lines ' + c.lines.length);
          if (c.clipped !== (lines.length > max)) bad.clip.push(tag + ' clipped flag');
          if (!c.clipped) return;
          var last = c.lines[c.lines.length - 1], got = c.lines.join('').replace(/ /g, '');
          if (!/…$/.test(last) || one.replace(/ /g, '').indexOf(got.slice(0, -1)) !== 0) bad.clip.push(tag + ' not a prefix + …: ' + got.slice(-20));
          var fill = g.textWidth_(last, size, bold) / room;
          if (fill > 1.001) bad.clip.push(tag + ' last line too wide');
          if (fill < 0.9) bad.early.push(tag + ' max' + max + ' ' + Math.round(100 * fill) + '% "' + last + '"');
        });
      });
    });
  });
  var n = function (k) { return bad[k].length + ': ' + bad[k].slice(0, 4).join(' ; '); };
  check('no character lost (comments / remarks)', !bad.lost.length, n('lost'));
  check('no line wider than its box', !bad.wide.length, n('wide'));
  check('no line starts with a Thai mark / following vowel / half a surrogate', !bad.mark.length, n('mark'));
  check('no line ends with a leading vowel', !bad.lead.length, n('lead'));
  check('English words and codes stay whole', !bad.word.length, n('word'));
  check('no broken line under 60% full (unless a whole Latin word / number follows)', !bad.thin.length, n('thin'));
  check('clipped: within max lines, prefix of the text + "…"', !bad.clip.length, n('clip'));
  check('clipped: the last visible line fills the width (>= 90%)', !bad.early.length, n('early'));
  var nums = g.wrapText_('พิกัดอ้างอิง 14.104251, 100.496803 ช่วง KP12+345 ถึง KP12+500', 8, 70, false);
  var split = ['14.104251', '100.496803', 'KP12+345', 'KP12+500'].filter(function (x) { return !nums.some(function (l) { return l.indexOf(x) !== -1; }); });
  if (split.length) note('numbers / codes with . or + split over two lines in a narrow box', false, J(nums));
  var long = 'https://example.test/' + new Array(12).join('abcdefghij');
  check('a word longer than the line is broken, nothing lost, no hang', g.wrapText_(long, 8, 100, false).join('') === long && g.wrapText_('ก', 8, 1, false).join('') === 'ก');
  [get('portrait7'), get('long7')].forEach(function (x, i) {
    var p = x.pages[0], no = byText(p, x.row.report_no)[0] || byText(p, /^RPT|…$/)[0], rev = byText(p, /^Rev \d+$/)[0];
    var base = function (e) { return V(e).t + 1.116 * e.size; };
    check('"Rev n" sits on the report no baseline (' + (i ? 'long' : 'normal') + ')', no && rev && near(base(no), base(rev), 0.3), J(no && rev && [base(no), base(rev)]));
  });
  if (mode === 'segmenter') {
    var seg = new Intl.Segmenter('th', { granularity: 'word' }), cuts = [], n2 = 0;
    [142, 232, 527, 100].forEach(function (w) {
      [TH, TH + ' ' + TH, 'BV5 ' + TH, LONG_CAP].forEach(function (t) {
        var starts = {}, at = 0;
        Array.from(seg.segment(t)).forEach(function (x) { starts[x.index] = 1; });
        g.wrapText_(t, 8, w, false).forEach(function (l, i) {
          at = t.indexOf(l, at);
          if (i) { n2++; if (!starts[at] && t.charAt(at - 1) !== ' ') cuts.push(w + ': ' + t.slice(at - 6, at) + '|' + t.slice(at, at + 6)); }
          at += l.length;
        });
      });
    });
    check('every break inside Thai text is at a word boundary (' + n2 + ' breaks)', !cuts.length, cuts.length + ' ' + cuts.slice(0, 4).join(' ; '));
  }
  g.PDF_SEG = undefined;
}); });

/* T64: the segmenter may be missing or broken in Apps Script */
section('E: Segmenter missing or throwing', function () {
  var b = get('portrait7'), g = b.w.g, w = b.w, had = Object.prototype.hasOwnProperty.call(g, 'Intl'), real = g.Intl;
  var T = 'ตรวจสอบรอยเชื่อมด้วยสายตาก่อนทำการทดสอบพื้นผิว BV5.10 ทำความสะอาดแล้ว inspection checklist', ws = [30, 100, 142, 527];
  var all = function () { return J(ws.map(function (w) { return [g.wrapText_(T, 8, w, false), g.clipText_(T, 8, w, 2, false)]; })); };
  g.PDF_SEG = null;
  var plain = all();
  var fake = {
    'no Intl at all': undefined,
    'no Intl.Segmenter': {},
    'constructor throws': { Segmenter: function () { throw new Error('x'); } },
    'segment() throws': { Segmenter: function () { this.segment = function () { throw new Error('x'); }; } },
    'containing() throws after the probe': { Segmenter: function () { var n = 0; this.segment = function () { return { containing: function () { if (n++) throw new Error('x'); return { index: 0 }; } }; }; } }
  };
  Object.keys(fake).forEach(function (name) {
    g.Intl = fake[name]; g.PDF_SEG = undefined;
    var got = '';
    try { got = all(); } catch (e) { got = 'threw ' + e.message; }
    check(name + ': no throw, lines same as without a segmenter', got === plain, got.slice(0, 80));
  });
  if (had) g.Intl = real; else delete g.Intl;
  /* a segmenter without a Thai dictionary: a whole run is one word */
  g.PDF_SEG = { segment: function () { return { containing: function () { return { index: 0 }; } }; } };
  ws.forEach(function (w) {
    var ls = g.wrapText_(T, 8, w, false);
    check('one-word segmenter, width ' + w + ': no text lost, no line too wide', ls.join('').replace(/ /g, '') === T.replace(/ /g, '') && ls.every(function (l) { return g.textWidth_(l, 8, false) <= w * 0.94 + 0.01; }), J(ls));
  });
  g.PDF_SEG = undefined;
  var one = 'กรรมการผู้จัดการทั่วไป', lines = g.wrapText_(one, 8, 14, false);
  check('a Thai word wider than the line: broken, no text lost, no line too wide, no mark first', lines.length > 1 && lines.join('') === one && lines.every(function (l) { return g.textWidth_(l, 8, false) <= 14 * 0.94 + 0.01 && !/^[ัิ-ฺ็-๎ะาำ]/.test(l); }), J(lines));
  ['segmenter', 'none'].forEach(function (mode) {
    g.PDF_SEG = mode === 'segmenter' ? undefined : null;
    w.who.active = w.who.effective; w.tick(); w.logs.length = 0;
    var tabs = J(w.tabs);
    w.rpc('testPdfLook', w.admin.token);
    w.who.active = '';
    check('testPdfLook logs "word breaks: ' + (mode === 'none' ? 'none' : 'Segmenter') + '" and writes no sheet', w.logs.join('\n').indexOf('word breaks: ' + (mode === 'none' ? 'none' : 'Segmenter')) !== -1 && J(w.tabs) === tabs, w.logs.slice(-2).join(' | '));
  });
  g.PDF_SEG = undefined;
});

/* a failure half way, and how often Drive is read */
section('E: failure and file reads', function () {
  var b = buildE(rep_(7, P), {}), w = b.w, live = w.live(b.rep);
  var reads = {}, real = w.g.DriveApp.getFileById;
  w.g.DriveApp.getFileById = function (id) {
    var f = real.apply(this, arguments), get = f.getBlob;
    var o = Object.create(f); o.getBlob = function () { reads[id] = (reads[id] || 0) + 1; return get.apply(f, arguments); };
    return o;
  };
  w.who.active = w.who.effective;
  w.rpc('testPdfLook', w.admin.token);
  w.g.DriveApp.getFileById = real;
  var full = live.map(function (p) { return reads[p.file_id] || 0; }), th = live.map(function (p) { return reads[String(w.row('PHOTOS', 'photo_id', p.photo_id).thumb_file_id)] || 0; });
  check('each full photo and each thumbnail loaded exactly once (7 photos)', full.every(function (n) { return n === 1; }) && th.every(function (n) { return n === 1; }), J([full, th]));
  var sheets = J(w.tabs), n0 = w.liveFiles().length;
  w.tick();
  w.files[String(live[3].file_id)].bytes = Array.from(Buffer.from('broken picture'));
  var threw = '';
  try { var r = w.rpc('testPdfLook', w.admin.token); threw = r && r.ok === false ? 'error reply' : ''; } catch (e) { threw = e.message || e.name; }
  check('a broken photo: fails loudly, no temporary file, no LOOK file, no sheet change', !!threw && !w.tmpFiles().length && w.liveFiles().length === n0 && J(w.tabs) === sheets, J([threw, w.tmpFiles().length, w.liveFiles().length - n0]));
  w.who.active = '';
});

/* ---------- testPdfLook ---------- */
section('E: testPdfLook', function () {
  var b = buildE(rep_(2, P), {}), w = b.w;
  check('testPdfLook exists, takes no argument', typeof w.g.testPdfLook === 'function' && w.g.testPdfLook.length === 0);
  if (typeof w.g.testPdfLook !== 'function') return;
  /* a newer completed report: that one must be chosen */
  w.tick(600000);
  var newer = freshE(w, [L], {});
  must(submit5(w, newer)); must(sign5(w, newer, w.ct, 'ACCEPT')); must(sign5(w, newer, w.ow, 'ACCEPT'));
  var sheets = function () { return J(Object.keys(w.tabs).sort().map(function (k) { return [k, w.tabs[k]]; })); };
  var looks = function () { return w.liveFiles().filter(function (f) { return /^LOOK_/.test(f.name); }); };
  var run = function (active) { w.tick(); w.who.active = active; try { return w.rpc('testPdfLook', w.admin.token); } finally { w.who.active = ''; } };
  var s0 = sheets(), n0 = w.liveFiles().length, m0 = w.mail.length + w.line.length;
  run(''); run('someone@else.test');
  check('refused outside the editor: no file, no sheet change', !looks().length && sheets() === s0 && w.liveFiles().length === n0);
  w.logs.length = 0;
  var r = run(w.who.effective);
  var f = looks();
  check('from the editor: one LOOK_<report no>_<HHmm>.pdf of the newest COMPLETED report', f.length === 1 && new RegExp('^LOOK_' + w.rowR(newer).report_no.replace(/[+.]/g, '\\$&') + '_\\d{4}\\.pdf$').test(f[0].name), J([f.map(function (x) { return x.name; }), r && r.ok, w.logs.slice(0, 3)]));
  if (!f.length) return;
  var archived = w.files[String(w.rowR(b.rep).pdf_file_id)];
  check('it is in that report\'s folder', f[0].parent === w.files[w.live(newer)[0].file_id].parent || w.nodes[f[0].parent] && w.nodes[w.files[w.live(newer)[0].file_id].parent].parent === f[0].parent, f[0].parent);
  check('writes nothing to any sheet tab (REPORTS, JOBS, NOTIFY_LOG, EVENT_LOG)', sheets() === s0);
  check('no mail, no LINE; the archived PDF is still there', w.mail.length + w.line.length === m0 && !!archived && w.liveFiles().indexOf(archived) !== -1);
  check('no temporary file left behind', !w.tmpFiles().length && w.liveFiles().length === n0 + 1, w.liveFiles().length - n0);
  check('logs the file name, no URL / id / token', w.logs.join('\n').indexOf(f[0].name) !== -1 && !/https?:|qr_token|DRVID/.test(w.logs.join('\n')), w.logs.join(' | ').slice(0, 200));
  var empty = world5(); empty.who.active = empty.who.effective;
  var r2 = empty.rpc('testPdfLook', empty.admin.token);
  check('no COMPLETED report: nothing made, no crash', (!r2 || r2.ok !== false) && !empty.liveFiles().some(function (x) { return /^LOOK_/.test(x.name); }), J(r2));
});

console.log('\nDAY7 PDF: ' + passes + ' pass, ' + fails + ' fail, ' + notes + ' note');
process.exit(fails ? 1 : 0);
