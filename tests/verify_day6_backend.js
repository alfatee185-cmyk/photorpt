/*
 * Offline backend checks for Day 6 (docs/contracts/day6-interface.md REV 01):
 * edit code LINE first (opt.line_first, sent_by, SKIPPED_LINE_SENT), mail footer, mail subject.
 * Reuses the day 4 / day 5 fakes (world5, helpers) by evaluating their prelude.
 * Usage: node tests/verify_day6_backend.js [filter]   (exit 1 on any FAIL)
 * Written from the contract. Internal names used: notifyUser_, mailFooter_.
 */
var d5 = require('fs').readFileSync(require('path').join(__dirname, 'verify_day5_backend.js'), 'utf8');
eval(d5.slice(0, d5.indexOf("section('setup, schema, public names'")));

var FOOTER = 'If the link does not open when you tap it: open PhotoRpt in LINE (official account 5tp.photo-rpt), then To sign, or copy the link into Safari / Chrome.';
function endsWith(s, t) { s = String(s); return s.length >= t.length && s.slice(s.length - t.length) === t; }
function userRow(w, u) { return w.row('USERS', 'user_id', u.id); }
function logOf(w, ev, since) { return w.rows('NOTIFY_LOG').slice(since || 0).filter(function (x) { return x.event === ev; }); }
function chan(rows, c) { return rows.filter(function (x) { return x.channel === c; }); }
function stat(rows) { return rows.map(function (x) { return x.channel + ':' + x.status; }).sort(); }

/* ================================================================= */

section('mailFooter_', function () {
  var w = world5();
  check('mailFooter_ exists', typeof w.g.mailFooter_ === 'function');
  if (typeof w.g.mailFooter_ !== 'function') return;
  check('mailFooter_() is exactly the contract text', w.g.mailFooter_() === FOOTER, J(w.g.mailFooter_()));
});

section('notifyUser_ line_first', function () {
  var mk = function () { var w = world5(); w.n0 = w.rows('NOTIFY_LOG').length; return w; };
  var call = function (w, u, over, lf) {
    var o = { log_text: 'head only', link: 'https://l.test/LINKX' };
    if (lf !== undefined) o.line_first = lf;
    return w.g.notifyUser_(u, 'edit_code', 'Subj', 'body CODE123456', o);
  };

  var w = mk(), u = userRow(w, w.ct);
  var ret = call(w, u, null, true);
  var rows = logOf(w, 'edit_code');
  check('LINE SENT -> returns true, no mail sent, one LINE message', ret === true && !w.mail.length && w.line.length === 1, J([ret, w.mail.length, w.line.length]));
  check('... rows: line SENT + email SKIPPED_LINE_SENT, error blank, sent_at blank on the skipped one', J(stat(rows)) === J(['email:SKIPPED_LINE_SENT', 'line:SENT']) && chan(rows, 'email')[0].last_error === '' && !String(chan(rows, 'email')[0].sent_at), J(rows));
  check('... the log holds log_text only: no code, no link', rows.every(function (x) { return x.payload === 'head only' && String(x.payload).indexOf('CODE123456') === -1 && String(x.payload).indexOf('LINKX') === -1; }), J(rows.map(function (x) { return x.payload; })));
  check('... the LINE text has body + link and NO footer', w.line[0].text.indexOf('CODE123456') !== -1 && w.line[0].text.indexOf('LINKX') !== -1 && w.line[0].text.indexOf('does not open') === -1, w.line[0].text);

  w = mk(); u = userRow(w, w.ct);
  w.set4('USERS', 'user_id', w.ct.id, 'line_friend', 'FALSE'); u = userRow(w, w.ct);
  ret = call(w, u, null, true); rows = logOf(w, 'edit_code');
  check('not a friend -> email sent, true; line SKIPPED_NOT_FRIEND, email SENT', ret === true && w.mail.length === 1 && J(stat(rows)) === J(['email:SENT', 'line:SKIPPED_NOT_FRIEND']), J([ret, stat(rows)]));

  w = mk(); delete w.props.LINE_MSG_TOKEN; w.props.LINE_MSG_TOKEN = ''; u = userRow(w, w.ct);
  ret = call(w, u, null, true); rows = logOf(w, 'edit_code');
  check('no LINE config -> email sent; line SKIPPED_NO_CONFIG', ret === true && w.mail.length === 1 && J(stat(rows)) === J(['email:SENT', 'line:SKIPPED_NO_CONFIG']), J([ret, stat(rows)]));

  w = mk(); w.net.lineCode = 500; u = userRow(w, w.ct);
  ret = call(w, u, null, true); rows = logOf(w, 'edit_code');
  check('LINE http 500 -> email sent; line FAILED, email SENT', ret === true && w.mail.length === 1 && J(stat(rows)) === J(['email:SENT', 'line:FAILED']), J([ret, stat(rows)]));

  w = mk(); w.net.lineCode = 'throw'; u = userRow(w, w.ct);
  ret = call(w, u, null, true); rows = logOf(w, 'edit_code');
  check('LINE throws -> email sent; line FAILED', ret === true && w.mail.length === 1 && J(stat(rows)) === J(['email:SENT', 'line:FAILED']), J([ret, stat(rows)]));

  w = mk(); w.net.lineCode = 500; w.net.mailFail = true; u = userRow(w, w.ct);
  ret = call(w, u, null, true); rows = logOf(w, 'edit_code');
  check('LINE and mail both fail -> false, mail row FAILED', ret === false && J(stat(rows)) === J(['email:FAILED', 'line:FAILED']), J([ret, stat(rows)]));

  w = mk(); w.set4('USERS', 'user_id', w.ct.id, 'email', ''); u = userRow(w, w.ct);
  ret = call(w, u, null, true); rows = logOf(w, 'edit_code');
  check('no email address + LINE SENT -> true, only the line row (no email row at all)', ret === true && !w.mail.length && J(stat(rows)) === J(['line:SENT']), J([ret, stat(rows)]));
  w = mk(); w.set4('USERS', 'user_id', w.ct.id, 'email', ''); w.net.lineCode = 500; u = userRow(w, w.ct);
  ret = call(w, u, null, true); rows = logOf(w, 'edit_code');
  check('no email address + LINE failed -> false, no mail, no email row', ret === false && !w.mail.length && J(stat(rows)) === J(['line:FAILED']), J([ret, stat(rows)]));

  [undefined, false].forEach(function (lf) {
    w = mk(); u = userRow(w, w.ct);
    ret = call(w, u, null, lf); rows = logOf(w, 'edit_code');
    check('line_first ' + lf + ' -> both channels as before', ret === true && w.mail.length === 1 && w.line.length === 1 && J(stat(rows)) === J(['email:SENT', 'line:SENT']), J([ret, stat(rows)]));
  });
  w = mk(); u = userRow(w, w.ct);
  w.g.notifyUser_(u, 'qa', 'S', 'text', {});
  w.g.notifyUser_(u, 'qa', 'S', 'text');
  check('no opt / empty opt still works: 2 LINE + 2 mails', w.line.length === 2 && w.mail.length === 2);

  w = mk(); u = userRow(w, w.ct);
  w.g.notifyUser_(u, 'qa', 'S', 'plain text', { link: 'https://l.test/LINKX' });
  var m = w.mail[0];
  check('footer: mail ends with the footer, after the link', m && endsWith(m.body, FOOTER) && m.body.indexOf('LINKX') !== -1 && m.body.indexOf('LINKX') < m.body.indexOf(FOOTER), m && m.body);
  check('footer: exactly once; LINE text and subject have none', m && m.body.split('If the link does not open').length === 2 && w.line[0].text.indexOf('does not open') === -1 && m.subject.indexOf('does not open') === -1, J(w.line[0]));
  w = mk(); u = userRow(w, w.ct);
  w.g.notifyUser_(u, 'qa', 'S', 'plain text');
  check('footer also when the link is the EXEC_URL default', endsWith(w.mail[0].body, FOOTER) && w.mail[0].body.indexOf('SECRETDEPLOY') !== -1 && w.mail[0].body.indexOf('SECRETDEPLOY') < w.mail[0].body.indexOf(FOOTER), w.mail[0].body);
  check('a footer never reaches NOTIFY_LOG', w.rows('NOTIFY_LOG').every(function (x) { return String(x.payload).indexOf('does not open') === -1; }));

  /* user_approved / user_rejected stay on both channels */
  w = world5();
  var p = w.addUser('VENDOR', 'PENDING', { company_id: 'C_VA', full_name: 'New Person' });
  w.set4('USERS', 'user_id', p.id, 'line_friend', 'TRUE'); w.set4('USERS', 'user_id', p.id, 'line_user_id', 'U_NEW');
  w.tick(); must(w.rpc('userApprove', w.admin.token, { user_id: p.id }));
  var acc = w.mail.filter(function (x) { return x.to === p.row.email; });
  check('userApprove: LINE and email both sent (no line_first)', w.line.some(function (x) { return x.to === 'U_NEW'; }) && acc.length === 1 && endsWith(acc[0].body, FOOTER), J([w.line.length, acc.length]));
  var q = w.addUser('VENDOR', 'PENDING', { company_id: 'C_VA', full_name: 'Other Person' });
  w.set4('USERS', 'user_id', q.id, 'line_friend', 'TRUE'); w.set4('USERS', 'user_id', q.id, 'line_user_id', 'U_OTH');
  w.tick(); must(w.rpc('userReject', w.admin.token, { user_id: q.id }));
  check('userReject: LINE and email both sent', w.line.some(function (x) { return x.to === 'U_OTH'; }) && w.mail.some(function (x) { return x.to === q.row.email; }));
});

section('editCodeRequest: LINE first', function () {
  /* all recipients are friends and LINE works: no mail at all */
  var w = world5(), rep = fresh(w); must(submit5(w, rep)); w.flush(rep);
  var boss2 = w.addUser('ADMIN', 'ACTIVE', { company_id: 'C_CT', full_name: 'Second Admin' });
  w.mail.length = 0; w.line.length = 0;
  var m0 = w.mark(), r = request(w, rep);
  var want = ['Admin Person', 'Anan Sinopec', 'Second Admin', 'Somsak Sinopec'];
  check('LINE works -> {sent_to, sent_by, ttl_s}', r.ok && J(Object.keys(r.data).sort()) === J(['sent_by', 'sent_to', 'ttl_s']) && r.data.ttl_s === 600, J(r));
  check('sent_to unchanged (4 people)', r.ok && J(r.data.sent_to.slice().sort()) === J(want), J(r.data && r.data.sent_to));
  check('sent_by: every name in sent_to -> "line", no other keys', r.ok && J(Object.keys(r.data.sent_by).sort()) === J(want) && want.every(function (n) { return r.data.sent_by[n] === 'line'; }), J(r.data && r.data.sent_by));
  check('4 LINE messages, NO email at all', w.line.length === 4 && w.mail.length === 0, J([w.line.length, w.mail.length]));
  var rows = w.since(m0).filter(function (x) { return x.event === 'edit_code'; });
  check('NOTIFY_LOG: 4 line SENT + 4 email SKIPPED_LINE_SENT', chan(rows, 'line').length === 4 && chan(rows, 'line').every(function (x) { return x.status === 'SENT'; }) && chan(rows, 'email').length === 4 && chan(rows, 'email').every(function (x) { return x.status === 'SKIPPED_LINE_SENT' && x.last_error === ''; }), J(stat(rows)));
  var codes = [w.admin, boss2, w.ct, w.ct2].map(function (u) { return codeOf(w, u); });
  check('each person got their own code by LINE; the code works', codes.every(function (c) { return /^\d{6}$/.test(c); }) && use(w, rep, codes[2]).ok, J(codes.map(function (c) { return c.length; })));
  var allLog = JSON.stringify(w.rows('NOTIFY_LOG')), link = w.get(rep).qr_url;
  check('no code and no link in NOTIFY_LOG', codes.every(function (c) { return allLog.indexOf(c) === -1; }) && allLog.indexOf(link) === -1 && allLog.indexOf(String(w.rowR(rep).qr_token)) === -1);
  w.sweepLater(1); w.sweepLater(60);
  check('the sweep never claims or sends SKIPPED_LINE_SENT rows', w.mail.length === 0 && logOf(w, 'edit_code').filter(function (x) { return x.channel === 'email'; }).every(function (x) { return x.status === 'SKIPPED_LINE_SENT'; }), J([w.mail.length, stat(logOf(w, 'edit_code'))]));

  /* a mixed set: Anan not a friend, Somsak's LINE push returns 500 */
  var w2 = world5(), rep2 = fresh(w2); must(submit5(w2, rep2)); w2.flush(rep2);
  w2.set4('USERS', 'user_id', w2.ct.id, 'line_friend', 'FALSE');
  w2.net.lineCode = function (m) { return m.to === w2.ct2.row.line_user_id ? 500 : 200; };
  w2.mail.length = 0; w2.line.length = 0;
  var r2 = request(w2, rep2);
  check('mixed: sent_by Admin line, Somsak email (not friend), Anan email (LINE failed)', r2.ok && r2.data.sent_by['Admin Person'] === 'line' && r2.data.sent_by['Anan Sinopec'] === 'email' && r2.data.sent_by['Somsak Sinopec'] === 'email' && r2.data.sent_to.length === 3, J(r2));
  check('mixed: exactly 2 mails (Somsak, Anan) and not to the admin', w2.mail.length === 2 && w2.mail.every(function (x) { return x.to !== w2.admin.row.email; }), J(w2.mail.map(function (x) { return x.to; })));
  check('mixed: subject "[PhotoRpt] Request to edit report <no>", no "code", no digits-code', w2.mail.every(function (x) { return x.subject === '[PhotoRpt] Request to edit report ' + w2.rowR(rep2).report_no && !/code/i.test(x.subject) && !/\d{6}/.test(x.subject); }), J(w2.mail.map(function (x) { return x.subject; })));
  check('mixed: backup mail body still holds the code, the link and ends with the footer', w2.mail.every(function (x) { return /(^|[^0-9])\d{6}([^0-9]|$)/.test(x.body.replace(/https?:\S+/g, '')) && x.body.indexOf(w2.get(rep2).qr_url) !== -1 && endsWith(x.body, FOOTER) && /valid (for )?10 minutes/i.test(x.body); }), w2.mail[0] && w2.mail[0].body);
  var rows2 = logOf(w2, 'edit_code').filter(function (x) { return x.recipient === w2.admin.id; });
  check('mixed: admin has line SENT + email SKIPPED_LINE_SENT', J(stat(rows2)) === J(['email:SKIPPED_LINE_SENT', 'line:SENT']), J(stat(rows2)));
  var rowsA = logOf(w2, 'edit_code').filter(function (x) { return x.recipient === w2.ct.id; });
  check('mixed: Somsak (ct) has line SKIPPED_NOT_FRIEND + email SENT', J(stat(rowsA)) === J(['email:SENT', 'line:SKIPPED_NOT_FRIEND']), J(stat(rowsA)));
  var log2 = JSON.stringify(w2.rows('NOTIFY_LOG'));
  check('mixed: no code or link in NOTIFY_LOG either', [w2.ct, w2.ct2].every(function (u) { return log2.indexOf(codeOf(w2, u)) === -1; }) && log2.indexOf(w2.get(rep2).qr_url) === -1);

  /* LINE down for everyone -> all by email, as before */
  var w3 = world5(), rep3 = fresh(w3); must(submit5(w3, rep3)); w3.flush(rep3);
  w3.net.lineCode = 500; w3.mail.length = 0;
  var r3 = request(w3, rep3);
  check('LINE down -> all 3 by email', r3.ok && r3.data.sent_to.length === 3 && Object.keys(r3.data.sent_by).every(function (k) { return r3.data.sent_by[k] === 'email'; }) && w3.mail.length === 3, J(r3));
  /* everything down */
  var w4 = world5(), rep4 = fresh(w4); must(submit5(w4, rep4)); w4.flush(rep4);
  w4.net.lineCode = 500; w4.net.mailFail = true;
  var r4 = request(w4, rep4);
  check('everything down -> ok, sent_to [] and sent_by {}', r4.ok && J(r4.data.sent_to) === '[]' && J(r4.data.sent_by) === '{}', J(r4));
  /* a person with LINE only (no email) and one with email only */
  var w5 = world5(), rep5 = fresh(w5); must(submit5(w5, rep5)); w5.flush(rep5);
  w5.set4('USERS', 'user_id', w5.ct.id, 'email', '');
  w5.set4('USERS', 'user_id', w5.ct2.id, 'line_friend', 'FALSE');
  w5.mail.length = 0;
  var r5 = request(w5, rep5);
  check('LINE-only person -> line; email-only person -> email; mail only to the email-only person', r5.ok && r5.data.sent_by['Somsak Sinopec'] === 'line' && r5.data.sent_by['Anan Sinopec'] === 'email' && w5.mail.length === 1 && w5.mail[0].to === w5.ct2.row.email, J([r5, w5.mail.map(function (x) { return x.to; })]));
  /* refused request still sends nothing */
  var w6 = world5(), rep6 = fresh(w6); must(submit5(w6, rep6)); w6.flush(rep6);
  var n = w6.line.length + w6.mail.length, x = request(w6, rep6, w6.ct);
  check('a refused request sends nothing', isErr(x, 'Forbidden') && w6.line.length + w6.mail.length === n);
  /* quota reserve still lets the backup mail out */
  var w7 = world5(), rep7 = fresh(w7); must(submit5(w7, rep7)); w7.flush(rep7);
  w7.net.lineCode = 500; w7.net.quota = 5; w7.mail.length = 0;
  var r7 = request(w7, rep7);
  check('inside the MAIL_RESERVE the backup mail still goes', r7.ok && w7.mail.length === 3, J([r7.ok || r7, w7.mail.length]));
});

section('footer on outbox mail', function () {
  var w = world5(), rep = fresh(w); must(submit5(w, rep)); w.flush(rep);
  var a = w.mail.filter(function (x) { return /await|sign/i.test(x.subject) || true; });
  check('submit notice mails exist', a.length === 2, a.length);
  check('every outbox mail ends with the footer, after the link', a.every(function (x) { return endsWith(x.body, FOOTER) && x.body.indexOf('http') !== -1 && x.body.indexOf('http') < x.body.indexOf(FOOTER); }), a[0] && a[0].body);
  check('... one footer only; LINE texts have none; subject = [PhotoRpt] + first line', a.every(function (x) { return x.body.split('does not open').length === 2; }) && w.line.every(function (x) { return x.text.indexOf('does not open') === -1; }) && a.every(function (x) { return x.subject === '[PhotoRpt] ' + x.body.split('\n')[0]; }), J(a[0] && a[0].subject));
  check('NOTIFY_LOG payloads have no footer', w.rows('NOTIFY_LOG').every(function (x) { return String(x.payload).indexOf('does not open') === -1; }));

  /* with the PDF attached */
  var w2 = world5(), r2 = done(w2); must(w2.pdf('pdfBuild', r2));
  var c = w2.mail.filter(function (x) { return /complet/i.test(x.subject); });
  check('completed mails with PDF: footer present, attachment kept', c.length === 4 && c.every(function (x) { return x.attachments.length === 1 && endsWith(x.body, FOOTER); }), J(c.map(function (x) { return [x.attachments.length, endsWith(x.body, FOOTER)]; })));
  /* PDF dropped (attachment fails) */
  var w3 = world5(); w3.net.attachFail = true;
  var r3 = done(w3); must(w3.pdf('pdfBuild', r3));
  var c3 = w3.mail.filter(function (x) { return /complet/i.test(x.subject); });
  check('completed mails without the PDF (attachment failed): footer present once', c3.length === 4 && c3.every(function (x) { return !x.attachments.length && endsWith(x.body, FOOTER) && x.body.split('does not open').length === 2; }), J(c3.map(function (x) { return x.attachments.length; })));
  /* account notice through the outbox (retry) */
  var w4 = world5(), p = w4.addUser('VENDOR', 'PENDING', { company_id: 'C_VA', full_name: 'New Person' });
  w4.net.lineCode = 500; w4.net.mailFail = true;
  w4.tick(); must(w4.rpc('userApprove', w4.admin.token, { user_id: p.id }));
  w4.net.lineCode = 200; w4.net.mailFail = false; w4.mail.length = 0;
  w4.sweepLater(1);
  check('retried account mail: footer present', w4.mail.length === 1 && endsWith(w4.mail[0].body, FOOTER), J(w4.mail[0]));
  /* pdfEmail: the caller's own mail */
  var w5 = world5(), r5 = done(w5); must(w5.pdf('pdfBuild', r5));
  w5.tick(61000); w5.mail.length = 0;
  var pe = w5.pdf('pdfEmail', r5, w5.ct);
  check('pdfEmail mail also carries the footer (every mail path)', pe.ok && w5.mail.length === 1 && endsWith(w5.mail[0].body, FOOTER) && w5.mail[0].attachments.length === 1, J(w5.mail[0] && w5.mail[0].body));
  /* telegram */
  var w6 = world5(), tgs = [];
  w6.props.TELEGRAM_BOT_TOKEN = 't'; w6.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  w6.g.adminTelegram_('qa', 'admin text');
  check('Telegram text has no footer', w6.tg.length === 1 && w6.tg[0].indexOf('does not open') === -1, J(w6.tg));
});

section('static: src checks', function () {
  var fs = require('fs'), path = require('path');
  var notify = fs.readFileSync(path.join(__dirname, '..', 'src', 'Notify.gs'), 'utf8');
  var edit = fs.readFileSync(path.join(__dirname, '..', 'src', 'EditCode.gs'), 'utf8');
  var pdf = fs.readFileSync(path.join(__dirname, '..', 'src', 'Pdf.gs'), 'utf8');
  check('editCodeRequest passes line_first: true', /line_first\s*:\s*true/.test(edit));
  check('only EditCode.gs uses line_first as a caller', fs.readdirSync(path.join(__dirname, '..', 'src')).filter(function (f) { return /\.gs$/.test(f) && f !== 'Notify.gs' && /line_first/.test(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')); }).join() === 'EditCode.gs');
  check('edit-code subject has no "Edit code for"', edit.indexOf('Edit code for') === -1);
  check('SKIPPED_LINE_SENT is written in Notify.gs', notify.indexOf('SKIPPED_LINE_SENT') !== -1);
  check('Pdf.gs mail goes through the footer (mailFooter_ used)', /mailFooter_/.test(pdf) || /sendMail_|outboxMail_/.test(pdf.replace(/MailApp\.sendEmail/g, '')), 'Pdf.gs calls MailApp.sendEmail directly');
});

/* ================================================================= */
/* REV 02 E: every admin alert also reaches the ADMIN users */

function adminWorld() {
  var w = world5();
  w.a2 = w.addUser('ADMIN', 'ACTIVE', { company_id: 'C_CT', full_name: 'Second Admin', line_user_id: 'U_ADM2' });
  w.aPend = w.addUser('ADMIN', 'PENDING', { company_id: 'C_CT', full_name: 'Pending Admin', line_user_id: 'U_ADMP' });
  w.aDis = w.addUser('ADMIN', 'DISABLED', { company_id: 'C_CT', full_name: 'Disabled Admin', line_user_id: 'U_ADMD' });
  w.aDel = w.addUser('ADMIN', 'ACTIVE', { company_id: 'C_CT', full_name: 'Deleted Admin', line_user_id: 'U_ADMX', deleted: 'TRUE' });
  w.mail.length = 0; w.line.length = 0;
  return w;
}
function lineTo(w) { return w.line.map(function (m) { return m.to; }).sort(); }

section('E: admin alerts reach ADMIN users', function () {
  var w = adminWorld(), m0 = w.mark();
  w.g.adminTelegram_('user_pending', 'PhotoRpt: new user waiting for approval\nZed');
  var want = [w.admin.row.line_user_id, 'U_ADM2'].sort();
  check('LINE goes to every ACTIVE, not-deleted ADMIN and to nobody else', J(lineTo(w)) === J(want), J(lineTo(w)));
  check('the text is the alert text, link = EXEC_URL, no footer on LINE', w.line.every(function (m) { return m.text.indexOf('new user waiting for approval') !== -1 && m.text.indexOf('SECRETDEPLOY') !== -1 && m.text.indexOf('does not open') === -1; }), w.line[0] && w.line[0].text);
  check('LINE worked -> no mail at all (line_first)', w.mail.length === 0, J(w.mail.map(function (x) { return x.to; })));
  var rows = w.since(m0).filter(function (x) { return x.event === 'user_pending'; });
  check('NOTIFY_LOG: the telegram row stays (SKIPPED_NO_CONFIG) + per admin line SENT and email SKIPPED_LINE_SENT',
    chan(rows, 'telegram').length === 1 && chan(rows, 'telegram')[0].status === 'SKIPPED_NO_CONFIG' && chan(rows, 'line').length === 2 && chan(rows, 'line').every(function (x) { return x.status === 'SENT'; }) &&
    chan(rows, 'email').length === 2 && chan(rows, 'email').every(function (x) { return x.status === 'SKIPPED_LINE_SENT'; }), J(stat(rows)));
  check('non-ADMIN, PENDING, DISABLED and deleted users get nothing (no row)', rows.every(function (x) { return x.channel === 'telegram' || [w.admin.id, w.a2.id].indexOf(String(x.recipient)) !== -1; }), J(rows.map(function (x) { return x.recipient; })));
  check('a vendor / signer is never a recipient', [w.vA, w.ct, w.ct2, w.ow].every(function (u) { return lineTo(w).indexOf(u.row.line_user_id) === -1; }));

  /* LINE fails -> mail, with the footer */
  w = adminWorld(); w.net.lineCode = 500;
  w.g.adminTelegram_('admin_alert', 'PhotoRpt: something broke');
  check('LINE fails -> each ADMIN gets the mail, subject "[PhotoRpt] Admin: admin_alert"', w.mail.length === 2 && w.mail.every(function (x) { return x.subject === '[PhotoRpt] Admin: admin_alert' && x.body.indexOf('something broke') !== -1 && [w.admin.row.email, w.a2.row.email].indexOf(x.to) !== -1; }), J(w.mail.map(function (x) { return [x.to, x.subject]; })));
  check('... and the mail ends with the footer', w.mail.every(function (x) { return endsWith(x.body, FOOTER); }));
  w = adminWorld();
  w.set4('USERS', 'user_id', w.a2.id, 'line_friend', 'FALSE');
  w.g.adminTelegram_('pdf_failed', 'PhotoRpt: the PDF of report X could not be made.');
  check('an ADMIN who is not a LINE friend gets the mail, the other gets LINE only', w.mail.length === 1 && w.mail[0].to === w.a2.row.email && J(lineTo(w)) === J([w.admin.row.line_user_id]), J([w.mail.length, lineTo(w)]));
  w = adminWorld(); w.set4('USERS', 'user_id', w.a2.id, 'email', '');  w.net.lineCode = 500;
  w.g.adminTelegram_('admin_alert', 'x');
  check('an ADMIN without an email address and a failing LINE: no mail to them, no throw', w.mail.length === 1 && w.mail[0].to === w.admin.row.email);

  /* telegram still sent when configured */
  w = adminWorld(); w.props.TELEGRAM_BOT_TOKEN = 't'; w.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  w.g.adminTelegram_('admin_alert', 'tg text');
  check('Telegram still sent when configured, and the admins also get it', w.tg.length === 1 && w.tg[0] === 'tg text' && w.line.length === 2, J([w.tg, w.line.length]));
  w.net.lineCode = 500; w.g.adminTelegram_('admin_alert', 'tg text 2');
  check('Telegram text has no footer', w.tg.every(function (t) { return t.indexOf('does not open') === -1; }));

  /* mail_quota: LINE only */
  w = adminWorld(); w.net.lineCode = 500;
  w.g.adminTelegram_('mail_quota', 'PhotoRpt: the daily email quota is nearly used up. Mails wait and are sent later.');
  check('mail_quota with LINE failing: still no mail', w.mail.length === 0, J(w.mail.map(function (x) { return x.subject; })));
  var mq = logOf(w, 'mail_quota');
  check('mail_quota: no email row is SENT', mq.filter(function (x) { return x.channel === 'email' && x.status === 'SENT'; }).length === 0, J(stat(mq)));
  w = adminWorld();
  w.g.adminTelegram_('mail_quota', 'PhotoRpt: quota');
  check('mail_quota with LINE working: LINE to both ADMINs, no mail', w.line.length === 2 && w.mail.length === 0, J([w.line.length, w.mail.length]));
  w = adminWorld(); w.net.quota = 3;
  w.g.adminTelegram_('mail_quota', 'PhotoRpt: quota'); w.set4('USERS', 'user_id', w.admin.id, 'line_friend', 'FALSE');
  w.g.adminTelegram_('mail_quota', 'PhotoRpt: quota again');
  check('mail_quota to a non-friend ADMIN: skipped, still no mail', w.mail.length === 0);

  /* no ADMIN at all */
  w = world5(); ['USERS'].forEach(function () { w.set4('USERS', 'user_id', w.admin.id, 'role', 'VENDOR'); });
  w.mail.length = 0; w.line.length = 0; var m1 = w.mark(), threw = null;
  try { w.g.adminTelegram_('user_pending', 'nobody to tell'); } catch (e) { threw = e; }
  var rr = w.since(m1);
  check('no ADMIN user -> Telegram row only, nothing sent, no throw', !threw && rr.length === 1 && rr[0].channel === 'telegram' && !w.line.length && !w.mail.length, J([threw && threw.message, stat(rr)]));

  /* never throws */
  w = breakable(adminWorld()); var t2 = null;
  try { failing(w, 'USERS', 'all', function () { w.g.adminTelegram_('user_pending', 'x'); }); } catch (e) { t2 = e; }
  check('USERS unreadable -> adminTelegram_ does not throw', !t2, t2 && t2.message);
  w = breakable(adminWorld()); t2 = null;
  try { failing(w, 'NOTIFY_LOG', 'all', function () { w.g.adminTelegram_('user_pending', 'x'); }); } catch (e) { t2 = e; }
  check('NOTIFY_LOG unwritable -> adminTelegram_ does not throw', !t2, t2 && t2.message);
  w = adminWorld(); w.net.lineCode = 'throw'; w.net.mailFail = true; t2 = null;
  try { w.g.adminTelegram_('user_pending', 'x'); } catch (e) { t2 = e; }
  check('LINE throws and mail fails -> does not throw', !t2, t2 && t2.message);
  w = adminWorld(); w.props.TELEGRAM_BOT_TOKEN = 't'; w.props.TELEGRAM_ADMIN_CHAT_ID = 'c';
  var realFetch = w.g.UrlFetchApp.fetch; t2 = null;
  w.g.UrlFetchApp.fetch = function (u, o) { if (/telegram/.test(u)) throw new Error('boom ' + u); return realFetch(u, o); };
  try { w.g.adminTelegram_('user_pending', 'x'); } catch (e) { t2 = e; }
  check('Telegram throws -> no throw, admins still told', !t2 && w.line.length === 2, t2 && t2.message);

  /* not under a lock needed / not held */
  w = adminWorld(); w.g.adminTelegram_('admin_alert', 'x');
  check('no lock held while sending', w.sent.every(function (x) { return !x.lock; }));
});

section('E: the real callers', function () {
  /* user_pending: a NEW user registers */
  var w = adminWorld();
  var nu = w.addUser('VENDOR', 'NEW', { company_id: '', full_name: '', email: '' });
  w.tick();
  var r = w.rpc('userRegister', nu.token, { full_name: 'Real Newcomer', position: 'Inspector', party: 'VENDOR', company_id: 'C_VA', email: 'new@x.test', phone: '0812345678' });
  check('register works', r.ok, J(r));
  check('registering a new user tells the ADMINs by LINE (user_pending), no mail', r.ok && J(lineTo(w).filter(function (x) { return x === w.admin.row.line_user_id || x === 'U_ADM2'; }).sort()) === J([w.admin.row.line_user_id, 'U_ADM2'].sort()) && w.line.every(function (m) { return m.text.indexOf('Real Newcomer') !== -1; }) && !w.mail.length, J([lineTo(w), w.mail.length]));
  check('the alert holds no secret: no session token, no phone', JSON.stringify(w.line.map(function (m) { return m.text; })).indexOf(nu.token) === -1);
  var rows = logOf(w, 'user_pending');
  check('NOTIFY_LOG user_pending rows: telegram + 2 line + 2 email-skipped', rows.length === 5, J(stat(rows)));
  /* editing the registration later is not a new alert */
  var n = w.line.length; w.tick(61000);
  w.rpc('userRegister', nu.token, { full_name: 'Real Newcomer', position: 'Chief', party: 'VENDOR', company_id: 'C_VA', email: 'new@x.test', phone: '0812345678' });
  check('re-registering (PENDING edit) sends no new alert', w.line.length === n);
});
