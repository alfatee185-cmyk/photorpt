#!/Users/tp/miniconda3/bin/python3
"""
PhotoRpt Day 1 verification against the DEPLOYED web app (headless Playwright).

Run from the repo root:
    set -a; . ./.env; set +a; /Users/tp/miniconda3/bin/python3 tests/verify_day1.py

Env:
    PHOTORPT_EXEC_URL   required. Never printed; all output is scrubbed.
    PHOTORPT_QA_OUT     optional PNG folder.

Contract REV 04 (LINE only, register flow). Read-only: no login, no spikeReport, no userRegister, no sheet writes. The only server-side
effect is the short-lived OAuth state that authStart puts in CacheService.
Exit code 0 = every check passed, 1 = at least one FAIL, 2 = cannot run.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from playwright.sync_api import sync_playwright

EXEC = os.environ.get("PHOTORPT_EXEC_URL", "").strip()
OUT = os.environ.get("PHOTORPT_QA_OUT",
                     "/private/tmp/claude-501/s/807949765481/scratchpad/qa")
WAIT_S = 45

UA_IPHONE = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")
UA_LINE = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
           "(KHTML, like Gecko) Mobile/15E148 Safari Line/14.10.0")
UA_DESKTOP = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")

results = []
console_errors = []


def scrub(s):
    """Remove URLs, deployment ids and tokens from anything that gets printed."""
    s = str(s)
    if EXEC:
        s = s.replace(EXEC, "<EXEC_URL>")
    s = re.sub(r"https?://[^\s'\"<>)]+", "<url>", s)
    s = re.sub(r"AKfy[A-Za-z0-9_\-]{20,}", "<id>", s)
    s = re.sub(r"\b[0-9a-f]{32}\.[0-9a-f]{64}\b", "<token>", s)
    return s[:300]


def check(name, ok, info=""):
    results.append(bool(ok))
    print("%s  %s%s" % ("PASS" if ok else "FAIL", name, ("  — " + scrub(info)) if info else ""))
    return ok


def check_ping():
    sep = "&" if "?" in EXEC else "?"
    try:
        with urllib.request.urlopen(EXEC + sep + "page=ping", timeout=40) as r:
            body = r.read().decode("utf-8", "replace")
        j = json.loads(body)
    except Exception as e:  # never print e: it can carry the URL
        return check("1 ping returns JSON ok:true", False, "request/JSON error: " + type(e).__name__)
    data = j.get("data") or {}
    check("1 ping returns JSON ok:true", j.get("ok") is True and data.get("app") == "PhotoRpt",
          "rev=%s ts=%s" % (data.get("rev"), data.get("ts")))


# ---------- helpers for the nested GAS sandbox frame ----------

def anchors(frame):
    """All <a> in a frame as dicts (hidden ones included)."""
    return frame.evaluate("""() => Array.prototype.map.call(document.querySelectorAll('a'), function (a) {
        var r = a.getBoundingClientRect(), s = getComputedStyle(a);
        return { text: ((a.textContent || '') + ' ' + (a.getAttribute('aria-label') || '')).replace(/\\s+/g, ' ').trim(),
                 href: a.getAttribute('href') || '', target: a.getAttribute('target') || '',
                 visible: r.width > 0 && r.height > 0 && s.visibility !== 'hidden' };
    })""")


def pick(links, want):
    for a in links:
        t = a["text"].lower()
        if want == "line" and re.search(r"\bline\b", t):
            return a
    return None


def sandbox_frames(page):
    fr = [f for f in page.frames if f != page.main_frame]
    fr.sort(key=lambda f: 0 if ("/blank" in f.url or "userCodeAppPanel" in f.url) else 1)
    return fr


def wait_frame(page, predicate):
    """Poll the child frames until predicate(frame) is truthy. Returns (frame, value) or (None, None)."""
    end = time.time() + WAIT_S
    while time.time() < end:
        for f in sandbox_frames(page):
            try:
                v = predicate(f)
                if v:
                    return f, v
            except Exception:
                pass
        page.wait_for_timeout(500)
    return None, None


def login_ready(frame):
    a = pick(anchors(frame), "line")
    return a if a and a["visible"] and a["href"].startswith("https://access.line.me") else None


def new_page(browser, label, ua, viewport, mobile):
    ctx = browser.new_context(user_agent=ua, viewport=viewport, is_mobile=mobile,
                              has_touch=mobile, locale="en-US")
    page = ctx.new_page()

    def on_console(m):
        if m.type == "error":
            console_errors.append("[%s] console: %s" % (label, scrub(m.text)))

    page.on("console", on_console)
    page.on("pageerror", lambda e: console_errors.append("[%s] pageerror: %s" % (label, scrub(e))))
    return ctx, page


def shot(page, name):
    path = os.path.join(OUT, name + ".png")
    try:
        page.screenshot(path=path)
        print("      png " + path)
    except Exception as e:
        print("      png failed: " + type(e).__name__)


def goto(page, url, label):
    try:
        page.goto(url, wait_until="load", timeout=60000)
        return True
    except Exception as e:
        return check(label + " page loads", False, type(e).__name__)


def diag(page):
    for f in sandbox_frames(page):
        try:
            txt = f.evaluate("() => document.body ? document.body.innerText : ''")
            if txt.strip():
                print("      frame text: " + scrub(" | ".join(txt.split("\n")))[:200])
        except Exception:
            pass


def check_oauth_href(label, a, host_path, prefix, scope_words):
    u = urllib.parse.urlsplit(a["href"])
    q = urllib.parse.parse_qs(u.query)
    get = lambda k: (q.get(k) or [""])[0]
    bad = []
    if u.scheme + "://" + u.netloc + u.path != host_path:
        bad.append("wrong authorize endpoint")
    if get("response_type") != "code":
        bad.append("response_type")
    if not get("client_id"):
        bad.append("client_id empty")
    if get("redirect_uri") != EXEC:
        bad.append("redirect_uri != PHOTORPT_EXEC_URL")
    if not re.match(r"^%s_[0-9a-f]{32}$" % prefix, get("state")):
        bad.append("state format")
    if not re.match(r"^[0-9a-f]{32}$", get("nonce")):
        bad.append("nonce format")
    if not set(scope_words).issubset(set(get("scope").split())):
        bad.append("scope")
    check(label + " authorize URL params", not bad, ", ".join(bad))


# ---------- checks ----------

def visible_text_hits(frame, words):
    return frame.evaluate("""(words) => { var t = (document.body ? document.body.innerText : '').toLowerCase();
        return words.filter(function (w) { return t.indexOf(w) !== -1; }); }""", words)


def check_desktop(browser):
    ctx, page = new_page(browser, "desktop", UA_DESKTOP, {"width": 1280, "height": 800}, False)
    if goto(page, EXEC, "2 desktop"):
        frame, line = wait_frame(page, login_ready)
        if check("2 Login view: LINE anchor with https://access.line.me href", frame is not None,
                 "" if frame else "no LINE link with an access.line.me href after %ds "
                 "(ConfigMissing from authStart? view not rendered?)" % WAIT_S):
            check("2 LINE anchor target=_top", line["target"] == "_top", "target=%r" % line["target"])
            check_oauth_href("2 LINE", line, "https://access.line.me/oauth2/v2.1/authorize", "L",
                             ["openid", "profile"])
            check("2 Login has NO Google and NO Open-in-browser (REV 04)",
                  not visible_text_hits(frame, ["google", "open in browser"]) and
                  not [a for a in anchors(frame) if "google" in a["text"].lower() or "open in browser" in a["text"].lower()],
                  visible_text_hits(frame, ["google", "open in browser"]))
            check("2 Login: spike buttons present", frame.evaluate(
                "() => !!document.querySelector('#view-login .open-s1') && !!document.querySelector('#view-login .open-s7')"))
            check_rpc(frame)
        else:
            diag(page)
        shot(page, "01_desktop_login")
    ctx.close()


def check_rpc(frame):
    """Read-only RPC probes through the real google.script.run bridge."""
    js = """([fn, args]) => new Promise(function (res) {
        var r = google.script.run.withSuccessHandler(res)
          .withFailureHandler(function (e) { res({ transport: String(e && e.name) }); });
        r[fn].apply(r, args);
        setTimeout(function () { res({ transport: 'timeout' }); }, 25000);
    })"""
    noses = lambda r: r.get("ok") is False and r.get("err") == "NoSession"
    forged = "0" * 32 + "." + "0" * 64
    probes = [
        ("ping", ["", {}], lambda r: r.get("ok") is True),
        ("me", ["", {}], noses),
        ("me", [forged, {}], noses),
        ("logout", ["junk", {}], noses),
        ("authStart", [{"provider": "G"}], lambda r: r.get("ok") is False and r.get("err") == "BadRequest"),
        ("authStart", [{"provider": "X"}], lambda r: r.get("ok") is False and r.get("err") == "BadRequest"),
        ("companyList", ["", {}], noses),
        ("companyList", [forged, {"party": "VENDOR"}], noses),
        ("userRegister", ["", {}], noses),
        ("userRegister", [forged, {"full_name": "x"}], noses),
    ]
    for label, (fn, args, good) in [(p[0] + "#" + str(i), p) for i, p in enumerate(probes)]:
        try:
            r = frame.evaluate(js, [fn, args]) or {}
            check("2r RPC " + label, good(r), "" if good(r) else "got ok=%s err=%s transport=%s" % (
                r.get("ok"), r.get("err"), r.get("transport")))
        except Exception as e:
            check("2r RPC " + label, False, type(e).__name__)


def check_line_ua(browser):
    ctx, page = new_page(browser, "line-ua", UA_LINE, {"width": 390, "height": 844}, True)
    if goto(page, EXEC, "3 LINE UA"):
        frame, _ = wait_frame(page, login_ready)
        if check("3 LINE UA: Login view with LINE link", frame is not None):
            page.wait_for_timeout(1500)
            check("3 LINE UA: no Google, no 'Open in browser' (LINE Login works everywhere)",
                  not visible_text_hits(frame, ["google", "open in browser"]),
                  visible_text_hits(frame, ["google", "open in browser"]))
        else:
            diag(page)
        shot(page, "02_lineua_login")
    ctx.close()


def check_mobile(browser):
    ctx, page = new_page(browser, "mobile", UA_IPHONE, {"width": 390, "height": 844}, True)
    if goto(page, EXEC, "4 mobile"):
        frame, _ = wait_frame(page, login_ready)
        if check("4 mobile 390x844: Login view renders", frame is not None):
            over = frame.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check("4 mobile: no horizontal scroll", over <= 1, "overflow %spx" % over)
            w = frame.evaluate("() => window.innerWidth")
            check("4 mobile: viewport meta applied", w <= 430, "app frame innerWidth=%s" % w)
        else:
            diag(page)
        shot(page, "03_mobile_login")
    ctx.close()


JOIN_QS = "page=join&co=TESTCO&k=TESTKEY"


def check_join(browser):
    """(6) A stale invite link must still reach doGet (no 405) and just show the plain Login. No login is made."""
    url = EXEC + ("&" if "?" in EXEC else "?") + JOIN_QS
    try:
        with urllib.request.urlopen(url, timeout=40) as r:
            status = r.status
    except urllib.error.HTTPError as e:
        status = e.code
    except Exception as e:  # never print e: it can carry the URL
        status = type(e).__name__
    check("6 stale page=join URL: HTTP 200 (not 405)", status == 200, "status=%s" % status)
    ctx, page = new_page(browser, "join", UA_IPHONE, {"width": 390, "height": 844}, True)
    if goto(page, url, "6 join"):
        frame, _ = wait_frame(page, login_ready)
        if not check("6 stale join URL: plain Login view (no invite UI)", frame is not None):
            diag(page)
        shot(page, "05_join_login")
    ctx.close()


def check_bad_callback(browser):
    """(7) Spent/unknown state, and a Google-style G_ state, give a clean message, not a crash. Writes nothing."""
    for label, state, pat in (("7 unknown L_ state", "L_" + "0" * 32, r"link expired"),
                              ("7 G_ state (Google removed)", "G_" + "0" * 32, r".+")):
        ctx, page = new_page(browser, "bad-state", UA_IPHONE, {"width": 390, "height": 844}, True)
        url = EXEC + "?code=qa_invalid&state=" + state
        if goto(page, url, label):
            frame, _ = wait_frame(page, lambda f: f.evaluate(
                "(p) => { var m = document.getElementById('login-msg'); return !!m && !m.hidden && new RegExp(p, 'i').test(m.innerText); }", pat))
            if not check(label + " -> message shown on Login", frame is not None):
                diag(page)
            else:
                f2, _ = wait_frame(page, login_ready)
                check(label + " -> LINE login still offered", f2 is not None)
            shot(page, "04_bad_state_" + state[0])
        ctx.close()


def main():
    if not EXEC:
        print("PHOTORPT_EXEC_URL is not set (set -a; . ./.env; set +a)")
        return 2
    os.makedirs(OUT, exist_ok=True)
    check_ping()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for fn in (check_desktop, check_line_ua, check_mobile, check_join, check_bad_callback):
            try:
                fn(browser)
            except Exception as e:
                check(fn.__name__ + " completed", False, "%s: %s" % (type(e).__name__, scrub(e)))
        browser.close()
    check("5 no console errors / page errors", not console_errors, "%d error(s)" % len(console_errors))
    for line in console_errors[:20]:
        print("      " + line)
    print("\n%d PASS, %d FAIL" % (results.count(True), results.count(False)))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
