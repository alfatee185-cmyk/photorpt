#!/Users/tp/miniconda3/bin/python3
"""
Offline client checks for Day 7 (docs/contracts/day7-interface.md REV 01):
B (the banner inside LINE), C (upload bar wording, quick guide v0.2).
Reuses the harness and fake server of verify_day3_client.py / verify_day4_client.py.

Run: /Users/tp/miniconda3/bin/python3 tests/verify_day7_client.py   (exit 1 on FAIL)
Does NOT cover: whether the button really leaves LINE (Google iframe), the real LINE browser,
Safari storage. Those are on docs/qa/day7-device-checklist.md.
The user agent is faked in the page; the browser is Chromium.
"""
import json
import os
import re
import sys
from urllib.parse import parse_qs, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import verify_day3_client as d3                                    # noqa: E402
import verify_day4_client as d4                                    # noqa: E402
import verify_day5_client as d5                                    # noqa: E402
from playwright.sync_api import sync_playwright                    # noqa: E402

check = d3.check


def note(name, ok, info=""):
    """Worth knowing, not fixed by the contract: never fails."""
    d4.note("%s: %s%s" % (name, "yes" if ok else "no", "" if ok else "  — " + str(info)[:200]))


T1, T2, T3, T6 = d3.T1, d3.T2, d3.T3, d4.T6

UA_LINE_IOS = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
               "(KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0")
UA_LINE_AND = ("Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 "
               "Chrome/126.0 Mobile Safari/537.36 Line/14.19.1/IAB")
UA_SAFARI = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
UA_CHROME = ("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) "
             "Chrome/126.0 Mobile Safari/537.36")
UA_NEARLY = "Mozilla/5.0 (X11; Linux x86_64) PipeLine/14.0 Outline/2.0 Chrome/126.0"

TEXT = "PhotoRpt works better in Safari or Chrome."
BUTTON = "Open in browser"
HINT = "If nothing happens: LINE menu → Open in default browser."
WAIT = "Wait until all photos are uploaded first."
WARN = "Do not close this page."
DONE = "All photos uploaded. You can close this page."
WAIT_TH = "รออัปโหลดภาพให้ครบก่อน"
QR = {"r": "PR-KP12+345-MEC-0003", "q": d3.R3.replace("-", "")}

# a visitor with no session (BOOT.token blank and nothing stored)
_build = d3.build
NOLOGIN = []
NOURL = []


def build7():
    h = _build()
    if NOURL:
        h = h.replace('"exec_url": "https://app.test/exec"', '"exec_url": ""', 1)
    return h.replace('"token": "abc.def"', '"token": ""', 1) if NOLOGIN else h


d3.build = build7

# The banner is found by what it says, not by class or id: the box that holds both the sentence and the button.
FIND = r"""() => {
  function seen(e) { if (!e.getClientRects().length) return false; var s = getComputedStyle(e); return s.visibility !== 'hidden' && +s.opacity > 0; }
  var all = Array.prototype.filter.call(document.body.getElementsByTagName('*'), function (e) { return e.tagName !== 'SCRIPT' && e.tagName !== 'STYLE'; });
  var heads = all.filter(function (e) { return (e.textContent || '').trim() === %s && !Array.prototype.some.call(e.children, function (c) { return (c.textContent || '').trim() === %s; }); });
  if (!heads.length) return { n: 0 };
  var head = heads[0], box = head;
  function link(b) { return Array.prototype.filter.call(b.querySelectorAll('a'), function (a) { return a.textContent.trim() === %s; })[0]; }
  while (box && !(link(box) && box.textContent.indexOf('LINE menu') !== -1)) box = box.parentElement;
  if (!box || box === document.body) return { n: heads.length, broken: 'no common box' };
  var a = link(box), r = box.getBoundingClientRect();
  var view = Array.prototype.filter.call(document.querySelectorAll('.view'), seen)[0];
  var vr = view ? view.getBoundingClientRect() : null, pos = 'static', e = box;
  while (e && e !== document.body) { var p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') pos = p; e = e.parentElement; }
  var small = Array.prototype.filter.call(box.querySelectorAll('*'), function (x) { return (x.textContent || '').trim().indexOf('If nothing happens') === 0; }).pop();
  return { n: heads.length, shown: seen(head) && seen(a), href: a.getAttribute('href') || '', target: a.getAttribute('target') || '',
    weight: +getComputedStyle(head).fontWeight, headSize: parseFloat(getComputedStyle(head).fontSize),
    smallSize: small ? parseFloat(getComputedStyle(small).fontSize) : 0, text: box.innerText.replace(/\s+/g, ' ').trim(),
    bottom: r.bottom + window.scrollY, viewTop: vr ? vr.top + window.scrollY : null, pos: pos,
    buttons: box.querySelectorAll('button, [role=button]:not(a), input').length, height: r.height };
}""" % (json.dumps(TEXT), json.dumps(TEXT), json.dumps(BUTTON))


def banner(ui):
    return ui.pg.evaluate(FIND)


def shown(ui):
    return bool(banner(ui).get("shown"))


class Ui(d4.Ui):
    def __init__(self, br, ua=UA_LINE_IOS, pending=None, nologin=False, **kw):
        NOLOGIN[:] = [1] if nologin else []
        self.ua = ua
        d4.Ui.__init__(self, br, pending=pending, **kw)

    def cfg(self, **cfg):
        if not getattr(self, "ua_set", False):
            js = "Object.defineProperty(navigator, 'userAgent', { configurable: true, get: function () { return %s; } });" % json.dumps(self.ua)
            if NOLOGIN:
                js += "try { localStorage.removeItem('photorpt.token'); } catch (e) {}"
            self.pg.add_init_script(js)
            self.ua_set = True
        d3.Ui.cfg(self, **cfg)


def parts(href):
    u = urlsplit(href)
    return u.scheme + "://" + u.netloc + u.path, parse_qs(u.query, keep_blank_values=True)


def check_banner(ui, label, view):
    b = banner(ui)
    check("%s: on %s" % (label, view), ui.view() == view, ui.view())
    check("%s: banner shown once, with sentence, button and hint" % label,
          b.get("n") == 1 and b.get("shown") and TEXT in b.get("text", "") and BUTTON in b.get("text", "") and HINT in b.get("text", ""), b)
    if not b.get("shown"):
        return
    check("%s: above the page content, not floating over it" % label,
          b["viewTop"] is not None and b["bottom"] <= b["viewTop"] + 1 and b["pos"] == "static", (b["bottom"], b["viewTop"], b["pos"]))
    check("%s: cannot be dismissed (no button in it)" % label, b["buttons"] == 0, b["buttons"])
    base, q = parts(b["href"])
    check("%s: <a target=_top> to exec_url with openExternalBrowser=1" % label,
          b["target"] == "_top" and base == "https://app.test/exec" and q.get("openExternalBrowser") == ["1"], (b["target"], b["href"]))
    check("%s: no session token in the link" % label, "abc.def" not in b["href"] and not set(q) - {"openExternalBrowser", "r", "q"}, b["href"])
    check("%s: 320 px: no sideways scroll" % label, ui.fits())


def s_views(br):
    ui = Ui(br, nologin=True)
    check_banner(ui, "Login", "view-login")
    ui.pg.screenshot(path=d3.OUT + "/d7_banner_login.png")
    ui.finish("login", allow=r"Failed to load resource")
    for status, view, label in (("NEW", "view-register", "Register"), ("PENDING", "view-waiting", "Waiting"), ("REJECTED", "view-rejected", "Not approved")):
        ui = Ui(br, meStatus=status)
        check_banner(ui, label, view)
        ui.finish(label)
    ui = Ui(br)
    ui.home()
    check_banner(ui, "Home", "view-home")
    b = banner(ui)
    check("sentence is bold, hint is smaller", b.get("weight", 0) >= 600 and 0 < b.get("smallSize", 0) < b.get("headSize", 0), (b.get("weight"), b.get("headSize"), b.get("smallSize")))
    ui.pg.screenshot(path=d3.OUT + "/d7_banner_home.png")
    ui.click(r"^(My reports|Reports)$", 900)
    check_banner(ui, "Reports list", "view-reports")
    ui.open(T2)
    check_banner(ui, "Report", "view-report")
    ui.capture_view(T2)
    check_banner(ui, "Capture", ui.view())
    ui.finish("views")


def s_not_line(br):
    for name, ua in (("iPhone Safari", UA_SAFARI), ("Android Chrome", UA_CHROME), ("a UA with 'PipeLine/' and 'Outline/'", UA_NEARLY)):
        ui = Ui(br, ua=ua)
        ui.home()
        home = banner(ui).get("shown")
        ui.open(T2)
        check("%s: no banner (Home, report)" % name, not home and not shown(ui), (home, banner(ui)))
        ui.finish("not line " + name)
    ui = Ui(br, ua=UA_SAFARI, nologin=True)
    check("Safari, Login: no banner", ui.view() == "view-login" and not shown(ui), (ui.view(), banner(ui)))
    ui.finish("safari login", allow=r"Failed to load resource")
    ui = Ui(br, ua=UA_LINE_AND)
    ui.home()
    check_banner(ui, "Android LINE, Home", "view-home")
    ui.finish("android line")


def s_link(br):
    ui = Ui(br, pending=QR, nologin=True)
    b = banner(ui)
    base, q = parts(b.get("href", ""))
    check("QR visitor, Login: r and q are kept in the link, decoded back exactly", q.get("r") == [QR["r"]] and q.get("q") == [QR["q"]] and q.get("openExternalBrowser") == ["1"], b.get("href"))
    check("... r is URL-encoded ('+' as %2B)", "%2B" in b.get("href", "").upper() and "r=PR-KP12+345" not in b.get("href", ""), b.get("href"))
    ui.finish("qr login", allow=r"Failed to load resource")
    ui = Ui(br, pending=QR, role="CONTRACTOR", uid="s1")
    ui.run(1200)
    b = banner(ui)
    base, q = parts(b.get("href", ""))
    check("logged in by a QR link: the banner is there, no token", b.get("shown") and "abc.def" not in b.get("href", ""), b)
    note("after landing on the report the link still carries r and q", q.get("q") == [QR["q"]], b.get("href"))
    ui.finish("qr logged in")
    ui = Ui(br, pending={}, nologin=True)
    base, q = parts(banner(ui).get("href", ""))
    check("no pending: only openExternalBrowser in the query", sorted(q) == ["openExternalBrowser"], q)
    ui.finish("no pending", allow=r"Failed to load resource")


def s_blocks_nothing(br):
    ui = Ui(br)
    ui.home()
    ui.click(r"^(My reports|Reports)$", 900)
    ui.open(T2)
    check("inside LINE the app still works (Home -> Reports -> report)", ui.view() == "view-report" and ui.has(T2), ui.view())
    check("... and no error banner from it", not ui.banner())
    ui.finish("usable")


def s_waiting_text(br):
    ui = Ui(br)
    ui.home()
    check("nothing queued: no waiting-photos sentence", shown(ui) and WAIT not in banner(ui)["text"], banner(ui).get("text"))
    ui.capture_view(T2)
    ui.pg.evaluate("window.GATE = []")
    pic = d3.picture("bar.jpg", (800, 600))
    ui.shoot(pic, "w one")
    ui.shoot(pic, "w two")
    ui.run(900)
    check("2 photos queued: the banner adds 'Wait until all photos are uploaded first.'", WAIT in banner(ui).get("text", ""), banner(ui).get("text"))
    check("... in Thai too (day7 G.5)", WAIT_TH in banner(ui).get("text", ""), banner(ui).get("text"))
    check("... upload bar inside LINE: 'Do not close this page'", WARN in d5.bar_text(ui) and "LINE" not in d5.bar_text(ui), d5.bar_text(ui))
    ui.pg.screenshot(path=d3.OUT + "/d7_banner_waiting.png")
    ui.home()
    check("... also on Home", WAIT in banner(ui).get("text", ""), banner(ui).get("text"))
    d5.release(ui)
    check("one of two up: still says wait", WAIT in banner(ui).get("text", ""), banner(ui).get("text"))
    d5.release(ui, ms=900)
    check("all up: the sentence is gone, the banner stays", shown(ui) and WAIT not in banner(ui)["text"], banner(ui).get("text"))
    check("... upload bar: 'All photos uploaded. You can close this page.'", DONE in d5.bar_text(ui) and "LINE" not in d5.bar_text(ui), d5.bar_text(ui))
    ui.finish("waiting text")

    # photos left over from before the page was opened (uploads held by the fake server, also after the reload)
    ui = Ui(br)
    ui.pg.add_init_script("if (localStorage.getItem('qaGate')) window.GATE = [];")
    ui.pg.evaluate("localStorage.setItem('qaGate', '1'); window.GATE = []")
    ui.capture_view(T2)
    ui.shoot(d3.picture("bar.jpg", (800, 600)), "left over")
    ui.run(900)
    ui.cfg()
    ui.run(1500)
    check("reload with a photo still waiting: the banner says wait, on Home, with no tap",
          len(ui.idb()) == 1 and ui.view() == "view-home" and WAIT in banner(ui).get("text", ""), (len(ui.idb()), ui.view(), banner(ui).get("text")))
    ui.finish("left over")

    # main's ruling 1: every stored photo counts: logged out, another user, failed
    ui = Ui(br)
    ui.pg.add_init_script("if (localStorage.getItem('qaGate')) window.GATE = [];"
                          "if (localStorage.getItem('qaOut')) localStorage.removeItem('photorpt.token');")
    ui.pg.evaluate("localStorage.setItem('qaGate', '1'); window.GATE = []")
    ui.capture_view(T2)
    ui.shoot(d3.picture("bar.jpg", (800, 600)), "kept")
    ui.run(900)
    ui.cfg(uid="someone-else")
    ui.run(1500)
    check("another user's stored photo: the banner still says wait (no upload bar)",
          len(ui.idb()) == 1 and WAIT in banner(ui).get("text", "") and d5.bar_text(ui) == "", (len(ui.idb()), banner(ui).get("text"), d5.bar_text(ui)))
    NOLOGIN[:] = [1]
    html = d3.build()
    ui.pg.unroute("https://app.test/**")
    ui.pg.route("https://app.test/**", lambda r: r.fulfill(content_type="text/html; charset=utf-8", body=html))
    ui.pg.evaluate("localStorage.setItem('qaOut', '1')")
    ui.pg.reload()
    ui.run(1500)
    NOLOGIN[:] = []
    check("logged out, page just opened: the banner says wait",
          ui.view() == "view-login" and WAIT in banner(ui).get("text", ""), (ui.view(), banner(ui).get("text")))
    ui.finish("stored photo", allow=r"Failed to load resource")

    ui = queued_failed(br)
    check("a failed photo (still stored) keeps the sentence", WAIT in banner(ui).get("text", ""), (d5.bar_text(ui), banner(ui).get("text")))
    ui.click(d5.OPEN, 1200)
    ui.click(r"^Remove$", 300, last=True)
    ui.click(r"again to remove", 900, last=True)
    check("... removing it takes the sentence away", ui.idb() == [] and WAIT not in banner(ui).get("text", ""), (len(ui.idb()), banner(ui).get("text")))
    ui.finish("failed photo")

    # main's ruling 2: blank exec_url: no button, the text stays
    NOURL[:] = [1]
    ui = Ui(br)
    ui.home()
    b = banner(ui)
    both = ui.pg.evaluate("() => { var a = Array.prototype.filter.call(document.querySelectorAll('a'), e => e.textContent.trim() === 'Open in browser')[0]; return [!!a && a.getClientRects().length > 0, document.body.innerText]; }")
    NOURL[:] = []
    check("blank exec_url: button hidden, sentence and hint stay", not both[0] and TEXT in both[1] and HINT in both[1], (both[0], b))
    ui.finish("blank url")

    ui = Ui(br, ua=UA_SAFARI)
    ui.capture_view(T2)
    ui.pg.evaluate("window.GATE = []")
    ui.shoot(d3.picture("bar.jpg", (800, 600)), "s one")
    ui.run(900)
    check("Safari with a queued photo: still no banner, no wait sentence", not shown(ui) and not ui.has(WAIT), banner(ui))
    d5.release(ui)
    ui.finish("safari queue")


def queued_failed(br):
    ui = Ui(br)
    ui.capture_view(T2)
    ui.pg.evaluate("window.GATE = []")
    ui.shoot(d3.picture("bar.jpg", (800, 600)), "bad one")
    ui.run(900)
    d5.release(ui, "Invalid", ms=900)
    ui.home()
    return ui


def s_print(br):
    ui = Ui(br)
    ui.open(T2)
    ui.pg.emulate_media(media="print")
    check("printing any page from LINE: no banner", not shown(ui), banner(ui))
    ui.pg.emulate_media(media="screen")
    check("... and it is back on screen", shown(ui))
    ui.finish("print media")
    ui = Ui(br, width=1100, touch=False, role="CONTRACTOR")
    ui.open(T6)
    if not ui.btn(d5.PRINT).count():
        note("no Print button with a LINE user agent: print view not opened", False)
    else:
        ui.click(d5.PRINT, 900)
        ui.run(2500)
        check("print view open: no banner", d5.pages(ui) > 0 and not shown(ui), (d5.pages(ui), banner(ui)))
        ui.pg.emulate_media(media="print")
        check("printed page: no banner", not shown(ui), banner(ui))
        ui.pg.emulate_media(media="screen")
        ui.click(r"^Close$", 900)
        check("closing the print view brings the banner back", shown(ui), banner(ui))
    ui.finish("print view")


def s_static(br):
    src = {n: d3.read(n) for n in ("App", "ClientApp", "ClientQueue", "Css")}
    check("upload bar: no 'close LINE' wording left", "close LINE" not in src["ClientQueue"])
    bad = [n for n, t in src.items() for m in re.finditer(r"<script>(.*?)</script>", t, re.S) if "//" in m.group(1)]
    check("no '//' inside inline <script> in the files of this change", not bad, bad)


def s_guide(br):
    path = os.path.join(HERE, "..", "docs", "guide", "quick-guide-v0.2.md")
    check("quick-guide-v0.2.md exists", os.path.exists(path))
    check("quick-guide-v0.1.md stays", os.path.exists(path.replace("v0.2", "v0.1")))
    if not os.path.exists(path):
        return
    md = open(path, encoding="utf-8").read()
    words = len([w for w in re.split(r"\s+", md) if re.search(r"[A-Za-z0-9฀-๿]", w)])
    note("words split on spaces = %d (contract: <= 450; Thai has few spaces)" % words, words <= 450)
    check("Safari / Chrome, Log in with LINE, bookmark", "Safari" in md and "Chrome" in md and "Log in with LINE" in md and re.search(r"bookmark|บุ๊กมาร์ก|คั่นหน้า", md, re.I), "")
    check("does not tell people to keep LINE open for uploads", not re.search(r"เปิด LINE ค้าง|อยู่ใน LINE ต่อ|อย่าปิด LINE", md), "")
    names = [n.strip() for n in re.findall(r"\*\*([^*\n]+)\*\*", md) if re.match(r"[A-Za-z]", n.strip())]
    ui_src = "".join(open(os.path.join(d3.SRC, f), encoding="utf-8").read() for f in os.listdir(d3.SRC) if f.endswith(".html"))
    missing = sorted({n for n in names if not n.endswith(":") and n not in ui_src})
    check("every bold English button / screen name exists in src/*.html", not missing, missing)


SECTIONS = [s_views, s_not_line, s_link, s_blocks_nothing, s_waiting_text, s_print, s_static, s_guide]


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else ""
    with sync_playwright() as p:
        br = p.chromium.launch()
        for s in SECTIONS:
            if only and only not in s.__name__:
                continue
            print("\n== " + s.__name__, flush=True)
            try:
                s(br)
            except Exception as e:                                  # noqa: BLE001
                check(s.__name__ + " ran to the end", False, repr(e)[:400])
        br.close()
    ok = sum(1 for r in d3.results if r)
    print("\nDAY7 CLIENT: %d pass, %d fail" % (ok, len(d3.results) - ok))
    sys.exit(1 if ok != len(d3.results) else 0)


if __name__ == "__main__":
    main()
