#!/Users/tp/miniconda3/bin/python3
"""
Offline checks for Day 7 sections G + I + J (docs/contracts/day7-interface.md REV 06): the upload warning card,
the notice above Capture and the browser's question on closing. Asserts on visible text, computed colour,
geometry and behaviour. The ids #ub, #cp-warn and #cp-capture are the only markup it relies on.

Run: /Users/tp/miniconda3/bin/python3 tests/verify_day7_warning.py   (exit 1 on FAIL)
Screenshots: <tmp>/photorpt_qa/d7w_<state>_<width>.png
Does NOT cover: a real phone (safe area, iPhone's own handling of beforeunload, sunlight), real Google Fonts
rendering unless the machine is online.
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import verify_day3_client as d3                                    # noqa: E402
import verify_day5_client as d5                                    # noqa: E402
from playwright.sync_api import sync_playwright                    # noqa: E402

check = d3.check
T2 = d3.T2
PIC = None

EXPECT = {
    "uploading": ["อย่าปิดหน้านี้", "ภาพที่ยังไม่อัปโหลดจะหาย", "Do not close this page.", "Photos not uploaded yet will be lost."],
    "offline": ["ไม่มีสัญญาณ อย่าปิดหน้านี้", "เหลือ 2 ภาพที่ยังไม่อัปโหลด", "ถ้าปิดตอนนี้ภาพจะหาย", "No connection. Do not close this page.", "2 photo(s) not uploaded will be lost."],
    "failed": ["มี 1 ภาพอัปโหลดไม่ได้", "อย่าปิดหน้านี้", "กรุณาตรวจสอบ", "need", "Do not close this page.", "ตรวจสอบ", "Open"],
    "both": ["อย่าปิดหน้านี้", "ภาพที่ยังไม่อัปโหลดจะหาย", "มี 1 ภาพอัปโหลดไม่ได้", "กรุณาตรวจสอบ", "Do not close this page.", "Open"],
    "both_offline": ["ไม่มีสัญญาณ อย่าปิดหน้านี้", "ถ้าปิดตอนนี้ภาพจะหาย", "มี 1 ภาพอัปโหลดไม่ได้", "กรุณาตรวจสอบ", "No connection.", "Open"],
    "done": ["อัปโหลดครบแล้ว", "ปิดหน้านี้ได้", "All photos uploaded. You can close this page."],
}
RED = ("offline", "failed", "both", "both_offline")
CAP_ON = ["ถ่ายภาพเฉพาะจุดที่มีสัญญาณ", "รอให้อัปโหลดครบก่อนปิดหน้านี้", "Take photos only where there is signal.", "Wait until all are uploaded"]
CAP_OFF = ["ตอนนี้ไม่มีสัญญาณ ยังไม่ควรถ่ายภาพ", "No connection now. It is better not to take photos yet."]

# the card: the box inside #ub that holds all its text and has round corners
WHITE, RED_INK, INK, SUB = "rgb(255, 255, 255)", "rgb(163, 13, 29)", "rgb(31, 41, 55)", "rgb(82, 96, 113)"

# solid red boxes bigger than an icon tile, a button or the thin progress line
BIG_RED_JS = r"""sel => Array.from(document.querySelectorAll(sel + ', ' + sel + ' *')).filter(e => e.getClientRects().length).map(e => {
  var s = getComputedStyle(e), r = e.getBoundingClientRect(), cols = (s.backgroundImage + ' ' + s.backgroundColor).match(/rgba?\([^)]+\)/g) || [];
  var red = cols.some(c => { var p = c.match(/[\d.]+/g).map(Number); return p[0] > 120 && p[1] < 90 && p[2] < 90 && (p.length < 4 || p[3] > 0.5); });
  return red && r.width * r.height > 4000 && r.height > 12 ? (e.id || e.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) : null; }).filter(Boolean)"""

# computed colours of a red state
RED_JS = r"""() => { var u = document.getElementById('ub'), shown = e => e && e.getClientRects().length;
  var q = s => Array.from(u.querySelectorAll(s)).filter(shown);
  var colours = list => Array.from(new Set(list.filter(e => e.textContent.trim()).map(e => getComputedStyle(e).color)));
  var svg = q('svg')[0], tile = svg.parentElement, btn = q('button')[0];
  var bar = q('[role=progressbar]')[0], fill = bar.firstElementChild;
  var bg = e => getComputedStyle(e).backgroundImage + ' ' + getComputedStyle(e).backgroundColor;
  var div = null, rows = q('#ub-state, #ub-failed');
  if (rows.length === 2) { var s = getComputedStyle(rows[1]), m = s.borderTopColor.match(/[\d.]+/g).map(Number);
    div = [parseFloat(s.borderTopWidth), m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; }
  return { icon: bg(tile), iconfg: getComputedStyle(svg).color, head: colours(q('#ub-th, #ub-fail-th')), detail: colours(q('#ub-th2, #ub-fail-th2')),
    en: colours(q('#ub-en, #ub-en2, #ub-fail-en')), fill: bg(fill), track: getComputedStyle(bar).backgroundColor,
    btn: btn ? [bg(btn), getComputedStyle(btn).color] : null, divider: div }; }"""

CARD_JS = r"""() => { var u = document.getElementById('ub'); if (!u || !u.getClientRects().length) return null;
  var all = [u].concat(Array.prototype.slice.call(u.querySelectorAll('*')));
  var cards = all.filter(e => e.getClientRects().length && parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 12 && (e.innerText || '').length > 20 && e.tagName !== 'BUTTON');
  return cards.length ? cards : null; }"""

# AA: worst contrast of every visible text node under a root against what is behind it
CONTRAST_JS = r"""sel => { var root = document.querySelector(sel); if (!root) return ['missing ' + sel];
  var rgb = s => { var m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; var p = m[1].split(',').map(parseFloat); return { c: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
  var lum = c => { var f = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  var ratio = (a, b) => { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  var backs = el => { for (var e = el; e; e = e.parentElement) { var s = getComputedStyle(e);
      var g = s.backgroundImage.indexOf('gradient') !== -1 ? (s.backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(rgb).filter(x => x.a > 0.9).map(x => x.c) : [];
      if (g.length) return g; var c = rgb(s.backgroundColor); if (c && c.a > 0.9) return [c.c]; } return [[255, 255, 255]]; };
  var out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
  while ((n = w.nextNode())) { var el = n.parentElement; if (!n.textContent.trim() || !el.getClientRects().length) continue;
    var s = getComputedStyle(el); if (s.visibility === 'hidden') continue;
    var fg = rgb(s.color).c, size = parseFloat(s.fontSize), bold = parseInt(s.fontWeight, 10) >= 700;
    var need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5, got = Math.min.apply(null, backs(el).map(b => ratio(fg, b)));
    if (got < need) out.push(n.textContent.trim().slice(0, 30) + ' ' + got.toFixed(2) + ' < ' + need); }
  return out; }"""

# Thai words broken over two lines
CUT_JS = r"""sel => { var root = document.querySelector(sel); if (!root) return ['missing ' + sel];
  var seg = new Intl.Segmenter('th', { granularity: 'word' }), out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
  while ((n = w.nextNode())) { if (!/[฀-๿]/.test(n.textContent) || !n.parentElement.getClientRects().length) continue;
    for (var p of seg.segment(n.textContent)) { if (!p.isWordLike) continue;
      var r = document.createRange(); r.setStart(n, p.index); r.setEnd(n, p.index + p.segment.length);
      var tops = new Set(Array.from(r.getClientRects()).filter(x => x.width > 0.5).map(x => Math.round(x.top / 6)));
      if (tops.size > 1) out.push(p.segment); } }
  return out; }"""

# what the card hides on the active layer (top overlay, else the header, banners and the current view), unscrolled
HIDDEN_JS = r"""() => { var ub = document.getElementById('ub'); if (!ub || !ub.getClientRects().length) return ['no card'];
  var shown = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  var over = Array.prototype.filter.call(document.querySelectorAll('.modal, #pv'), shown);
  [document.scrollingElement].concat(over, Array.from(document.querySelectorAll('.view'))).forEach(s => { s.scrollTop = 0; });
  var b = ub.getBoundingClientRect(), roots = over.length ? over : [document.body], out = [];
  roots.forEach(root => { var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT), e;
    while ((e = w.nextNode())) { if (ub.contains(e) || !shown(e) || /^(SCRIPT|STYLE)$/.test(e.tagName)) continue;
      var own = /^(BUTTON|INPUT|SELECT|TEXTAREA|A|IMG)$/.test(e.tagName) || Array.from(e.childNodes).some(c => c.nodeType === 3 && c.textContent.trim());
      if (!own) continue; var r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      if (r.top < b.bottom - 1 && r.bottom > b.top + 1 && r.left < b.right && r.right > b.left) out.push((e.innerText || e.id || e.tagName).trim().slice(0, 30)); } });
  return out; }"""

ASKS_JS = "() => { var e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }"


def text(ui, sel="#ub"):
    return ui.pg.evaluate("s => { var e = document.querySelector(s); return e && e.getClientRects().length ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; }", sel)


def missing(t, parts):
    return [p for p in parts if p not in t]


def shoot(ui, n=2, on=T2):
    ui.capture_view(on)
    ui.pg.evaluate("window.GATE = []")
    for i in range(n):
        ui.shoot(PIC, "p%d" % i)
    ui.run(600)


def make(br, state, width=390, on=T2, **cfg):
    """A page showing the warning in one state, on the capture view."""
    ui = d5.Ui(br, **cfg)
    ui.pg.set_viewport_size({"width": width, "height": 640})
    shoot(ui, on=on)
    if state in ("failed",):
        d5.release(ui, "Invalid", ms=700)
        d5.release(ui, "Invalid", ms=900)
        ui.run(600)
    if state in ("both", "both_offline"):
        d5.release(ui, "Invalid", ms=900)
    if state == "done":
        d5.release(ui, ms=700)
        d5.release(ui, ms=700)
    if state in ("offline", "both_offline"):
        ui.pg.evaluate("setNet(false)")
        ui.run(600)
    return ui


def s_states(br):
    for width in (390, 320):
        for state in EXPECT:
            ui = make(br, state, width)
            tag = "%s %d" % (state, width)
            t = text(ui)
            exp = list(EXPECT[state])
            if state == "failed":
                exp = ["มี 2 ภาพอัปโหลดไม่ได้" if p.startswith("มี 1") else p for p in exp]
            check("%s: texts, Thai and English" % tag, not missing(t, exp), (missing(t, exp), t))
            if state != "done":
                check("%s: never says 'all uploaded'" % tag, "อัปโหลดครบแล้ว ปิด" not in t and "All photos uploaded" not in t, t)
            r = ui.pg.evaluate("() => { var u = document.getElementById('ub').getBoundingClientRect(); return [u.top, u.bottom, u.height]; }")
            limit = 211.2 if state.startswith("both") else 176      # I.8: waiting + failed up to 33% of 640; others about 25%
            check("%s: at the top, height <= %d px" % (tag, limit), r[0] < 1 and r[2] <= limit, r)
            check("%s: no sideways scroll" % tag, ui.fits())
            low = ui.pg.evaluate(CONTRAST_JS, "#ub")
            check("%s: card text contrast AA" % tag, not low, low)
            cut = ui.pg.evaluate(CUT_JS, "#ub")
            check("%s: no Thai word cut" % tag, not cut, cut)
            cards = ui.pg.evaluate("() => { var c = (" + CARD_JS + ")(); return c ? c.filter(e => !c.some(o => o !== e && o.contains(e))).map(e => { var r = e.getBoundingClientRect(), s = getComputedStyle(e); "
                                   "return { l: r.left, r: innerWidth - r.right, t: r.top, rad: parseFloat(s.borderTopLeftRadius), sh: s.boxShadow, bg: s.backgroundImage + ' ' + s.backgroundColor }; }) : []; }")
            check("%s: ONE floating card, round corners, shadow, side margins" % tag,
                  len(cards) == 1 and cards[0]["rad"] >= 16 and cards[0]["sh"] != "none" and 8 <= cards[0]["l"] <= 13 and 8 <= cards[0]["r"] <= 13 and cards[0]["t"] >= 6, cards)
            if cards:
                if width == 390:
                    check("%s: margin 12, corners 18 (mockup)" % tag, abs(cards[0]["l"] - 12) <= 0.5 and abs(cards[0]["rad"] - 18) <= 0.5, cards[0])
                check("%s: white card (day7 J)" % tag, "rgb(255, 255, 255)" in cards[0]["bg"] and "gradient" not in cards[0]["bg"], cards[0]["bg"])
            big = ui.pg.evaluate(BIG_RED_JS, "#ub")
            check("%s: no large solid red area" % tag, not big, big)
            if state in RED:
                c = ui.pg.evaluate(RED_JS)
                check("%s: red icon tile #EF4444 -> #A30D1D, white icon" % tag, "239, 68, 68" in c["icon"] and "163, 13, 29" in c["icon"] and c["iconfg"] == WHITE, (c["icon"], c["iconfg"]))
                check("%s: headline #A30D1D, detail #1F2937, English #526071" % tag, c["head"] == [RED_INK] and c["detail"] == [INK] and c["en"] == [SUB], (c["head"], c["detail"], c["en"]))
                check("%s: red progress line on #E5EAF0" % tag, ("163, 13, 29" in c["fill"] or "239, 68, 68" in c["fill"]) and c["track"] == "rgb(229, 234, 240)", (c["fill"], c["track"]))
                if state != "offline":
                    check("%s: button #A30D1D with white text" % tag, c["btn"] and "163, 13, 29" in c["btn"][0] and c["btn"][1] == WHITE, c["btn"])
                if state.startswith("both"):
                    d = c["divider"]
                    check("%s: light grey line between the two parts" % tag, d and d[0] >= 1 and min(d[1:4]) >= 200 and max(d[1:4]) - min(d[1:4]) <= 30 and d[4] > 0.5, d)
            fixed = ui.pg.evaluate("Array.from(document.body.querySelectorAll('*')).filter(e => getComputedStyle(e).position === 'fixed' && e.getClientRects().length && /อย่าปิด|อัปโหลด/.test(e.innerText || '') && e.getBoundingClientRect().top > innerHeight / 2).length")
            check("%s: nothing stays at the bottom" % tag, fixed == 0, fixed)
            hid = ui.pg.evaluate(HIDDEN_JS)
            check("%s: covers nothing on the capture view" % tag, not hid, hid[:5])
            ui.pg.screenshot(path=os.path.join(d3.OUT, "d7w_%s_%d.png" % (state, width)))
            if state == "uploading" and width == 390:
                m = ui.pg.evaluate("""() => { var u = document.getElementById('ub'), bar = u.querySelector('[role=progressbar]');
                  var size = t => { var e = Array.from(u.querySelectorAll('p, b, em, div, span')).filter(x => x.getClientRects().length && x.textContent.indexOf(t) !== -1).pop();
                    while (e && e.classList.contains('ub-nw')) e = e.parentElement; return e ? parseFloat(getComputedStyle(e).fontSize) : 0; };
                  var icon = Array.from(u.querySelectorAll('svg')).filter(e => e.getClientRects().length).map(e => e.parentElement.getBoundingClientRect())[0];
                  return [icon && icon.width, icon && icon.height, size('อย่าปิดหน้านี้'), size('ภาพที่ยังไม่'), size('Do not close'), bar.getBoundingClientRect().height]; }""")
                check("mockup sizes: icon 46, Thai 18 / 14.5, English 12.5, progress line 7", m == [46, 46, 18, 14.5, 12.5, 7], m)
            ui.done_("state " + tag)


def s_views(br):
    for state in ("uploading", "both"):
        for width in (390, 320):
            ui = make(br, state, width, on=d3.T1, ready=True)     # T2 stays ready to submit
            tag = "%s %d" % (state, width)
            seen = {}

            def look(name):
                ui.run(300)
                seen[name] = (ui.view(), ui.pg.evaluate(HIDDEN_JS))

            look("capture")
            ui.click(r"←|^Back", 900)
            look("report")
            ui.pg.locator(".view:not([hidden]) img").first.click()
            ui.run(900)
            look("photo view")
            check("%s: photo view opened" % tag, seen["photo view"][0] == "view-photo", seen["photo view"][0])
            ui.click(r"Report$", 900)
            if ui.vis(r"^Show QR$"):
                ui.click(r"^Show QR$", 900)
                look("qr overlay")
                ui.click(r"^(Close|Done)$", 600)
            ui.pg.evaluate("Banner.show('A long error message that needs two lines on a narrow phone screen.')")
            look("error banner")
            ui.pg.evaluate("Banner.hide()")
            ui.home()
            look("home")
            ui.click(r"^(My reports|Reports)$", 900)
            look("list")
            if ui.vis(r"^New report$"):
                ui.click(r"^New report$", 900)
                look("new report form")
            ui.open_submit()
            look("sign overlay")
            bad = {k: v[1][:4] for k, v in seen.items() if v[1]}
            check("%s: covers nothing on %s" % (tag, ", ".join(seen)), not bad and len(seen) >= 6, (bad, sorted(seen)))
            ui.done_("views " + tag)
    ui = d5.pc(br)                               # the print view is for PC
    ui.open(d5.T6)
    ui.pg.evaluate("window.GATE = []; Queue.add({ photo_id: 'qa-print', report_id: 'qa', user_id: 'me', b64: 'x', thumb_b64: 'x', meta: { caption: 'pp' } }, function () {})")
    ui.run(600)
    ui.click(d5.PRINT, 900)
    ui.run(3000)
    check("print view: card not shown (day7 G.6), and back after Close", ui.pg.locator("#pv").is_visible() and text(ui) == "", (ui.pg.locator("#pv").is_visible(), text(ui)))
    ui.click(r"^Close$", 600)
    check("... card shown again", text(ui) != "", text(ui))
    ui.pg.emulate_media(media="print")
    check("@media print: card not printed", text(ui) == "", text(ui))
    ui.done_("print")


def s_online(br):
    ui = d5.Ui(br)
    ui.capture_view(T2)
    ui.pg.evaluate("window.GATE = []")
    for width in (390, 320):
        ui.pg.set_viewport_size({"width": width, "height": 640})
        for net, parts, label in ((True, CAP_ON, "online"), (False, CAP_OFF, "offline"), (True, CAP_ON, "back online")):
            ui.pg.evaluate("on => setNet(on)", net)
            ui.run(300)
            t = text(ui, "#cp-warn")
            g = ui.pg.evaluate("() => { var n = document.getElementById('cp-warn').getBoundingClientRect(), c = document.getElementById('cp-capture').getBoundingClientRect(); return [c.top - n.bottom, c.height, getComputedStyle(document.getElementById('cp-warn')).backgroundImage + getComputedStyle(document.getElementById('cp-warn')).backgroundColor]; }")
            tag = "capture notice %s %d" % (label, width)
            check("%s: texts" % tag, not missing(t, parts), (missing(t, parts), t))
            check("%s: directly above Capture" % tag, 0 <= g[0] <= 20, g)
            check("%s: %s box" % (tag, "soft amber" if net else "pale red #FFF0F1"), ("255, 248, 233" if net else "255, 240, 241") in g[2] and "gradient" not in g[2], g[2])
            big = ui.pg.evaluate(BIG_RED_JS, "#cp-warn")
            check("%s: no large solid red area" % tag, not big, big)
            if not net:
                c = ui.pg.evaluate("""() => { var n = document.getElementById('cp-warn'), svg = Array.from(n.querySelectorAll('svg')).filter(e => e.getClientRects().length)[0], t = svg.parentElement;
                  var col = e => getComputedStyle(e).color;
                  return [getComputedStyle(n).borderTopColor, getComputedStyle(t).backgroundImage + getComputedStyle(t).backgroundColor, col(svg),
                    col(document.getElementById('cp-warn-th')), col(document.getElementById('cp-warn-en'))]; }""")
                check("%s: border #F2A9B0, red icon tile, headline #A30D1D, English #526071" % tag,
                      c[0] == "rgb(242, 169, 176)" and "163, 13, 29" in c[1] and c[2] == WHITE and c[3] == RED_INK and c[4] == SUB, c)
            low = ui.pg.evaluate(CONTRAST_JS, "#cp-warn")
            check("%s: contrast AA" % tag, not low, low)
            cut = ui.pg.evaluate(CUT_JS, "#cp-warn")
            check("%s: no Thai word cut" % tag, not cut, cut)
            check("%s: Capture still usable" % tag, ui.pg.locator("#cp-capture").is_enabled() and ui.pg.locator("#cp-capture").is_visible())
            if label != "back online":
                ui.pg.screenshot(path=os.path.join(d3.OUT, "d7w_notice_%s_%d.png" % (label, width)), full_page=True)
    cap = ui.pg.evaluate("() => { var s = getComputedStyle(document.getElementById('cp-capture')); return [s.backgroundImage, s.boxShadow]; }")
    check("Capture: navy gradient and shadow", "gradient" in cap[0] and "15, 39, 66" in cap[0] and cap[1] != "none", cap)
    ui.shoot(PIC, "n one")
    ui.run(600)
    before = text(ui)
    ui.pg.evaluate("setNet(false)")
    ui.run(300)
    mid = text(ui)
    ui.pg.evaluate("setNet(true)")
    ui.run(300)
    check("card switches with the connection", "ไม่มีสัญญาณ" in mid and "ไม่มีสัญญาณ" not in before and "ไม่มีสัญญาณ" not in text(ui), (before, mid, text(ui)))
    ui.done_("online")


def s_live_region(br):
    ui = d5.Ui(br)
    shoot(ui, 3)
    live = "Array.from(document.querySelectorAll('#ub [role=status], #ub [aria-live]')).filter(e => e.getClientRects().length).map(e => e.textContent.trim()).join('|')"
    a = ui.pg.evaluate(live)
    d5.release(ui, ms=900)
    b = ui.pg.evaluate(live)
    n = ui.pg.evaluate("document.querySelector('#ub [role=progressbar]').getAttribute('aria-valuenow')")
    check("role=status kept, and one more upload changes nothing that is read out", a and a == b and n == "1", (a, b, n))
    ui.done_("live region")


def s_unload(br):
    ui = d5.Ui(br)
    check("nothing queued: closing is not questioned", ui.pg.evaluate(ASKS_JS) is False)
    shoot(ui, 1)
    check("a photo waiting: the browser is asked to question it", ui.pg.evaluate(ASKS_JS) is True)
    ui.pg.evaluate("setNet(false)")
    check("... also offline", ui.pg.evaluate(ASKS_JS) is True)
    ui.pg.evaluate("setNet(true)")
    d5.release(ui, ms=900)
    check("all uploaded: not questioned any more", ui.pg.evaluate(ASKS_JS) is False)
    ui.done_("unload")
    ui = d5.Ui(br)
    shoot(ui, 1)
    d5.release(ui, "Invalid", ms=900)
    check("a failed photo still on the phone: questioned", ui.pg.evaluate(ASKS_JS) is True)
    ui.pg.evaluate("document.getElementById('login-line').dispatchEvent(new MouseEvent('click'))")
    check("our own login link is not questioned", ui.pg.evaluate(ASKS_JS) is False)
    ui.run(6000)
    check("... and the question comes back after it", ui.pg.evaluate(ASKS_JS) is True)
    ui.done_("unload login")


def font_handler(how, hits, held):
    """One argument only: Playwright hands a second one the Request."""
    def handler(route):
        hits.append(route.request.url)
        if how == "blocked":
            route.abort()
        else:
            held.append(route)               # never answered while the checks run
    return handler


def keep(held):
    return lambda route: held.append(route)


def s_motion_font(br):
    ui = make(br, "uploading")
    moving = "Array.from(document.querySelectorAll('#ub, #ub *, #cp-warn, #cp-warn *, #cp-capture')).filter(e => { var s = getComputedStyle(e); return (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0) || s.transitionDuration.split(',').some(d => parseFloat(d) > 0); }).map(e => e.id || e.className)"
    normal = ui.pg.evaluate(moving)
    bad = ui.pg.evaluate("Array.from(document.getElementById('ub').getAnimations({subtree: true})).map(a => a.effect.getKeyframes().flatMap(k => Object.keys(k))).flat().filter(k => !['offset', 'easing', 'composite', 'computedOffset', 'opacity'].includes(k))")
    check("motion is only a fade", not bad, bad)
    ui.pg.emulate_media(reduced_motion="reduce")
    check("reduced motion: nothing moves", ui.pg.evaluate(moving) == [], (normal, ui.pg.evaluate(moving)))
    ui.done_("motion")
    for how in ("blocked", "hangs"):
        hits, held = [], []

        handler = font_handler(how, hits, held)

        ui = d5.Ui(br)
        ui.ctx.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"), handler)
        ui.cfg()
        ui.run(900)
        shoot(ui, 1)
        t = text(ui)
        fam = ui.pg.evaluate("getComputedStyle(document.querySelector('#ub')).fontFamily")
        check("font request %s: asked for, page and card work, system font behind it" % how,
              hits and ui.view() == "view-capture" and not missing(t, EXPECT["uploading"]) and "IBM Plex Sans Thai" in fam and "sans-serif" in fam, (len(hits), ui.view(), fam, t))
        for route in held:
            route.abort()
        check("font request %s: --ub is the card's height" % how, room_ok(ui.pg.evaluate(ROOM_JS)), ui.pg.evaluate(ROOM_JS))
        ui.ctx.unroute_all(behavior="ignoreErrors")
        ui.done_("font " + how)
    src = open(os.path.join(HERE, "..", "src", "Css.html"), encoding="utf-8").read()
    check("safe area at the top is respected (static)", "safe-area-inset-top" in src)


def s_fold(br):
    """320 x 640: Capture may start below the fold; it must be reachable, never under the card, and work."""
    for state in ("none", "uploading", "offline", "both_offline"):
        for net in (True, False):
            if state in ("offline", "both_offline") and net:
                continue
            if state == "none":
                ui = d5.Ui(br)
                ui.pg.set_viewport_size({"width": 320, "height": 640})
                ui.capture_view(T2)
            else:
                ui = make(br, state, 320)
            ui.pg.evaluate("on => setNet(on)", net)
            ui.run(600)
            tag = "fold 320x640 %s, %s" % (state, "online" if net else "offline")
            box = "() => { window.scrollTo(0, 0); var c = document.getElementById('cp-capture').getBoundingClientRect(), u = document.getElementById('ub'); return [c.top, c.bottom, u.getClientRects().length ? u.getBoundingClientRect().bottom : 0]; }"
            at0 = ui.pg.evaluate(box)
            end = ui.pg.evaluate("""() => { var b = document.getElementById('cp-capture'); b.scrollIntoView({ block: 'end' });
              var c = b.getBoundingClientRect(), u = document.getElementById('ub'), ub = u.getClientRects().length ? u.getBoundingClientRect().bottom : 0;
              var at = y => b.contains(document.elementFromPoint(c.left + c.width / 2, y));
              return [c.top, c.bottom, ub, at(c.top + 2) && at(c.bottom - 2)]; }""")
            print("NOTE  %s: Capture %d..%d of 640 unscrolled, card ends at %d" % (tag, at0[0], at0[1], at0[2]))
            check("%s: Capture fully visible after scrolling, below the card" % tag, end[0] >= end[2] - 0.5 and end[1] <= 640.5 and end[3], end)
            with ui.pg.expect_file_chooser(timeout=2000) as fc:
                ui.pg.locator("#cp-capture").click()
            check("%s: tapping it opens the camera input" % tag, fc.value is not None)
            ui.pg.screenshot(path=os.path.join(d3.OUT, "d7w_fold_%s_%s_320.png" % (state, "on" if net else "off")))
            ui.done_(tag)


ROOM_JS = r"""() => { var u = document.getElementById('ub'); return [parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ub')), u.offsetHeight,
  parseFloat(getComputedStyle(document.body).paddingTop), u.getBoundingClientRect().height]; }"""


def room_ok(r):
    return r[1] > 0 and abs(r[0] - r[1]) < 0.5 and r[2] == r[0] and abs(r[3] - r[0]) <= 1


def s_late_font(br):
    """The font request hangs, then arrives: --ub follows the card both times, in the tallest states."""
    for width in (390, 320):
        held = []
        ui = d5.Ui(br)
        ui.ctx.route(re.compile(r"https://fonts\.googleapis\.com/.*"), keep(held))
        ui.cfg()
        ui.pg.set_viewport_size({"width": width, "height": 640})
        shoot(ui, 2)
        d5.release(ui, "Invalid", ms=900)
        ui.pg.evaluate("setNet(false)")
        ui.run(600)
        before = ui.pg.evaluate(ROOM_JS)
        check("late font %d: while it hangs --ub is the card's height" % width, len(held) >= 1 and room_ok(before), (len(held), before))
        check("late font %d: ... and nothing is covered" % width, not ui.pg.evaluate(HIDDEN_JS), ui.pg.evaluate(HIDDEN_JS)[:4])
        for route in held:
            route.continue_()
        loaded = False
        for _ in range(60):
            ui.pg.wait_for_timeout(200)
            loaded = ui.pg.evaluate("Array.from(document.fonts).some(f => /IBM Plex/.test(f.family) && f.status === 'loaded')")
            if loaded:
                break
        ui.run(600)
        after = ui.pg.evaluate(ROOM_JS)
        print("NOTE  late font %d: card %s px before, %s px with the web font" % (width, before[1], after[1]))
        check("late font %d: the web font arrives (needs network)" % width, loaded)
        check("late font %d: --ub follows the new height, still covers nothing" % width, room_ok(after) and not ui.pg.evaluate(HIDDEN_JS), after)
        check("late font %d: still <= 211 px, no sideways scroll, no Thai word cut, contrast AA" % width,
              after[1] <= 211.2 and ui.fits() and not ui.pg.evaluate(CUT_JS, "#ub") and not ui.pg.evaluate(CONTRAST_JS, "#ub"),
              (after[1], ui.pg.evaluate(CUT_JS, "#ub")))
        ui.pg.screenshot(path=os.path.join(d3.OUT, "d7w_webfont_both_offline_%d.png" % width))
        ui.ctx.unroute_all(behavior="ignoreErrors")
        ui.done_("late font %d" % width)


def main():
    global PIC
    PIC = d3.picture("bar.jpg", (800, 600))
    with sync_playwright() as p:
        br = p.chromium.launch()
        for s in (s_states, s_views, s_online, s_live_region, s_unload, s_motion_font, s_fold, s_late_font):
            print("== " + s.__name__[2:])
            try:
                s(br)
            except Exception as e:
                check("%s: section crashed" % s.__name__[2:], False, str(e)[:300])
        br.close()
    ok = sum(1 for r in d3.results if r)
    print("\nDAY7 WARNING: %d pass, %d fail" % (ok, len(d3.results) - ok))
    sys.exit(1 if ok != len(d3.results) else 0)


if __name__ == "__main__":
    main()
