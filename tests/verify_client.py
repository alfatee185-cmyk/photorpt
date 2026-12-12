#!/Users/tp/miniconda3/bin/python3
"""
Offline client checks (contract REV 04): src/*.html with include_() inlined and
google.script.run faked, in headless Chromium with a fake camera and GPS.
Run: /Users/tp/miniconda3/bin/python3 tests/verify_client.py   (exit 1 on FAIL)
Does NOT cover the real GAS sandbox iframe or real devices.
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src")
OUT = os.environ.get("PHOTORPT_QA_OUT", "/private/tmp/claude-501/s/807949765481/scratchpad/qa")
APP = "https://app.test/exec"
UA_LINE = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/14.10.0"

MOCK = """<script>
window.CALLS = []; window.MODE = {}; window.DETAIL = {}; window.SILENT = {}; window.GUM = []; window.DELAY = {};
window.COMPANIES = { VENDOR: [{company_id:'C_V1', company_name:'Vendor Alpha', party:'VENDOR'},
                              {company_id:'C_V2', company_name:'Zeta Vendor', party:'VENDOR'}],
                     SINOPEC: [{company_id:'C_S', company_name:'Sinopec', party:'CONTRACTOR'}],
                     PTT_WTL: [] };
(function () {
  function user(st) {
    var blank = st === 'NEW';
    return {user_id:'u1', display_name:'<img src=x onerror=window.XSS=1>T', status:st, role:'', line_friend:true,
      full_name: blank ? '' : 'Somchai Jaidee', position: blank ? '' : 'QC Engineer', party: blank ? '' : 'VENDOR',
      company_id: blank ? '' : 'C_V1', company_name: blank ? '' : 'Vendor Alpha',
      email: blank ? '' : 's@x.co', phone: blank ? '' : '0812345678'};
  }
  function mk(ok, fail) { return new Proxy({}, { get: function (_, n) {
    if (n === 'withSuccessHandler') return function (f) { return mk(f, fail); };
    if (n === 'withFailureHandler') return function (f) { return mk(ok, f); };
    return function () { var a = [].slice.call(arguments); CALLS.push([n, a]); if (SILENT[n]) return;
      var d = (n === 'companyList' && a[1] && DELAY[a[1].party]) || DELAY[n] || 20;
      setTimeout(function () {
        if (MODE[n]) return ok({ ok: false, err: MODE[n], detail: DETAIL[n] });
        if (n === 'authStart') return ok({ ok: true, data: { url: 'https://auth.test/?p=' + (a[0] && a[0].provider), ttl_s: 600 } });
        if (n === 'me' && localStorage.getItem('mockMeErr')) return ok({ ok: false, err: localStorage.getItem('mockMeErr') });
        if (n === 'me') return ok({ ok: true, data: user(localStorage.getItem('mockStatus') || 'ACTIVE') });
        if (n === 'companyList') return ok({ ok: true, data: (COMPANIES[a[1] && a[1].party] || []) });
        if (n === 'userRegister') {
          window.REG_DATA = a[1];
          var u = user('PENDING'), k; for (k in a[1]) u[k] = a[1][k];
          u.company_name = a[1].company_id === 'C_S' ? 'Sinopec' : (a[1].company_id === 'C_V2' ? 'Zeta Vendor' : 'Vendor Alpha');
          localStorage.setItem('mockStatus', 'PENDING');
          return ok({ ok: true, data: u });
        }
        ok({ ok: true, data: null });
      }, d); }; } }); }
  window.google = { script: { get run() { return mk(); }, history: { replace: function () { window.REPLACED = true; } } } };
  var md = navigator.mediaDevices, real = md.getUserMedia.bind(md);
  md.getUserMedia = function (c) { GUM.push(c); return real(c); };
}());
</script>"""

results = []


def check(name, ok, info=""):
    results.append(bool(ok))
    print("%s  %s%s" % ("PASS" if ok else "FAIL", name, ("  — " + str(info)[:200]) if info else ""))


def read(name):
    with open(os.path.join(SRC, name + ".html"), encoding="utf-8") as f:
        return f.read()


def build(boot):
    h = re.sub(r"<\?!= include_\('(\w+)'\) \?>", lambda m: read(m.group(1)), read("App"))
    h = h.replace("<?!= bootJson ?>", json.dumps(boot).replace("<", "\\u003c"))
    head = '<head><meta name="viewport" content="width=device-width, initial-scale=1">' + MOCK
    return h.replace("<head>", head, 1)


def boot(**kw):
    b = {"exec_url": APP, "token": "", "user": None, "pending": {}, "login_error": ""}
    b.update(kw)
    return b


def main():
    os.makedirs(OUT, exist_ok=True)
    # ---- static source checks ----
    import subprocess
    for f in sorted(os.listdir(SRC)):
        if f.endswith(".html"):
            txt = read(f[:-5])
            check("no literal // in %s" % f, "//" not in txt, [l.strip()[:80] for l in txt.splitlines() if "//" in l][:2])
    app = read("App") + read("ClientApp") + read("ClientRpc")
    # day 7 B brings "Open in browser" back (banner inside LINE, checked in verify_day7_client.py)
    check("source: no Google button / old external-login button / invite code left",
          not re.search(r"login-google|login-external|Log in with Google|page=join", app),
          re.findall(r"login-google|login-external|Log in with Google|page=join", app)[:3])
    r = subprocess.run(["node", os.path.join(SRC, "..", "tools", "es5check.js")], capture_output=True, text=True)
    check("tools/es5check.js passes", r.returncode == 0, (r.stdout + r.stderr)[-200:])

    with sync_playwright() as p:
        br = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])

        def page(b, ua=None, width=320, status=None, me_err=None):
            ctx = br.new_context(viewport={"width": width, "height": 700}, user_agent=ua,
                                 permissions=["camera", "geolocation"],
                                 geolocation={"latitude": 13.7, "longitude": 100.5, "accuracy": 8})
            if status:
                ctx.add_init_script("try { localStorage.setItem('mockStatus', '%s'); } catch (e) {}" % status)
            if me_err:
                ctx.add_init_script("try { localStorage.setItem('mockMeErr', '%s'); } catch (e) {}" % me_err)
            pg = ctx.new_page()
            pg.errs = []
            pg.on("pageerror", lambda e: pg.errs.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and pg.errs.append(m.text))
            pg.route("https://app.test/**", lambda r: r.fulfill(content_type="text/html; charset=utf-8",
                                                                  body=build(b)))
            pg.route("https://auth.test/**", lambda r: r.fulfill(body="x"))
            pg.clock.install()
            pg.goto("https://app.test/")
            pg.clock.run_for(500)
            return pg

        # day7 K.1: no test button, block or heading can be seen; the spike views stay in the project (opened by script here)
        NOTEST_JS = r"""() => Array.from(document.querySelectorAll('button, a, h1, h2, h3, p, div')).filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
  && (e.matches('.open-s1, .open-s7, .tests') || /\bspike\b|device tests/i.test(Array.from(e.childNodes).filter(c => c.nodeType === 3).map(c => c.textContent).join(' ')))).map(e => e.id || e.className || e.tagName)"""
        no_tests = lambda pg: pg.evaluate(NOTEST_JS)
        open_spike = lambda pg, n: (pg.evaluate("n => Spikes['openS' + n]()", n), pg.clock.run_for(100))
        fits = lambda pg: pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        calls = lambda pg, n: pg.evaluate("n => CALLS.filter(c => c[0] === n).map(c => c[1])", n)
        done = lambda pg, label: (check(label + ": no page/console errors", not pg.errs, pg.errs), pg.context.close())
        run = lambda pg, ms=100: pg.clock.run_for(ms)
        vis = lambda pg, sel: pg.is_visible(sel)
        views = lambda pg: pg.evaluate("Array.prototype.filter.call(document.querySelectorAll('.view'), function (v) { return !v.hidden; }).map(function (v) { return v.id; })")
        token = lambda pg: pg.evaluate("localStorage.getItem('photorpt.token')")

        # ---------------- Login (LINE only) ----------------
        pg = page(boot())
        check("login: only view, LINE link has href + target=_top",
              views(pg) == ["view-login"] and bool(pg.get_attribute("#login-line", "href"))
              and pg.get_attribute("#login-line", "target") == "_top")
        check("login: NO Google button, NO Open-in-browser, no 'Google' text anywhere",
              pg.query_selector("#login-google") is None and pg.query_selector("#login-external") is None
              and "google" not in pg.inner_text("body").lower() and "open in browser" not in pg.inner_text("body").lower())
        check("login: no test button (day7 K.1)", no_tests(pg) == [], no_tests(pg))
        check("login fits 320px", fits(pg))
        provs = [a[0].get("provider") for a in calls(pg, "authStart")]
        check("authStart called once, never with provider 'G'", len(provs) == 1 and all(x in (None, "L") for x in provs), provs)
        pg.clock.run_for(8 * 60 * 1000 + 100)
        check("login link refreshed after 8 min (one more authStart)", len(calls(pg, "authStart")) == 2)
        pg.screenshot(path=os.path.join(OUT, "c_login.png"), full_page=True)
        done(pg, "login")

        pg = page(boot(), ua=UA_LINE, width=390)
        check("LINE in-app UA: same Login view, no Open-in-browser", views(pg) == ["view-login"]
              and pg.query_selector("#login-external") is None and no_tests(pg) == [])
        open_spike(pg, 1)
        pg.click("#s1-start")
        pg.wait_for_function("!document.getElementById('s1-capture').disabled")
        pg.click("#s1-send")
        run(pg)
        a = calls(pg, "spikeReport")[-1]
        cam = a[1]["results"]["camera"]
        check("anon S1 send: spikeReport('', ...) -> Sent.", a[0] == "" and pg.inner_text("#s1-send-msg") == "Sent.")
        check("results.camera has w,h,track_w,track_h", all(cam.get(k) for k in ("w", "h", "track_w", "track_h")), cam)
        done(pg, "anon LINE")

        pg = page(boot(pending={"r": "PR-1", "q": "ab", "c": "OLD", "k": "OLD"}), ua=UA_LINE)
        check("pending r/q passed to authStart", calls(pg, "authStart")[0][0].get("pending", {}).get("r") == "PR-1")
        done(pg, "pending")

        pg = page(boot())
        pg.evaluate("""() => { navigator.geolocation.watchPosition = function (ok, err) {
            err({ code: 3, message: 'slow' });
            ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 }, timestamp: Date.now() });
            return 1; }; }""")
        open_spike(pg, 1)
        pg.click("#s1-gps-start")
        pg.click("#s1-send")
        run(pg)
        gps = calls(pg, "spikeReport")[-1][1]["results"]["gps"]
        check("later GPS fix clears the earlier error", "err_code" not in gps and gps.get("fixes") == 1, gps)
        done(pg, "gps recover")

        for err, msg in (("LoginExpired", "Login link expired, try again."),):
            pg = page(boot(login_error=err))
            check("login_error %s message" % err, pg.inner_text("#login-msg") == msg)
            done(pg, "login_error")
        pg = page(boot(login_error="LoginFailed"))
        check("login_error LoginFailed shows a message and the LINE button", pg.inner_text("#login-msg").strip() != ""
              and vis(pg, "#login-line"))
        done(pg, "login_error failed")

        # ---------------- Token -> status routing ----------------
        for status, view in (("NEW", "view-register"), ("PENDING", "view-waiting"), ("REJECTED", "view-rejected"),
                             ("DISABLED", "view-rejected"), ("ACTIVE", "view-home")):
            pg = page(boot(token="abc.def"), status=status)
            check("me status %s -> only %s visible, token kept" % (status, view),
                  views(pg) == [view] and token(pg) == "abc.def", views(pg))
            done(pg, "route " + status)
        pg = page(boot(token="abc.def", user={"status": "NEW"}), status="NEW")
        check("BOOT.token: URL cleaned (history.replace)", pg.evaluate("window.REPLACED === true"))
        done(pg, "boot clean")

        for mode in ("NoSession", "SessionExpired"):
            pg = page(boot(token="abc.def"), status="ACTIVE", me_err=mode)
            check("me -> %s: Login, stored token cleared" % mode, views(pg) == ["view-login"] and not token(pg), views(pg))
            done(pg, mode)

        # ---------------- Register ----------------
        pg = page(boot(token="abc.def"), status="NEW")
        check("register: heading 'Register', six inputs, email/tel types, 3 party radios",
              pg.inner_text("#view-register h1") == "Register"
              and pg.get_attribute("#reg-email", "type") == "email" and pg.get_attribute("#reg-phone", "type") == "tel"
              and pg.evaluate("document.querySelectorAll('input[name=reg-party]').length") == 3
              and pg.inner_text("#view-register fieldset").count("Vendor / Subcontractor") == 1
              and "Sinopec" in pg.inner_text("#view-register fieldset") and "PTT / WTL" in pg.inner_text("#view-register fieldset"))
        check("register: nothing prefilled, no party chosen, submit enabled",
              pg.input_value("#reg-full_name") == "" and not pg.evaluate("document.querySelector('input[name=reg-party]:checked')")
              and pg.is_enabled("#reg-submit"))
        check("register: no test button (day7 K.1)", no_tests(pg) == [], no_tests(pg))
        check("register fits 320px", fits(pg))
        pg.screenshot(path=os.path.join(OUT, "c_register.png"), full_page=True)
        # empty submit
        pg.click("#reg-submit")
        run(pg)
        errs = [f for f in ("full_name", "position", "party", "company_id", "email", "phone") if vis(pg, "#e-" + f)]
        check("empty submit: all six inline errors, NO userRegister call, button still enabled",
              len(errs) == 6 and not calls(pg, "userRegister") and pg.is_enabled("#reg-submit"), errs)
        # companyList by party
        pg.click("input[name=reg-party][value=VENDOR]")
        run(pg)
        check("party Vendor -> companyList({party:'VENDOR'}) with token, select = 2 companies + placeholder",
              calls(pg, "companyList")[-1][0] == "abc.def" and calls(pg, "companyList")[-1][1] == {"party": "VENDOR"}
              and pg.evaluate("Array.prototype.map.call(document.getElementById('reg-company').options, function (o) { return o.text; })")
              == ["Select company", "Vendor Alpha", "Zeta Vendor"] and not vis(pg, "#reg-company-note"),
              pg.evaluate("Array.prototype.map.call(document.getElementById('reg-company').options, function (o) { return o.text; })"))
        check("choosing a party clears that party's error", not vis(pg, "#e-party"))
        pg.select_option("#reg-company", "C_V2")
        pg.click("input[name=reg-party][value=SINOPEC]")
        run(pg)
        check("party change reloads companies and clears the chosen company",
              pg.evaluate("Array.prototype.map.call(document.getElementById('reg-company').options, function (o) { return o.text; })")
              == ["Select company", "Sinopec"] and pg.input_value("#reg-company") == "")
        pg.click("input[name=reg-party][value=PTT_WTL]")
        run(pg)
        check("empty company list -> 'Company not listed? Contact admin.'",
              vis(pg, "#reg-company-note") and "Company not listed? Contact admin." in pg.inner_text("#reg-company-note"))
        # stale response: slow VENDOR then fast SINOPEC
        pg.evaluate("DELAY.VENDOR = 500")
        pg.click("input[name=reg-party][value=VENDOR]")
        pg.click("input[name=reg-party][value=SINOPEC]")
        run(pg, 800)
        check("stale companyList response (slow Vendor after Sinopec) does not overwrite the list",
              pg.evaluate("Array.prototype.map.call(document.getElementById('reg-company').options, function (o) { return o.text; })")
              == ["Select company", "Sinopec"])
        pg.evaluate("DELAY.VENDOR = 0")
        # client validation, one rule at a time
        def fill(**kw):
            m = {"full_name": "Alice Wong", "position": "QC", "email": "alice@x.co", "phone": "081 234-5678"}
            m.update(kw)
            pg.fill("#reg-full_name", m["full_name"]); pg.fill("#reg-position", m["position"])
            pg.fill("#reg-email", m["email"]); pg.fill("#reg-phone", m["phone"])
            pg.click("input[name=reg-party][value=VENDOR]"); run(pg)
            pg.select_option("#reg-company", "C_V1")
        for field, kw in (("email", {"email": "a@b"}), ("email", {"email": "a b@c.de"}), ("phone", {"phone": "12345"}),
                          ("phone", {"phone": "+6681234567"}), ("phone", {"phone": "08123456789"})):
            fill(**kw)
            pg.click("#reg-submit"); run(pg)
            others = [f for f in ("full_name", "position", "party", "company_id", "email", "phone") if f != field and vis(pg, "#e-" + f)]
            check("client rejects %s %s: inline error, no RPC" % (field, list(kw.values())[0]),
                  vis(pg, "#e-" + field) and not others and not calls(pg, "userRegister"), others)
        check("full_name and position inputs capped at 100 (maxlength)",
              pg.get_attribute("#reg-full_name", "maxlength") == "100" and pg.get_attribute("#reg-position", "maxlength") == "100")
        # valid submit: slow server -> disabled, single call
        pg.evaluate("DELAY.userRegister = 500")
        fill()
        pg.click("#reg-submit")
        pg.evaluate("document.getElementById('reg-form').dispatchEvent(new Event('submit', {cancelable: true}))")
        run(pg, 100)
        check("while saving: submit disabled, second submit ignored", pg.is_disabled("#reg-submit") and len(calls(pg, "userRegister")) == 1)
        run(pg, 600)
        sent = calls(pg, "userRegister")[0]
        check("userRegister(token, data): exactly the 6 fields, phone spaces/dashes stripped, email as typed",
              sent[0] == "abc.def" and sorted(sent[1].keys()) == ["company_id", "email", "full_name", "party", "phone", "position"]
              and sent[1]["phone"] == "0812345678" and sent[1]["party"] == "VENDOR" and sent[1]["company_id"] == "C_V1"
              and sent[1]["full_name"] == "Alice Wong", sent[1])
        check("success -> Waiting view (only) with the submitted details", views(pg) == ["view-waiting"]
              and all(t in pg.inner_text("#waiting-card") for t in ("Alice Wong", "QC", "Vendor Alpha", "alice@x.co", "0812345678")),
              pg.inner_text("#waiting-card"))
        pg.screenshot(path=os.path.join(OUT, "c_waiting.png"), full_page=True)
        done(pg, "register flow")

        # server-side Invalid
        pg = page(boot(token="abc.def"), status="NEW")
        pg.fill("#reg-full_name", "A"); pg.fill("#reg-position", "B"); pg.fill("#reg-email", "a@b.co"); pg.fill("#reg-phone", "0812345678")
        pg.click("input[name=reg-party][value=VENDOR]"); run(pg); pg.select_option("#reg-company", "C_V1")
        pg.evaluate("MODE.userRegister = 'Invalid'; DETAIL.userRegister = 'email'")
        pg.click("#reg-submit"); run(pg)
        check("server Invalid{detail:email}: inline error on Email only, still Register, button enabled again",
              views(pg) == ["view-register"] and vis(pg, "#e-email") and not vis(pg, "#e-phone") and pg.is_enabled("#reg-submit"))
        pg.evaluate("DETAIL.userRegister = ''")
        pg.click("#reg-submit"); run(pg)
        check("server Invalid without detail: banner, stays on Register", vis(pg, "#banner") and views(pg) == ["view-register"])
        pg.evaluate("MODE.userRegister = 'Forbidden'; localStorage.setItem('mockStatus', 'REJECTED')")
        pg.click("#reg-submit"); run(pg, 200)
        check("server Forbidden -> banner and re-route by me() (Not approved)", views(pg) == ["view-rejected"])
        done(pg, "register errors")

        pg = page(boot(token="abc.def"), status="NEW")
        pg.evaluate("MODE.userRegister = 'NotActive'; localStorage.setItem('mockStatus', 'PENDING')")
        pg.fill("#reg-full_name", "A"); pg.fill("#reg-position", "B"); pg.fill("#reg-email", "a@b.co"); pg.fill("#reg-phone", "0812345678")
        pg.click("input[name=reg-party][value=VENDOR]"); run(pg); pg.select_option("#reg-company", "C_V1")
        pg.click("#reg-submit"); run(pg, 300)
        check("NotActive from any RPC -> re-route by me().status", views(pg) == ["view-waiting"], views(pg))
        done(pg, "notactive route")

        pg = page(boot(token="abc.def"), status="NEW")
        pg.evaluate("SILENT.userRegister = true")
        pg.fill("#reg-full_name", "A"); pg.fill("#reg-position", "B"); pg.fill("#reg-email", "a@b.co"); pg.fill("#reg-phone", "0812345678")
        pg.click("input[name=reg-party][value=VENDOR]"); run(pg); pg.select_option("#reg-company", "C_V1")
        pg.click("#reg-submit"); pg.clock.run_for(26000)
        check("no answer in 25 s: banner and Submit usable again (no stuck 'Saving')", vis(pg, "#banner") and pg.is_enabled("#reg-submit"))
        done(pg, "register timeout")

        pg = page(boot(token="abc.def"), status="NEW")
        pg.click("#reg-logout"); run(pg)
        check("Register: Log out -> Login, token cleared", views(pg) == ["view-login"] and not token(pg))
        done(pg, "register logout")

        # ---------------- Waiting ----------------
        pg = page(boot(token="abc.def"), status="PENDING")
        check("waiting: heading + submitted details + Edit + Log out, no test button",
              "Waiting for admin approval" in pg.inner_text("#view-waiting h1")
              and all(t in pg.inner_text("#waiting-card") for t in ("Somchai Jaidee", "QC Engineer", "Vendor Alpha", "s@x.co", "0812345678"))
              and vis(pg, "#waiting-edit") and vis(pg, "#waiting-logout") and no_tests(pg) == [])
        check("waiting card does not inject HTML", pg.evaluate("window.XSS !== 1 && !document.querySelector('#view-waiting img')"))
        n = len(calls(pg, "me"))
        pg.click("#waiting-check"); run(pg)
        check("Check again calls me()", len(calls(pg, "me")) == n + 1 and views(pg) == ["view-waiting"])
        pg.evaluate("localStorage.setItem('mockStatus', 'ACTIVE')")
        pg.click("#waiting-check"); run(pg)
        check("Check again after approval -> Home", views(pg) == ["view-home"])
        pg.evaluate("localStorage.setItem('mockStatus', 'PENDING')")
        pg.reload(); pg.clock.run_for(500)
        pg.click("#waiting-edit"); run(pg, 200)
        check("Edit -> Register prefilled (values, party radio, company selected)",
              views(pg) == ["view-register"] and pg.input_value("#reg-full_name") == "Somchai Jaidee"
              and pg.input_value("#reg-position") == "QC Engineer" and pg.input_value("#reg-email") == "s@x.co"
              and pg.input_value("#reg-phone") == "0812345678"
              and pg.evaluate("(document.querySelector('input[name=reg-party]:checked')||{}).value") == "VENDOR"
              and pg.input_value("#reg-company") == "C_V1",
              pg.evaluate("(document.querySelector('input[name=reg-party]:checked')||{}).value"))
        pg.fill("#reg-position", "Site Manager")
        pg.click("#reg-submit"); run(pg, 200)
        check("edit + submit -> Waiting with the new position", views(pg) == ["view-waiting"] and "Site Manager" in pg.inner_text("#waiting-card"))
        open_spike(pg, 7); pg.click("#s7-back")
        check("back from spike returns to Waiting", views(pg) == ["view-waiting"])
        pg.click("#waiting-logout"); run(pg)
        check("Waiting: Log out -> Login, token cleared", views(pg) == ["view-login"] and not token(pg))
        done(pg, "waiting")

        # ---------------- Not approved ----------------
        for st in ("REJECTED", "DISABLED"):
            pg = page(boot(token="abc.def"), status=st)
            check("%s: message + Log out only (no form, no spikes, no Edit)" % st,
                  views(pg) == ["view-rejected"] and vis(pg, "#rejected-logout") and pg.inner_text("#view-rejected h1") == "Not approved"
                  and not pg.query_selector("#view-rejected input") and not pg.query_selector("#view-rejected .open-s1")
                  and not pg.query_selector("#view-rejected #waiting-edit") and no_tests(pg) == [])
            pg.click("#rejected-logout"); run(pg)
            check("%s: Log out works" % st, views(pg) == ["view-login"] and not token(pg))
            done(pg, st)

        # ---------------- Home + spikes ----------------
        pg = page(boot(token="abc.def"))
        check("Home: me card shows full name, position, party, company",
              all(t in pg.inner_text("#me-card") for t in ("Somchai Jaidee", "QC Engineer", "Vendor", "Vendor Alpha")), pg.inner_text("#me-card"))
        check("me card does not inject HTML", pg.evaluate("window.XSS !== 1 && !document.querySelector('#me-card img')"))
        check("BOOT.token: stored, URL cleaned", token(pg) == "abc.def" and pg.evaluate("window.REPLACED === true"))
        check("Home: no test button (day7 K.1)", no_tests(pg) == [], no_tests(pg))
        open_spike(pg, 1)
        pg.click("#s1-start")
        pg.wait_for_function("!document.getElementById('s1-capture').disabled")
        v = pg.evaluate("GUM[0].video")
        check("getUserMedia constraints (REV 03)", v == {"facingMode": {"ideal": "environment"},
              "width": {"ideal": 1920}, "height": {"ideal": 1080}}, v)
        pg.click("#s1-capture")
        info = pg.inner_text("#s1-shot-info")
        m = re.match(r"(\d+)x(\d+)", info)
        check("capture long edge <= 1600", bool(m) and max(int(m.group(1)), int(m.group(2))) <= 1600, info)
        pg.set_input_files("#s1-file", {"name": "a.jpg", "mimeType": "image/jpeg", "buffer": b"x" * 100})
        check("native fallback input accepts a file", "image/jpeg" in pg.inner_text("#s1-native-info"))
        check("native input is capture=environment, no multiple",
              pg.get_attribute("#s1-file", "capture") == "environment" and pg.get_attribute("#s1-file", "multiple") is None)
        pg.click("#s1-gps-start")
        pg.wait_for_timeout(500)
        pg.clock.run_for(2000)
        check("GPS fix shown", "13.700000" in pg.inner_text("#s1-gps"))
        check("S1 fits 320px", fits(pg))
        pg.click("#s1-send")
        run(pg)
        a = calls(pg, "spikeReport")[-1]
        size = len(json.dumps({"ua": "u" * 300, "results": a[1]["results"]}, separators=(",", ":")))
        check("S1 send: token, spike, 'Sent.'", a[0] == "abc.def" and a[1]["spike"] == "S1" and pg.inner_text("#s1-send-msg") == "Sent.")
        check("S1 detail fits 2000 chars with a 300-char UA", size <= 2000, "%d chars" % size)
        pg.screenshot(path=os.path.join(OUT, "c_s1.png"), full_page=True)
        pg.click("#s1-back")
        check("leaving S1 stops camera and GPS", pg.evaluate(
            "document.getElementById('s1-video').srcObject === null && document.getElementById('s1-gps-stop').disabled"))
        open_spike(pg, 7)
        first = pg.inner_text("#s7-info")
        pg.reload()
        pg.clock.run_for(500)
        open_spike(pg, 7)
        second = pg.inner_text("#s7-info")
        check("S7 counter survives reload and increases", first.strip().endswith("1") and second.strip().endswith("2"))
        check("S7 never shows the token", "abc.def" not in second)
        pg.click("#s7-back")
        pg.evaluate("MODE.logout = 'ServerError'")
        pg.click("#home-logout")
        run(pg)
        check("logout clears token even on server error", views(pg) == ["view-login"] and not token(pg) and vis(pg, "#banner"))
        done(pg, "home+spikes")

        pg = page(boot(token="abc.def"), status="PENDING")
        pg.evaluate("SILENT.me = true")
        pg.click("#waiting-check")
        pg.clock.run_for(26000)
        check("no answer in 25 s -> banner + retry", vis(pg, "#banner") and vis(pg, "#loading-retry"))
        done(pg, "me timeout")

        pg = page(boot())
        open_spike(pg, 7)
        pg.click("#s7-back")
        check("anon: spike and back returns to Login", views(pg) == ["view-login"])
        done(pg, "anon spike")
        br.close()
    print("\n%d PASS, %d FAIL" % (results.count(True), results.count(False)))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
