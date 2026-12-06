#!/Users/tp/miniconda3/bin/python3
"""
Offline client checks (contract REV 03): src/*.html with include_() inlined and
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
window.CALLS = []; window.MODE = {}; window.SILENT = {}; window.GUM = [];
(function () {
  function user(st) { return {user_id:'u1', auth_provider:'LINE', display_name:'<img src=x onerror=window.XSS=1>T',
    role:'', status:st, line_friend:true}; }
  function mk(ok, fail) { return new Proxy({}, { get: function (_, n) {
    if (n === 'withSuccessHandler') return function (f) { return mk(f, fail); };
    if (n === 'withFailureHandler') return function (f) { return mk(ok, f); };
    return function () { var a = [].slice.call(arguments); CALLS.push([n, a]); if (SILENT[n]) return;
      setTimeout(function () {
        if (MODE[n]) return ok({ ok: false, err: MODE[n] });
        if (n === 'authStart') return ok({ ok: true, data: { url: 'https://auth.test/?p=' + a[0].provider, ttl_s: 600 } });
        if (n === 'me') return ok({ ok: true, data: user(localStorage.getItem('mockStatus') || 'ACTIVE') });
        ok({ ok: true, data: null });
      }, 20); }; } }); }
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
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])

        def page(b, ua=None, width=320):
            ctx = br.new_context(viewport={"width": width, "height": 700}, user_agent=ua,
                                 permissions=["camera", "geolocation"],
                                 geolocation={"latitude": 13.7, "longitude": 100.5, "accuracy": 8})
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

        fits = lambda pg: pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        calls = lambda pg, n: pg.evaluate("n => CALLS.filter(c => c[0] === n).map(c => c[1])", n)
        done = lambda pg, label: (check(label + ": no page/console errors", not pg.errs, pg.errs), pg.context.close())

        # Login
        pg = page(boot())
        check("login view with both hrefs, target=_top", pg.is_visible("#view-login")
              and all(pg.get_attribute(s, "href") and pg.get_attribute(s, "target") == "_top"
                      for s in ("#login-line", "#login-google")))
        check("login: spike buttons visible (REV 03)", pg.is_visible("#view-login .open-s1")
              and pg.is_visible("#view-login .open-s7"))
        check("login fits 320px", fits(pg))
        n = len(calls(pg, "authStart"))
        pg.clock.run_for(8 * 60 * 1000 + 100)
        check("login links refreshed after 8 min", len(calls(pg, "authStart")) == n + 2)
        pg.screenshot(path=os.path.join(OUT, "c_login.png"), full_page=True)
        done(pg, "login")

        pg = page(boot(), ua=UA_LINE, width=390)
        check("LINE UA without token: spike buttons on Login", pg.is_visible("#view-login .open-s1")
              and pg.is_visible("#view-login .open-s7"))
        check("empty pending: Open in browser = base only",
              pg.get_attribute("#login-external", "href") == APP + "?openExternalBrowser=1")
        pg.click("#view-login .open-s1")
        pg.click("#s1-start")
        pg.wait_for_function("!document.getElementById('s1-capture').disabled")
        pg.click("#s1-send")
        pg.clock.run_for(100)
        a = calls(pg, "spikeReport")[-1]
        cam = a[1]["results"]["camera"]
        check("anon S1 send: spikeReport('', ...) -> Sent.", a[0] == "" and pg.inner_text("#s1-send-msg") == "Sent.")
        check("results.camera has w,h,track_w,track_h", all(cam.get(k) for k in ("w", "h", "track_w", "track_h")), cam)
        done(pg, "anon LINE")

        pg = page(boot(pending={"r": "A B&x", "q": "1+2"}), ua=UA_LINE)
        href = pg.get_attribute("#login-external", "href")
        check("pending values are URL-encoded", href == APP + "?openExternalBrowser=1&r=A%20B%26x&q=1%2B2", href)
        done(pg, "encode")

        pg = page(boot())
        pg.evaluate("""() => { navigator.geolocation.watchPosition = function (ok, err) {
            err({ code: 3, message: 'slow' });
            ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 }, timestamp: Date.now() });
            return 1; }; }""")
        pg.click("#view-login .open-s1")
        pg.click("#s1-gps-start")
        pg.click("#s1-send")
        pg.clock.run_for(100)
        gps = calls(pg, "spikeReport")[-1][1]["results"]["gps"]
        check("later GPS fix clears the earlier error", "err_code" not in gps and gps.get("fixes") == 1, gps)
        done(pg, "gps recover")

        pg = page(boot(login_error="LoginExpired"))
        check("login_error message", pg.inner_text("#login-msg") == "Login link expired, try again.")
        done(pg, "login_error")

        # LINE in-app, with pending invite
        pg = page(boot(pending={"c": "TESTCO", "k": "TESTKEY"}), ua=UA_LINE, width=390)
        check("LINE UA: no Google, no Google authStart", not pg.is_visible("#login-google")
              and [a[0]["provider"] for a in calls(pg, "authStart")] == ["L"])
        check("LINE UA: pending passed to authStart",
              calls(pg, "authStart")[0][0]["pending"] == {"c": "TESTCO", "k": "TESTKEY"})
        href = pg.get_attribute("#login-external", "href")
        check("Open in browser keeps invite params (REV 03)",
              href == APP + "?openExternalBrowser=1&page=join&co=TESTCO&k=TESTKEY", href)
        done(pg, "line-ua")

        pg = page(boot(pending={"r": "PR-1", "q": "ab"}), ua=UA_LINE)
        href = pg.get_attribute("#login-external", "href")
        check("Open in browser keeps r/q", href == APP + "?openExternalBrowser=1&r=PR-1&q=ab", href)
        done(pg, "line-ua rq")

        # Token -> Home, spikes
        pg = page(boot(token="abc.def"))
        check("BOOT.token: stored, URL cleaned, Home", pg.is_visible("#view-home")
              and pg.evaluate("localStorage.getItem('photorpt.token')") == "abc.def"
              and pg.evaluate("window.REPLACED === true"))
        check("me card does not inject HTML", pg.evaluate("window.XSS !== 1 && !document.querySelector('#me-card img')"))
        pg.click("#view-home .open-s1")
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
              pg.get_attribute("#s1-file", "capture") == "environment"
              and pg.get_attribute("#s1-file", "multiple") is None)
        pg.click("#s1-gps-start")
        pg.wait_for_timeout(500)
        pg.clock.run_for(2000)
        check("GPS fix shown", "13.700000" in pg.inner_text("#s1-gps"))
        check("S1 fits 320px", fits(pg))
        pg.click("#s1-send")
        pg.clock.run_for(100)
        a = calls(pg, "spikeReport")[-1]
        size = len(json.dumps({"ua": "u" * 300, "results": a[1]["results"]}, separators=(",", ":")))
        check("S1 send: token, spike, 'Sent.'", a[0] == "abc.def" and a[1]["spike"] == "S1"
              and pg.inner_text("#s1-send-msg") == "Sent.")
        check("S1 detail fits 2000 chars with a 300-char UA", size <= 2000, "%d chars" % size)
        pg.screenshot(path=os.path.join(OUT, "c_s1.png"), full_page=True)
        pg.click("#s1-back")
        check("leaving S1 stops camera and GPS", pg.evaluate(
            "document.getElementById('s1-video').srcObject === null && document.getElementById('s1-gps-stop').disabled"))
        pg.click("#view-home .open-s7")
        first = pg.inner_text("#s7-info")
        pg.reload()
        pg.clock.run_for(500)
        pg.click("#view-home .open-s7")
        second = pg.inner_text("#s7-info")
        check("S7 counter survives reload and increases", first.strip().endswith("1") and second.strip().endswith("2"))
        check("S7 never shows the token", "abc.def" not in second)
        pg.click("#s7-back")
        pg.evaluate("MODE.logout = 'ServerError'")
        pg.click("#home-logout")
        pg.clock.run_for(100)
        check("logout clears token even on server error", pg.is_visible("#view-login")
              and not pg.evaluate("localStorage.getItem('photorpt.token')") and pg.is_visible("#banner"))
        done(pg, "home+spikes")

        # Stored token paths
        for mode, view, kept in (("NoSession", "#view-login", False), ("SessionExpired", "#view-login", False),
                                 ("NotActive", "#view-pending", True)):
            pg = page(boot(token="abc.def"))
            pg.evaluate("m => { MODE.me = m; }", mode)
            # re-run me() through the Pending check button
            pg.evaluate("document.getElementById('pending-check').click()")
            pg.clock.run_for(200)
            check("me -> %s: right view, token %s" % (mode, "kept" if kept else "cleared"),
                  pg.is_visible(view) and bool(pg.evaluate("localStorage.getItem('photorpt.token')")) == kept)
            done(pg, mode)

        pg = page(boot(token="abc.def", user={"status": "PENDING", "role": "", "display_name": "T"}))
        check("PENDING user: Pending view, 'no invite', spike buttons", pg.is_visible("#view-pending")
              and pg.inner_text("#pending-role") == "no invite" and pg.is_visible("#view-pending .open-s1"))
        pg.click("#view-pending .open-s7")
        pg.click("#s7-back")
        check("back from spike returns to Pending", pg.is_visible("#view-pending"))
        pg.evaluate("SILENT.me = true")
        pg.click("#pending-check")
        pg.clock.run_for(26000)
        check("no answer in 25 s -> banner + retry", pg.is_visible("#banner") and pg.is_visible("#loading-retry"))
        done(pg, "pending")

        pg = page(boot())
        pg.click("#view-login .open-s7")
        pg.click("#s7-back")
        check("anon: spike and back returns to Login", pg.is_visible("#view-login"))
        done(pg, "anon spike")
        br.close()
    print("\n%d PASS, %d FAIL" % (results.count(True), results.count(False)))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
