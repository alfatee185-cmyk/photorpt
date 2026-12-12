#!/Users/tp/miniconda3/bin/python3
"""
Offline checks for Day 7 section K (docs/contracts/day7-interface.md REV 07 with K.2 correction): on the wide
screens (My reports, Reports, Users, Companies, Watchers) everything starts on one left edge; filter row,
notices, cards and list also end on one right edge; from 720 px single buttons are as wide as their text (at
least 120 px) and the report filters sit on one row; no test button can be seen on any signed-in screen. (Login / Register / Waiting / Not approved are
covered by verify_client.py.)

Run: /Users/tp/miniconda3/bin/python3 tests/verify_day7_edges.py   (exit 1 on FAIL)
Screenshots: <tmp>/photorpt_qa/d7e_<screen>_<width>.png
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import verify_day3_client as d3                                    # noqa: E402
import verify_day5_client as d5                                    # noqa: E402
from playwright.sync_api import sync_playwright                    # noqa: E402

check = d3.check
WIDTHS = (320, 390, 600, 719, 720, 768, 1280, 1440)
SCREENS = [("VENDOR", r"^My reports$", "view-reports", "myreports"), ("VIEWER", r"^Reports$", "view-reports", "reports"),
           ("ADMIN", r"^Users", "view-users", "users"), ("ADMIN", r"^Companies$", "view-companies", "companies"),
           ("ADMIN", r"^Watchers$", "view-watchers", "watchers")]

# every message a wide screen can show, so that its edges are measured too
SHOW_JS = r"""() => { var v = document.querySelector('.view:not([hidden])');
  v.querySelectorAll('.notice, .success, .err, [id$=-limit], [id$=-empty], [id$=-loading], [id$=-retry]').forEach(e => {
    if (e.closest('form.card')) return; e.hidden = false; if (e.tagName !== 'BUTTON' && !e.textContent.trim()) e.textContent = 'A message.'; }); }"""

# edges of everything on the view: blocks must span the content box; the report filters are judged apart
EDGES_JS = r"""() => { var v = document.querySelector('.view:not([hidden])'), vr = v.getBoundingClientRect(), s = getComputedStyle(v);
  var L = vr.left + parseFloat(s.paddingLeft), R = vr.right - parseFloat(s.paddingRight);
  var shown = e => e.getClientRects().length > 0, box = e => { var r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; };
  var off = [], leftOff = [], n = 0, wide = innerWidth >= 720;
  var walk = el => Array.prototype.forEach.call(el.children, c => {
    if (!shown(c) || c.id === 'rl-form' || c.id === 'wa-form') return;     /* both judged apart */
    if (c.tagName === 'DIV' && /-body$/.test(c.id)) return walk(c);
    var b = box(c), name = (c.id || c.className || c.tagName) + ' ' + Math.round(b[0]) + '..' + Math.round(b[1]); n++;
    if (Math.abs(b[0] - L) > 1) leftOff.push(name);
    if (c.tagName === 'BUTTON' && wide) return;                 /* judged below: as wide as its text */
    /* below 720 "nothing changes": buttons, notices and forms keep their 528 px cap */
    var end = !wide && c.matches('.btn, .notice, form') ? Math.min(R, L + 528) : R;
    var ok = Math.abs(b[1] - end) <= 1;
    if (!ok) off.push(name); });
  walk(v);
  var buttons = Array.from(v.querySelectorAll('button.btn, a.btn')).filter(e => shown(e) && !e.closest('.list') && e.id !== 'rl-search').map(e => {
    var copy = e.cloneNode(true); copy.style.cssText = 'position:absolute;visibility:hidden;width:max-content;min-width:0;max-width:none;flex:none';
    e.parentNode.appendChild(copy); var natural = copy.getBoundingClientRect().width; copy.remove();
    var r = e.getBoundingClientRect(), p = e.parentElement, ps = getComputedStyle(p);
    var first = !Array.from(p.children).some(o => o !== e && o.matches('.btn') && shown(o) && Math.abs(o.getBoundingClientRect().top - r.top) < 4 && o.getBoundingClientRect().left < r.left);
    return { id: e.id || e.textContent.trim(), w: r.width, natural: natural, first: first,
             indent: r.left - (p.getBoundingClientRect().left + parseFloat(ps.borderLeftWidth) + parseFloat(ps.paddingLeft)) - Math.max(0, parseFloat(getComputedStyle(e).marginLeft)) }; });
  var f = v.querySelector('#rl-form'), form = null;
  if (f) form = { f: box(f), status: box(f.querySelector('#rl-status')), text: box(f.querySelector('#rl-text')), go: box(f.querySelector('#rl-search')) };
  var cards = Array.from(v.querySelectorAll('.list > *')).filter(shown).map(box);
  return { L: L, R: R, width: vr.width, n: n, off: off, leftOff: leftOff, buttons: buttons, form: form, cards: cards,
           scroll: document.documentElement.scrollWidth - innerWidth }; }"""

NOTEST_JS = r"""() => Array.from(document.querySelectorAll('button, a, h1, h2, h3, p, div')).filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
  && (e.matches('.open-s1, .open-s7, .tests') || /\bspike\b|device tests/i.test(Array.from(e.childNodes).filter(c => c.nodeType === 3).map(c => c.textContent).join(' ')))).map(e => e.id || e.className || e.tagName)"""


def button_problems(buttons):
    out = []
    for b in buttons:
        want = max(120, b["natural"])
        if b["w"] > want + 2 or b["w"] < 119 or (b["first"] and abs(b["indent"]) > 1.5):
            out.append((b["id"], "w=%d want=%d indent=%d" % (b["w"], want, b["indent"])))
    return out


def near(a, b):
    return abs(a - b) <= 1


def s_edges(br):
    for role, button, view, name in SCREENS:
        ui = d5.Ui(br, role=role)
        ui.pg.set_viewport_size({"width": 1280, "height": 900})
        ui.home()
        ui.click(button, 900)
        check("%s: opened" % name, ui.view() == view, ui.view())
        ui.pg.evaluate(SHOW_JS)
        for w in WIDTHS:
            ui.pg.set_viewport_size({"width": w, "height": 900})
            ui.run(100)
            m = ui.pg.evaluate(EDGES_JS)
            tag = "%s %d" % (name, w)
            L, R = m["L"], m["R"]
            check("%s: everything starts on the left edge" % tag, m["n"] >= 3 and not m["leftOff"], (round(L), m["leftOff"]))
            check("%s: notices, messages and list end on the right edge" % tag, not m["off"], (round(R), m["off"]))
            if w >= 720:
                bad = button_problems(m["buttons"])
                check("%s: single buttons as wide as their text (>= 120 px), at the left, not stretched (%d)" % (tag, len(m["buttons"])), m["buttons"] and not bad, bad)
            check("%s: no sideways scroll" % tag, m["scroll"] <= 0, m["scroll"])
            out = [c for c in m["cards"] if c[0] < L - 1 or c[1] > R + 1]
            if m["cards"]:
                first = min(c[0] for c in m["cards"])
                check("%s: cards start on the left edge and stay inside" % tag, near(first, L) and not out, (first, L, out[:2]))
            f = m["form"]
            if view == "view-reports":
                st, tx, go = f["status"], f["text"], f["go"]
                end = lambda x: near(x, R if w >= 720 else min(R, L + 528))       # below 720 "nothing changes"
                check("%s: filters use both edges" % tag, near(f["f"][0], L) and end(f["f"][1]) and near(st[0], L) and end(go[1]), (L, R, f))
                if w >= 720:
                    check("%s: status, search and Search on one row, in order" % tag,
                          near(st[3], tx[3]) and near(tx[3], go[3]) and st[1] <= tx[0] and tx[1] <= go[0], f)
                else:
                    check("%s: filters stacked, full width" % tag,
                          st[3] <= tx[2] and tx[3] <= go[2] and all(near(c[0], L) and end(c[1]) for c in (st, tx, go)), f)
            if w in (390, 768, 1280, 1440):
                ui.pg.screenshot(path=os.path.join(d3.OUT, "d7e_%s_%d.png" % (name, w)), full_page=True)
        if view == "view-watchers":
            for w in (720, 1280):
                ui.pg.set_viewport_size({"width": w, "height": 900})
                if not ui.pg.locator("#wa-form").is_visible():
                    ui.pg.evaluate("document.querySelectorAll('#view-watchers .success, #view-watchers .err, #view-watchers [id$=-retry]').forEach(e => e.hidden = true)")
                    ui.pg.locator("#wa-add").click()
                    ui.run(600)
                m = ui.pg.evaluate(EDGES_JS)
                inform = ui.pg.evaluate("Array.from(document.querySelectorAll('#wa-form .btn')).filter(e => e.getClientRects().length).length")
                bad = button_problems(m["buttons"])
                box = ui.pg.evaluate("() => { var r = document.getElementById('wa-form').getBoundingClientRect(); return [r.left, r.width]; }")
                check("watcher form %d: at the left edge, 528 px at most (K.2)" % w, near(box[0], m["L"]) and near(box[1], 528), (m["L"], box))
                check("watcher form %d: Save / Cancel not stretched, at the left" % w, inform >= 2 and not bad, (inform, bad))
        if view == "view-reports":
            ui.pg.evaluate("CALLS.length = 0")
            ui.pg.locator("#rl-text").fill("KP12")
            ui.pg.locator("#rl-search").click()
            ui.run(900)
            sent = ui.pg.evaluate("CALLS.filter(c => c.fn === 'reportList').map(c => c.data)")
            check("%s: Search still sends the text" % name, len(sent) == 1 and sent[0].get("text") == "KP12", sent)
        ui.done_("edges " + name)


def s_buttons(br):
    for role in ("VENDOR", "CONTRACTOR", "OWNER", "VIEWER", "ADMIN"):
        ui = d5.Ui(br, role=role)
        for w in (390, 1280):
            ui.pg.set_viewport_size({"width": w, "height": 900})
            ui.home()
            left = ui.pg.evaluate(NOTEST_JS)
            check("Home %s %d: no test button, block or heading" % (role, w), ui.view() == "view-home" and left == [], (ui.view(), left))
            gap = ui.pg.evaluate("""() => { var v = document.getElementById('view-home'), s = getComputedStyle(v);
              var last = Math.max.apply(null, Array.from(v.querySelectorAll('button, a, p, h1, h2, h3, dd, .card')).filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect().bottom));
              return v.getBoundingClientRect().bottom - parseFloat(s.paddingBottom) - last; }""")
            check("Home %s %d: no empty block left at the end" % (role, w), gap <= 20, gap)
        ui.pg.screenshot(path=os.path.join(d3.OUT, "d7e_home_%s.png" % role))
        ui.done_("buttons " + role)


def main():
    with sync_playwright() as p:
        br = p.chromium.launch()
        for s in (s_edges, s_buttons):
            print("== " + s.__name__[2:])
            try:
                s(br)
            except Exception as e:
                check("%s: section crashed" % s.__name__[2:], False, str(e)[:300])
        br.close()
    ok = sum(1 for r in d3.results if r)
    print("\nDAY7 EDGES: %d pass, %d fail" % (ok, len(d3.results) - ok))
    sys.exit(1 if ok != len(d3.results) else 0)


if __name__ == "__main__":
    main()
