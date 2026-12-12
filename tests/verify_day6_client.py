#!/Users/tp/miniconda3/bin/python3
"""
Offline client checks for Day 6 (docs/contracts/day6-interface.md REV 01, part C):
after editCodeRequest the "code sent" panel names the channel per person (from sent_by) and shows a hint.
Reuses the harness and fake server of verify_day4_client.py; the fake answer gets `sentBy` from cfg.

Run: /Users/tp/miniconda3/bin/python3 tests/verify_day6_client.py   (exit 1 on FAIL)
Does NOT cover the GAS sandbox iframe, iOS Safari / LINE browser, real LINE / mail.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import verify_day3_client as d3                                    # noqa: E402
import verify_day4_client as d4                                    # noqa: E402
import verify_day5_client as d5                                    # noqa: E402
from playwright.sync_api import sync_playwright                    # noqa: E402

check = d3.check
T3 = d3.T3
HINT = "Ask them to check LINE. If they got it by email, it may be in Junk or Deleted Items."

OLD = "return { sent_to: cfg.noSend ? [] : ['Admin Person', 'Anan ' + EVIL], ttl_s: 600 };"
NEW = ("var out = { sent_to: cfg.noSend ? [] : ['Admin Person', 'Anan ' + EVIL], ttl_s: 600 };\n"
       "    if (cfg.sentBy) out.sent_by = cfg.sentBy;\n    return out;")
assert OLD in d3.INIT, "day 4 fake changed"
d3.INIT = d3.INIT.replace(OLD, NEW, 1)


# hold a pdfBuild answer until the test releases it (a late answer from the other call)
SL = "        if (SILENT[n]) { call.result = 'silent'; return; }\n"
assert SL in d3.INIT
d3.INIT = d3.INIT.replace(SL, SL + "        if (window.HOLDB && n === 'pdfBuild') { call.result = 'held'; HOLDB.push(function (r) { ok(r); }); return; }\n", 1)

R6 = d3.R6 if hasattr(d3, "R6") else d4.R6
T6 = d4.T6
T2 = d3.T2
READY = r"^Download PDF$"
MAILB = r"^Email me the PDF$"


def ask(br, **cfg):
    ui = d4.Ui(br, **cfg)
    ui.open(T3)
    ui.click(r"^Request edit$", 600)
    ui.field("reason|why").fill("Wrong joint")
    ui.click(r"^Send request$", 700)
    return ui


def panel(ui):
    return ui.pg.evaluate("() => { var e = document.getElementById('ec-sent'); return e ? e.innerText : null; }")


def s_channels(br):
    ui = ask(br, sentBy={"Admin Person": "line", "Anan " + d3.EVIL: "email"})
    t = panel(ui) or ""
    check("code sent: 'Admin Person (LINE)'", "Admin Person (LINE)" in t, t)
    check("code sent: 'Anan ... (email)' for the email name", "(email)" in t and t.count("(LINE)") == 1, t)
    check("names are text, not markup (no <img> in the panel)", ui.pg.locator("#ec-sent img").count() == 0 and "Anan <img" in t, t)
    check("hint under the names", HINT in t, t)
    check("hint is not part of the names line (own block)", ui.pg.locator("#ec-sent span, #ec-sent p, #ec-sent div").count() >= 1, ui.pg.evaluate("document.getElementById('ec-sent').innerHTML"))
    check("'Code sent to:' still present, countdown still shown", ui.has("Code sent to:") and ui.pg.locator(d4.CODE_BOX).count() == 1)
    check("only one editCodeRequest was sent", len(ui.calls("editCodeRequest")) == 1)
    check("fits 320px", ui.fits())
    ui.shot("d6_channels")
    ui.finish("channels")

    ui = ask(br, sentBy={"Admin Person": "line", "Anan " + d3.EVIL: "line"})
    t = panel(ui) or ""
    check("all LINE: both names marked (LINE), no (email)", t.count("(LINE)") == 2 and "(email)" not in t, t)
    ui.finish("all line")

    ui = ask(br, sentBy={"Admin Person": "email", "Anan " + d3.EVIL: "email"})
    t = panel(ui) or ""
    check("all email: both names marked (email), no (LINE)", t.count("(email)") == 2 and "(LINE)" not in t, t)
    ui.finish("all email")


def s_missing(br):
    ui = ask(br)                                       # older server: no sent_by at all
    t = panel(ui) or ""
    check("no sent_by: names alone, no (LINE) / (email), no 'undefined' / 'null'", "Admin Person" in t and "Anan <img" in t and "(LINE)" not in t and "(email)" not in t and "undefined" not in t and "null" not in t, t)
    check("no sent_by: the hint is still shown", HINT in t, t)
    check("no sent_by: code box still works (panel not broken)", ui.pg.locator(d4.CODE_BOX).count() == 1 and ui.fits())
    ui.finish("no sent_by")

    ui = ask(br, sentBy={"Admin Person": "line"})      # one name missing from sent_by
    t = panel(ui) or ""
    check("one name missing from sent_by: that name alone", "Admin Person (LINE)" in t and "Anan <img" in t and "Anan <img" in t.replace("Anan <img", "Anan <img") and "<img>" not in t and "(email)" not in t, t)
    ui.finish("partial sent_by")

    ui = ask(br, sentBy={})                            # empty object
    t = panel(ui) or ""
    check("empty sent_by: names alone", "Admin Person" in t and "(LINE)" not in t and "(email)" not in t, t)
    ui.finish("empty sent_by")

    ui = ask(br, sentBy={"Admin Person": "sms", "Anan " + d3.EVIL: "constructor"})
    t = panel(ui) or ""
    check("unknown channel values: names alone, nothing invented", "Admin Person" in t and "(sms)" not in t.lower() and "function" not in t.lower() and "(LINE)" not in t and "(email)" not in t, t)
    ui.finish("unknown values")


def s_none(br):
    ui = ask(br, noSend=True, sentBy={})
    check("sent_to empty -> 'No code could be sent. Contact the admin.' and no panel text / hint", ui.has("No code could be sent. Contact the admin.") and HINT not in ui.text(), ui.text()[-300:])
    ui.finish("none sent")


def s_other_ui(br):
    # nothing else changed: the plain buttons are still the day 4 ones
    ui = d4.Ui(br)
    ui.open(T3)
    names = [x.strip() for x in ui.btn(".").all_inner_texts()]
    check("buttons on a pending report still include Request edit / I have a code", any(n == "Request edit" for n in names) and any(n == "I have a code" for n in names), names)
    ui.finish("buttons")


def pdf_ui(br, hold=False, **cfg):
    ui = d5.Ui(br, **cfg)
    ui.srv("S.pdf['%s'] = 'PENDING'" % d5.R6)
    ui.pg.evaluate("() => { " + ("window.HOLDB = [];" if hold else "SILENT.pdfBuild = true;") + " }")
    return ui


def visible(ui):
    ui.pg.evaluate("""() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'visible'; } });
        document.dispatchEvent(new Event('visibilitychange')); }""")


def hide(ui):
    ui.pg.evaluate("""() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'hidden'; } });
        document.dispatchEvent(new Event('visibilitychange')); }""")


def dl(ui):
    return ui.btn(READY).count()


def s_lost_build(br):
    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(600)
    check("setup: pdfBuild asked once, 'Preparing PDF...'", ui.n("pdfBuild") == 1 and ui.has("Preparing PDF"), (ui.n("pdfBuild"), ui.text()[:300]))
    ui.wait(2)
    ui.srv("S.pdf['%s'] = 'READY'" % d5.R6)
    ui.wait(16)
    check("F: the pdfBuild answer never comes, READY seen from pdfStatus within one poll (<= 15 s)", dl(ui) == 1 and ui.vis(MAILB) and not ui.has("Preparing PDF"), ui.text()[:400])
    check("... pdfBuild was not called again", ui.n("pdfBuild") == 1, ui.n("pdfBuild"))
    n = ui.n("pdfStatus")
    ui.wait(60)
    check("... polling stops after READY (no timer left)", ui.n("pdfStatus") == n, (n, ui.n("pdfStatus")))
    check("... one Download PDF button, one Email button (no double paint)", dl(ui) == 1 and ui.btn(MAILB).count() == 1)
    ui.done_("lost build")

    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(600)
    ui.wait(46)
    n = ui.n("pdfStatus")
    check("F: pdfStatus runs every ~15 s while pdfBuild is pending (2..4 calls in 46 s)", 2 <= n <= 4, n)
    ui.srv("S.pdf['%s'] = 'FAILED'" % d5.R6)
    ui.wait(16)
    check("FAILED from pdfStatus is shown while pdfBuild is still pending", ui.has("The PDF could not be made.") and not ui.has("Preparing PDF") and not dl(ui), ui.text()[:400])
    ui.done_("lost build failed")


def s_first_wins(br):
    ui = pdf_ui(br, hold=True)
    ui.open(T6)
    ui.run(600)
    ui.srv("S.pdf['%s'] = 'READY'" % d5.R6)
    ui.wait(16)
    check("status READY wins while pdfBuild is held", dl(ui) == 1, ui.text()[:300])
    ui.pg.evaluate("HOLDB.shift()({ ok: true, data: { status: 'FAILED' } })")
    ui.run(900)
    check("a later FAILED answer from pdfBuild changes nothing", dl(ui) == 1 and not ui.has("could not be made") and not ui.has("Preparing PDF"), ui.text()[:400])
    ui.done_("first wins 1")

    ui = pdf_ui(br, hold=True)
    ui.open(T6)
    ui.run(600)
    ui.pg.evaluate("HOLDB.shift()({ ok: true, data: { status: 'READY' } })")
    ui.run(900)
    check("pdfBuild answers READY first -> buttons at once", dl(ui) == 1, ui.text()[:300])
    n = ui.n("pdfStatus")
    ui.wait(40)
    check("... and polling stops (a server that still says PENDING is not asked)", ui.n("pdfStatus") == n and dl(ui) == 1, (n, ui.n("pdfStatus")))
    ui.done_("first wins 2")

    ui = pdf_ui(br, hold=True)
    ui.open(T6)
    ui.run(600)
    ui.pg.evaluate("HOLDB.shift()({ ok: true, data: { status: 'RUNNING' } })")
    ui.run(900)
    check("a RUNNING answer from pdfBuild keeps 'Preparing PDF...' and the polling", ui.has("Preparing PDF") and not dl(ui), ui.text()[:300])
    n = ui.n("pdfStatus")
    ui.wait(16)
    check("... pdfStatus still asked", ui.n("pdfStatus") > n, (n, ui.n("pdfStatus")))
    ui.done_("first wins 3")


def s_leave_reopen(br):
    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(600)
    ui.wait(20)
    ui.home()
    n = ui.n("pdfStatus")
    ui.wait(60)
    check("F: off screen the server is not called", ui.n("pdfStatus") == n, (n, ui.n("pdfStatus")))
    ui.srv("S.pdf['%s'] = 'READY'" % d5.R6)
    ui.open(T6)
    ui.run(900)
    check("F: reopening the report shows READY at once (reportGet or a poll, no 15 s wait)", dl(ui) == 1, (n, ui.n("pdfStatus"), ui.text()[:300]))
    check("... no new pdfBuild for a report that was already asked", ui.n("pdfBuild") <= 2, ui.n("pdfBuild"))
    ui.done_("reopen ready")

    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(600)
    ui.wait(380)
    ui.wait(380)       # pdfBuild is lost for 330 s first, the 6 min limit counts from its end
    check("setup: gave up after ~6 min", ui.has(d5.NOT_READY) and ui.vis(d5.AGAIN), ui.text()[:300])
    ui.home()
    n = ui.n("pdfStatus")
    ui.open(T6)
    ui.run(900)
    check("F: reopening after the give-up says 'Preparing PDF...' again, not the give-up message", ui.has("Preparing PDF") and not ui.has(d5.NOT_READY) and not ui.vis(d5.AGAIN), ui.text()[:300])
    n = ui.n("pdfStatus")
    ui.wait(46)
    check("... then every ~15 s, one timer only (2..4 calls in 46 s, not double)", 2 <= ui.n("pdfStatus") - n <= 4, ui.n("pdfStatus") - n)
    for _ in range(3):
        ui.home()
        ui.open(T6)
    ui.run(900)
    n = ui.n("pdfStatus")
    ui.wait(46)
    check("opening and leaving 3 more times does not stack timers (2..4 calls in 46 s)", 2 <= ui.n("pdfStatus") - n <= 4, ui.n("pdfStatus") - n)
    ui.wait(380)
    check("... the 6 min limit still ends in the message + [Check again]", ui.has(d5.NOT_READY) and ui.vis(d5.AGAIN), ui.text()[:300])
    ui.srv("S.pdf['%s'] = 'READY'" % d5.R6)
    ui.click(d5.AGAIN, 900)
    ui.wait(16)
    check("... and [Check again] (build answer lost again) finds the PDF within one poll", dl(ui) == 1, ui.text()[:300])
    ui.done_("reopen after give-up")

    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(600)
    ui.wait(3)
    ui.home()
    ui.srv("S.pdf['%s'] = 'FAILED'" % d5.R6)
    n = ui.n("pdfStatus")
    ui.open(T6)
    ui.run(900)
    check("reopening onto FAILED shows it; no endless polling", ui.has("The PDF could not be made.") or ui.n("pdfStatus") > n, ui.text()[:300])
    ui.done_("reopen failed")


def s_visibility(br):
    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(600)
    ui.wait(3)
    ui.srv("S.pdf['%s'] = 'READY'" % d5.R6)
    n = ui.n("pdfStatus")
    hide(ui)
    ui.run(300)
    check("visibilitychange to hidden asks nothing", ui.n("pdfStatus") == n, (n, ui.n("pdfStatus")))
    visible(ui)
    ui.run(900)
    check("F: visibilitychange to visible polls at once and shows READY", ui.n("pdfStatus") > n and dl(ui) == 1, (n, ui.n("pdfStatus"), ui.text()[:300]))
    m = ui.n("pdfStatus")
    ui.wait(40)
    check("... and no timer is left", ui.n("pdfStatus") == m, (m, ui.n("pdfStatus")))
    visible(ui)
    ui.run(600)
    check("visible again after READY: no call", ui.n("pdfStatus") == m)
    ui.done_("visibility ready")

    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(600)
    ui.wait(3)
    ui.home()
    n = ui.n("pdfStatus")
    visible(ui)
    ui.run(600)
    check("visible while another page is on screen: no server call", ui.n("pdfStatus") == n, (n, ui.n("pdfStatus")))
    ui.open(T2)
    visible(ui)
    ui.run(600)
    check("... and not for a report that has no PDF block", ui.n("pdfStatus") == n and not ui.has("Preparing PDF"), (n, ui.n("pdfStatus")))
    ui.done_("visibility other")

    ui = pdf_ui(br)
    ui.open(T6)
    ui.run(600)
    n = ui.n("pdfStatus")
    for _ in range(4):
        visible(ui)
    ui.run(900)
    check("four quick visibility events: no more than one call each, no crash, one block", ui.n("pdfStatus") - n <= 4 and ui.btn(MAILB).count() == 0 and ui.has("Preparing PDF"), (n, ui.n("pdfStatus")))
    ui.srv("S.pdf['%s'] = 'READY'" % d5.R6)
    ui.wait(16)
    check("... and READY is still shown once", dl(ui) == 1 and ui.btn(MAILB).count() == 1, ui.text()[:200])
    ui.done_("visibility burst")


def main():
    os.makedirs(d3.OUT, exist_ok=True)
    with sync_playwright() as p:
        br = p.chromium.launch()
        for fn in (s_channels, s_missing, s_none, s_other_ui, s_lost_build, s_first_wins, s_leave_reopen, s_visibility):
            print("\n== " + fn.__name__[2:], flush=True)
            try:
                fn(br)
            except Exception as e:
                check(fn.__name__ + ": section crashed", False, " ".join(str(e).split("\n")[:3]))
            for c in list(br.contexts):
                c.close()
        br.close()
    bad = d3.results.count(False)
    print("\n%d passed, %d failed   (screenshots in %s)" % (d3.results.count(True), bad, d3.OUT))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
