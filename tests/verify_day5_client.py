#!/Users/tp/miniconda3/bin/python3
"""
Offline client checks for Day 5 (docs/contracts/day5-interface.md "Client" + REV 02 / 03).
Reuses the harness and fake server of verify_day3_client.py / verify_day4_client.py.

Run: /Users/tp/miniconda3/bin/python3 tests/verify_day5_client.py [section ...]   (exit 1 on FAIL)
Print checks use Chromium's page.pdf() to count real A4 pages.
"print_qr" loads the real CDN library (network needed). NOTE lines never fail.
Does NOT cover the GAS sandbox iframe, iOS Safari / LINE browser (saving a file there), a real
printer, Edge / Safari printing, real LINE / mail, or the server PDF.
"""
import base64
import math
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import verify_day3_client as d3                                    # noqa: E402
import verify_day4_client as d4                                    # noqa: E402
from playwright.sync_api import sync_playwright                    # noqa: E402

check, note = d3.check, d4.note
R2, R3, R5, R6, R7 = d3.R2, d3.R3, d4.R5, d4.R6, d4.R7
T1, T2, T3, T4, T5, T6, T7 = d3.T1, d3.T2, d3.T3, d4.T4, d4.T5, d4.T6, d4.T7
OFFLINE = "No connection. Check your signal and try again."
NOT_READY = "The PDF is not ready yet. It will be sent by email."
HINT = "If nothing is saved, use Email me the PDF."
PDF_BYTES = b"%PDF-1.4 photorpt test file"
CDN = d4.CDN

EXTRA = r"""
  /* ---------- Day 5 additions to the fake server ---------- */
  window.NETFAIL = {}; window.PRINTS = 0; window.print = function () { window.PRINTS++; };
  if (!S.pdf) { S.pdf = {}; S.pdf[R6] = 'READY'; S.watchers = [
      { watch_id: 'w1', user_id: 'v1', full_name: 'Vic ' + EVIL, company_name: 'PTT', active: true, scope_type: 'ALL', scope_value: '', scope_label: 'All reports' },
      { watch_id: 'w2', user_id: 'v2', full_name: 'Gone Person', company_name: 'Sinopec', active: false, scope_type: 'STEP', scope_value: 'PTT', scope_label: 'Step: PTT / WTL' }];
    save(); }
  if (!S.big) {
    if (cfg.manyPhotos) { S.big = 1;
      var cap = ''; while (cap.length < 196) cap += 'รอยเชื่อมท่อ long caption '; cap = cap.slice(0, 196) + ' END';
      S.photos = S.photos.filter(function (p) { return p.report_id !== R6; });
      for (var n = 1; n <= cfg.manyPhotos; n++) {
        var ph = P(R6, 1, n % 2 ? cap : 'Short ' + n, n === 3 ? ['no_gps'] : []);
        ph.photo_id = 'cccc' + (1000 + n) + '-0000-4000-8000-000000000000'; ph.seq = n;
        S.photos.push(ph);
      }
    }
    if (cfg.longText) { S.big = 1;
      var words = function (p, len) { var o = '', i = 0; while (o.length + 7 < len) o += p + ('000' + (i++)).slice(-3) + ' '; return o.trim(); };
      var r6 = find(S.reports, 'report_id', R6); r6.remarks = words('rem', 1000);
      S.sigs[R6].forEach(function (g) { if (!g.voided) g.comment = words(g.party.slice(0, 3).toLowerCase(), 1000); });
    }
    save(); }
  var full4 = full;
  full = function (r) {
    var o = full4(r);
    o.pdf = { status: r.status === 'COMPLETED' ? (S.pdf[r.report_id] || 'PENDING') : 'NONE' };
    o.pdf_head = { project: cfg.noHead ? '' : 'Project ' + EVIL, contract_no: cfg.noHead ? '' : 'CT-007' };
    o.can.pdf_retry = role === 'ADMIN' && o.pdf.status === 'FAILED';
    return o;
  };
  var signed5 = H.signSubmit;
  H.signSubmit = function (d) { var o = signed5(d); if (o.status === 'COMPLETED') o = full(find(S.reports, 'report_id', d.report_id)); return o; };
  H.pdfBuild = function (d) {
    var now = S.pdf[d.report_id] || 'PENDING';
    if (now !== 'READY') { S.pdf[d.report_id] = cfg.build || 'READY'; save(); }
    return { status: S.pdf[d.report_id] };
  };
  H.pdfStatus = function (d) { return { status: S.pdf[d.report_id] || 'PENDING' }; };
  H.pdfGet = function (d) { return { name: 'PR-KP12+345-MEC-0006_R1.pdf', b64: btoa('""" + PDF_BYTES.decode() + r"""') }; };
  H.pdfEmail = function () { return { sent: !cfg.mailFails }; };
  H.notifyFlush = function () { return { sent: 1, left: 0 }; };
  function U(id, name, role_, company, cid) { return { user_id: id, full_name: name, display_name: name, role: role_, status: 'ACTIVE', company_id: cid, company_name: company, party: role_, position: 'P', email: 'u@x.co', phone: '0800000000' }; }
  H.userList = function () { return [U('s1', 'Anan Sinopec', 'CONTRACTOR', 'Sinopec', 'C_CT'), U('v9', 'Vera Vendor', 'VENDOR', 'Vendor Alpha', 'C_VA'),
    U('o1', 'Olga ' + EVIL, 'OWNER', 'PTT', 'C_OW'), Object.assign(U('d1', 'Dora Disabled', 'VIEWER', 'PTT', 'C_OW'), { status: 'DISABLED' })]; };
  H.companyAdminList = function () { return [{ company_id: 'C_VA', company_name: 'Vendor Alpha', short_code: 'VA', party: 'VENDOR', status: 'ACTIVE' },
    { company_id: 'C_VB', company_name: 'Vendor Beta', short_code: 'VB', party: 'VENDOR', status: 'ACTIVE' },
    { company_id: 'C_CT', company_name: 'Sinopec', short_code: 'SIN', party: 'CONTRACTOR', status: 'ACTIVE' }]; };
  H.watcherList = function () { return S.watchers; };
  H.watcherSave = function (d) {
    var u = H.userList().filter(function (x) { return x.user_id === d.user_id; })[0];
    if (!u) throw new Err('Invalid', 'user_id');
    var w = { watch_id: 'w' + (S.watchers.length + 5), user_id: u.user_id, full_name: u.full_name, company_name: u.company_name, active: true,
      scope_type: d.scope_type, scope_value: d.scope_value, scope_label: d.scope_type + ' ' + (d.scope_value || '') };
    var old = S.watchers.filter(function (x) { return x.user_id === w.user_id && x.scope_type === w.scope_type && x.scope_value === w.scope_value; })[0];
    if (old) return old;
    S.watchers.push(w); save(); return w;
  };
  H.watcherDelete = function (d) {
    var n = S.watchers.length;
    S.watchers = S.watchers.filter(function (x) { return x.watch_id !== d.watch_id; });
    if (n === S.watchers.length) throw new Err('NotFound');
    save(); return null;
  };

"""

MARK = d4.MARK
assert MARK in d3.INIT
d3.INIT = d3.INIT.replace(MARK, EXTRA + MARK, 1)
SILENT_LINE = "        if (SILENT[n]) { call.result = 'silent'; return; }\n"
assert SILENT_LINE in d3.INIT
d3.INIT = d3.INIT.replace(SILENT_LINE, SILENT_LINE +
                          "        if (window.NETFAIL && NETFAIL[n]) { var why = NETFAIL[n]; delete NETFAIL[n]; call.result = 'netfail'; setTimeout(function () { fail(new Error(why)); }, 30); return; }\n"
                          "        if (window.GATE && n === 'photoUpload') { call.result = 'held'; GATE.push(function (err) {\n"
                          "          if (err === 'net') { fail(new Error('NetworkError: Connection failure due to HTTP 0')); return; }\n"
                          "          var r; try { r = err ? { ok: false, err: err, detail: 'photo' } : { ok: true, data: H[n](data || {}) }; } catch (e) { r = { ok: false, err: 'ServerError' }; }\n"
                          "          call.result = r.ok ? 'ok' : r.err; ok(JSON.parse(JSON.stringify(r))); }); return; }\n", 1)


class Ui(d4.Ui):
    def n(self, fn):
        return len(self.calls(fn))

    def srv(self, js):
        self.pg.evaluate("() => { var S = SRV(); " + js + "; SRVSAVE(); }")

    def wait(self, seconds):
        for _ in range(seconds):
            self.pg.clock.run_for(1000)
        self.pg.wait_for_timeout(30)
        self.run(200)

    def vis(self, pattern):
        return self.btn(pattern).count() > 0

    def done_(self, label):
        self.finish(label, allow="Failed to load resource|ERR_")


def pdf_ui(br, role="VENDOR", uid="me", status=None, **cfg):
    ui = Ui(br, role=role, uid=uid, **cfg)
    if status:
        ui.srv("S.pdf['%s'] = '%s'" % (R6, status))
    return ui


DL, MAIL, RETRY, AGAIN = r"^Download PDF$", r"^Email me the PDF$", r"^Try again$", r"^Check again$"


# ================================================================ sections

def s_static(br):
    d3.s_static(br)
    app = d3.read("App")
    i, j = app.find("include_('ClientSign')"), app.find("include_('ClientPrint')")
    check("App.html includes ClientPrint after ClientSign", 0 <= i < j, (i, j))
    es = subprocess.run(["node", os.path.join(HERE, "..", "tools", "es5check.js")], capture_output=True, text=True)
    check("tools/es5check.js passes", es.returncode == 0, (es.stdout + es.stderr)[-400:])
    src = d3.read("ClientPrint") if os.path.exists(os.path.join(d3.SRC, "ClientPrint.html")) else ""
    check("ClientPrint adds no external script", not re.search(r"<script[^>]+src=|createElement\(['\"]script", src))
    check("@page is A4 with 12mm margin", bool(re.search(r"@page\s*\{\s*size:\s*A4;\s*margin:\s*12mm", src)))
    bad = []
    for name in os.listdir(d3.SRC):
        if name.endswith(".html"):
            t = open(os.path.join(d3.SRC, name), encoding="utf-8").read()
            bad += ["%s:%s" % (name, m) for m in re.findall(r"\b(alert|confirm|prompt)\(", t)]
    check("no alert / confirm / prompt in any page", not bad, bad)


def s_pdf_states(br):
    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(900)
    check("READY: [Download PDF] and [Email me the PDF]", ui.vis(DL) and ui.vis(MAIL) and not ui.has("Preparing PDF"), ui.btn(".").all_inner_texts())
    check("READY: no pdfBuild call", ui.n("pdfBuild") == 0, ui.n("pdfBuild"))
    check("detail fits 320px", ui.fits())
    ui.done_("pdf ready")
    for title in (T2, T3, T5, T7):
        ui = pdf_ui(br, ready=True)
        ui.open(title)
        ui.run(700)
        check("%r: no PDF block, no PDF call" % title, not ui.vis(DL) and not ui.vis(MAIL) and not ui.has("Preparing PDF") and not ui.n("pdfBuild") and not ui.n("pdfStatus"),
              ui.btn(".").all_inner_texts())
        ui.done_("no pdf " + title)
    ui = pdf_ui(br, status="PENDING")
    ui.pg.evaluate("SILENT.pdfBuild = true")
    ui.open(T6)
    check("PENDING: pdfBuild called once, 'Preparing PDF…'", ui.n("pdfBuild") == 1 and ui.has("Preparing PDF") and not ui.vis(DL), (ui.n("pdfBuild"), ui.text()[:500]))
    check("... the page is not blocked and no banner", ui.vis(r"^Show QR$") and not ui.btn(r"^Show QR$").first.is_disabled() and not ui.banner())
    ui.wait(40)
    check("... no banner and still waiting after the normal 25 s timeout (330 s here)", not ui.banner() and ui.has("Preparing PDF"), ui.text()[:400])
    ui.wait(300)
    ui.wait(20)
    check("day 6 F: pdfStatus was asked all along (every 15 s while pdfBuild is pending)", ui.n("pdfStatus") >= 20, ui.n("pdfStatus"))
    ui.wait(380)       # the 6 min limit counts from the end of the 330 s pdfBuild wait
    check("day 6 F: 6 min after pdfBuild gave up: the give-up message + [Check again]", ui.has("The PDF is not ready yet. It will be sent by email.") and ui.vis(AGAIN), ui.text()[:400])
    ui.srv("S.pdf['%s'] = 'READY'" % R6)
    ui.click(AGAIN, 900)
    ui.wait(16)
    check("... and [Check again] shows the buttons when READY", ui.vis(DL), ui.text()[:400])
    ui.done_("pdf build silent")
    ui = pdf_ui(br, status="PENDING")
    ui.open(T6)
    ui.run(900)
    check("PENDING, build answers READY: buttons appear by themselves", ui.vis(DL) and ui.vis(MAIL), ui.text()[:400])
    ui.done_("pdf built")


def s_pdf_poll(br):
    for how in ("RUNNING", "PENDING", "ServerError", "Busy", "Offline"):
        ui = pdf_ui(br, status="PENDING", build=how if how in ("RUNNING", "PENDING") else None)
        if how in ("ServerError", "Busy"):
            ui.pg.evaluate("h => { ONCE.pdfBuild = h; }", how)
        if how == "Offline":
            ui.pg.evaluate("NETFAIL.pdfBuild = 'NetworkError: Connection failure due to HTTP 0'")
        ui.open(T6)
        ui.run(600)
        check("build %s: still 'Preparing PDF…', no banner" % how, ui.has("Preparing PDF") and not ui.banner(), ui.text()[:400])
        ui.wait(33)
        n = ui.n("pdfStatus")
        check("build %s: pdfStatus about every 15 s" % how, 1 <= n <= 3, n)
        ui.srv("S.pdf['%s'] = 'READY'" % R6)
        ui.wait(17)
        check("build %s: READY seen -> buttons" % how, ui.vis(DL), ui.text()[:400])
        m = ui.n("pdfStatus")
        ui.wait(40)
        check("build %s: polling stops after READY" % how, ui.n("pdfStatus") == m, (m, ui.n("pdfStatus")))
        ui.done_("poll " + how)

    ui = pdf_ui(br, status="PENDING", build="RUNNING")
    ui.open(T6)
    ui.wait(380)
    n = ui.n("pdfStatus")
    check("gives up after about 6 min: '%s' + [Check again]" % NOT_READY, ui.has(NOT_READY) and ui.vis(AGAIN) and 20 <= n <= 25, (n, ui.text()[:500]))
    ui.wait(60)
    check("... and no more calls", ui.n("pdfStatus") == n, (n, ui.n("pdfStatus")))
    ui.srv("S.pdf['%s'] = 'READY'" % R6)
    ui.click(AGAIN, 900)
    check("[Check again] finds the finished PDF", ui.vis(DL), ui.text()[:400])
    ui.done_("poll gives up")

    ui = pdf_ui(br, status="PENDING", build="RUNNING")
    ui.open(T6)
    ui.wait(20)
    ui.home()
    n = ui.n("pdfStatus")
    ui.wait(60)
    check("leaving the report stops the polling", ui.n("pdfStatus") == n, (n, ui.n("pdfStatus")))
    ui.open(T2)
    ui.wait(40)
    check("another report is not polled and shows no PDF block", ui.n("pdfStatus") == n and not ui.has("Preparing PDF"), (n, ui.n("pdfStatus")))
    ui.open(T6)
    ui.wait(35)
    check("back on the report it waits again", ui.n("pdfStatus") > n, (n, ui.n("pdfStatus")))
    ui.done_("poll leave")


def s_pdf_failed(br):
    for role, uid in (("VENDOR", "me"), ("OWNER", "p1"), ("ADMIN", "adm")):
        ui = pdf_ui(br, role=role, uid=uid, status="FAILED")
        ui.open(T6)
        ui.run(900)
        check("%s, FAILED: 'The PDF could not be made.', no build by itself" % role, ui.has("The PDF could not be made.") and not ui.n("pdfBuild") and not ui.vis(DL), ui.text()[:500])
        check("%s: [Try again] only for ADMIN (can.pdf_retry)" % role, ui.vis(RETRY) == (role == "ADMIN"), ui.btn(".").all_inner_texts())
        if role == "ADMIN":
            ui.click(RETRY, 900)
            check("[Try again] -> pdfBuild -> buttons", ui.n("pdfBuild") == 1 and ui.vis(DL) and not ui.has("could not be made"), ui.text()[:500])
        ui.done_("pdf failed " + role)


def s_after_final_sign(br):
    ui = Ui(br, role="OWNER", uid="p1")
    ui.open(T5)
    ui.click(d4.SIGN_BTN, 700)
    ui.fill_sign(decision="Accept")
    ui.save(1500)
    ui.run(900)
    calls = ui.calls("pdfBuild")
    check("after the final signature: one silent pdfBuild for this report", len(calls) == 1 and calls[0]["data"]["report_id"] == R5, calls)
    check("... then Download appears", ui.vis(DL), ui.text()[:500])
    ui.done_("final sign")


def s_pdf_download(br):
    ui = pdf_ui(br)
    ui.open(T6)
    check("no [Save file] before the data is there", not ui.vis(r"^Save file$"))
    ui.pg.evaluate("SILENT.pdfGet = true")
    ui.click(DL, 500)
    busy = ui.pg.locator("#view-report button:visible").filter(has_text=re.compile("Download|Getting", re.I))
    check("while getting: button off", busy.count() == 1 and busy.first.is_disabled(), busy.all_inner_texts())
    ui.wait(40)
    check("... pdfGet waits longer than 25 s (120 s)", not ui.has("could not be loaded"), ui.text()[-400:])
    ui.wait(100)
    check("... after 120 s: a message and Download again", ui.vis(DL) and ui.has("Email me the PDF"), ui.text()[-500:])
    ui.pg.evaluate("delete SILENT.pdfGet")
    ui.click(DL, 900)
    check("data ready: [Save file] and the hint line", ui.vis(r"^Save file$") and ui.has(HINT), ui.text()[-500:])
    a = ui.btn(r"^Save file$").first
    check("[Save file] is an <a download> with a blob: link and the file name",
          a.evaluate("e => e.tagName") == "A" and str(a.get_attribute("href")).startswith("blob:") and a.get_attribute("download") == "PR-KP12+345-MEC-0006_R1.pdf",
          (a.evaluate("e => e.tagName"), a.get_attribute("download")))
    got = ui.pg.evaluate("async () => { var a = Array.prototype.filter.call(document.querySelectorAll('a[download]'), e => e.getClientRects().length)[0]; "
                         "var b = await (await fetch(a.href)).blob(); return [b.type, await b.text()]; }")
    check("the blob is the PDF bytes, type application/pdf", got[0] == "application/pdf" and got[1].encode() == PDF_BYTES, got)
    check("fits 320px", ui.fits())
    ui.home()
    ui.open(T2)
    check("another report shows no Save file", not ui.vis(r"^Save file$"))
    ui.done_("download")
    for err in ("ServerError", "Offline"):
        ui = pdf_ui(br)
        ui.open(T6)
        if err == "Offline":
            ui.pg.evaluate("setNet(false)")           # day7 F: a read is tried twice, so stay offline
            ui.click(DL, 2600)
        else:
            ui.pg.evaluate("MODE.pdfGet = 'ServerError'")    # day7 F: fail both tries
            ui.click(DL, 2600)
            ui.pg.evaluate("delete MODE.pdfGet")
        check("pdfGet %s: a message, Download still there" % err, ui.vis(DL) and not ui.vis(r"^Save file$") and (ui.has(OFFLINE) if err == "Offline" else ui.has("could not be loaded")), ui.text()[-500:])
        ui.pg.evaluate("setNet(true)")
        ui.click(DL, 900)
        check("... second tap works", ui.vis(r"^Save file$"))
        ui.done_("download " + err)


def s_pdf_email(br):
    ui = pdf_ui(br)
    ui.open(T6)
    ui.click(MAIL, 900)
    c = ui.calls("pdfEmail")
    check("[Email me the PDF] -> pdfEmail {report_id} and a 'sent' line", len(c) == 1 and c[0]["data"] == {"report_id": R6} and ui.has("sent"), ui.text()[-400:])
    ui.done_("email")
    for err, detail, want in (("Invalid", "email", "no email address"), ("Invalid", "too_soon", "wait"), ("ServerError", None, "Not confirmed")):
        ui = pdf_ui(br)
        ui.open(T6)
        ui.pg.evaluate("a => { ONCE.pdfEmail = a[0]; DETAIL.pdfEmail = a[1]; }", [err, detail])
        ui.click(MAIL, 900)
        check("pdfEmail %s %s: says '%s'" % (err, detail or "", want), ui.has(want) and ui.vis(MAIL), ui.text()[-400:])
        ui.done_("email " + str(detail or err))
    ui = pdf_ui(br, mailFails=True)
    ui.open(T6)
    ui.click(MAIL, 900)
    check("{sent: false}: says it was not sent", ui.has("could not be sent") or ui.has("not sent"), ui.text()[-400:])
    ui.done_("email not sent")
    ui = pdf_ui(br)
    ui.open(T6)
    ui.pg.evaluate("NETFAIL.pdfEmail = 'NetworkError'")
    ui.click(MAIL, 900)
    check("offline: '%s'" % OFFLINE, ui.has(OFFLINE), ui.text()[-400:])
    ui.pg.evaluate("SILENT.pdfEmail = true")
    before = ui.n("pdfEmail")
    ui.click(MAIL, 300)
    b = ui.pg.locator("#view-report button:visible").filter(has_text=re.compile("Email|Sending", re.I))
    check("button off while sending, one call", b.count() == 1 and b.first.is_disabled() and ui.n("pdfEmail") == before + 1)
    ui.done_("email offline")


def s_flush(br):
    def flushed(ui, rid, label):
        c = ui.calls("notifyFlush")
        check("%s: one notifyFlush {report_id}" % label, len(c) == 1 and c[0]["data"] == {"report_id": rid}, c)

    ui = Ui(br, ready=True)
    ui.open_submit()
    ui.fill_sign()
    ui.save(1200)
    flushed(ui, R2, "reportSubmit")
    ui.done_("flush submit")

    for mode in ("silent", "ServerError"):
        ui = Ui(br, role="CONTRACTOR", uid="s1")
        ui.pg.evaluate("m => { if (m === 'silent') SILENT.notifyFlush = true; else MODE.notifyFlush = m; }", mode)
        ui.open_sign()
        ui.fill_sign(decision="Accept")
        ui.save(1200)
        flushed(ui, R3, "signSubmit (flush %s)" % mode)
        check("flush %s: the result shows at once, no banner, buttons usable" % mode, ui.has("Waiting for PTT / WTL") and not ui.banner() and ui.vis(r"←|^Back"), ui.text()[:400])
        ui.wait(30)
        check("flush %s: still no banner later" % mode, not ui.banner())
        ui.done_("flush sign " + mode)

    ui = Ui(br, role="CONTRACTOR", uid="s1")
    ui.pg.evaluate("MODE.signSubmit = 'Conflict'")
    ui.open_sign()
    ui.fill_sign(decision="Accept")
    ui.save(1200)
    check("a refused sign calls no notifyFlush", ui.n("notifyFlush") == 0, ui.n("notifyFlush"))
    ui.done_("flush refused")

    for word, fn in (("Reopen", "reportReopen"), ("Void", "reportVoid")):
        ui = Ui(br, role="ADMIN", uid="adm")
        ui.open(T3)
        d4.confirm_reason(ui, word, fn, "Wrong report")
        ui.run(900)
        flushed(ui, R3, fn)
        ui.done_("flush " + fn)

    ui = Ui(br)
    ui.open(T2)
    ui.run(700)
    ui.pg.locator("#view-report button:visible").filter(has_text=re.compile(r"signer", re.I)).first.click()
    ui.run(900)
    box = ui.pg.get_by_label(re.compile("Pim PTT"))
    if box.count():
        box.first.check()
    else:
        ui.pg.get_by_text("Pim PTT").first.click()
    ui.run(300)
    ui.click(r"^Save( signers)?$", 1200)
    check("setup: signers saved", ui.n("reportSignersSet") == 1, ui.btn(".").all_inner_texts())
    flushed(ui, R2, "reportSignersSet")
    ui.done_("flush signers")


def s_offline(br):
    for how in ("navigator", "message"):
        ui = Ui(br, role="CONTRACTOR", uid="s1")
        ui.open_sign()
        ui.fill_sign(decision="Accept")
        ink = ui.ink()
        if how == "navigator":
            ui.pg.evaluate("setNet(false)")
        else:
            ui.pg.evaluate("NETFAIL.signSubmit = 'NetworkError: Connection failure due to HTTP 0'")
        ui.save(900)
        check("sign, %s: '%s'" % (how, OFFLINE), ui.has(OFFLINE), ui.text()[-500:])
        check("sign, %s: modal stays with ink and Save" % how, ui.modal_open() and ui.ink() == ink and not ui.save_btn().is_disabled(), (ui.ink(), ink))
        if how == "navigator":
            ui.pg.evaluate("setNet(true)")
        ui.save(1200)
        c = ui.calls("signSubmit")
        check("sign, %s: retry uses the same sig_id and works" % how, len(c) == 2 and c[0]["data"]["sig_id"] == c[1]["data"]["sig_id"] and not ui.modal_open(), len(c))
        ui.done_("offline sign " + how)

    ui = Ui(br)
    ui.open(T3)
    ui.click(r"^I have a code$", 600)
    ui.pg.locator(d4.CODE_BOX).fill("042137")
    n = ui.n("reportGet")
    ui.pg.evaluate("NETFAIL.editCodeUse = 'NetworkError'")
    ui.click(r"^Use code$", 1200)
    check("edit code offline: the report is read again, '%s'" % OFFLINE, ui.n("reportGet") > n and ui.has(OFFLINE), (ui.n("reportGet") - n, ui.text()[-400:]))
    ui.done_("offline code")

    ui = Ui(br)
    ui.pg.evaluate("setNet(false)")
    ui.home()
    ui.click(r"^(My reports|Reports)$", 2600)     # day7 F: after the second try
    check("list while offline says '%s', not 'server'" % OFFLINE, ui.has(OFFLINE) and not ui.has("wrong on the server"), ui.text()[:400])
    ui.pg.evaluate("setNet(true)")
    ui.done_("offline list")

    ui = Ui(br)
    ui.pg.evaluate("NETFAIL.reportList = 'ScriptError: Exceeded maximum execution time'")
    ui.home()
    ui.click(r"^(My reports|Reports)$", 900)
    check("another failure while online is still a server error", not ui.has(OFFLINE), ui.text()[:400])
    ui.done_("server error")

    ui = Ui(br)
    ui.pg.evaluate("NETFAIL.photoUpload = 'NetworkError: Connection failure due to HTTP 0'")
    ui.capture_view(T1)
    ui.shoot(d3.picture("d5.jpg", (800, 600)), "offline shot")
    ok = ui.until("SRV().uploads.length === 1", 90000, 1000)
    check("upload queue: a network failure is retried and the photo arrives", ok and ui.n("photoUpload") >= 2, ui.n("photoUpload"))
    ui.done_("offline queue")


def s_watchers(br):
    for role in ("VENDOR", "CONTRACTOR", "OWNER", "VIEWER"):
        ui = Ui(br, role=role)
        ui.run(600)
        check("no [Watchers] on Home for %s" % role, not ui.vis(r"^Watchers$"), ui.btn(".").all_inner_texts())
        ui.done_("home " + role)
    ui = Ui(br, role="ADMIN", uid="adm")
    ui.run(600)
    ui.click(r"^Watchers$", 900)
    body = ui.text()
    check("list: names, company, scope label, an inactive one marked", "Gone Person" in body and "Step: PTT / WTL" in body and "All reports" in body and re.search("not active|inactive|disabled", body, re.I), body[:600])
    check("list fits 320px", ui.fits())

    # remove with a second tap
    cards = lambda: ui.pg.locator("#wa-list > *").count()
    ui.pg.locator("#wa-list button").first.click()
    ui.run(300)
    check("first tap only asks", ui.n("watcherDelete") == 0 and cards() == 2 and ui.has("Tap again"), ui.text()[:500])
    ui.pg.locator("#wa-list button").first.click()
    ui.run(900)
    check("second tap removes it", ui.n("watcherDelete") == 1 and ui.calls("watcherDelete")[0]["data"] == {"watch_id": "w1"} and cards() == 1, (ui.n("watcherDelete"), cards()))
    ui.pg.locator("#wa-list button").first.click()
    ui.wait(15)
    check("the question times out", not ui.has("Tap again"), ui.text()[:400])

    def pick(search, name):
        ui.pg.locator("#wa-search").fill(search)
        ui.run(500)
        ui.pg.locator("#wa-results button").filter(has_text=name).first.click()
        ui.run(300)

    def options(sel):
        return ui.pg.locator(sel + " option").evaluate_all("o => o.map(e => [e.value, e.textContent])")

    ui.click(r"^Add watcher$", 500)
    ui.pg.locator("#wa-search").fill("an")
    ui.run(500)
    res = ui.pg.locator("#wa-results button").all_inner_texts()
    check("user search by name or company", any("Anan" in x for x in res) and not any("Vera Vendor" == x for x in res), res)
    ui.pg.locator("#wa-search").fill("Dora")
    ui.run(500)
    check("a disabled user is not offered", ui.pg.locator("#wa-results button").count() == 0, ui.pg.locator("#wa-results button").all_inner_texts())
    ui.pg.locator("#wa-search").fill("")
    ui.click(r"^Save watcher$", 600)
    check("no user chosen: nothing sent", ui.n("watcherSave") == 0)
    pick("Anan", "Anan")
    check("scopes ALL, COMPANY, STEP", sorted(v for v, _ in options("#wa-scope_type")) == ["ALL", "COMPANY", "STEP"], options("#wa-scope_type"))
    ui.pg.locator("#wa-scope_type").select_option("STEP")
    check("STEP values VENDOR / SINOPEC / PTT", sorted(v for v, _ in options("#wa-scope_value") if v) == ["PTT", "SINOPEC", "VENDOR"], options("#wa-scope_value"))
    ui.pg.locator("#wa-scope_type").select_option("COMPANY")
    check("COMPANY values: vendor companies only", sorted(v for v, _ in options("#wa-scope_value") if v) == ["C_VA", "C_VB"], options("#wa-scope_value"))
    ui.pg.locator("#wa-scope_type").select_option("ALL")
    check("ALL: no value field", not ui.pg.locator("#wa-scope_value").is_visible())
    check("form fits 320px", ui.fits())
    ui.click(r"^Save watcher$", 900)
    c = ui.calls("watcherSave")
    check("save ALL sends value ''", len(c) == 1 and c[0]["data"] == {"user_id": "s1", "scope_type": "ALL", "scope_value": ""}, c)
    check("the new watcher is in the list", cards() == 2 and ui.has("Anan Sinopec"), cards())
    ui.click(r"^Add watcher$", 500)
    pick("Vera", "Vera Vendor")
    check("a VENDOR user: only COMPANY = own company", [v for v, _ in options("#wa-scope_type")] == ["COMPANY"] and [v for v, _ in options("#wa-scope_value") if v] == ["C_VA"],
          (options("#wa-scope_type"), options("#wa-scope_value")))
    ui.pg.evaluate("ONCE.watcherSave = 'Invalid'; DETAIL.watcherSave = 'scope_type'")
    ui.click(r"^Save watcher$", 900)
    check("Invalid from the server shows at the form", ui.pg.locator("#wa-form").is_visible() and (ui.pg.locator("#wa-form .err:visible").count() > 0 or ui.pg.locator("#wa-error:visible").count() > 0), ui.text()[:600])
    ui.click(r"^Save watcher$", 900)
    check("then saving works", cards() == 3 and ui.calls("watcherSave")[-1]["data"] == {"user_id": "v9", "scope_type": "COMPANY", "scope_value": "C_VA"}, ui.calls("watcherSave")[-1]["data"])
    ui.pg.evaluate("NETFAIL.watcherDelete = 'NetworkError'")
    ui.pg.locator("#wa-list button").first.click()
    ui.run(300)
    ui.pg.locator("#wa-list button").first.click()
    ui.run(900)
    check("remove offline: '%s', row kept, button usable" % OFFLINE, ui.has(OFFLINE) and cards() == 3 and not ui.pg.locator("#wa-list button").first.is_disabled(), ui.text()[:500])
    ui.done_("watchers")


# ---------------------------------------------------------------- print view

def pc(br, **cfg):
    ui = Ui(br, width=1200, touch=False, **cfg)
    ui.pg.set_viewport_size({"width": 1200, "height": 900})
    return ui


PRINT = r"^Print$"


def open_print(ui, title, ms=2500):
    ui.open(title)
    ui.click(PRINT, 900)
    ui.run(ms)


def pages(ui):
    return ui.pg.locator("#pv .pv-sheet").count()


def pv_text(ui):
    return ui.pg.evaluate("document.getElementById('pv').textContent")


def a4_pages(ui):
    ui.pg.emulate_media(media="print")
    pdf = ui.pg.pdf(prefer_css_page_size=True, print_background=True)
    ui.pg.emulate_media(media="screen")
    return len(re.findall(rb"/Type\s*/Page(?![a-zA-Z])", pdf))


def overflowing(ui):
    return ui.pg.evaluate("""() => Array.prototype.map.call(document.querySelectorAll('#pv .pv-sheet'), (s, i) => {
        var box = s.getBoundingClientRect(), foot = s.querySelector('.pv-foot').getBoundingClientRect(), bad = [];
        s.querySelectorAll('.pv-body *').forEach(e => { if (!e.getClientRects().length || e.matches('.pv-body > div')) return;
          var r = e.getBoundingClientRect(); if (r.bottom > foot.top + 1 || r.right > box.right + 1) bad.push(e.tagName + ' ' + e.className + ' ' + Math.round(r.bottom - foot.top)); });
        s.querySelectorAll('.pv-cap').forEach(c => { var p = c.parentNode.getBoundingClientRect(); if (c.getBoundingClientRect().bottom > p.bottom + 1) bad.push('caption cut'); });
        return bad.length ? 'page ' + (i + 1) + ': ' + bad.slice(0, 3).join(', ') : ''; }).filter(Boolean)""")


def s_print_button(br):
    ui = Ui(br)
    for title in (T2, T6):
        ui.open(title)
        check("phone: no [Print] on %r" % title, not ui.vis(PRINT), ui.btn(".").all_inner_texts())
    ui.done_("print phone")
    ui = pc(br)
    for title in (T2, T3, T4, T5, T6, T7):
        ui.open(title)
        ui.run(500)
        check("PC: [Print] on %r" % title, ui.btn(PRINT).count() == 1, ui.btn(".").all_inner_texts())
    ui.done_("print pc")


def s_print_view(br):
    for title, mark, status in ((T2, "DRAFT", "draft"), (T3, "DRAFT", "pending"), (T6, "", "completed"), (T7, "VOID", "void")):
        ui = pc(br)
        ui.pg.route(CDN, lambda r: r.abort())
        ui.open(title)
        before = ui.text()
        ui.click(PRINT, 900)
        ui.run(2500)
        m = ui.pg.locator("#pv-mark")
        shown = m.inner_text().strip() if m.is_visible() else ""
        check("%s: watermark %r" % (status, mark or "none"), shown == mark, shown)
        check("%s: 2 sheets (1 + photos)" % status, pages(ui) == 2, pages(ui))
        t = pv_text(ui)
        check("%s: header, labels, footer 'Page 1/2' with the hash" % status, "INSPECTION PHOTO REPORT" in t and "Page 1/2" in t and "Page 2/2" in t and "hash-" in t and "Rev" in t, t[:300])
        if status == "draft":
            check("draft number keeps -dr", "-0002-dr" in t, t[:300])
            check("link text when the QR library fails", "script.google.com" in t)
            check("Project / Contract No from pdf_head, as text", "CT-007" in t and "<img src=x" in t)
            check("empty remarks show a dash; 'No GPS' for a photo without", "No GPS" in t)
        if status == "completed":
            check("completed: live signatures only (no earlier revision)", "Old Vendor Signature" not in t and "First round comment" not in t and "Somchai Jaidee" in t and "Pim " in t, t[:600])
            imgs = ui.pg.evaluate("Array.prototype.map.call(document.querySelectorAll('#pv img[data-sig]'), e => [e.getAttribute('data-sig'), e.naturalWidth])")
            check("three signature images loaded", sorted(i for i, _ in imgs) == ["p6", "s6", "v6"] and all(w > 0 for _, w in imgs), imgs)
        check("%s: photos are full size by photoGet" % status, ui.n("photoGet") >= 1 and ui.pg.evaluate("Array.prototype.every.call(document.querySelectorAll('#pv img[data-photo]'), e => e.naturalWidth > 0)"), ui.n("photoGet"))
        check("%s: [Print now] ready" % status, ui.vis(r"^Print now$"), ui.btn(".").all_inner_texts())
        check("%s: nothing runs over a sheet" % status, not overflowing(ui), overflowing(ui))
        n = a4_pages(ui)
        check("%s: prints on exactly 2 A4 pages" % status, n == 2, n)
        ui.click(r"^Print now$", 300)
        check("%s: [Print now] calls window.print once" % status, ui.pg.evaluate("PRINTS") == 1)
        ui.click(r"^Close$", 600)
        check("%s: closing leaves the report page as it was" % status, ui.view() == "view-report" and not ui.pg.locator("#pv").is_visible() and ui.text() == before,
              (ui.view(), before[:100], ui.text()[:100]))
        ui.done_("print " + status)


def s_print_loading(br):
    ui = pc(br, manyPhotos=14)
    ui.pg.route(CDN, lambda r: r.abort())
    ui.open(T6)
    ui.pg.evaluate("SILENT.photoGet = true")
    ui.click(PRINT, 900)
    ui.run(900)
    n = ui.n("photoGet") + 0
    check("at most 3 pictures at a time", 2 <= n <= 3, n)
    check("[Print now] hidden while loading, a count is shown", not ui.vis(r"^Print now$") and re.search(r"\d+ of 14", ui.pg.inner_text("#pv-status")), ui.pg.inner_text("#pv-status"))
    ui.click(r"^Close$", 600)
    ui.wait(70)
    check("closed while loading: no further photoGet, no banner", ui.n("photoGet") == n and not ui.banner(), (n, ui.n("photoGet")))
    ui.pg.evaluate("delete SILENT.photoGet; ONCE.photoGet = 'Busy'")    # day7 F retries ServerError by itself
    ui.click(PRINT, 900)
    ui.run(4000)
    check("one failed photo: [Retry], no [Print now], no banner", ui.vis(r"^Retry$") and not ui.vis(r"^Print now$") and not ui.banner(), ui.btn(".").all_inner_texts())
    before = ui.n("photoGet")
    ui.click(r"^Retry$", 900)
    ui.run(2000)
    check("[Retry] loads only the failed one, then [Print now]", ui.n("photoGet") == before + 1 and ui.vis(r"^Print now$"), (before, ui.n("photoGet")))
    ui.pg.evaluate("window.HELD = Array.prototype.slice.call(document.querySelectorAll('#pv img'))")
    held = ui.pg.evaluate("HELD.filter(e => e.getAttribute('src')).length")
    ui.click(r"^Close$", 600)
    left = ui.pg.evaluate("[document.querySelectorAll('#pv img').length, HELD.filter(e => e.getAttribute('src') || e.onload || e.onerror).length]")
    check("Close frees every picture (no img left, src and handlers cleared)", held >= 14 and left == [0, 0], (held, left))
    ui.pg.evaluate("ONCE.photoGet = 'SessionExpired'")
    ui.click(PRINT, 900)
    ui.run(3000)
    check("session expires while pictures load: print view closes, login shows", not ui.pg.locator("#pv").is_visible() and ui.view() == "view-login"
          and ui.pg.evaluate("document.querySelectorAll('#pv img').length") == 0, (ui.view(), ui.pg.locator("#pv").is_visible()))
    ui.done_("print loading")


def s_print_layout(br):
    for photos, long_text in ((24, False), (14, True), (1, True)):
        ui = pc(br, manyPhotos=photos, longText=long_text)
        ui.pg.route(CDN, lambda r: r.abort())
        open_print(ui, T6, 6000)
        label = "%d photos%s" % (photos, ", 1000-char texts" if long_text else "")
        base = 1 + int(math.ceil(photos / 6.0))
        n = pages(ui)
        check("%s: %s sheets" % (label, base if not long_text else ">= %d" % base), n == base if not long_text else n >= base, n)
        check("%s: nothing runs over a sheet, no caption cut" % label, not overflowing(ui), overflowing(ui)[:3])
        p = a4_pages(ui)
        check("%s: A4 page count = sheet count" % label, p == n, (p, n))
        t = pv_text(ui)
        check("%s: footer numbers up to %d/%d" % (label, n, n), "Page %d/%d" % (n, n) in t)
        if long_text:
            miss = [pre for pre in ("rem", "ven", "sin", "ptt") if any(pre + "%03d" % i not in t for i in range(0, 140))]
            check("%s: every word of remarks and comments is there" % label, not miss, miss)
            first = ui.pg.locator("#pv .pv-sheet").first.inner_text()
            if "ptt139" not in first or "rem139" not in first:
                check("%s: page 1 says '(continued on the last page)'" % label, "(continued on the last page)" in first, first[-300:])
        ui.shot("d5_print_%d_%d" % (photos, long_text))
        ui.done_("print " + label)


def s_print_qr(br):
    ui = pc(br)
    open_print(ui, T6, 1500)
    ok = ui.until("!!document.querySelector('#pv-qr img') && document.querySelector('#pv-qr img').naturalWidth > 0", 8000)
    if not ok:
        note("print QR: the CDN library did not load (network?), picture not checked")
    check("QR picture in the print view, or the link text", ok or "script.google.com" in pv_text(ui))
    if ok:
        w = ui.pg.evaluate("document.querySelector('#pv-qr img').getBoundingClientRect().width")
        check("QR at least 2.5 cm wide", w >= 94, w)
    ui.done_("print qr")


# ---------------------------------------------------------------- REV 04 / 05: upload bar (T35)

# day7 G / I texts (contract REV 05)
WARN_PAGE = ("อย่าปิดหน้านี้", "ภาพที่ยังไม่อัปโหลดจะหาย", "Do not close this page. Photos not uploaded yet will be lost.")
DONE_PAGE = ("อัปโหลดครบแล้ว", "ปิดหน้านี้ได้", "All photos uploaded. You can close this page.")
OPEN = r"^(ตรวจสอบ\s*)?Open$"
LINE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari Line/13.1.0"
# the bar = the fixed element that holds one of its texts
BAR_JS = r"""() => { var re = /Do not close|All photos uploaded|need(s)? attention/, all = document.body.getElementsByTagName('*'), i, e;
  for (i = 0; i < all.length; i++) { e = all[i];
    if (e.tagName === 'SCRIPT' || e.tagName === 'STYLE') continue;
    if (getComputedStyle(e).position === 'fixed' && e.getClientRects().length && re.test(e.innerText || '')) return e; }
  return null; }"""
COVER_JS = r"""() => { var bar = (""" + BAR_JS + r""")(); if (!bar) return ['no bar'];
  function hits() { var b = bar.getBoundingClientRect(), out = [];
    Array.prototype.forEach.call(document.querySelectorAll('button, a.btn, input, select, textarea'), function (c) {
      if (bar.contains(c) || !c.getClientRects().length) return;
      var r = c.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight && r.left < b.right && r.right > b.left && r.top < b.bottom - 1 && r.bottom > b.top + 1) out.push((c.innerText || c.id || c.tagName).trim()); });
    return out; }
  var views = Array.prototype.filter.call(document.querySelectorAll('.view'), function (v) { return !v.hidden; });
  var modals = Array.prototype.filter.call(document.querySelectorAll('.modal'), function (m) { return m.getClientRects().length; });
  var scrollers = [document.scrollingElement].concat(views, modals);
  var atTop, atEnd;
  scrollers.forEach(function (s) { s.scrollTop = 0; });
  var b = bar.getBoundingClientRect(); atTop = b.top < innerHeight / 2 ? hits() : [];
  scrollers.forEach(function (s) { s.scrollTop = s.scrollHeight; });
  atEnd = b.top >= innerHeight / 2 ? hits() : [];
  scrollers.forEach(function (s) { s.scrollTop = 0; });
  return atTop.concat(atEnd); }"""


def bar_text(ui):
    return ui.pg.evaluate("() => { var b = (" + BAR_JS + ")(); return b ? b.innerText.replace(/\\s+/g, ' ').trim() : ''; }")


def queued(br, captions, ua=None, on=None, **cfg):
    ui = Ui(br, **cfg)
    if ua:
        ui.pg.add_init_script("Object.defineProperty(navigator, 'userAgent', { get: function () { return '%s'; } })" % ua)
        ui.cfg(**cfg)
    ui.capture_view(on or T2)
    ui.pg.evaluate("window.GATE = []")
    pic = d3.picture("bar.jpg", (800, 600))
    for c in captions:
        ui.shoot(pic, c)
    ui.run(600)
    return ui


def release(ui, err=None, ms=900):
    ui.until("GATE.length > 0", 90000, 1000)
    ui.pg.evaluate("e => GATE.shift()(e)", err)
    ui.run(ms)


def has(t, parts):
    return all(x in t for x in parts)


def progress(ui):
    """'done/total' as the card's progress bar tells a screen reader, '' without a card."""
    return ui.pg.evaluate("() => { var b = (" + BAR_JS + ")(), p = b && b.querySelector('progress, [role=progressbar]');"
                          " return p ? (p.getAttribute('aria-valuenow') || p.value) + '/' + (p.getAttribute('aria-valuemax') || p.max) : ''; }")


def s_upload_bar(br):
    ui = Ui(br)
    check("nothing queued: no bar", bar_text(ui) == "", bar_text(ui))
    ui.done_("bar none")

    ui = queued(br, ["b one", "b two", "b three"])
    t = bar_text(ui)
    check("3 queued: progress 0 of 3, and the count shown", progress(ui) == "0/3" and re.search(r"0\s*/\s*3", t), (progress(ui), t))
    check("outside LINE: the warning, Thai and English", has(t, WARN_PAGE) and "LINE" not in t, t)
    has_bar = ui.pg.evaluate("() => { var b = (" + BAR_JS + ")(); return !!b && !!b.querySelector('progress, [role=progressbar]'); }")
    check("there is a progress bar element", has_bar)
    check("capture view at 320: no control under the bar, no sideways scroll", ui.pg.evaluate(COVER_JS) == [] and ui.fits(), ui.pg.evaluate(COVER_JS))
    ui.pg.screenshot(path=d3.OUT + "/d5_bar_capture.png")
    release(ui)
    check("one done: 1 of 3", progress(ui) == "1/3", progress(ui))
    ui.click(r"←|^Back", 900)
    check("report view keeps the bar", progress(ui) == "1/3", (ui.view(), bar_text(ui)))
    check("report view at 320: no control under the bar", ui.pg.evaluate(COVER_JS) == [], ui.pg.evaluate(COVER_JS))
    ui.home()
    ui.click(r"←|^Back|^Home", 600) if ui.btn(r"←|^Back|^Home").count() else None
    check("home keeps the bar", progress(ui) == "1/3", (ui.view(), bar_text(ui)))
    release(ui)
    release(ui, ms=500)
    t = bar_text(ui)
    check("all done: 'All photos uploaded. You can close this page.' in both languages", has(t, DONE_PAGE) and "อย่าปิด" not in t, t)
    ui.wait(3)
    check("... still there after 3.5 s", "All photos uploaded" in bar_text(ui), bar_text(ui))
    ui.wait(3)
    check("... gone after 5 s", bar_text(ui) == "", bar_text(ui))
    ui.capture_view(T2)
    ui.shoot(d3.picture("bar.jpg", (800, 600)), "b four")
    ui.run(600)
    check("a new queue starts again at 0 of 1", progress(ui) == "0/1", progress(ui))
    release(ui)
    ui.done_("bar progress")

    ui = queued(br, ["l one"], ua=LINE_UA)
    check("in LINE (day 7 C): the same 'Do not close this page' warning", has(bar_text(ui), WARN_PAGE) and "close LINE" not in bar_text(ui), bar_text(ui))
    release(ui, ms=500)
    check("in LINE (day 7 C): 'You can close this page.'", has(bar_text(ui), DONE_PAGE), bar_text(ui))
    ui.done_("bar LINE")

    for err, label in (("net", "offline"), ("Busy", "Busy"), ("ServerError", "ServerError")):
        ui = queued(br, ["w one", "w two"])
        release(ui, ms=500)
        release(ui, err, ms=500)
        t = bar_text(ui)
        if err == "net":
            check("offline wait: red 'no connection' texts, 1 photo left", has(t, ("ไม่มีสัญญาณ อย่าปิดหน้านี้", "เหลือ 1 ภาพที่ยังไม่อัปโหลด", "ถ้าปิดตอนนี้ภาพจะหาย", "No connection. Do not close this page.", "1 photo(s) not uploaded will be lost.")) and progress(ui) == "1/2", (t, progress(ui)))
        else:
            check("%s wait: still the 'do not close' state, not 'No connection' (day7 G has no other state)" % label, has(t, WARN_PAGE) and "No connection" not in t and "ไม่มีสัญญาณ" not in t and progress(ui) == "1/2", (t, progress(ui)))
        release(ui, ms=500)
        check("%s: the retry arrives, count goes forward to the end" % label, "All photos uploaded" in bar_text(ui), bar_text(ui))
        ui.done_("bar wait " + label)

    ui = queued(br, ["f bad", "f good"])
    release(ui, "Invalid", ms=700)
    t = bar_text(ui)
    check("one failed for good, one moving: progress (of 2) and 'need attention'", progress(ui).endswith("/2") and re.search(r"1 photo(\(s\))?s? needs? attention", t) and "มี 1 ภาพอัปโหลดไม่ได้" in t and ui.vis(OPEN), (progress(ui), t))
    release(ui, ms=900)
    ui.wait(7)
    t = bar_text(ui)
    check("only the failed one left: 'attention' stays, never 'All photos uploaded'", re.search(r"1 photo(\(s\))?s? needs? attention", t) and "All photos uploaded" not in t, t)
    ui.home()
    ui.click(r"←|^Back|^Home", 600) if ui.btn(r"←|^Back|^Home").count() else None
    ui.click(OPEN, 1200)
    check("[Open] opens that report", ui.view() == "view-report" and T2 in ui.text() and "f bad" in ui.text(), (ui.view(), ui.text()[:300]))
    check("attention bar covers no control on the report", ui.pg.evaluate(COVER_JS) == [], ui.pg.evaluate(COVER_JS))
    ui.pg.screenshot(path=d3.OUT + "/d5_bar_attention.png")
    ui.click(r"^Remove$", 300, last=True)
    ui.click(r"again to remove", 900, last=True)
    check("removing the failed photo removes the attention bar", "attention" not in bar_text(ui), bar_text(ui))
    ui.done_("bar failed")

    ui = queued(br, ["r one", "r two", "r three"])
    release(ui)
    release(ui, "Invalid", ms=700)                   # only a failed photo can be removed
    ui.click(r"←|^Back", 900)
    rem = ui.btn(r"^Remove$").count()
    ui.click(r"^Remove$", 300, last=True)
    ui.click(r"again to remove", 900, last=True)
    check("a removed queued photo lowers m: 1 of 2", rem > 0 and progress(ui) == "1/2", (rem, progress(ui)))
    ui.pg.evaluate("localStorage.setItem('qaGate', '1')")
    ui.pg.add_init_script("if (localStorage.getItem('qaGate')) window.GATE = [];")
    ui.cfg()
    ui.run(1500)
    check("after a reload: only the waiting ones count, 0 of 1", progress(ui) == "0/1", progress(ui))
    ui.done_("bar remove / reload")

    ui = queued(br, ["q one"])
    ui.click(r"←|^Back", 900)
    ui.click(r"^Show QR$", 900)
    check("QR view: bar shown, no control under it", progress(ui) == "0/1" and ui.pg.evaluate(COVER_JS) == [], (bar_text(ui), ui.pg.evaluate(COVER_JS)))
    ui.done_("bar qr")

    ui = queued(br, ["m bad", "m wait"], on=T1, ready=True)     # T2 is the report that is ready to submit
    release(ui, "Conflict", ms=700)
    ui.home()
    ui.open_submit()
    under = ui.pg.evaluate("() => { var b = document.getElementById('ub').getBoundingClientRect(), m = Array.prototype.filter.call(document.querySelectorAll('.modal'), function (e) { return e.getClientRects().length; })[0]; return m ? [m.getBoundingClientRect().top >= b.bottom - 1, b.top, b.height] : null; }")
    check("sign modal open: the card is at the top, the modal starts below it", ui.modal_open() and under and under[0] and under[1] < 1 and under[2] > 0, under)
    check("... attention still said, [Open] hidden so the signature cannot be lost", "attention" in bar_text(ui) and not ui.vis(OPEN), (bar_text(ui), ui.vis(OPEN)))
    ui.save_btn().scroll_into_view_if_needed()
    box, bar = ui.save_btn().bounding_box(), ui.pg.locator("#ub").bounding_box()
    check("... Save is reachable below the card", box["y"] >= bar["y"] + bar["height"] - 1 and box["y"] + box["height"] <= 640, (box, bar))
    ui.pg.screenshot(path=d3.OUT + "/d5_bar_sign.png")
    ui.done_("bar modal")

    ui = queued(br, ["p one"])
    ui.click(r"←|^Back", 900)
    ui.pg.emulate_media(media="print")
    check("@media print: the bar is not printed", bar_text(ui) == "", bar_text(ui))
    ui.pg.emulate_media(media="screen")
    check("... back on screen it is there", progress(ui) == "0/1", progress(ui))
    ui.pg.evaluate("document.getElementById('rd-print').click()")
    ui.run(2500)
    check("print view open: the bar is hidden", ui.pg.locator("#pv").is_visible() and bar_text(ui) == "", (ui.pg.locator("#pv").is_visible(), bar_text(ui)))
    ui.click(r"^Close$", 900)
    check("... and back after Close", "0 of 1" in bar_text(ui), bar_text(ui))
    ui.done_("bar print")


SECTIONS = [s_static, s_pdf_states, s_pdf_poll, s_pdf_failed, s_after_final_sign, s_pdf_download, s_pdf_email, s_flush, s_offline,
            s_watchers, s_print_button, s_print_view, s_print_loading, s_print_layout, s_print_qr, s_upload_bar]


def main():
    os.makedirs(d3.OUT, exist_ok=True)
    want = sys.argv[1:]
    todo = [f for f in SECTIONS if not want or f.__name__[2:] in want]
    with sync_playwright() as p:
        br = p.chromium.launch()
        for fn in todo:
            name = fn.__name__[2:]
            print("\n== " + name, flush=True)
            try:
                fn(br)
            except Exception as e:  # a missing element must not hide the other sections
                check(name + ": section crashed", False, " ".join(str(e).split("\n")[:3]))
            for c in list(br.contexts):
                c.close()
        br.close()
    bad = d3.results.count(False)
    print("\n%d passed, %d failed   (screenshots in %s)" % (d3.results.count(True), bad, d3.OUT))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
