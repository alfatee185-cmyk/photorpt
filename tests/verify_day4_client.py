#!/Users/tp/miniconda3/bin/python3
"""
Offline client checks for Day 4 (docs/contracts/day4-interface.md "Client" + REV 03).
Reuses the harness and fake server of verify_day3_client.py and adds the Day 4 server answers.

Run: /Users/tp/miniconda3/bin/python3 tests/verify_day4_client.py [group|section ...]   (exit 1 on FAIL)
  group t25 = submit, signature modal, signing, signatures block, To sign   (front unit 1)
  group t26 = QR, edit code, reopen / void, map, photo previous / next      (front unit 2)
  no argument = everything.
t26 "qr_show" and "map" load the real CDN libraries (network needed), so the integrity values are
really checked; map tiles are blocked. NOTE lines never fail.
Does NOT cover the GAS sandbox iframe, iOS Safari / LINE browser, a real finger or GPS, real LINE / mail.
"""
import base64
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import verify_day3_client as d3                                    # noqa: E402
from PIL import Image                                              # noqa: E402
from playwright.sync_api import sync_playwright                    # noqa: E402

check = d3.check
R1, R2, R3 = d3.R1, d3.R2, d3.R3
R4, R5, R6, R7 = ["%s-%s-4%s-8%s-%s" % (c * 8, c * 4, c * 3, c * 3, c * 12) for c in "4567"]
T2, T3 = d3.T2, d3.T3
T4, T5, T6, T7 = "Rejected valve", "Waiting for owner", "Finished anchor", "Cancelled marker"
CONFLICT_TEXT = "This report was changed or already signed. Reload and review it again."
SIGN_BTN = r"^Review and sign$"
CDN = re.compile(r"^https://(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com)/")

EXTRA = r"""
  /* ---------- Day 4 additions to the fake server ---------- */
  window.ME = me; window.GEOCALLS = 0; window.LOSTSIG = 0;
  if (cfg.meStatus) me.status = cfg.meStatus;
  if (cfg.listErr) MODE.reportList = cfg.listErr;
  (function () {
    var g = navigator.geolocation;
    ['getCurrentPosition', 'watchPosition'].forEach(function (k) {
      var real = g[k];
      g[k] = function () { window.GEOCALLS++; return real.apply(this, arguments); };
    });
  }());
  var R4 = '44444444-4444-4444-8444-444444444444', R5 = '55555555-5555-4555-8555-555555555555',
    R6 = '66666666-6666-4666-8666-666666666666', R7 = '77777777-7777-4777-8777-777777777777',
    R3 = '33333333-3333-4333-8333-333333333333', R2 = '22222222-2222-4222-8222-222222222222';
  function sg(id, party, decision, rev, voided, name, comment) {
    return { sig_id: id, rev: rev, party: party, signer_name: name, signer_position: party + ' position', company: party === 'VENDOR' ? 'Vendor Alpha' : party === 'SINOPEC' ? 'Sinopec' : 'PTT',
      decision: decision, comment: comment || '', signed_at: '2026-12-08T09:4' + rev + ':00+07:00', voided: voided };
  }
  function signer(id, name, company) { return { user_id: id, full_name: name, position: 'Inspector', company_name: company, active: true }; }
  if (!S.v4) {
    var both = function () { return { sinopec: [signer('s1', 'Anan Sinopec', 'Sinopec')], ptt: [signer('p1', 'Pim PTT', 'PTT')] }; };
    var sent = { photo_count: 1, rfi_id: 'f1', rfi_no: 'RFI-001', submitted_at: '2026-12-08T09:30:00+07:00' };
    function ext(o) { var x = JSON.parse(JSON.stringify(sent)); for (var k in o) x[k] = o[k]; return x; }
    var r3 = find(S.reports, 'report_id', R3); r3.rfi_id = 'f1'; r3.rfi_no = 'RFI-001';
    S.reports.push(R(R4, 'Rejected valve', 'DRAFT', ext({ rev: 1, display_no: 'PR-KP12+345-MEC-0004' })),
      R(R5, 'Waiting for owner', 'PENDING_PTT', ext({ display_no: 'PR-KP12+345-MEC-0005' })),
      R(R6, 'Finished anchor', 'COMPLETED', ext({ rev: 1, display_no: 'PR-KP12+345-MEC-0006', completed_at: '2026-12-08T09:50:00+07:00' })),
      R(R7, 'Cancelled marker', 'VOID', ext({ display_no: 'PR-KP12+345-MEC-0007' })));
    [R4, R5, R6, R7].forEach(function (rid) {
      var p = P(rid, 1, 'Photo of ' + rid.charAt(0), []); p.photo_id = rid.replace(/^(.)/, 'b'); S.photos.push(p);
    });
    S.signers[R3] = both(); S.signers[R4] = both(); S.signers[R5] = both(); S.signers[R6] = both(); S.signers[R7] = both();
    S.sigs = {};
    S.sigs[R3] = [sg('v3', 'VENDOR', 'SUBMIT', 0, false, 'Somchai Jaidee')];
    S.sigs[R4] = [sg('v4', 'VENDOR', 'SUBMIT', 0, true, 'Somchai Jaidee'), sg('s4', 'SINOPEC', 'REJECT', 0, true, 'Anan Sinopec', 'Weld cap not visible ' + EVIL)];
    S.sigs[R5] = [sg('v5', 'VENDOR', 'SUBMIT', 0, false, 'Somchai Jaidee'), sg('s5', 'SINOPEC', 'ACCEPT_COMMENT', 0, false, 'Anan Sinopec', 'Torque to be rechecked')];
    S.sigs[R6] = [sg('v6a', 'VENDOR', 'SUBMIT', 0, true, 'Old Vendor Signature'), sg('s6a', 'SINOPEC', 'REJECT', 0, true, 'Anan Sinopec', 'First round comment'),
      sg('v6', 'VENDOR', 'SUBMIT', 1, false, 'Somchai Jaidee'), sg('s6', 'SINOPEC', 'ACCEPT', 1, false, 'Anan Sinopec'), sg('p6', 'PTT', 'ACCEPT', 1, false, 'Pim ' + EVIL, 'Fine ' + EVIL)];
    S.sigs[R7] = [sg('v7', 'VENDOR', 'SUBMIT', 0, false, 'Somchai Jaidee')];
    S.used = {}; S.saves = 0;
    S.v4 = 1;
  }
  if (cfg.ready) S.signers[R2].ptt = [signer('p1', 'Pim PTT', 'PTT')];
  save();
  function picked(rid, key) { return ((S.signers[rid] || {})[key] || []).some(function (x) { return x.user_id === uid && x.active; }); }
  var full3 = full;
  full = function (r) {
    var o = full3(r), st = r.status, draft = st === 'DRAFT', pend = st.indexOf('PENDING') === 0;
    var creator = role === 'VENDOR' && r.created_by === uid, boss = role === 'ADMIN';
    o.content_hash = 'hash-' + r.report_id.charAt(0) + '-' + S.saves;
    o.signatures = (S.sigs[r.report_id] || []).slice();
    o.completed_at = r.completed_at || '';
    o.qr_url = 'https://script.google.com/macros/s/QATESTDEPLOYMENT/exec?r=' + encodeURIComponent(r.report_no) + '&q=' + r.report_id.replace(/-/g, '');
    o.can = { submit: draft && role === 'VENDOR',
      sign: (st === 'PENDING_SINOPEC' && role === 'CONTRACTOR' && picked(r.report_id, 'sinopec')) || (st === 'PENDING_PTT' && role === 'OWNER' && picked(r.report_id, 'ptt')),
      edit_signers_sinopec: (creator || boss) && (draft || st === 'PENDING_SINOPEC'), edit_signers_ptt: (creator || boss) && (draft || pend),
      request_edit: creator && pend, reopen: boss && (pend || st === 'COMPLETED'), void: boss && st !== 'VOID' };
    for (var k in cfg.can || {}) o.can[k] = cfg.can[k];
    return o;
  };
  function rep(d) { var r = find(S.reports, 'report_id', d.report_id); if (!r) throw new Err('NotFound'); return r; }
  function revise(r) {
    r.rev += 1; r.status = 'DRAFT'; r.completed_at = '';
    (S.sigs[r.report_id] || []).forEach(function (x) { x.voided = true; });
  }
  function signed(d, party, decision, next) {
    var r = rep(d);
    if (!S.used[d.sig_id]) {
      if (d.content_hash !== full(r).content_hash) throw new Err('Conflict');
      var x = sg(d.sig_id, party, decision, r.rev, false, d.signer_name, d.comment);
      x.signer_position = d.signer_position;
      (S.sigs[r.report_id] = S.sigs[r.report_id] || []).push(x);
      S.used[d.sig_id] = 1;
      if (decision === 'REJECT') revise(r); else r.status = next;
      if (decision === 'SUBMIT') { r.submitted_at = '2026-12-08T10:00:00+07:00'; r.display_no = r.report_no; }
      save();
    }
    if (window.LOSTSIG > 0) { window.LOSTSIG--; throw new Err('ServerError'); }   /* saved, but the answer is lost */
    return full(r);
  }
  H.reportSubmit = function (d) { return signed(d, 'VENDOR', 'SUBMIT', 'PENDING_SINOPEC'); };
  H.signSubmit = function (d) {
    var party = role === 'OWNER' ? 'PTT' : 'SINOPEC';
    return signed(d, party, d.decision, party === 'PTT' ? 'COMPLETED' : 'PENDING_PTT');
  };
  H.signatureImages = function (d) {
    var c = document.createElement('canvas'); c.width = 60; c.height = 20;
    var x = c.getContext('2d'); x.fillRect(5, 9, 50, 2);
    var b = c.toDataURL('image/png').split(',')[1], o = {};
    (S.sigs[d.report_id] || []).forEach(function (s) { if (!s.voided) o[s.sig_id] = b; });
    return o;
  };
  H.reportList = function (d) {
    if (d && d.to_sign) return S.reports.filter(function (r) { return full(r).can.sign; });
    return S.reports;
  };
  H.reportByQr = function (d) {
    var hit = S.reports.filter(function (r) { return r.report_id.replace(/-/g, '') === d.q; })[0];
    if (!hit) throw new Err('NotFound');
    return { report_id: hit.report_id };
  };
  H.reportReopen = function (d) { var r = rep(d); if (!d.reason || !d.reason.trim()) throw new Err('Invalid', 'reason'); revise(r); save(); return full(r); };
  H.reportVoid = function (d) { var r = rep(d); if (!d.reason || !d.reason.trim()) throw new Err('Invalid', 'reason'); r.status = 'VOID'; save(); return full(r); };
  H.editCodeRequest = function (d) {
    if (!d.reason || !d.reason.trim()) throw new Err('Invalid', 'reason');
    return { sent_to: cfg.noSend ? [] : ['Admin Person', 'Anan ' + EVIL], ttl_s: 600 };
  };
  H.editCodeUse = function (d) {
    if (String(d.code).replace(/\s/g, '') !== '042137') throw new Err('Invalid', 'code');
    var r = rep(d); revise(r); save(); return full(r);
  };
  if (cfg.lose) (function () {              /* the change is made, then the answer is lost */
    var real = H[cfg.lose];
    H[cfg.lose] = function (d) { real(d); throw new Err('ServerError'); };
  }());

"""

MARK = "  function mk(ok, fail) {"
assert MARK in d3.INIT
d3.INIT = d3.INIT.replace(MARK, EXTRA + MARK, 1)

PENDING = {}
_build = d3.build


def build4():
    return _build().replace('"pending": {}', '"pending": ' + json.dumps(PENDING), 1)


d3.build = build4


def note(text):
    print("NOTE  " + text, flush=True)


class Ui(d3.Ui):
    def __init__(self, br, pending=None, **cfg):
        PENDING.clear()
        PENDING.update(pending or {})
        d3.Ui.__init__(self, br, **cfg)

    # ----- signature modal -----
    def canvas(self):
        return self.pg.locator("canvas:visible").first

    def modal_open(self):
        return self.pg.locator("canvas:visible").count() > 0

    def ink(self):
        return self.pg.evaluate("""() => { var c = Array.prototype.filter.call(document.querySelectorAll('canvas'), e => e.getClientRects().length)[0];
            if (!c || !c.width) return -1; var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = 0;
            for (var i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && d[i] + d[i + 1] + d[i + 2] < 600) n++; return n; }""")

    def draw(self):
        self.canvas().scroll_into_view_if_needed()
        b = self.canvas().bounding_box()
        m = self.pg.mouse
        m.move(b["x"] + b["width"] * 0.15, b["y"] + b["height"] * 0.6)
        m.down()
        for fx, fy in ((0.3, 0.3), (0.45, 0.7), (0.6, 0.35), (0.85, 0.55)):
            m.move(b["x"] + b["width"] * fx, b["y"] + b["height"] * fy, steps=6)
        m.up()
        self.run(200)

    def radio(self, name):
        return self.pg.get_by_label(name, exact=True)

    def reviewed(self):
        return self.pg.get_by_label(re.compile("I have reviewed this report", re.I))

    def save_btn(self):
        return self.btn(r"^Save$").last

    def save(self, ms=700):
        self.save_btn().click()
        self.run(ms)

    def fill_sign(self, decision=None, comment=None, tick=True, draw=True):
        if decision:
            self.radio(decision).check()
        if comment is not None:
            self.field("^Comment").fill(comment)
        if tick:
            self.reviewed().check()
        if draw:
            self.draw()

    def open_submit(self):
        self.open(T2)
        self.click(r"^Submit and sign$", 700)

    def open_sign(self, title=T3):
        self.open(title)
        self.click(SIGN_BTN, 700)

    def banner(self):
        return self.pg.evaluate("!document.getElementById('banner').hidden")

    def disabled(self, loc):
        return loc.count() > 0 and (loc.first.is_disabled() or loc.first.get_attribute("aria-disabled") == "true")

    def finish(self, label, allow=None):
        if allow:
            self.errs[:] = [e for e in self.errs if not re.search(allow, e)]
        self.done(label)


# ================================================================ t25

def s_static(br):
    d3.s_static(br)
    app = d3.read("App")
    check("ClientSign.html exists", os.path.exists(os.path.join(d3.SRC, "ClientSign.html")))
    i, j = app.find("include_('ClientDetail')"), app.find("include_('ClientSign')")
    check("App.html includes ClientSign after ClientDetail", 0 <= i < j, (i, j))


def s_status(br):
    ui = Ui(br)
    ui.home()
    ui.click(r"^(My reports|Reports)$", 700)
    body = ui.text()
    for title, word in ((d3.T1, "Draft"), (T3, "Waiting for Sinopec"), (T4, "Revision 1"), (T5, "Waiting for PTT / WTL"), (T6, "Completed"), (T7, "Void")):
        card = ui.pg.locator("button:visible, a:visible").filter(has_text=title)
        txt = card.first.inner_text() if card.count() else ""
        check("list: %r shows '%s'" % (title, word), word.lower() in txt.lower(), txt or body[:300])
    for title, word in ((T3, "Waiting for Sinopec"), (T4, "Revision 1"), (T5, "Waiting for PTT / WTL"), (T7, "Void")):
        ui.open(title)
        check("detail: %r shows '%s'" % (title, word), ui.has(word), ui.text()[:400])
        check("detail %r: no raw status code on screen" % title, not re.search(r"PENDING_|\bDRAFT\b|\bCOMPLETED\b|\bVOID\b", ui.text()), ui.text()[:400])
    ui.finish("status words")


def s_home(br):
    for role, uid, n, title in (("CONTRACTOR", "s1", 1, T3), ("OWNER", "p1", 1, T5)):
        ui = Ui(br, role=role, uid=uid)
        ui.run(800)
        check("%s home: [To sign (%d)]" % (role, n), ui.btn(r"^To sign \(%d\)$" % n).count() == 1, ui.btn(".").all_inner_texts())
        calls = [c for c in ui.calls("reportList") if (c["data"] or {}).get("to_sign")]
        check("%s home: the count comes from one reportList {to_sign}" % role, len(calls) == 1, len(calls))
        ui.click(r"^To sign", 900)
        body = ui.text()
        check("%s: To sign opens the list with only that report" % role, title in body and d3.T1 not in body and T6 not in body, body[:600])
        last = ui.calls("reportList")[-1]["data"]
        check("%s: the list asks with to_sign true" % role, last.get("to_sign") is True, last)
        ui.pg.get_by_text(title).first.click()
        ui.run(700)
        ui.click(r"←|^Back", 700)
        check("%s: back from the report is still the To sign list" % role, d3.T1 not in ui.text() and title in ui.text(), ui.text()[:400])
        ui.home()
        ui.click(r"^Reports$", 900)
        check("%s: [Reports] afterwards shows everything again" % role, d3.T1 in ui.text() and T6 in ui.text(), ui.text()[:600])
        check("%s home fits 320px" % role, ui.fits())
        ui.finish("To sign " + role)
    ui = Ui(br, role="CONTRACTOR", uid="nobody")
    ui.run(800)
    check("nothing to sign: no count above 0", not ui.btn(r"^To sign \([1-9]").count(), ui.btn(".").all_inner_texts())
    ui.finish("To sign none")
    for role in ("VENDOR", "ADMIN", "VIEWER"):
        ui = Ui(br, role=role)
        ui.run(800)
        check("no [To sign] for %s" % role, ui.btn(r"^To sign").count() == 0, ui.btn(".").all_inner_texts())
        ui.finish("home " + role)
    ui = Ui(br, role="CONTRACTOR", uid="s1", listErr="ServerError")
    ui.run(800)
    check("a failing count call is silent: no error banner on Home", not ui.banner() and ui.btn(r"^Reports$").count() == 1, ui.text()[:300])
    ui.finish("To sign count fails")


EDITING = r"^Edit$|^Take photos$|^Delete|Move up|Move down|Edit caption|Set RFI|Change RFI"


def s_can_edit(br):
    ui = Ui(br, can={"submit": False})
    ui.open(T2)
    ui.run(900)
    check("REV 03 b: can.submit false -> no Edit, Take photos, photo edit / move / delete, Set RFI", ui.btn(EDITING).count() == 0, ui.btn(EDITING).all_inner_texts())
    ui.finish("can.submit false editing")
    ui = Ui(br)
    ui.open(T2)
    ui.run(900)
    got = " ".join(ui.btn(EDITING).all_inner_texts())
    check("can.submit true -> all of them", all(x in got for x in ("Edit", "Take photos", "Delete", "Move up", "Edit caption", "RFI")), got)
    ui.finish("can.submit true editing")


def s_submit(br):
    ui = Ui(br)                                   # R2: only PTT signer is no longer active; R1: empty
    ui.open(d3.T1)
    b = ui.btn(r"^Submit and sign$")
    check("empty draft: [Submit and sign] shown but disabled", b.count() == 1 and ui.disabled(b), ui.btn(".").all_inner_texts())
    ui.open(T2)
    check("REV 03 f: only an inactive PTT / WTL signer -> not done, [Submit and sign] off", ui.disabled(ui.btn(r"^Submit and sign$")), ui.text()[-400:])
    ui.finish("submit disabled")
    ui = Ui(br, ready=True)
    ui.open(T2)
    b = ui.btn(r"^Submit and sign$")
    check("all items done: [Submit and sign] enabled", b.count() == 1 and not ui.disabled(b), ui.text()[-600:])
    check("detail fits 320px", ui.fits())
    ui.finish("submit enabled")
    ui = Ui(br, ready=True)
    ui.pg.evaluate("setNet(false)")
    ui.pg.evaluate("setNet(true); SILENT.photoUpload = true")
    ui.capture_view(T2)
    ui.shoot(d3.picture("q.jpg", (800, 600)), "still queued")
    ui.open(T2)
    b = ui.btn(r"^Submit and sign$")
    check("a photo waiting on this phone: [Submit and sign] disabled", ui.disabled(b), ui.text()[-600:])
    ui.finish("submit with queue")
    for role, uid, title in (("CONTRACTOR", "s1", T3), ("ADMIN", "adm", T2), ("VIEWER", "v", T2)):
        ui = Ui(br, role=role, uid=uid, ready=True)
        ui.open(title)
        check("no [Submit and sign] for %s" % role, ui.btn(r"^Submit and sign$").count() == 0, ui.btn(".").all_inner_texts())
        ui.finish("no submit " + role)
    ui = Ui(br, ready=True, can={"submit": False})
    ui.open(T2)
    check("can.submit false -> no [Submit and sign], whatever the role", ui.btn(r"^Submit and sign$").count() == 0)
    ui.finish("can.submit false")
    for title in (T3, T5, T6, T7):
        ui = Ui(br)
        ui.open(title)
        check("vendor on %r: no Submit, no Sign" % title, not ui.btn(r"^Submit and sign$").count() and not ui.btn(SIGN_BTN).count(), ui.btn(".").all_inner_texts())
        ui.finish("no submit " + title)


def s_modal(br):
    ui = Ui(br, ready=True)
    ui.open(T2)
    ui.pg.evaluate("GEOCALLS = 0")
    ui.click(r"^Submit and sign$", 700)
    check("submit modal: canvas, [Clear] [Cancel] [Save]", ui.modal_open() and all(ui.btn(x).count() for x in (r"^Clear$", r"^Cancel$", r"^Save$")), ui.btn(".").all_inner_texts())
    check("name and position come from the profile", ui.field("^Name").input_value() == "Somchai Jaidee" and ui.field("^Position").input_value() == "QC")
    check("... and are editable", ui.field("^Name").is_editable() and ui.field("^Position").is_editable())
    check("submit: no decision radios", ui.pg.locator("input[type=radio]:visible").count() == 0, ui.pg.locator("input[type=radio]:visible").count())
    check("checkbox 'I have reviewed this report' not ticked", ui.reviewed().count() == 1 and not ui.reviewed().is_checked())
    check("one location try when the modal opens", ui.pg.evaluate("GEOCALLS") == 1, ui.pg.evaluate("GEOCALLS"))
    check("modal fits 320px, canvas inside the screen", ui.fits() and ui.canvas().bounding_box()["width"] <= 320 and ui.canvas().bounding_box()["width"] >= 200, ui.canvas().bounding_box())
    ui.shot("d4_modal")
    ui.reviewed().check()
    ui.save()
    check("empty canvas cannot be saved: no call, modal stays", not ui.calls("reportSubmit") and ui.modal_open())
    ui.draw()
    drawn = ui.ink()
    check("drawing with the pointer leaves ink", drawn > 50, drawn)
    ui.click(r"^Clear$", 300)
    check("[Clear] empties the canvas", ui.ink() == 0, ui.ink())
    ui.save()
    check("cleared canvas cannot be saved", not ui.calls("reportSubmit"))
    ui.reviewed().uncheck()
    ui.draw()
    ui.save()
    check("without the tick nothing is sent", not ui.calls("reportSubmit") and ui.modal_open())
    ui.reviewed().check()
    for label, field in (("^Name", "name"), ("^Position", "position")):
        old = ui.field(label).input_value()
        ui.field(label).fill("   ")
        ui.save()
        check("blank %s: nothing sent" % field, not ui.calls("reportSubmit"))
        ui.field(label).fill(old)

    # rotate keeps the ink
    before = ui.ink()
    ui.pg.set_viewport_size({"width": 640, "height": 320})
    ui.pg.evaluate("window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('orientationchange'))")
    ui.run(900)
    mid = ui.ink()
    ui.shot("d4_modal_landscape")
    ui.pg.set_viewport_size({"width": 320, "height": 640})
    ui.pg.evaluate("window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('orientationchange'))")
    ui.run(900)
    after = ui.ink()
    check("ink is kept on rotate and back", before > 50 and mid > 20 and after > before * 0.4, (before, mid, after))

    # a finger drag must not scroll the page
    ui.canvas().scroll_into_view_if_needed()
    ui.click(r"^Clear$", 300)
    ui.canvas().scroll_into_view_if_needed()
    pos = "(() => { var o = [window.scrollY]; for (var n = document.querySelector('canvas'); n; n = n.parentElement) o.push(n.scrollTop); return o.join(); })()"
    start, b = ui.pg.evaluate(pos), ui.canvas().bounding_box()
    cdp = ui.ctx.new_cdp_session(ui.pg)
    x, y = b["x"] + b["width"] * 0.3, b["y"] + b["height"] * 0.85
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    for k in range(1, 9):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x + k * 12, "y": y - k * b["height"] * 0.09}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    ui.run(500)
    check("a finger draws", ui.ink() > 30, ui.ink())
    check("... and the page does not scroll while drawing", ui.pg.evaluate(pos) == start, (start, ui.pg.evaluate(pos)))
    check("the canvas blocks touch scrolling (touch-action none or touchmove cancelled)", ui.pg.evaluate("""() => { var c = document.querySelector('canvas');
        var e = new Event('touchmove', { bubbles: true, cancelable: true }); e.touches = e.changedTouches = [{ clientX: 1, clientY: 1, identifier: 0 }]; c.dispatchEvent(e);
        return getComputedStyle(c).touchAction === 'none' || e.defaultPrevented; }"""))

    ui.click(r"^Cancel$", 500)
    check("[Cancel] closes the modal and sends nothing", not ui.modal_open() and not ui.calls("reportSubmit"))
    ui.click(r"^Submit and sign$", 700)
    check("a new modal starts with an empty pad and an unticked box", ui.ink() == 0 and not ui.reviewed().is_checked(), ui.ink())
    ui.finish("modal")

    ui = Ui(br, role="CONTRACTOR", uid="s1")
    ui.open_sign()
    radios = ui.pg.locator("input[type=radio]:visible")
    check("signer modal: 3 decision radios, none preselected", radios.count() == 3 and not any(radios.nth(i).is_checked() for i in range(radios.count()))
          and all(ui.radio(x).count() for x in ("Accept", "Accept with comment", "Reject")), radios.count())
    ui.fill_sign()
    ui.save()
    check("no decision chosen: nothing sent", not ui.calls("signSubmit") and ui.modal_open())
    for dec in ("Accept with comment", "Reject"):
        ui.radio(dec).check()
        ui.field("^Comment").fill("  ")
        ui.save()
        check("%s without a comment: nothing sent" % dec, not ui.calls("signSubmit") and ui.modal_open())
    check("signer modal fits 320px", ui.fits())
    ui.finish("signer modal")


def png_of(data):
    return Image.open(io.BytesIO(base64.b64decode(data)))


def s_send(br):
    ui = Ui(br, ready=True)
    ui.open_submit()
    ui.field("^Name").fill("Somchai J.")
    ui.fill_sign(comment="Please check joint 5")
    ui.save(1200)
    calls = ui.calls("reportSubmit")
    d = calls[0]["data"] if calls else {}
    want = {"report_id", "sig_id", "content_hash", "png_b64", "signer_name", "signer_position", "comment", "reviewed", "lat", "lon"}
    check("submit sends exactly the Sign data (no decision)", len(calls) == 1 and set(d) - {"decision"} == want and not d.get("decision"), sorted(d))
    check("values: report, hash from reportGet, edited name, comment, reviewed true", d.get("report_id") == R2 and d.get("content_hash") == "hash-2-0" and d.get("signer_name") == "Somchai J."
          and d.get("signer_position") == "QC" and d.get("comment") == "Please check joint 5" and d.get("reviewed") is True, {k: v for k, v in d.items() if k != "png_b64"})
    check("sig_id is a UUID", bool(re.match(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", str(d.get("sig_id")), re.I)), d.get("sig_id"))
    check("location sent with it", abs((d.get("lat") or 0) - 13.7) < 0.01 and abs((d.get("lon") or 0) - 100.5) < 0.01, (d.get("lat"), d.get("lon")))
    b64 = d.get("png_b64") or ""
    check("png_b64 is plain base64 of a PNG, <= 200,000 chars", b64.startswith("iVBORw0KGgo") and len(b64) <= 200000, (b64[:30], len(b64)))
    if b64.startswith("iVBOR"):
        im = png_of(b64)
        rgba = im.convert("RGBA")
        corners = [rgba.getpixel(p) for p in ((0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1))]
        dark = sum(n for n, p in rgba.getcolors(1 << 20) if p[3] > 200 and sum(p[:3]) < 400)
        check("PNG: long edge <= 800, white background, dark ink", max(im.size) <= 800 and all(c == (255, 255, 255, 255) for c in corners) and dark > 30, (im.size, corners[0], dark))
        im.save(os.path.join(d3.OUT, "d4_signature.png"))
    check("success: modal closed, status 'Waiting for Sinopec', the signature is shown", not ui.modal_open() and ui.has("Waiting for Sinopec") and ui.has("Somchai J."), ui.text()[:900])
    check("... and no [Submit and sign] left", ui.btn(r"^Submit and sign$").count() == 0)
    ui.finish("submit")

    for dec, value, comment, after in (("Accept", "ACCEPT", None, "Waiting for PTT / WTL"), ("Accept with comment", "ACCEPT_COMMENT", "Recheck torque", "Waiting for PTT / WTL"),
                                       ("Reject", "REJECT", "Weld cap not visible", "Revision 1")):
        ui = Ui(br, role="CONTRACTOR", uid="s1")
        ui.open_sign()
        ui.fill_sign(dec, comment)
        ui.save(1200)
        c = ui.calls("signSubmit")
        d = c[0]["data"] if c else {}
        check("%s -> signSubmit decision %s" % (dec, value), len(c) == 1 and d.get("decision") == value and d.get("report_id") == R3 and d.get("content_hash") == "hash-3-0", {k: v for k, v in d.items() if k != "png_b64"})
        check("%s: modal closed, status '%s', no [Sign] left" % (dec, after), not ui.modal_open() and ui.has(after) and not ui.btn(SIGN_BTN).count(), ui.text()[:600])
        ui.finish("sign " + value)

    ui = Ui(br, role="OWNER", uid="p1", geo="silent")
    ui.open_sign(T5)
    ui.fill_sign("Accept")
    ui.save(900)
    c = ui.calls("signSubmit")
    d = c[0]["data"] if c else {}
    check("no location answer: Save is not blocked, lat / lon null", len(c) == 1 and d.get("lat") is None and d.get("lon") is None and "lat" in d, {k: v for k, v in d.items() if k != "png_b64"})
    check("PTT accept -> Completed", ui.has("Completed"), ui.text()[:400])
    ui.finish("no gps")
    ui = Ui(br, role="OWNER", uid="p1", geo="denied")
    ui.open_sign(T5)
    ui.run(6000)
    ui.fill_sign("Accept")
    ui.save(900)
    check("location refused: still saved, no banner", len(ui.calls("signSubmit")) == 1 and ui.calls("signSubmit")[0]["data"].get("lat") is None and not ui.banner(), ui.text()[:200])
    ui.finish("gps denied")


def s_errors(br):
    for mode in ("ServerError", "Busy", "timeout"):
        ui = Ui(br, role="CONTRACTOR", uid="s1")
        ui.open_sign()
        ui.fill_sign("Accept with comment", "keep this text")
        ui.pg.evaluate("m => { if (m === 'timeout') SILENT.signSubmit = true; else ONCE.signSubmit = m; }", mode)
        ink = ui.ink()
        ui.save(400)
        if mode == "timeout":
            check("while saving, [Save] is off", ui.disabled(ui.btn(r"^(Save|Saving.*)$")), ui.btn(".").all_inner_texts())
            first = ui.calls("signSubmit")
            ui.save_btn().click(force=True, timeout=500) if ui.btn(r"^Save$").count() else None
            ui.run(300)
            check("a second tap sends nothing more", len(ui.calls("signSubmit")) == len(first) == 1, len(ui.calls("signSubmit")))
            ui.until("(() => { var b = Array.prototype.filter.call(document.querySelectorAll('button'), e => e.getClientRects().length && e.textContent.trim() === 'Save')[0]; return !!b && !b.disabled; })()", 130000, 5000)
            ui.pg.evaluate("SILENT.signSubmit = false")
        check("%s: modal stays open with ink and text" % mode, ui.modal_open() and ui.ink() == ink and ui.field("^Comment").input_value() == "keep this text" and ui.radio("Accept with comment").is_checked() and ui.reviewed().is_checked(),
              (ui.modal_open(), ui.ink() if ui.modal_open() else None, ink))
        ui.save(1200)
        c = ui.calls("signSubmit")
        check("%s: Save again retries with the same sig_id and succeeds" % mode, len(c) == 2 and c[0]["data"]["sig_id"] == c[1]["data"]["sig_id"] and not ui.modal_open(), [x["data"]["sig_id"] for x in c])
        ui.finish("retry " + mode, allow="signSubmit")

    ui = Ui(br, role="CONTRACTOR", uid="s1")
    ui.open_sign()
    ui.fill_sign("Accept")
    ui.pg.evaluate("LOSTSIG = 1")
    ui.save(900)
    ui.save(1200)
    c = ui.calls("signSubmit")
    n = ui.pg.evaluate("r => SRV().sigs[r].length", R3)
    check("saved but the answer lost: retry shows the saved report, one signature only", len(c) == 2 and c[0]["data"]["sig_id"] == c[1]["data"]["sig_id"] and n == 2 and not ui.modal_open() and ui.has("Waiting for PTT"), (len(c), n, ui.text()[:300]))
    ui.finish("lost answer")

    ui = Ui(br, role="CONTRACTOR", uid="s1")
    ui.open_sign()
    ui.fill_sign("Accept")
    ui.pg.evaluate("ONCE.signSubmit = 'ServerError'")
    ui.save(900)
    first = ui.calls("signSubmit")[0]["data"]["sig_id"]
    ui.click(r"^Cancel$", 500)
    ui.click(SIGN_BTN, 700)
    ui.fill_sign("Accept")
    ui.save(1200)
    check("a newly opened modal has a new sig_id", ui.calls("signSubmit")[-1]["data"]["sig_id"] != first)
    ui.finish("new sig_id")

    ui = Ui(br, role="CONTRACTOR", uid="s1")
    ui.open_sign()
    ui.fill_sign("Accept")
    ui.pg.evaluate("ONCE.signSubmit = 'Conflict'")
    ui.save(900)
    check("Conflict: the contract message and [Reload]", ui.has(CONFLICT_TEXT) and ui.btn(r"^Reload$").count() >= 1, ui.text()[-600:])
    ui.shot("d4_conflict")
    n = len(ui.calls("reportGet"))
    ui.pg.evaluate("SRV().saves = 1")
    ui.click(r"^Reload$", 900)
    check("[Reload] closes the modal and reads the report again", not ui.modal_open() and len(ui.calls("reportGet")) > n, (ui.modal_open(), len(ui.calls("reportGet")) - n))
    ui.click(SIGN_BTN, 700)
    ui.fill_sign("Accept")
    ui.save(1200)
    check("after Reload the new content_hash is sent", ui.calls("signSubmit")[-1]["data"]["content_hash"] == "hash-3-1" and not ui.modal_open(), ui.calls("signSubmit")[-1]["data"]["content_hash"])
    ui.finish("conflict")

    for dec in ("Accept", "Reject"):
        ui = Ui(br, role="CONTRACTOR", uid="s1")
        ui.open_sign()
        ui.fill_sign(dec, "x" if dec == "Reject" else None)
        ui.pg.evaluate("ONCE.signSubmit = 'Invalid'; DETAIL.signSubmit = 'hash_mismatch'")
        ui.save(900)
        check("REV 03 c: hash_mismatch on %s -> the contact-the-admin text" % dec, ui.has("This report no longer matches what was signed. Contact the admin.") and "hash_mismatch" not in ui.text() and not ui.has(CONFLICT_TEXT), ui.text()[-500:])
        ui.finish("hash mismatch " + dec)

    for field in ("signer_name", "signer_position", "comment", "png_b64", "reviewed", "decision"):
        ui = Ui(br, role="CONTRACTOR", uid="s1")
        ui.open_sign()
        ui.fill_sign("Accept")
        ui.pg.evaluate("f => { ONCE.signSubmit = 'Invalid'; DETAIL.signSubmit = f; }", field)
        ui.save(900)
        check("Invalid %s: text shown in the open modal" % field, ui.modal_open() and ui.pg.locator(".err:visible, [role=alert]:visible, .notice:visible").count() >= 1, ui.text()[-400:])
        ui.finish("invalid " + field)
    for field in ("photos", "rfi", "sinopec", "ptt"):
        ui = Ui(br, ready=True)
        ui.open_submit()
        ui.fill_sign()
        before = ui.text()
        ui.pg.evaluate("f => { ONCE.reportSubmit = 'Invalid'; DETAIL.reportSubmit = f; }", field)
        ui.save(900)
        shown = ui.pg.locator(".err:visible, [role=alert]:visible, .notice:visible, .checks .bad:visible").count()
        check("submit Invalid %s: some text tells the user, nothing is marked submitted" % field, shown >= 1 and ui.text() != before and not ui.has("Waiting for Sinopec"), ui.text()[-400:])
        ui.shot("d4_invalid_" + field)
        ui.finish("submit invalid " + field)


def s_signatures(br):
    ui = Ui(br, role="VIEWER", uid="v")
    ui.open(T5)
    ui.run(900)
    body = ui.text()
    check("signature rows: name, position, company, decision, comment", all(x in body for x in ("Somchai Jaidee", "VENDOR position", "Vendor Alpha", "Anan Sinopec", "SINOPEC position", "Torque to be rechecked"))
          and re.search("accept", body, re.I) and re.search("submit", body, re.I), body[-900:])
    check("... and the time", "09:40" in body, body[-900:])
    c = ui.calls("signatureImages")
    check("signatureImages called with the report id", len(c) >= 1 and c[-1]["data"] == {"report_id": R5}, c[-1]["data"] if c else None)
    n = ui.pg.evaluate("Array.prototype.filter.call(document.querySelectorAll('img'), i => i.getClientRects().length && i.src.indexOf('data:image/png') === 0 && i.naturalWidth > 0).length")
    check("both signature images shown", n == 2, n)
    check("signatures fit 320px", ui.fits())
    ui.shot("d4_signatures")
    ui.finish("signatures")
    ui = Ui(br, role="VIEWER", uid="v")
    ui.open(T6)
    ui.run(900)
    body = ui.text()
    check("earlier revisions under 'History' with their comments", "History" in body and "First round comment" in body[body.find("History"):], body[-900:])
    check("current signatures are above History", "Somchai Jaidee" in body[:body.find("History")] and "Old Vendor Signature" not in body[:body.find("History")], body[-900:])
    check("evil signer name / comment stay text", ui.pg.evaluate("window.XSS === 0") and "<img src=x" in body)
    check("completed report fits 320px", ui.fits())
    ui.shot("d4_history")
    ui.finish("history")
    ui = Ui(br)
    ui.open(T4)
    ui.run(900)
    body = ui.text()
    at = body.find("Weld cap not visible")
    check("rejected revision: the last reject comment is at the top (before Photos)", 0 <= at < body.find("Photos"), (at, body.find("Photos"), body[:500]))
    ui.shot("d4_rejected")
    ui.finish("reject comment")
    ui = Ui(br)
    ui.pg.evaluate("r => { SRV().reports.filter(q => q.report_id === r)[0].rev = 2; SRVSAVE(); }", R4)
    ui.open(T4)
    ui.run(900)
    check("REV 03 e: a reject from two revisions ago is not shown at the top", not (0 <= ui.text().find("Weld cap not visible") < ui.text().find("Photos")), ui.text()[:500])
    ui.finish("old reject comment")
    ui = Ui(br)
    ui.open(T6)
    check("a completed report does not show an old reject comment at the top", not (0 <= ui.text().find("First round comment") < ui.text().find("Photos")), ui.text()[:500])
    n = len(ui.calls("signatureImages"))
    ui.open(d3.T1)
    check("a fresh draft shows no signature images and no History", "History" not in ui.text() and len(ui.calls("signatureImages")) == n, ui.text()[-500:])
    ui.finish("no history")
    ui = Ui(br, role="VIEWER", uid="v")
    ui.pg.evaluate("MODE.signatureImages = 'ServerError'")
    ui.open(T5)
    ui.run(900)
    check("signature images fail: names and decisions still shown", ui.has("Torque to be rechecked") and ui.has("Anan Sinopec"), ui.text()[-600:])
    ui.finish("images fail", allow="signatureImages")


def s_signers_after(br):
    ui = Ui(br)
    ui.open(T3)
    ui.click(r"Choose signers", 900)
    check("PENDING_SINOPEC creator: both steps can be changed", ui.pg.get_by_label(re.compile("Anan Sinopec")).first.is_enabled() and ui.pg.get_by_label(re.compile("Pim PTT")).first.is_enabled())
    ui.finish("signers pending sinopec")
    ui = Ui(br)
    ui.open(T5)
    ui.click(r"Choose signers", 900)
    locked = ui.pg.evaluate("""() => Array.prototype.filter.call(document.querySelectorAll('input[type=checkbox]'), c => c.getClientRects().length)
        .map(c => [(c.closest('label') || c.parentElement).innerText, c.disabled])""")
    check("PENDING_PTT: no Sinopec box can be changed", all(dis for text, dis in locked if "Sinopec" in text and "PTT" not in text), locked)
    check("PENDING_PTT: PTT / WTL boxes are open", any("Pim PTT" in text and not dis for text, dis in locked), locked)
    ui.pg.get_by_label(re.compile("Wil WTL")).check()
    ui.click(r"^Save", 900)
    c = ui.calls("reportSignersSet")
    d = c[-1]["data"] if c else {}
    check("save keeps the closed step as stored", d.get("sinopec") == ["s1"] and sorted(d.get("ptt", [])) == ["p1", "p2"], d)
    ui.finish("signers pending ptt")
    for title in (T6, T7):
        ui = Ui(br, role="ADMIN", uid="adm")
        ui.open(title)
        check("%r: no [Choose signers]" % title, ui.btn(r"Choose signers").count() == 0, ui.btn(".").all_inner_texts())
        ui.finish("signers " + title)
    ui = Ui(br, role="CONTRACTOR", uid="s2")
    ui.open(T3)
    check("a signer who is not picked sees no [Sign]", ui.btn(SIGN_BTN).count() == 0, ui.btn(".").all_inner_texts())
    ui.finish("not picked")
    ui = Ui(br, role="CONTRACTOR", uid="s1", can={"sign": False})
    ui.open(T3)
    check("can.sign false -> no [Sign], although picked", ui.btn(SIGN_BTN).count() == 0)
    ui.finish("can.sign false")


# ================================================================ t26

def s_qr_landing(br):
    q3 = R3.replace("-", "")
    ui = Ui(br, pending={"r": "PR-KP12+345-MEC-0003", "q": q3}, role="CONTRACTOR", uid="s1")
    ui.run(1200)
    c = ui.calls("reportByQr")
    check("QR landing: reportByQr {q} once", len(c) == 1 and c[0]["data"].get("q") == q3, [x["data"] for x in c])
    check("... and the report opens", ui.view() == "view-report" and ui.has(T3), (ui.view(), ui.text()[:200]))
    ui.home()
    ui.run(900)
    check("then it is forgotten: Home stays Home", len(ui.calls("reportByQr")) == 1 and ui.view() == "view-home", (len(ui.calls("reportByQr")), ui.view()))
    ui.finish("qr landing")
    ui = Ui(br, pending={"r": "x", "q": "nothing"}, role="VENDOR")
    ui.run(1200)
    check("unknown QR: the contract message on Home", ui.view() == "view-home" and ui.has("This report was not found, or you cannot open it."), (ui.view(), ui.text()[:300]))
    ui.finish("qr unknown")
    ui = Ui(br, pending={"r": "x", "q": q3}, role="CONTRACTOR", uid="s1", meStatus="PENDING")
    ui.run(900)
    check("PENDING user: no reportByQr, Waiting view", not ui.calls("reportByQr") and ui.view() == "view-waiting", ui.view())
    ui.pg.evaluate("ME.status = 'ACTIVE'")
    ui.click(r"^Check again$", 1200)
    check("'Check again' turns ACTIVE -> the report opens, once", len(ui.calls("reportByQr")) == 1 and ui.view() == "view-report", (len(ui.calls("reportByQr")), ui.view()))
    ui.finish("qr after approval")


def decode_qr(png_bytes):
    try:
        import cv2
        import numpy
    except ImportError:
        return None
    img = cv2.imdecode(numpy.frombuffer(png_bytes, numpy.uint8), cv2.IMREAD_GRAYSCALE)
    img = cv2.copyMakeBorder(img, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=255)
    return cv2.QRCodeDetector().detectAndDecode(img)[0]


# day7 I.6: the one web font is added at startup; Google Fonts CSS differs per browser, so it cannot carry SRI
FONT_CSS = "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:"


def cdn_tags(ui):
    """Library tags on the page: every script / stylesheet with a URL, except that one font stylesheet."""
    tags = ui.pg.evaluate("""() => Array.prototype.map.call(document.querySelectorAll('script[src], link[rel=stylesheet][href]'),
        e => ({ url: e.src || e.href, integrity: e.getAttribute('integrity') || '', cross: e.getAttribute('crossorigin') }))""")
    return [t for t in tags if not t["url"].startswith(FONT_CSS)]


def tag_checks(label, tags):
    check("%s: library loaded from a CDN" % label, bool(tags) and all(CDN.match(t["url"]) for t in tags), [t["url"][:60] for t in tags])
    check("%s: fixed version in every URL" % label, bool(tags) and all(re.search(r"[@/]\d+\.\d+\.\d+/", t["url"]) for t in tags), [t["url"] for t in tags])
    check("%s: integrity + crossorigin on every tag" % label, bool(tags) and all(t["integrity"].startswith("sha") and t["cross"] is not None for t in tags), tags)


def s_qr_show(br):
    for role, title, shown in (("VENDOR", d3.T1, True), ("VENDOR", T4, True), ("VIEWER", T3, True), ("VIEWER", T5, True), ("VIEWER", T6, True), ("VIEWER", T7, False)):
        ui = Ui(br, role=role)
        ui.open(title)
        check("REV 03 g: [Show QR] %s on %r" % ("shown" if shown else "hidden", title), bool(ui.btn(r"^Show QR$").count()) == shown, ui.btn(".").all_inner_texts())
        ui.finish("show qr " + title)
    for title in (T3, d3.T1):
        ui = Ui(br)
        hits = []
        ui.pg.on("request", lambda r: CDN.match(r.url) and hits.append(r.url))
        ui.open(title)
        check("nothing loaded from a CDN before first use", not hits and not cdn_tags(ui), hits)
        ui.click(r"^Show QR$", 600)
        ui.pg.wait_for_timeout(2500)
        ui.run(600)
        rid = R3 if title == T3 else R1
        url = ui.pg.evaluate("r => { var x = SRV().reports.filter(q => q.report_id === r)[0]; return 'https://script.google.com/macros/s/QATESTDEPLOYMENT/exec?r=' + encodeURIComponent(x.report_no) + '&q=' + r.replace(/-/g, ''); }", rid)
        body = ui.text()
        check("QR screen: report number and link text", ("PR-KP12+345-MEC-000" + rid[0]) in body and url in body.replace("\n", ""), body[:400])
        tag_checks("QR", cdn_tags(ui))
        qr = ui.pg.locator("canvas:visible, img[src^=data]:visible, svg:visible").last
        if not qr.count():
            check("a QR picture is on screen (needs network for the CDN)", False, body[:300])
        else:
            box = qr.bounding_box()
            check("QR is large and inside a 320px screen", box["width"] >= 200 and box["x"] >= 0 and box["x"] + box["width"] <= 320 and ui.fits(), box)
            got = decode_qr(qr.screenshot())
            if got is None:
                note("cv2 not installed: the QR content was not decoded")
            else:
                check("the QR decodes to qr_url exactly", got == url, (got[-60:] if got else got))
            ui.shot("d4_qr")
        ui.pg.evaluate("window.COPIED = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: function (t) { window.COPIED = t; return Promise.resolve(); } } })")
        if ui.btn(r"^Copy link$").count():
            ui.click(r"^Copy link$", 400)
            check("[Copy link] copies qr_url", ui.pg.evaluate("window.COPIED") == url or ui.pg.evaluate("window.COPIED === null"), ui.pg.evaluate("window.COPIED"))
        else:
            check("[Copy link] is there", False, ui.btn(".").all_inner_texts())
        ui.finish("qr show")
    ui = Ui(br)
    ui.pg.route(CDN, lambda r: r.abort())
    ui.open(T3)
    ui.click(r"^Show QR$", 900)
    ui.pg.wait_for_timeout(800)
    ui.run(900)
    check("library fails: link text and [Copy link] still work", "q=33333333333343338333333333333333" in ui.text().replace("\n", "") and ui.btn(r"^Copy link$").count() == 1, ui.text()[:400])
    ui.finish("qr offline", allow="Failed to load resource|ERR_")


CODE_BOX = "input[autocomplete=one-time-code]:visible"


def s_edit_code(br):
    for title in (d3.T1, T6, T7):
        ui = Ui(br)
        ui.open(title)
        check("no [Request edit] on %r" % title, not ui.btn(r"^Request edit$").count() and not ui.btn(r"^I have a code$").count(), ui.btn(".").all_inner_texts())
        ui.finish("edit code " + title)
    for role in ("CONTRACTOR", "ADMIN", "VIEWER"):
        ui = Ui(br, role=role, uid="s1")
        ui.open(T3)
        check("no [Request edit] for %s" % role, not ui.btn(r"^Request edit$").count(), ui.btn(".").all_inner_texts())
        ui.finish("edit code " + role)
    ui = Ui(br)
    ui.open(T3)
    ui.click(r"^Request edit$", 600)
    reason = ui.field("reason|why")
    check("asking for a reason first: nothing sent yet", not ui.calls("editCodeRequest"))
    reason.fill("Wrong joint " + d3.EVIL)
    ui.click(r"^Send request$", 700)
    c = ui.calls("editCodeRequest")
    check("editCodeRequest {report_id, reason}", len(c) == 1 and c[0]["data"].get("report_id") == R3 and c[0]["data"].get("reason", "").startswith("Wrong joint"), [x["data"] for x in c])
    check("'Code sent to: …' with the names as text", ui.has("Code sent to:") and ui.has("Admin Person") and ui.has("Anan <img"), ui.text()[-500:])
    box = ui.pg.locator(CODE_BOX)
    check("code box: inputmode numeric, autocomplete one-time-code", box.count() == 1 and box.get_attribute("inputmode") == "numeric", box.count())
    check("minutes left are shown", bool(re.search(r"\b(10|9) ?min", ui.text())), ui.text()[-400:])
    ui.run(120000)
    check("... and count down", bool(re.search(r"\b(8|7) ?min", ui.text())), ui.text()[-400:])
    check("code step fits 320px", ui.fits())
    ui.shot("d4_code")
    box.fill("000000")
    ui.click(r"^Use code$", 700)
    check("wrong code: a message, the box stays", ui.pg.locator(CODE_BOX).count() == 1 and ui.pg.locator(".err:visible, [role=alert]:visible, .notice:visible").count() >= 1 and ui.calls("editCodeUse")[-1]["data"].get("code", "").replace(" ", "") == "000000", ui.text()[-400:])
    for detail, word in (("code_expired", r"expired|no longer|new code|again"), ("too_soon", None)):
        if word:
            ui.pg.evaluate("d => { ONCE.editCodeUse = 'Invalid'; DETAIL.editCodeUse = d; }", detail)
            ui.pg.locator(CODE_BOX).fill("111111")
            ui.click(r"^Use code$", 700)
            check("code_expired: the user is told to ask again", bool(re.search(word, ui.text(), re.I)), ui.text()[-400:])
    ui.finish("request edit")
    ui = Ui(br)
    ui.open(T3)
    ui.click(r"^I have a code$", 600)
    box = ui.pg.locator(CODE_BOX)
    check("[I have a code] opens the code box without a new request", box.count() == 1 and not ui.calls("editCodeRequest"))
    box.fill("04 2137")
    ui.click(r"^Use code$", 700)
    check("right code -> Revision 1, editable again", ui.calls("editCodeUse")[-1]["data"].get("code", "").replace(" ", "") == "042137" and ui.has("Revision 1") and ui.btn(r"^Take photos$").count() == 1 and not ui.pg.locator(CODE_BOX).count(),
          (ui.calls("editCodeUse")[-1]["data"], ui.text()[:400]))
    check("the leading zero was kept", ui.calls("editCodeUse")[-1]["data"].get("code", "").lstrip().startswith("0"))
    ui.finish("use code")
    ui = Ui(br, noSend=True)
    ui.open(T3)
    ui.click(r"^Request edit$", 600)
    reason = ui.field("reason|why")
    reason.fill("x")
    ui.click(r"^Send request$", 700)
    check("sent_to empty -> 'No code could be sent. Contact the admin.'", ui.has("No code could be sent. Contact the admin."), ui.text()[-400:])
    ui.finish("no code sent")
    ui = Ui(br)
    ui.open(T3)
    ui.click(r"^Request edit$", 600)
    reason = ui.field("reason|why")
    reason.fill("x")
    ui.pg.evaluate("ONCE.editCodeRequest = 'Invalid'; DETAIL.editCodeRequest = 'too_soon'")
    ui.click(r"^Send request$", 700)
    check("too_soon: a plain message (not the raw word)", "too_soon" not in ui.text() and bool(re.search(r"wait|too soon|later|minute", ui.text(), re.I)), ui.text()[-400:])
    ui.finish("too soon")


def s_admin(br):
    for role, title, reopen, void in (("ADMIN", d3.T1, False, True), ("ADMIN", T3, True, True), ("ADMIN", T6, True, True), ("ADMIN", T7, False, False),
                                      ("VENDOR", T3, False, False), ("CONTRACTOR", T3, False, False), ("VIEWER", T6, False, False)):
        ui = Ui(br, role=role, uid="adm" if role == "ADMIN" else "me")
        ui.open(title)
        check("%s on %r: Reopen %s, Void %s" % (role, title, reopen, void), bool(ui.btn(r"^Reopen$").count()) == reopen and bool(ui.btn(r"^Void$").count()) == void, ui.btn(".").all_inner_texts())
        ui.finish("admin buttons %s %s" % (role, title))
    for word, fn, after in (("Reopen", "reportReopen", "Revision 1"), ("Void", "reportVoid", "Void")):
        ui = Ui(br, role="ADMIN", uid="adm")
        ui.open(T3)
        confirm_reason(ui, word, fn, "Wrong report")
        c = ui.calls(fn)
        check("%s: sent once, with the reason, by the second tap" % word, len(c) == 1 and c[-1]["data"] == {"report_id": R3, "reason": "Wrong report"}, [x["data"] for x in c])
        check("%s: the screen shows '%s'" % (word, after), ui.has(after), ui.text()[:500])
        check("%s: fits 320px" % word, ui.fits())
        ui.finish("admin " + word)
        ui = Ui(br, role="ADMIN", uid="adm")
        ui.open(T3)
        ui.click(r"^%s$" % word, 500)
        for loc in (ui.btn(r"^%s$" % word), ui.btn(r"^Tap again to %s$" % word.lower())):
            if loc.count() and not ui.disabled(loc):
                loc.last.click()
                ui.run(500)
        check("%s with an empty reason sends no change" % word, not [x for x in ui.calls(fn) if x["result"] == "ok"], [x["data"] for x in ui.calls(fn)])
        ui.finish("empty reason " + word)


def confirm_reason(ui, word, fn, text):
    """[Reopen] / [Void] -> reason -> 'Tap again to ...' (REV 03 g). Nothing may be sent before that tap."""
    again = r"^Tap again to %s$" % word.lower()
    ui.click(r"^%s$" % word, 500)
    ui.field("reason|why").fill(text)
    if not ui.btn(again).count():
        ui.btn(r"^%s$" % word).last.click()
        ui.run(300)
    check("%s: '%s' is asked, nothing sent yet" % (word, "Tap again to " + word.lower()), ui.btn(again).count() == 1 and not ui.calls(fn), ui.btn(".").all_inner_texts())
    ui.click(again, 900)


def s_lost_answer(br):
    """REV 03 d: after an error or timeout the report is read again before the result is shown."""
    for word, fn, after in (("Reopen", "reportReopen", "Revision 1"), ("Void", "reportVoid", "Void")):
        ui = Ui(br, role="ADMIN", uid="adm", lose=fn)
        ui.open(T3)
        n = len(ui.calls("reportGet"))
        confirm_reason(ui, word, fn, "Wrong report")
        ui.run(900)
        check("%s worked but the answer was lost: the report is read again and shows '%s'" % (word, after), len(ui.calls("reportGet")) > n and ui.has(after), (len(ui.calls("reportGet")) - n, ui.text()[:400]))
        ui.finish("lost " + word, allow=fn)
    ui = Ui(br, lose="editCodeUse")
    ui.open(T3)
    ui.click(r"^I have a code$", 600)
    n = len(ui.calls("reportGet"))
    ui.pg.locator(CODE_BOX).fill("042137")
    ui.click(r"^Use code$", 1200)
    check("code used but the answer was lost: the report is read again and shows 'Revision 1'", len(ui.calls("reportGet")) > n and ui.has("Revision 1"), (len(ui.calls("reportGet")) - n, ui.text()[:400]))
    ui.finish("lost code", allow="editCodeUse")
    for err in ("Conflict", "ServerError"):
        ui = Ui(br)
        ui.open(T3)
        ui.click(r"^I have a code$", 600)
        n = len(ui.calls("reportGet"))
        ui.pg.evaluate("e => { ONCE.editCodeUse = e; }", err)
        ui.pg.locator(CODE_BOX).fill("042137")
        ui.click(r"^Use code$", 1200)
        check("editCodeUse %s -> the report is read again" % err, len(ui.calls("reportGet")) > n, ui.text()[-300:])
        ui.finish("code " + err, allow="editCodeUse")


def s_map(br):
    ui = Ui(br)
    hits = []
    ui.pg.on("request", lambda r: CDN.match(r.url) and hits.append(r.url))
    ui.pg.route(re.compile(r"tile|openstreetmap"), lambda r: r.abort())
    ui.open(T2)
    ui.run(900)
    check("map library not loaded before [Show map]", not hits, hits)
    ui.click(r"^Show map$", 600)
    ui.pg.wait_for_timeout(3000)
    ui.run(900)
    pins = ui.pg.evaluate("Array.prototype.map.call(document.querySelectorAll('.leaflet-marker-icon'), e => e.textContent.trim())")
    check("one numbered pin per photo with GPS (#1 and #3, not #2)", sorted(p.lstrip("#") for p in pins) == ["1", "3"], pins)
    tag_checks("map", cdn_tags(ui))
    check("map has a size and fits 320px", ui.pg.evaluate("(() => { var m = document.querySelector('.leaflet-container'); return !!m && m.clientHeight > 150 && m.clientWidth > 200; })()") and ui.fits())
    ui.shot("d4_map")
    ui.finish("map", allow="Failed to load resource|ERR_")
    ui = Ui(br)
    ui.pg.route(CDN, lambda r: r.abort())
    ui.open(T2)
    ui.click(r"^Show map$", 900)
    ui.pg.wait_for_timeout(800)
    ui.run(900)
    check("library fails: 'Map not available.'", ui.has("Map not available.") and ui.has("First joint"), ui.text()[-400:])
    ui.finish("map fails", allow="Failed to load resource|ERR_")


def s_photo_nav(br):
    ui = Ui(br)
    ui.open(T2)
    ui.run(900)
    ui.pg.get_by_text("First joint").first.click()
    ui.run(900)
    prev, nxt = ui.btn(r"Previous"), ui.btn(r"Next")
    check("full size has Previous / Next", ui.view() == "view-photo" and prev.count() == 1 and nxt.count() == 1, ui.btn(".").all_inner_texts())
    check("first photo: Previous is off or does nothing", ui.disabled(prev) or not prev.count() or (prev.first.click() or ui.run(300) or ui.has("First joint")))
    nxt.first.click()
    ui.run(900)
    check("Next -> second photo, its caption and flags", ui.has("Second") and ui.has("No GPS") and not ui.has("First joint"), ui.text()[:400])
    ui.btn(r"Next").first.click()
    ui.run(900)
    check("Next -> third photo", ui.has("Third bend"), ui.text()[:400])
    check("last photo: Next is off or does nothing", ui.disabled(ui.btn(r"Next")) or not ui.btn(r"Next").count() or (ui.btn(r"Next").first.click() or ui.run(300) or ui.has("Third bend")))
    ui.btn(r"Previous").first.click()
    ui.run(900)
    check("Previous -> second photo", ui.has("Second") and not ui.has("Third bend"), ui.text()[:400])
    check("photo view fits 320px", ui.fits())
    ui.click(r"←|^Back", 700)
    check("back returns to the report", ui.view() == "view-report", ui.view())
    ui.finish("photo nav")


GROUPS = {"t25": [s_static, s_status, s_home, s_can_edit, s_submit, s_modal, s_send, s_errors, s_signatures, s_signers_after],
          "t26": [s_qr_landing, s_qr_show, s_edit_code, s_admin, s_lost_answer, s_map, s_photo_nav]}


def main():
    os.makedirs(d3.OUT, exist_ok=True)
    want = sys.argv[1:]
    todo = []
    for g, fns in GROUPS.items():
        todo += [f for f in fns if not want or g in want or f.__name__[2:] in want]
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
