#!/Users/tp/miniconda3/bin/python3
"""
Offline checks for Day 7 section F (docs/contracts/day7-interface.md REV 03): a read-only call that gets
no answer from our code is sent once more. Most important: nothing that writes, sends or signs is sent twice.
Reuses the harness and fake server of verify_day3_client.py / verify_day5_client.py; calls rpc() in the page.

Run: /Users/tp/miniconda3/bin/python3 tests/verify_day7_retry.py   (exit 1 on FAIL)
Does NOT cover: real google.script.run failures.
"""
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import verify_day3_client as d3                                    # noqa: E402
import verify_day4_client as d4                                    # noqa: E402
import verify_day5_client as d5                                    # noqa: E402
from playwright.sync_api import sync_playwright                    # noqa: E402

check = d3.check

# QUEUE[fn] = one mode per send: 'net' | 'srv' (failure handler), 'throw' (run throws), 'hang', 'ok'
HOOK = "        CALLS.push(call);\n"
assert HOOK in d3.INIT
d3.INIT = d3.INIT.replace(HOOK, HOOK +
    "        var q = window.QUEUE && QUEUE[n]; if (q && q.length) { var m = q.shift(); call.result = m;\n"
    "          if (m === 'throw') throw new Error('boom ' + n);\n"
    "          if (m === 'hang') { HUNG.push({ ok: ok, fail: fail }); return; }\n"
    "          if (m === 'net') { setTimeout(function () { fail(new Error('NetworkError: Connection failure ' + n)); }, 30); return; }\n"
    "          if (m === 'srv') { setTimeout(function () { fail(new Error('ScriptError: oops ' + n)); }, 30); return; } }\n", 1)

SPEC = ["me", "reportGet", "reportList", "photoThumbs", "photoGet", "signatureImages", "reportByQr", "pdfStatus", "rfiSearch"]
# other pure reads in src/*.gs; qa checked their call trees write nothing but the session touch
OTHER = ["signerCandidates", "pdfGet", "masterList", "companyList", "companyAdminList", "userList", "watcherList"]


def server_fns():
    names = set()
    for f in glob.glob(os.path.join(ROOT, "src", "*.gs")):
        t = open(f, encoding="utf-8").read()
        for m in re.finditer(r"^function ([a-z][A-Za-z0-9]*)\((?:token\b)[^)]*\)\s*\{", t, re.M):
            names.add(m.group(1))
    return names


def client_fns():
    names = set()
    for f in glob.glob(os.path.join(ROOT, "src", "*.html")):
        t = open(f, encoding="utf-8").read()
        names |= set(re.findall(r"(?:\brpc|\bcall|\bphotoCall)\('([A-Za-z]+)'", t))
        names |= set(re.findall(r"\brpc\([^,]*\?\s*'([A-Za-z]+)'\s*:", t)) | set(re.findall(r"\brpc\([^,]*\?\s*'[A-Za-z]+'\s*:\s*'([A-Za-z]+)'", t))
    return names


class Ui(d5.Ui):
    def start(self):
        self.pg.evaluate("""() => { window.QUEUE = {}; window.HUNG = []; window.GOT = []; window.BAN = []; window.LOG = [];
          var show = Banner.show; Banner.show = function (t) { BAN.push(t); return show.apply(this, arguments); };
          var log = console.log; console.log = function () { LOG.push([].join.call(arguments, ' ')); return log.apply(console, arguments); }; }""")

    def go(self, fn, modes, opts=None, ms=4000, data=None):
        """One rpc() with these send modes. Returns (sends, callbacks, banners)."""
        self.pg.evaluate("""a => { CALLS.length = 0; GOT.length = 0; BAN.length = 0; LOG.length = 0; HUNG.length = 0;
          localStorage.setItem('photorpt.token', 'abc.def'); Token.set('abc.def'); QUEUE = {}; QUEUE[a.fn] = a.modes.slice();
          rpc(a.fn, a.data, function (r) { GOT.push(r); }, a.opts); }""",
                         {"fn": fn, "modes": modes, "opts": opts, "data": data or {"report_id": d3.T1, "q": "1", "photo_id": "p", "photo_ids": [], "b64": "", "thumb_b64": "", "meta": {"caption": ""}}})
        self.run(ms)
        return self.state(fn)

    def state(self, fn):
        return self.pg.evaluate("fn => [CALLS.filter(c => c.fn === fn).length, GOT.slice(), BAN.slice()]", fn)


def fresh(br):
    ui = Ui(br)
    ui.start()
    return ui


def s_lists(br):
    ui = fresh(br)
    got = ui.pg.evaluate("Object.keys(RPC_READ_ONLY)")
    check("read-only list: the contract's nine are in it", set(SPEC) <= set(got), sorted(set(SPEC) - set(got)))
    check("read-only list: nothing beyond the reads qa checked", set(got) <= set(SPEC + OTHER), sorted(set(got) - set(SPEC + OTHER)))
    check("read-only list: every name is a server function", set(got) <= server_fns(), sorted(set(got) - server_fns()))
    src = open(os.path.join(ROOT, "src", "ClientRpc.html"), encoding="utf-8").read()
    check("one constant holds the list", src.count("var RPC_READ_ONLY") == 1)
    ui.done_("lists")


def s_reads(br):
    ui = fresh(br)
    bad1, bad2 = [], []
    for fn in ui.pg.evaluate("Object.keys(RPC_READ_ONLY)"):
        for first in ("srv", "net", "throw"):
            n, cbs, ban = ui.go(fn, [first, "ok"])
            if not (n == 2 and len(cbs) == 1 and cbs[0].get("err") not in ("ServerError", "Offline", "Timeout")
                    and len(ban) == (0 if cbs[0]["ok"] else 1)):
                bad1.append((fn, first, n, cbs[:2], ban))
        for mode, err in (("srv", "ServerError"), ("net", "Offline"), ("throw", "ServerError")):
            n, cbs, ban = ui.go(fn, [mode, mode, "ok"])
            if not (n == 2 and len(cbs) == 1 and cbs[0] == {"ok": False, "err": err} and len(ban) == 1):
                bad2.append((fn, mode, n, cbs, ban))
    check("every read: fails once, then works: 2 sends, cb once, no banner", not bad1, bad1[:3])
    check("every read: fails twice: 2 sends (never 3), cb once with the error, one banner", not bad2, bad2[:3])
    ui.done_("reads")


def s_writes(br):
    ui = fresh(br)
    reads = set(ui.pg.evaluate("Object.keys(RPC_READ_ONLY)"))
    names = sorted((server_fns() | client_fns() | {"authStart", "toString", "constructor", "hasOwnProperty", "__proto__", "noSuchCall"}) - reads)
    must = {"signSubmit", "reportSubmit", "photoUpload", "pdfBuild", "pdfEmail", "notifyFlush", "editCodeRequest", "editCodeUse", "userRegister", "userApprove", "reportCreate", "logout"}
    check("the sweep covers the writing calls (%d names)" % len(names), must <= set(names), sorted(must - set(names)))
    bad = []
    for fn in names:
        if fn in ("toString", "constructor", "hasOwnProperty", "__proto__"):
            continue                                   # the fake proxy cannot be asked for these
        for mode in ("srv", "net", "throw"):
            n, cbs, ban = ui.go(fn, [mode, "ok"])
            if not (n == 1 and len(cbs) == 1 and cbs[0]["ok"] is False and len(ban) == 1):
                bad.append((fn, mode, n, cbs, ban))
    check("every other call (write, send, sign, unknown): sent ONCE, cb once, one banner", not bad, bad[:4])
    check("inherited object names are not 'read-only'", ui.pg.evaluate("['toString','constructor','__proto__','hasOwnProperty'].every(k => !Object.prototype.hasOwnProperty.call(RPC_READ_ONLY, k))"))
    ui.done_("writes")


def s_answers(br):
    ui = fresh(br)
    reads = ui.pg.evaluate("Object.keys(RPC_READ_ONLY)")
    bad = []
    for fn in reads:
        for err in ("Offline", "Busy", "NotFound", "Conflict", "Invalid", "Forbidden", "Timeout"):
            ui.pg.evaluate("a => { ONCE[a[0]] = a[1]; }", [fn, err])
            n, cbs, ban = ui.go(fn, [])
            quiet = err in ("Conflict", "Invalid")
            if not (n == 1 and len(cbs) == 1 and cbs[0]["err"] == err and len(ban) == (0 if quiet else 1)):
                bad.append((fn, err, n, cbs, len(ban)))
    check("any other server answer {ok:false} is never sent again", not bad, bad[:4])
    bad1, bad2 = [], []
    for fn in reads:
        ui.pg.evaluate("a => { ONCE[a] = 'ServerError'; }", fn)
        n, cbs, ban = ui.go(fn, [])
        if not (n == 2 and len(cbs) == 1 and cbs[0].get("err") != "ServerError" and len(ban) == (0 if cbs[0]["ok"] else 1)):
            bad1.append((fn, n, cbs, ban))
        ui.pg.evaluate("a => { MODE[a] = 'ServerError'; }", fn)
        n, cbs, ban = ui.go(fn, [])
        ui.pg.evaluate("a => { delete MODE[a]; }", fn)
        if not (n == 2 and len(cbs) == 1 and cbs[0] == {"ok": False, "err": "ServerError"} and len(ban) == 1):
            bad2.append((fn, n, cbs, ban))
    check("read answered ServerError once: sent again, cb once, no ServerError banner", not bad1, bad1[:3])
    check("read answered ServerError always: 2 sends (never 3), cb once, one banner", not bad2, bad2[:3])
    bad = []
    for fn in ("signSubmit", "reportSubmit", "photoUpload", "pdfBuild", "pdfEmail", "notifyFlush", "reportCreate",
               "userRegister", "userApprove", "editCodeUse", "rfiConfirm", "reportSignersSet", "logout"):
        ui.pg.evaluate("a => { MODE[a] = 'ServerError'; }", fn)
        n, cbs, ban = ui.go(fn, [])
        ui.pg.evaluate("a => { delete MODE[a]; }", fn)
        if not (n == 1 and len(cbs) == 1 and cbs[0]["err"] == "ServerError" and len(ban) == 1):
            bad.append((fn, n, cbs, ban))
    check("writing call answered ServerError: sent ONCE", not bad, bad[:4])
    ui.done_("answers")


def s_offline(br):
    ui = fresh(br)
    ui.pg.evaluate("localStorage.setItem('qaNet', 'off')")
    bad = []
    for fn in ("reportGet", "me", "pdfStatus"):
        n, cbs, ban = ui.go(fn, [], ms=300)
        if not (n == 1 and len(cbs) == 1 and cbs[0] == {"ok": False, "err": "Offline"} and len(ban) == 1):
            bad.append((fn, n, cbs, ban))
        ui.run(3000)
        if ui.state(fn)[0] != 1:
            bad.append((fn, "second send later", ui.state(fn)[0]))
    check("onLine false: Offline at once, no second try", not bad, bad[:4])
    ui.pg.evaluate("localStorage.removeItem('qaNet')")
    ui.done_("offline")


def s_timing(br):
    ui = fresh(br)
    n, cbs, ban = ui.go("reportGet", ["srv", "ok"], ms=1400)
    check("at 1.4 s: still one send, nothing shown, no callback", n == 1 and not cbs and not ban, (n, cbs, ban))
    ui.run(400)
    n, cbs, ban = ui.state("reportGet")
    check("by 1.8 s: sent again and answered", n == 2 and len(cbs) == 1 and cbs[0].get("err") not in ("ServerError", "Offline", "Timeout") and len(ban) == (0 if cbs[0]["ok"] else 1), (n, cbs, ban))
    log = ui.pg.evaluate("LOG.join('\\n')")
    check("console names the function and the raw message of the failed try", "reportGet" in log and "oops reportGet" in log, log[:200])
    ui.go("reportGet", ["srv", "net"])
    log = ui.pg.evaluate("LOG.join('\\n')")
    check("... of both tries", "oops reportGet" in log and "Connection failure reportGet" in log, log[:300])
    n, cbs, ban = ui.go("reportGet", ["srv", "ok"], opts={"timeoutMs": 1000}, ms=5000)
    check("time limit inside the wait: Timeout once, not sent again", n == 1 and len(cbs) == 1 and cbs[0]["err"] == "Timeout" and len(ban) == 1, (n, cbs, ban))
    n, cbs, ban = ui.go("reportGet", ["srv", "hang"], opts={"timeoutMs": 5000}, ms=4800)
    check("time limit covers both tries: still waiting at 4.8 s", n == 2 and not cbs, (n, cbs))
    ui.run(600)
    n, cbs, ban = ui.state("reportGet")
    check("... Timeout once by 5.4 s", n == 2 and len(cbs) == 1 and cbs[0]["err"] == "Timeout" and len(ban) == 1, (n, cbs, ban))
    ui.pg.evaluate("HUNG.forEach(h => { h.fail(new Error('late')); h.ok({ ok: true, data: 1 }); })")
    ui.run(3000)
    n, cbs, ban = ui.state("reportGet")
    check("a late failure / answer after Timeout: nothing more", n == 2 and len(cbs) == 1 and len(ban) == 1, (n, len(cbs), ban))
    n, cbs, ban = ui.go("reportGet", ["hang"], ms=30000)
    check("a hang (no failure) is not sent again: Timeout at 25 s", n == 1 and len(cbs) == 1 and cbs[0]["err"] == "Timeout", (n, cbs))
    ui.done_("timing")


def s_token(br):
    for how, js in (("logged out", "Token.clear()"), ("logged in again", "Token.set('other.token')")):
        ui = fresh(br)
        ui.go("reportGet", ["srv", "ok"], ms=500)
        ui.pg.evaluate(js)
        ui.run(4000)
        n, cbs, ban = ui.state("reportGet")
        check("token changed during the wait (%s): no second send, cb once" % how, n == 1 and len(cbs) == 1 and cbs[0]["ok"] is False, (n, cbs, ban))
        ui.done_("token")


def s_silent(br):
    ui = fresh(br)
    n, cbs, ban = ui.go("pdfStatus", ["net", "net"], opts={"silent": True})
    check("silent read: still tried twice, cb once, no banner", n == 2 and len(cbs) == 1 and not ban, (n, cbs, ban))
    same = ui.pg.evaluate("CALLS.filter(c => c.fn === 'pdfStatus').map(c => JSON.stringify([c.token, c.data]))")
    check("the second try carries the same token and data", len(same) == 2 and same[0] == same[1], same)
    ui.done_("silent")


def s_screen(br):
    ui = d5.Ui(br)
    ui.pg.evaluate("NETFAIL.reportGet = 'ScriptError: server hiccup'")
    ui.pg.evaluate("CALLS.length = 0")
    ui.open(d3.T1)
    ui.run(2500)
    n = ui.pg.evaluate("CALLS.filter(c => c.fn === 'reportGet').length")
    check("tp's case: one failed reportGet, the report opens by itself, no message", n == 2 and ui.view() == "view-report" and not ui.has("Something went wrong"), (n, ui.view(), ui.text()[:200]))
    check("no page errors", not ui.errs, ui.errs[:3])
    ui.done_("screen")


def main():
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        for s in (s_lists, s_reads, s_writes, s_answers, s_offline, s_timing, s_token, s_silent, s_screen):
            print("== " + s.__name__[2:])
            try:
                s(br)
            except Exception as e:
                check("%s: section crashed" % s.__name__[2:], False, str(e)[:300])
        br.close()
    ok = sum(1 for r in d3.results if r)
    print("\nDAY7 RETRY: %d pass, %d fail" % (ok, len(d3.results) - ok))
    sys.exit(1 if ok != len(d3.results) else 0)


if __name__ == "__main__":
    main()
