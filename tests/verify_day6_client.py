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
from playwright.sync_api import sync_playwright                    # noqa: E402

check = d3.check
T3 = d3.T3
HINT = "Ask them to check LINE. If they got it by email, it may be in Junk or Deleted Items."

OLD = "return { sent_to: cfg.noSend ? [] : ['Admin Person', 'Anan ' + EVIL], ttl_s: 600 };"
NEW = ("var out = { sent_to: cfg.noSend ? [] : ['Admin Person', 'Anan ' + EVIL], ttl_s: 600 };\n"
       "    if (cfg.sentBy) out.sent_by = cfg.sentBy;\n    return out;")
assert OLD in d3.INIT, "day 4 fake changed"
d3.INIT = d3.INIT.replace(OLD, NEW, 1)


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


def main():
    os.makedirs(d3.OUT, exist_ok=True)
    with sync_playwright() as p:
        br = p.chromium.launch()
        for fn in (s_channels, s_missing, s_none, s_other_ui):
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
