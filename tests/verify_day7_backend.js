/*
 * Offline backend checks for Day 7 (docs/contracts/day7-interface.md REV 01):
 * A (LINE links open in the phone's browser), C (mail footer), D (PDF photo cell).
 * Reuses the day 4 / day 5 fakes (world5, helpers, PDF helpers) by evaluating their code.
 * Usage: node tests/verify_day7_backend.js [filter]   (exit 1 on any FAIL; NOTE lines never fail)
 * Written from the contract. Internal names used: externalLink_, mailFooter_, notifyUser_, qrUrl_.
 * Does NOT cover: whether LINE really honours openExternalBrowser, the real Slides layout, the OAuth
 * exchange with LINE. Those are on docs/qa/day7-device-checklist.md.
 */
var fs7 = require('fs'), path7 = require('path');
var d5 = fs7.readFileSync(path7.join(__dirname, 'verify_day5_backend.js'), 'utf8');
eval(d5.slice(0, d5.indexOf("section('setup, schema, public names'")));
var PAD = 7.2;
eval(fs7.readFileSync(path7.join(__dirname, 'pdf_e_common.js'), 'utf8'));

var PARAM = 'openExternalBrowser=1';
var FOOTER = 'If the link does not open when you tap it: copy the link into Safari or Chrome, or open PhotoRpt there and tap To sign.';
var WORDS = { no_gps: 'No GPS', low_gps_accuracy: 'GPS not accurate', clock_skew: 'Phone clock is wrong', old_file: 'Older photo' };
var SRCDIR = process.env.PHOTORPT_SRC || path7.join(__dirname, '..', 'src');
function src(f) { return fs7.readFileSync(path7.join(SRCDIR, f), 'utf8'); }
function userRow(w, u) { return w.row('USERS', 'user_id', u.id); }
function urlsIn(s) { return String(s).match(/https?:\/\/\S+/g) || []; }
function count(s, t) { return String(s).split(t).length - 1; }
/* a LINE link: the parameter exactly once, and one well formed query */
function goodLineLink(u) { return count(u, PARAM) === 1 && count(u, '?') === 1 && /[?&]openExternalBrowser=1(&|$)/.test(u); }
function strip_(u) { return String(u).replace(/[?&]openExternalBrowser=1/, ''); }
function lineProblems(msgs, needLink) {
  var out = [];
  msgs.forEach(function (m) {
    var u = urlsIn(m.text);
    if (needLink && !u.length) out.push('no link: ' + m.text.slice(0, 60));
    u.forEach(function (x) { if (!goodLineLink(x)) out.push('bad link: ' + x); });
  });
  return out;
}
function cellsWith(w, tab, what) {
  return (w.tabs[tab] || []).slice(1).filter(function (r) { return r.some(function (c) { return String(c).indexOf(what) !== -1; }); }).length;
}

/* ================================================================= */

section('A: externalLink_', function () {
  var w = world5(), f = w.g.externalLink_;
  check('externalLink_ exists', typeof f === 'function');
  if (typeof f !== 'function') return;
  var base = 'https://script.google.test/macros/s/X/exec';
  check('no query -> ?openExternalBrowser=1', f(base) === base + '?' + PARAM, f(base));
  check('with query -> &openExternalBrowser=1', f(base + '?r=PR-1&q=abc') === base + '?r=PR-1&q=abc&' + PARAM, f(base + '?r=PR-1&q=abc'));
  var enc = base + '?r=PR-KP12%2B345-MEC-0001&q=0af';
  check('encoded values are not touched', f(enc) === enc + '&' + PARAM, f(enc));
  ['', null, undefined].forEach(function (v) { check('blank (' + J(v) + ') -> empty string', f(v) === '', J(f(v))); });
  [base + '?' + PARAM, base + '?a=1&' + PARAM, base + '?' + PARAM + '&a=1'].forEach(function (u) {
    check('already there -> unchanged: ' + u.slice(base.length), f(u) === u, f(u));
  });
  check('twice = once', f(f(base)) === f(base));
});

section('A: notifyUser_', function () {
  var mk = function () { var w = world5(); w.mail.length = 0; w.line.length = 0; return w; };
  var w = mk(), exec = w.props.EXEC_URL, u = userRow(w, w.ct);
  w.g.notifyUser_(u, 'qa_evt', 'Subj', 'hello body');
  check('default link: LINE has EXEC_URL + parameter', w.line.length === 1 && urlsIn(w.line[0].text).join() === exec + '?' + PARAM, J(w.line.map(function (m) { return m.text; })));
  check('... text before the link is unchanged', w.line[0] && w.line[0].text === 'hello body\n' + exec + '?' + PARAM, w.line[0] && J(w.line[0].text));
  check('... mail has EXEC_URL WITHOUT the parameter, footer after it', w.mail.length === 1 && urlsIn(w.mail[0].body).join() === exec && w.mail[0].body === 'hello body\n' + exec + '\n\n' + FOOTER, J(w.mail[0] && w.mail[0].body));
  check('... NOTIFY_LOG holds no link and no parameter', !cellsWith(w, 'NOTIFY_LOG', exec) && !cellsWith(w, 'NOTIFY_LOG', PARAM));

  w = mk(); u = userRow(w, w.ct);
  var qr = exec + '?r=PR-KP12%2B345-MEC-0001&q=abc123';
  w.g.notifyUser_(u, 'qa_evt', 'Subj', 'with report', { link: qr, log_text: 'head' });
  check('opt.link: LINE = link&openExternalBrowser=1', urlsIn(w.line[0].text).join() === qr + '&' + PARAM, w.line[0].text);
  check('... mail = the link unchanged', urlsIn(w.mail[0].body).join() === qr && w.mail[0].body.indexOf(PARAM) === -1, w.mail[0].body);
  check('... NOTIFY_LOG: no link', !cellsWith(w, 'NOTIFY_LOG', 'q=abc123') && !cellsWith(w, 'NOTIFY_LOG', PARAM));

  w = mk(); w.net.lineCode = 500; u = userRow(w, w.ct);
  w.g.notifyUser_(u, 'edit_code', 'Subj', 'code body', { link: qr, line_first: true, log_text: 'head' });
  check('line_first, LINE fails: the backup mail has no parameter', w.mail.length === 1 && w.mail[0].body.indexOf(PARAM) === -1 && urlsIn(w.mail[0].body).join() === qr, J(w.mail[0] && w.mail[0].body));

  w = mk(); w.props.EXEC_URL = ''; u = userRow(w, w.ct);
  w.g.notifyUser_(u, 'qa_evt', 'Subj', 'no url');
  check('blank EXEC_URL: no link line at all (no bare "?openExternalBrowser")', w.line.length === 1 && w.line[0].text === 'no url' && w.mail[0].body === 'no url\n\n' + FOOTER, J([w.line[0] && w.line[0].text, w.mail[0] && w.mail[0].body]));
});

section('A: outbox and every other LINE path', function () {
  var w = world5(), exec = w.props.EXEC_URL, tgs = w.tg;
  w.props.TELEGRAM_BOT_TOKEN = 't'; w.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  var rep = fresh(w);
  must(submit5(w, rep)); w.flush(rep, w.vA); w.sweepLater(1);
  check('submit: LINE notice with a report link', w.line.length > 0 && !lineProblems(w.line, true).length, J(lineProblems(w.line, true)));
  var qr = w.g.qrUrl_(w.rowR(rep));
  check('... it is the report QR url + &openExternalBrowser=1', w.line.every(function (m) { return urlsIn(m.text)[0] === qr + '&' + PARAM; }), J(w.line[0] && urlsIn(w.line[0].text)));
  must(sign5(w, rep, w.ct, 'ACCEPT_COMMENT', { comment: 'note' })); w.flush(rep, w.ct); w.sweepLater(1);
  /* edit code (notifyUser_, line_first) */
  var n = w.line.length; w.tick(61000);
  var ec = w.rpc('editCodeRequest', w.vA.token, { report_id: rep.report_id, reason: 'wrong photo' });
  check('edit code: LINE link has the parameter', ec.ok && w.line.length > n && !lineProblems(w.line.slice(n), true).length, J([ec.ok, lineProblems(w.line.slice(n), true)]));
  must(sign5(w, rep, w.ow)); w.flush(rep, w.ow); w.sweepLater(1);
  w.tick(); must(w.pdf('pdfBuild', rep)); w.flush(rep, w.vA); w.sweepLater(1); w.sweepLater(1);
  w.tick(61000); must(w.pdf('pdfEmail', rep, w.ct));
  must(reasonCall(w, 'reportReopen', rep)); w.flush(rep, w.admin); w.sweepLater(1);
  /* account notice through the outbox retry: no report -> EXEC_URL */
  var p = w.addUser('VENDOR', 'PENDING', { company_id: 'C_VA', full_name: 'New Person', line_user_id: 'U_NEWP' });
  w.net.lineCode = 500; w.net.mailFail = true;
  w.tick(); must(w.rpc('userApprove', w.admin.token, { user_id: p.id }));
  w.net.lineCode = 200; w.net.mailFail = false;
  var m0 = w.line.length, e0 = w.mail.length;
  w.sweepLater(1);
  var acc = w.line.slice(m0).filter(function (m) { return m.to === 'U_NEWP'; });
  check('account notice sent later by the outbox: EXEC_URL?openExternalBrowser=1', acc.length === 1 && urlsIn(acc[0].text).join() === exec + '?' + PARAM, J(acc.map(function (m) { return m.text; })));
  check('... its mail: no parameter', w.mail.length > e0 && w.mail.slice(e0).every(function (m) { return m.body.indexOf(PARAM) === -1; }));
  /* admin alert to the ADMIN users */
  var a0 = w.line.length;
  w.g.adminTelegram_('admin_alert', 'qa alert');
  check('admin alert by LINE: link has the parameter', w.line.length > a0 && !lineProblems(w.line.slice(a0), true).length, J(lineProblems(w.line.slice(a0), true)));

  check('over the whole run: every LINE link has the parameter exactly once', w.line.length >= 8 && !lineProblems(w.line, true).length, J([w.line.length, lineProblems(w.line, true).slice(0, 3)]));
  var bad = w.mail.filter(function (m) { return m.body.indexOf(PARAM) !== -1 || m.subject.indexOf(PARAM) !== -1; });
  check('no email (outbox, PDF, pdfEmail, edit code) has the parameter', w.mail.length >= 5 && !bad.length, J([w.mail.length, bad.slice(0, 1)]));
  check('every email still has a link without it and ends with the new footer', w.mail.every(function (m) { return m.body.slice(-FOOTER.length) === FOOTER && count(m.body, 'does not open') === 1; }), J(w.mail.filter(function (m) { return m.body.slice(-FOOTER.length) !== FOOTER; }).slice(0, 1)));
  check('no LINE message has the footer', w.line.every(function (m) { return m.text.indexOf('does not open') === -1; }));
  check('Telegram text: no parameter, no footer', tgs.length >= 1 && tgs.every(function (t) { return t.indexOf(PARAM) === -1 && t.indexOf('does not open') === -1; }), J(tgs.slice(0, 2)));
  ['NOTIFY_LOG', 'EVENT_LOG', 'REPORTS', 'JOBS', 'SIGNATURES'].forEach(function (t) {
    check(t + ': no cell holds the parameter', !cellsWith(w, t, PARAM));
  });
  check('NOTIFY_LOG: no link at all', !cellsWith(w, 'NOTIFY_LOG', 'http'));
});

section('A: QR, qr_url, redirect_uri, EXEC_URL stay as they were', function () {
  var w = world5(), exec = w.props.EXEC_URL, rep = done(w);
  var url = w.g.qrUrl_(w.rowR(rep));
  check('qrUrl_ has no parameter', url.indexOf(PARAM) === -1 && url.indexOf(exec + '?r=') === 0, url);
  var got = w.rpc('reportGet', w.vA.token, { report_id: rep.report_id });
  check('reportGet qr_url has no parameter', got.ok && JSON.stringify(got.data).indexOf(PARAM) === -1, J(got.data && got.data.report ? got.data.report.qr_url : got.data && got.data.qr_url));
  must(w.pdf('pdfBuild', rep));
  var pages = w.pdfPages(rep), gif = pages && imagesOf(pages[0]).filter(isGif)[0];
  function qrOf(t) { var q = w.g.qrLib_()(0, 'M'); q.addData(t); q.make(); return q.createDataURL(8, 32).split(',')[1]; }
  check('the QR picture in the PDF encodes the url without the parameter', !!gif && bytesB64(gif.bytes) === qrOf(url), gif ? (bytesB64(gif.bytes) === qrOf(url + '&' + PARAM) ? 'encodes the LINE link' : 'other content') : 'no gif');
  check('EXEC_URL property unchanged', w.props.EXEC_URL === exec);
  var auth = src('Auth.gs');
  check('Auth.gs does not use externalLink_ (redirect_uri = the bare EXEC_URL)', auth.indexOf('externalLink_') === -1 && auth.indexOf(PARAM) === -1 && count(auth, "encodeURIComponent(reqProp_('EXEC_URL'))") >= 1 && /redirect_uri: reqProp_\('EXEC_URL'\)/.test(auth));
  var users = fs7.readdirSync(SRCDIR).filter(function (f) { return /\.gs$/.test(f) && /externalLink_\s*\(/.test(src(f)); });
  check('externalLink_ is used in Notify.gs only', users.join() === 'Notify.gs', users.join());
});

section('A: doGet ignores the extra parameter (4 paths)', function () {
  var w = world5(), boot = null, seen = [];
  w.g.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: function (s) { return { text: s, setMimeType: function () { return this; } }; } };
  w.g.HtmlService = { XFrameOptionsMode: { ALLOWALL: 1 }, createTemplateFromFile: function () {
    var t = { evaluate: function () { boot = JSON.parse(t.bootJson); var o = {}; ['setTitle', 'setXFrameOptionsMode', 'addMetaTag'].forEach(function (k) { o[k] = function () { return o; }; }); return o; } };
    return t;
  } };
  function get(p, extra) {
    var q = {}; Object.keys(p).forEach(function (k) { q[k] = p[k]; });
    if (extra) q.openExternalBrowser = '1';
    boot = null;
    var out = w.g.doGet({ parameter: q });
    return boot ? JSON.stringify(boot) : String(out.text).replace(/"ts":"[^"]*"/, '"ts":""');
  }
  function same(name, p) { var a = get(p, false), b = get(p, true); check(name + ': same answer with the parameter', a === b, J([a.slice(0, 120), b.slice(0, 120)])); return b; }
  check('ping: ok', JSON.parse(same('ping', { page: 'ping' })).ok === true);
  var d = JSON.parse(same('default', {}));
  check('default: empty pending', Object.keys(d.pending).length === 0 && !d.login_error, J(d.pending));
  var qr = JSON.parse(same('QR landing', { r: 'PR-KP12+345-MEC-0001', q: 'abc123' }));
  check('QR landing: pending = r, q only', J(Object.keys(qr.pending).sort()) === J(['q', 'r']), J(qr.pending));
  w.g.handleOAuthCallback_ = function (p) { seen.push(p.code + '/' + p.state); return { token: 't.t', user: null, pending: { r: 'R', q: 'Q' } }; };
  var cb = JSON.parse(same('OAuth callback', { state: 'L_x', code: 'c1' }));
  check('OAuth callback path is still taken', cb.token === 't.t' && seen.length === 2, J(seen));
});

section('C: mailFooter_', function () {
  var w = world5();
  check('mailFooter_() is exactly the day 7 text', w.g.mailFooter_() === FOOTER, J(w.g.mailFooter_()));
  check('it no longer sends people into LINE', !/LINE|5tp\.photo-rpt/.test(w.g.mailFooter_()));
});

/* ================================================================= */
/* D (content), drawn the E way; the geometry of E is in verify_day7_pdf.js */

section('D: no date / GPS line under a photo; flags in words', function () {
  var flags = ['', 'no_gps', 'low_gps_accuracy', 'clock_skew,old_file', 'brand_new_flag', 'no_gps,low_gps_accuracy,clock_skew,old_file', '', 'old_file'];
  var b = buildE(rep_(8, [1280, 960]), { flags: flags });
  if (!b.pages) { check('a PDF was made', false); return; }
  check('8 photos -> 2 pages', b.pages.length === 2, b.pages.length);
  var area = b.pages.map(function (p) {
    var top = navyRules(p)[0].t + 2, bot = stripTopOf(p);
    var ph = photosE(p), first = Math.min.apply(null, ph.map(function (e) { return e.t; }));
    return textsOf(p).filter(function (e) { return V(e).t >= first - 0.5 && V(e).t < bot; }).map(function (e) { return e.text; }).join('\n');
  }).join('\n');
  check('photo area: no "lat, lon ±acc", no date', !/±/.test(area) && !/\d{2} \w{3} \d{4}/.test(area), area.slice(0, 200));
  var i = 0, bad = [];
  b.pages.forEach(function (p) {
    photosE(p).forEach(function (e) {
      var want = flags[i].split(',').filter(Boolean).map(function (k) { return WORDS[k] || k; }).join(', ');
      var got = textsOf(p).filter(function (t) { return t.color === AMBER && cross(inkOf(t), e, 0); }).map(function (t) { return t.text; }).join(' ').replace(/\s+/g, ' ');
      if (got !== want) bad.push((i + 1) + ': "' + got + '" want "' + want + '"');
      i++;
    });
  });
  check('flag words (joined by ", ", unknown = raw name) on the flagged photos only', i === 8 && !bad.length, bad.join(' ; '));
});

section('D: static', function () {
  var pdf = src('Pdf.gs'), ui = src('ClientDetail.html');
  var block = (ui.match(/var FLAG_TEXT = \{([\s\S]*?)\};/) || [])[1] || '';
  var got = {};
  block.replace(/(\w+):\s*'([^']*)'/g, function (m, k, v) { got[k] = v; });
  check('FLAG_TEXT in ClientDetail.html is the word list used here', J(got) === J(WORDS), J(got));
  /* drift guard: the two maps in the source, compared with each other (same keys, same words) */
  function mapOf(text, name) {
    var body = (text.match(new RegExp('var ' + name + ' = \\{([\\s\\S]*?)\\};')) || [])[1] || '', out = {};
    body.replace(/(\w+):\s*'([^']*)'/g, function (m, k, v) { out[k] = v; });
    return JSON.stringify(Object.keys(out).sort().map(function (k) { return [k, out[k]]; }));
  }
  check('PDF_FLAG_TEXT (Pdf.gs) = FLAG_TEXT (ClientDetail.html), word for word', mapOf(pdf, 'PDF_FLAG_TEXT') !== '[]' && mapOf(pdf, 'PDF_FLAG_TEXT') === mapOf(ui, 'FLAG_TEXT'), mapOf(pdf, 'PDF_FLAG_TEXT') + ' vs ' + mapOf(ui, 'FLAG_TEXT'));
  var uses = (pdf.match(/pdfGps_\(/g) || []).length;
  check('pdfGps_ is gone (or still used by something)', uses === 0 || uses > 1, uses + ' occurrence(s)');
});

console.log('\nDAY7 BACKEND: ' + passes + ' pass, ' + fails + ' fail, ' + notes + ' note');
process.exit(fails ? 1 : 0);
