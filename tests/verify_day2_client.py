#!/Users/tp/miniconda3/bin/python3
"""
Offline client checks for Day 2 (docs/contracts/day2-interface.md REV 02): src/*.html with
include_() inlined and google.script.run faked by a small stateful server, headless Chromium.
Run: /Users/tp/miniconda3/bin/python3 tests/verify_day2_client.py   (exit 1 on FAIL)
Elements are found by visible text and field labels, since the contract fixes no element ids.
Does NOT cover the real GAS sandbox iframe, real iOS Safari or the real server.
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src")
OUT = os.environ.get("PHOTORPT_QA_OUT", "/private/tmp/claude-501/s/874073281048/scratchpad/qa")
APP = "https://app.test/exec"
EVIL = '<img src=x onerror="window.XSS=1">'

MOCK = r"""<script>
window.CALLS = []; window.MODE = {}; window.DETAIL = {}; window.SILENT = {}; window.DELAY = {}; window.DIALOGS = 0; window.XSS = 0;
(function () {
  var EVIL = '<img src=x onerror="window.XSS=1">';
  var role = localStorage.getItem('mockRole') || 'VENDOR';
  function U(id, name, role_, status, co, coName, extra) {
    var o = {user_id:id, display_name:name, full_name:name, position:'QC', party: role_ === 'VIEWER' || role_ === 'ADMIN' ? '' : role_, role:role_,
      company_id:co, company_name:coName, email:id + '@x.co', phone:'0812345678', status:status, line_friend:true,
      registered_at:'2026-12-07T09:00:00+07:00', approved_at: status === 'ACTIVE' ? '2026-12-07T09:30:00+07:00' : ''};
    for (var k in extra) o[k] = extra[k];
    return o;
  }
  var S = window.S = {
    me: U('me', 'Somchai Jaidee', role, 'ACTIVE', role === 'VENDOR' ? 'C_VA' : 'C_CT', role === 'VENDOR' ? 'Vendor Alpha' : 'Contractor Co'),
    companies: [
      {company_id:'C_CT', company_name:'Contractor Co', short_code:'CTCO', party:'CONTRACTOR', status:'ACTIVE'},
      {company_id:'C_OW', company_name:'Owner Co', short_code:'OWCO', party:'OWNER', status:'ACTIVE'},
      {company_id:'C_IN', company_name:'Sleeping Vendor', short_code:'SLEEP', party:'VENDOR', status:'INACTIVE'},
      {company_id:'C_VA', company_name:'Vendor Alpha', short_code:'VALPHA', party:'VENDOR', status:'ACTIVE'},
      {company_id:'C_X', company_name:'Zed ' + EVIL, short_code:'ZED', party:'VENDOR', status:'ACTIVE'}],
    users: [
      U('p1', 'Anan Pending', 'VENDOR', 'PENDING', 'C_VA', 'Vendor Alpha'),
      U('p2', 'Boon ' + EVIL, 'CONTRACTOR', 'PENDING', 'C_CT', 'Contractor Co', {position: EVIL}),
      U('adm', 'Admin Person', 'ADMIN', 'ACTIVE', 'C_CT', 'Contractor Co'),
      U('d1', 'Dara Disabled', 'OWNER', 'DISABLED', 'C_OW', 'Owner Co'),
      U('r1', 'Rin Rejected', 'VENDOR', 'REJECTED', 'C_VA', 'Vendor Alpha')],
    locs: [{loc_code:'BV5.8', loc_type:'BV', kp_m:'', name:'Block valve 5.8'}, {loc_code:'KP12+345', loc_type:'KP', kp_m:12345, name:''}, {loc_code:'S07', loc_type:'S', kp_m:'', name:EVIL}],
    pkgs: [{system_package:'Piping', discipline:'Mechanical'}, {system_package:'Cable', discipline:'Electrical'}, {system_package:'Foundation', discipline:'Civil'}],
    reports: [], seq: 7
  };
  function R(id, no, title, st, status, extra) {
    var o = {report_id:id, report_no:no, display_no:no + '-dr', rev:0, status:status, company_id:'C_VA', vendor_name:'Vendor Alpha', station_kp:st, loc_type:'KP',
      system_package:'Piping', discipline:'Mechanical', title:title, remarks:'first remark', inspection_at:'2026-12-05T14:30:00+07:00', photo_count:0,
      created_by:'me', created_by_name:'Somchai Jaidee', created_at:'2026-12-05T15:00:00+07:00', submitted_at:'', updated_at:'2026-12-05T15:00:00.000+07:00'};
    for (var k in extra) o[k] = extra[k];
    return o;
  }
  S.reports = [
    R('11111111-1111-4111-8111-111111111111', 'PR-KP12+345-MEC-0001', 'Weld joint five', 'KP12+345', 'DRAFT'),
    R('22222222-2222-4222-8222-222222222222', 'PR-BV5.8-ELE-0003', 'Cable ' + EVIL, 'BV5.8', 'PENDING_SINOPEC', {discipline:'Electrical', system_package:'Cable', submitted_at:'2026-12-06T10:00:00+07:00', display_no:'PR-BV5.8-ELE-0003', remarks:EVIL}),
    R('33333333-3333-4333-8333-333333333333', 'PR-AVERYLONGLOCATION12-CIV-0001', 'Averylongtitlewithoutanyspaceatall'.repeat(5).slice(0, 200), 'AVERYLONGLOCATION12X', 'DRAFT', {discipline:'Civil', system_package:'Foundation'})];
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function find(list, key, v) { for (var i = 0; i < list.length; i++) if (list[i][key] === v) return list[i]; return null; }
  function coName(id) { var c = find(S.companies, 'company_id', id); return c ? c.company_name : ''; }
  var H = {
    me: function () { return S.me; },
    authStart: function () { return {url:'https://auth.test/', ttl_s:600}; },
    logout: function () { return null; },
    companyList: function (d) { return S.companies.filter(function (c) { return c.status === 'ACTIVE'; }); },
    userList: function () { return S.users; },
    userApprove: function (d) { var u = find(S.users, 'user_id', d.user_id); u.status = 'ACTIVE'; if (d.role) u.role = d.role; if (d.company_id) { u.company_id = d.company_id; u.company_name = coName(d.company_id); } return u; },
    userReject: function (d) { var u = find(S.users, 'user_id', d.user_id); u.status = 'REJECTED'; return u; },
    userUpdate: function (d) { var u = find(S.users, 'user_id', d.user_id), k; for (k in d) if (d[k] !== undefined && d[k] !== '') u[k] = d[k]; u.company_name = coName(u.company_id); return u; },
    companyAdminList: function () { return S.companies; },
    companySave: function (d) { var c = d.company_id && find(S.companies, 'company_id', d.company_id); if (!c) { c = {company_id:'C_NEW'}; S.companies.push(c); } var k; for (k in d) if (k !== 'company_id') c[k] = d[k]; return c; },
    masterList: function () { return {locs:S.locs, pkgs:S.pkgs}; },
    reportList: function (d) {
      var t = String(d.text || '').toLowerCase();
      return S.reports.filter(function (r) { return (!d.status || r.status === d.status) && (!t || (r.report_no + ' ' + r.title + ' ' + r.station_kp).toLowerCase().indexOf(t) !== -1); });
    },
    reportGet: function (d) {            /* Day 4 REV 03 b: Edit follows can.submit */
      var r = find(S.reports, 'report_id', d.report_id);
      if (r) r = JSON.parse(JSON.stringify(r));
      if (r) r.can = { submit: role === 'VENDOR' && r.status === 'DRAFT' };
      return r;
    },
    reportCreate: function (d) {
      var r = find(S.reports, 'report_id', d.report_id);
      if (r) return r;
      var no = 'PR-' + String(d.station_kp).toUpperCase() + '-MEC-000' + (S.seq++);
      r = R(d.report_id, no, d.title, String(d.station_kp).toUpperCase(), 'DRAFT', {discipline:d.discipline, system_package:d.system_package, remarks:d.remarks});
      S.reports.unshift(r); return r;
    },
    reportUpdate: function (d) {
      var r = find(S.reports, 'report_id', d.report_id), k;
      if (d.station_kp !== r.station_kp || d.discipline !== r.discipline) { r.report_no = 'PR-' + d.station_kp + '-NEW-0001'; r.display_no = r.report_no + '-dr'; }
      for (k in d) if (k !== 'report_id') r[k] = d[k];
      r.updated_at = '2026-12-07T10:00:0' + (S.seq++ % 10) + '.000+07:00'; return r;
    }
  };
  function mk(ok, fail) { return new Proxy({}, { get: function (_, n) {
    if (n === 'withSuccessHandler') return function (f) { return mk(f, fail); };
    if (n === 'withFailureHandler') return function (f) { return mk(ok, f); };
    return function () { var a = copy([].slice.call(arguments)); CALLS.push([n, a]); if (SILENT[n]) return;
      var data = n === 'authStart' ? a[0] : a[1];
      var d = DELAY[n] || 20;
      if (n === 'reportList' && data && DELAY['text:' + data.text]) d = DELAY['text:' + data.text];
      var res;
      if (MODE[n]) res = { ok: false, err: MODE[n], detail: DETAIL[n] };
      else if (!H[n]) res = { ok: true, data: null };
      else res = { ok: true, data: copy(H[n](data || {})) };
      setTimeout(function () { ok(res); }, d); }; } }); }
  window.google = { script: { get run() { return mk(); }, history: { replace: function () {} } } };
  ['alert', 'confirm', 'prompt'].forEach(function (f) { window[f] = function () { window.DIALOGS++; return true; }; });
}());
</script>"""

# find the control closest (fewest ancestors) to a text, so no element ids are assumed
NEAR = """([anchor, pattern, tags, mark]) => {
  var re = new RegExp(pattern, 'i'), best = null, bd = 1e9;
  var shown = function (e) { return !!e.getClientRects().length; };
  Array.prototype.forEach.call(document.querySelectorAll(tags), function (el) {
    if (!shown(el)) return;
    var label = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
    if (!re.test(label)) return;
    var n = el, d = 0;
    while (n && n !== document.body) {
      if (n.innerText && n.innerText.indexOf(anchor) !== -1) {
        if (d < bd && !n.classList.contains('view') && n.tagName !== 'MAIN') { bd = d; best = el; }
        return;
      }
      n = n.parentElement; d++;
    }
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-qa]'), function (e) { e.removeAttribute('data-qa'); });
  if (best) best.setAttribute('data-qa', mark);
  return !!best;
}"""

results = []


def check(name, ok, info=""):
    results.append(bool(ok))
    print("%s  %s%s" % ("PASS" if ok else "FAIL", name, ("  — " + str(info)[:220]) if info and not ok else ""))


def section(name, fn):
    print("\n== " + name)
    try:
        fn()
    except Exception as e:  # a missing element must not hide the other sections
        check(name + ": section crashed", False, str(e).split("\n")[0:3])


def read(name):
    with open(os.path.join(SRC, name + ".html"), encoding="utf-8") as f:
        return f.read()


def build(boot):
    h = re.sub(r"<\?!= include_\('(\w+)'\) \?>", lambda m: read(m.group(1)), read("App"))
    h = h.replace("<?!= bootJson ?>", json.dumps(boot).replace("<", "\\u003c"))
    head = '<head><meta name="viewport" content="width=device-width, initial-scale=1">' + MOCK
    return h.replace("<head>", head, 1)


def main():
    os.makedirs(OUT, exist_ok=True)
    htmls = [f for f in sorted(os.listdir(SRC)) if f.endswith(".html")]
    check("ClientAdmin.html + ClientReports.html exist and are included by App.html",
          all(n + ".html" in htmls and "include_('%s')" % n in read("App") for n in ("ClientAdmin", "ClientReports")), htmls)
    for f in htmls:
        txt = read(f[:-5])
        check("no literal // in %s" % f, "//" not in txt, [l.strip()[:80] for l in txt.splitlines() if "//" in l][:2])
        bad = re.findall(r"\b(?:window\.)?(?:alert|confirm|prompt)\s*\(", txt)
        check("no browser dialog in %s" % f, not bad, bad)
        risky = [l.strip()[:90] for l in txt.splitlines()
                 if re.search(r"insertAdjacentHTML|outerHTML|document\.write", l)
                 or (re.search(r"innerHTML\s*\+?=", l) and not re.search(r"innerHTML\s*=\s*(''|\"\")\s*;", l))]
        check("no HTML string injection in %s" % f, not risky, risky[:3])
    import subprocess
    r = subprocess.run(["node", os.path.join(SRC, "..", "tools", "es5check.js")], capture_output=True, text=True)
    check("tools/es5check.js passes", r.returncode == 0, (r.stdout + r.stderr)[-200:])

    with sync_playwright() as p:
        br = p.chromium.launch()
        pages = []

        def page(role="VENDOR", width=320):
            ctx = br.new_context(viewport={"width": width, "height": 700}, timezone_id="Asia/Bangkok", has_touch=True)
            ctx.add_init_script("try { localStorage.setItem('mockRole', '%s'); } catch (e) {}" % role)
            pg = ctx.new_page()
            pg.set_default_timeout(1500)
            pg.errs = []
            pg.on("pageerror", lambda e: pg.errs.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and pg.errs.append(m.text))
            pg.on("dialog", lambda d: (pg.errs.append("dialog " + d.type), d.dismiss()))
            boot = {"exec_url": APP, "token": "abc.def", "user": None, "pending": {}, "login_error": ""}
            pg.route("https://app.test/**", lambda r: r.fulfill(content_type="text/html; charset=utf-8", body=build(boot)))
            pg.clock.install(time="2026-12-07T10:00:00+07:00")
            pg.goto("https://app.test/")
            pg.clock.run_for(500)
            return pg

        run = lambda pg, ms=200: pg.clock.run_for(ms)
        calls = lambda pg, n: pg.evaluate("n => CALLS.filter(c => c[0] === n).map(c => c[1][1])", n)
        text = lambda pg: pg.inner_text("body")
        fits = lambda pg: pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        views = lambda pg: pg.evaluate("Array.prototype.filter.call(document.querySelectorAll('.view'), function (v) { return !v.hidden; }).map(function (v) { return v.id; })")

        def btns(pg, pattern):
            return pg.locator("button:visible, a:visible").filter(has_text=re.compile(pattern, re.I))

        def click(pg, pattern, ms=200):
            btns(pg, pattern).first.click()
            run(pg, ms)

        def near(pg, anchor, pattern, tags="button, a"):
            ok = pg.evaluate(NEAR, [anchor, pattern, tags, "hit"])
            return pg.locator("[data-qa=hit]") if ok else None

        def field(pg, pattern):
            loc = pg.get_by_label(re.compile(pattern, re.I))
            for i in range(loc.count()):
                if loc.nth(i).is_visible():
                    return loc.nth(i)
            raise AssertionError("no visible field labelled /%s/" % pattern)

        def err_fields(pg):
            return pg.evaluate("""() => Array.prototype.filter.call(document.querySelectorAll('.err'), e => e.getClientRects().length && e.innerText.trim())
                .map(e => e.id || (e.parentElement && e.parentElement.id) || e.innerText)""")

        def options(loc):
            return loc.evaluate("s => Array.prototype.map.call(s.options, o => o.text.trim() + '|' + o.value)")

        def safe(pg, label):
            check(label + ": server HTML stays text (no <img>, no script run)",
                  pg.evaluate("window.XSS === 0 && !document.querySelector('main img')"))

        def done(pg, label):
            safe(pg, label)
            check(label + ": no page errors, no dialogs", not pg.errs and pg.evaluate("window.DIALOGS === 0"), pg.errs[:3])
            pg.context.close()

        def shot(pg, name):
            pg.screenshot(path=os.path.join(OUT, name + ".png"), full_page=True)

        # ------------------------------------------------------------ Home
        def home():
            want = {"VENDOR": ["^New report$", "^My reports$"], "CONTRACTOR": ["^Reports$"], "OWNER": ["^Reports$"],
                    "VIEWER": ["^Reports$"], "ADMIN": ["^Users", "^Companies$", "^Reports$"]}
            every = ["^New report$", "^My reports$", "^Reports$", "^Users", "^Companies$"]
            for role, w in want.items():
                pg = page(role)
                shown = [e for e in every if btns(pg, e).count()]
                check("Home %s: exactly %s" % (role, w), sorted(shown) == sorted(w) and views(pg) == ["view-home"], shown)
                body = text(pg)
                left = pg.evaluate(r"""() => Array.from(document.querySelectorAll('button, a, h1, h2, h3, p, div')).filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
  && (e.matches('.open-s1, .open-s7, .tests') || /\bspike\b|device tests/i.test(Array.from(e.childNodes).filter(c => c.nodeType === 3).map(c => c.textContent).join(' ')))).map(e => e.id || e.className || e.tagName)""")
                check("Home %s: me card + Log out; no test button, block or heading (day7 K.1)" % role,
                      "Somchai Jaidee" in body and btns(pg, "log ?out").count() == 1 and left == []
                      and "Device tests" not in body and "Spike" not in body, left)
                check("Home %s fits 320px" % role, fits(pg))
                shot(pg, "d2_home_" + role)
                if role == "ADMIN":
                    check("ADMIN Users button shows the PENDING count (2)", "2" in btns(pg, "^Users").first.inner_text(), btns(pg, "^Users").first.inner_text())
                done(pg, "Home " + role)

        # ------------------------------------------------------------ Users
        def users():
            pg = page("ADMIN")
            click(pg, "^Users")
            body = text(pg)
            check("Users: userList called; pending users listed before others",
                  calls(pg, "userList") and all(n in body for n in ("Anan Pending", "Admin Person", "Dara Disabled", "Rin Rejected"))
                  and body.index("Anan Pending") < body.index("Admin Person") and "Pending" in body)
            check("Users fits 320px (long / HTML-like names)", fits(pg))
            shot(pg, "d2_users")
            for who in ("Anan Pending", "Boon <img"):
                check("pending card %s has Approve and Reject" % who, near(pg, who, "^Approve") is not None and near(pg, who, "^Reject") is not None)
            check("REJECTED user has Approve; DISABLED has Edit", near(pg, "Rin Rejected", "^Approve") is not None and near(pg, "Dara Disabled", "^Edit") is not None)
            sel = pg.evaluate("""() => { var b = document.querySelectorAll('select'); return Array.prototype.filter.call(b, s => s.getClientRects().length)
                .map(s => Array.prototype.map.call(s.options, o => o.value)); }""")
            roles = [o for o in sel if "VENDOR" in o and "VIEWER" in o]
            check("role select offers VENDOR/CONTRACTOR/OWNER/VIEWER and never ADMIN", roles and all("ADMIN" not in o for o in roles)
                  and all({"VENDOR", "CONTRACTOR", "OWNER", "VIEWER"} <= set(o) for o in roles), sel)
            cos = [o for o in sel if "C_VA" in o or "C_CT" in o]
            check("company selects offer no INACTIVE company", cos and all("C_IN" not in o for o in cos), cos)
            pg.evaluate("DELAY.userApprove = 600")
            near(pg, "Anan Pending", "^Approve").click()
            run(pg, 50)
            b = near(pg, "Anan Pending", "^Approve|Saving|Approving")
            check("Approve is disabled while saving", b is None or b.is_disabled())
            if b is not None:
                b.click(force=True)
            run(pg, 900)
            c = calls(pg, "userApprove")
            check("Approve: one call with user_id (+ registered role/company if sent)", len(c) == 1 and c[0]["user_id"] == "p1"
                  and c[0].get("role") in (None, "VENDOR") and c[0].get("company_id") in (None, "C_VA"), c)
            a1, a2 = near(pg, "Anan Pending", "^Reject"), btns(pg, "^Reject")
            check("after Approve the user leaves Pending (one Reject button left, for the other one)", a2.count() == 1 and "Anan Pending" in text(pg), a2.count())
            # reject: two taps, no dialog
            near(pg, "Boon <img", "^Reject").click()
            run(pg)
            check("Reject first tap: no call yet", not calls(pg, "userReject"))
            again = near(pg, "Boon <img", "reject|confirm|again|sure")
            check("Reject first tap: button asks for a second tap", again is not None and again.inner_text().strip().lower() != "reject",
                  again and again.inner_text())
            again.click()
            run(pg, 400)
            check("Reject second tap: one userReject call", [x["user_id"] for x in calls(pg, "userReject")] == ["p2"], calls(pg, "userReject"))
            done(pg, "users")

            pg = page("ADMIN")
            click(pg, "^Users")
            card_selects = pg.locator("select:visible")
            near(pg, "Anan Pending", ".*", "select").first
            # change role then company on Anan before approving
            pg.evaluate(NEAR, ["Anan Pending", "", "select", "hit"])
            role_sel = None
            for i in range(card_selects.count()):
                s = card_selects.nth(i)
                inside = s.evaluate("""s => { var n = s; while (n && n !== document.body) { if (n.innerText && n.innerText.indexOf('Anan Pending') !== -1)
                    return n.innerText.indexOf('Boon <img') === -1; n = n.parentElement; } return false; }""")
                if inside and "VIEWER" in [o.split("|")[1] for o in options(s)]:
                    role_sel = s
                elif inside:
                    co_sel = s
            role_sel.select_option("OWNER")
            run(pg)
            vals = [o.split("|")[1] for o in options(co_sel) if o.split("|")[1]]
            check("choosing role OWNER offers only OWNER companies", vals == ["C_OW"], vals)
            co_sel.select_option("C_OW")
            near(pg, "Anan Pending", "^Approve").click()
            run(pg, 400)
            c = calls(pg, "userApprove")
            check("edited role + company are sent with Approve", c and c[-1].get("role") == "OWNER" and c[-1].get("company_id") == "C_OW", c)
            done(pg, "approve edited")

            pg = page("ADMIN")
            click(pg, "^Users")
            pg.evaluate("MODE.userApprove = 'Conflict'")
            n = len(calls(pg, "userList"))
            near(pg, "Anan Pending", "^Approve").click()
            run(pg, 400)
            check("Approve Conflict: message shown and button usable / list reloaded",
                  re.search(r"changed by someone else|conflict", text(pg), re.I) and (btns(pg, "reload").count() or len(calls(pg, "userList")) > n), text(pg)[:200])
            done(pg, "approve conflict")

            pg = page("ADMIN")
            click(pg, "^Users")
            near(pg, "Dara Disabled", "^Edit").click()
            run(pg, 300)
            check("Edit user: prefilled form", field(pg, "full name").input_value() == "Dara Disabled" and field(pg, "email").input_value() == "d1@x.co"
                  and field(pg, "phone").input_value() == "0812345678" and field(pg, "^status").input_value() == "DISABLED")
            check("Edit user fits 320px", fits(pg))
            shot(pg, "d2_user_edit")
            field(pg, "^status").select_option("ACTIVE")
            field(pg, "position").fill("Lead")
            pg.evaluate("MODE.userUpdate = 'Invalid'; DETAIL.userUpdate = 'email'")
            click(pg, "^Save")
            check("server Invalid{email}: inline message, form stays with typed values, Save enabled",
                  field(pg, "position").input_value() == "Lead" and btns(pg, "^Save").first.is_enabled()
                  and len(err_fields(pg)) == 1 and "email" in err_fields(pg)[0], err_fields(pg))
            pg.evaluate("MODE.userUpdate = ''")
            click(pg, "^Save", 400)
            c = calls(pg, "userUpdate")[-1]
            check("userUpdate sends all 8 fields", sorted(c.keys()) == sorted(["user_id", "full_name", "position", "role", "company_id", "email", "phone", "status"])
                  and c["user_id"] == "d1" and c["status"] == "ACTIVE" and c["position"] == "Lead" and c["role"] == "OWNER" and c["company_id"] == "C_OW", c)
            done(pg, "user edit")

            pg = page("ADMIN")
            click(pg, "^Users")
            near(pg, "Admin Person", "^Edit").click()
            run(pg, 300)
            editable = pg.evaluate("""() => Array.prototype.filter.call(document.querySelectorAll('select'), s => s.getClientRects().length && !s.disabled)
                .filter(s => Array.prototype.some.call(s.options, o => /^(VIEWER|DISABLED)$/.test(o.value))).length""")
            check("ADMIN row: role and status cannot be changed in the form", editable == 0, editable)
            field(pg, "position").fill("Project lead")
            click(pg, "^Save", 400)
            c = (calls(pg, "userUpdate") or [{}])[-1]
            check("ADMIN row save: role ADMIN/blank/omitted, status ACTIVE/omitted",
                  c.get("position") == "Project lead" and c.get("role") in (None, "", "ADMIN") and c.get("status") in (None, "", "ACTIVE"), c)
            done(pg, "admin row")

            # a slow approve that fails after another card re-rendered the list
            pg = page("ADMIN")
            click(pg, "^Users")
            pg.evaluate("DELAY.userApprove = 1500; MODE.userApprove = 'Busy'")
            near(pg, "Anan Pending", "^Approve").click()
            run(pg, 50)
            pg.evaluate("DELAY.userApprove = 20; MODE.userApprove = ''")
            near(pg, "Boon <img", "^Approve").click()
            run(pg, 3000)
            b = near(pg, "Anan Pending", "^Approve")
            check("slow approve that fails after another one succeeded: its card is usable again", b is not None and b.is_enabled())
            done(pg, "overlapping approve")

        # ------------------------------------------------------------ Companies
        def companies():
            pg = page("ADMIN")
            click(pg, "^Companies$")
            body = text(pg)
            check("Companies: list from companyAdminList, shows code + inactive one", calls(pg, "companyAdminList")
                  and all(t in body for t in ("Vendor Alpha", "VALPHA", "Sleeping Vendor")), body[:200])
            check("Companies fits 320px", fits(pg))
            shot(pg, "d2_companies")
            click(pg, "^\\+?\\s*Add")
            field(pg, "name").fill("New Vendor Ltd")
            field(pg, "short").fill("newv")
            field(pg, "party|type").select_option("VENDOR")
            pg.evaluate("MODE.companySave = 'Invalid'; DETAIL.companySave = 'short_code'")
            click(pg, "^(Save|Add|Create)")
            errs = " ".join(pg.locator(".err:visible").all_inner_texts())
            check("duplicate short code: inline message, typed values kept", errs and field(pg, "name").input_value() == "New Vendor Ltd", errs)
            pg.evaluate("MODE.companySave = ''; DELAY.companySave = 600")
            btns(pg, "^(Save|Add|Create)").first.click()
            run(pg, 50)
            check("company Save disabled while saving", pg.locator("button:visible:disabled").count() >= 1)
            run(pg, 900)
            c = calls(pg, "companySave")[-1]
            check("create sends no company_id; all 4 fields", not c.get("company_id") and c["company_name"] == "New Vendor Ltd" and c["short_code"].upper() == "NEWV"
                  and c["party"] == "VENDOR" and c["status"] == "ACTIVE", c)
            check("new company appears in the list", "New Vendor Ltd" in text(pg))
            near(pg, "Sleeping Vendor", "^Edit").click()
            run(pg, 300)
            party = field(pg, "party|type")
            check("edit: prefilled, party locked", field(pg, "name").input_value() == "Sleeping Vendor" and party.input_value() == "VENDOR" and party.is_disabled())
            field(pg, "^status").select_option("ACTIVE")
            click(pg, "^Save", 400)
            c = calls(pg, "companySave")[-1]
            check("edit sends company_id, unchanged party, new status", c.get("company_id") == "C_IN" and c["party"] == "VENDOR" and c["status"] == "ACTIVE", c)
            done(pg, "companies")

        # ------------------------------------------------------------ New report
        def fill_report(pg, station="KP1+200", title="Hydrotest pipe"):
            field(pg, "station").fill(station)
            field(pg, "discipline").select_option("Mechanical")
            field(pg, "title").fill(title)

        UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.I)

        def new_report():
            pg = page("VENDOR")
            click(pg, "^New report$")
            check("New report: masterList loaded", len(calls(pg, "masterList")) >= 1)
            field(pg, "station").fill("BV")
            run(pg)
            sugg = pg.get_by_text("BV5.8", exact=False).locator("visible=true").count() > 0
            check("Station/KP has suggestions from masterList and allows free text", sugg and field(pg, "station").evaluate("e => e.tagName === 'INPUT'"))
            if sugg:
                pg.get_by_text("BV5.8", exact=False).locator("visible=true").first.click()
                run(pg)
                check("tapping a suggestion fills the code", field(pg, "station").input_value() == "BV5.8", field(pg, "station").input_value())
            field(pg, "station").fill("S0")
            run(pg)
            safe(pg, "suggestions")
            check("suggestion list fits 320px", fits(pg))
            field(pg, "station").fill("")
            disc = [o.split("|")[1] for o in options(field(pg, "discipline")) if o.split("|")[1]]
            check("Discipline select = masters' disciplines", sorted(disc) == ["Civil", "Electrical", "Mechanical"], disc)
            insp = field(pg, "inspection|date").input_value()
            check("inspection date-time defaults to now", insp.startswith("2026-12-07T10:0"), insp)
            check("New report fits 320px", fits(pg))
            shot(pg, "d2_report_new")
            click(pg, "^(Save|Create)")
            errs = pg.locator(".err:visible").all_inner_texts()
            check("empty submit: inline errors on the 3 required fields, no RPC", len(errs) >= 3 and not calls(pg, "reportCreate"), errs)
            check("title capped at 200, remarks at 1000", field(pg, "title").get_attribute("maxlength") == "200" and field(pg, "remarks").get_attribute("maxlength") == "1000")
            fill_report(pg)
            sysp = field(pg, "system|package")
            check("System/Package optional select", any(o.endswith("|") for o in options(sysp)), options(sysp))
            for fld in ("station_kp", "discipline", "system_package", "inspection_at", "title", "remarks"):
                pg.evaluate("f => { MODE.reportCreate = 'Invalid'; DETAIL.reportCreate = f; }", fld)
                click(pg, "^(Save|Create)")
                errs = err_fields(pg)
                check("server Invalid{%s}: inline message on that field only, values kept" % fld,
                      len(errs) == 1 and fld in errs[0] and field(pg, "title").input_value() == "Hydrotest pipe", errs)
            first = calls(pg, "reportCreate")
            ids = {c["report_id"] for c in first}
            check("report_id is a UUID v4 and stays the same across retries of one form", len(ids) == 1 and UUID.match(first[0]["report_id"]), ids)
            check("reportCreate sends exactly the 7 contract fields",
                  sorted(first[0].keys()) == sorted(["report_id", "station_kp", "discipline", "title", "system_package", "inspection_at", "remarks"]), sorted(first[0].keys()))
            pg.evaluate("MODE.reportCreate = ''; SILENT.reportCreate = true")
            click(pg, "^(Save|Create)", 50)
            check("Save disabled while saving", pg.locator("button:visible:disabled").count() >= 1)
            n = len(calls(pg, "reportCreate"))
            pg.evaluate("document.querySelectorAll('form').forEach(f => { if (f.getClientRects().length) f.dispatchEvent(new Event('submit', {cancelable: true})); })")
            run(pg, 50)
            check("double submit ignored while saving", len(calls(pg, "reportCreate")) == n)
            run(pg, 26000)
            check("timeout: banner, values kept, Save usable again", pg.is_visible("#banner") and field(pg, "title").input_value() == "Hydrotest pipe"
                  and btns(pg, "^(Save|Create)").first.is_enabled())
            pg.evaluate("SILENT.reportCreate = false")
            click(pg, "^(Save|Create)", 500)
            all_ids = [c["report_id"] for c in calls(pg, "reportCreate")]
            check("retry after the timeout sends the SAME report_id", len(set(all_ids)) == 1, all_ids)
            check("after create: the report's -dr number is shown", "PR-KP1+200-MEC-0007-dr" in text(pg), text(pg)[:250])
            click(pg, "← Reports", 400)
            click(pg, "← Home", 400)
            click(pg, "^New report$")
            check("a second New report starts empty", field(pg, "title").input_value() == "" and field(pg, "station").input_value() == "")
            fill_report(pg, "S07", "Second one")
            click(pg, "^(Save|Create)", 500)
            check("... with a NEW report_id", calls(pg, "reportCreate")[-1]["report_id"] != all_ids[0])
            done(pg, "new report")

        # ------------------------------------------------------------ Reports list + detail
        def reports():
            pg = page("VENDOR")
            click(pg, "^My reports$")
            body = text(pg)
            check("list: card has display_no, title, station, status, date",
                  all(t in body for t in ("PR-KP12+345-MEC-0001-dr", "Weld joint five", "KP12+345")) and re.search("draft", body, re.I)
                  and re.search(r"2026-12-05|5 Dec|05/12|05 Dec", body), body[:300])
            check("submitted report shows its number without -dr", "PR-BV5.8-ELE-0003" in body and "PR-BV5.8-ELE-0003-dr" not in body)
            check("Reports list fits 320px (200-char title, long station)", fits(pg))
            shot(pg, "d2_reports")
            safe(pg, "list")
            st = pg.locator("select:visible").first
            st.select_option("PENDING_SINOPEC")
            run(pg, 600)
            c = calls(pg, "reportList")[-1]
            check("status filter calls reportList({status}) and updates cards", c.get("status") == "PENDING_SINOPEC" and "PR-KP12+345" not in text(pg) and "PR-BV5.8-ELE-0003" in text(pg), c)
            st.select_option("")
            run(pg, 600)
            box = pg.locator("input[type=search]:visible, input[type=text]:visible").first
            box.fill("weld")
            box.press("Enter")
            run(pg, 900)
            c = calls(pg, "reportList")[-1]
            check("search calls reportList({text})", c.get("text") == "weld" and "PR-BV5.8" not in text(pg), c)
            pg.evaluate("DELAY['text:cab'] = 1500")
            box.fill("cab")
            box.press("Enter")
            run(pg, 700)
            box.fill("weld")
            box.press("Enter")
            run(pg, 2000)
            check("a slow older search does not overwrite the newer result", "PR-KP12+345" in text(pg) and "PR-BV5.8" not in text(pg))
            box.fill("zzzz")
            box.press("Enter")
            run(pg, 900)
            check("no match: says so", re.search(r"no reports|nothing|none|no result|not found", text(pg), re.I), text(pg)[:200])
            box.fill("")
            box.press("Enter")
            run(pg, 900)
            pg.get_by_text("Weld joint five").first.click()
            run(pg, 400)
            body = text(pg)
            check("Detail: reportGet + header fields", calls(pg, "reportGet") and all(t in body for t in
                  ("PR-KP12+345-MEC-0001-dr", "Weld joint five", "KP12+345", "Mechanical", "Piping", "Vendor Alpha", "first remark", "Somchai Jaidee")), body[:400])
            check("Detail is read-only; vendor + DRAFT has Edit", pg.locator("main input:visible, main textarea:visible").count() == 0 and btns(pg, "^Edit").count() == 1)
            check("Detail fits 320px", fits(pg))
            shot(pg, "d2_detail")
            done(pg, "reports")

            pg = page("VENDOR")
            click(pg, "^My reports$")
            pg.get_by_text("PR-BV5.8-ELE-0003").first.click()
            run(pg, 400)
            check("vendor, not DRAFT: no Edit", "PR-BV5.8-ELE-0003" in text(pg) and btns(pg, "^Edit").count() == 0)
            done(pg, "detail locked")

            for role in ("CONTRACTOR", "ADMIN", "VIEWER"):
                pg = page(role)
                click(pg, "^Reports$")
                pg.get_by_text("Weld joint five").first.click()
                run(pg, 400)
                check("%s detail of a DRAFT: no Edit" % role, "first remark" in text(pg) and btns(pg, "^Edit").count() == 0)
                done(pg, role + " detail")

            pg = page("VENDOR")
            click(pg, "^My reports$")
            pg.evaluate("MODE.reportGet = 'NotFound'")
            pg.get_by_text("Weld joint five").first.click()
            run(pg, 400)
            check("reportGet NotFound: message, no stale/blank Edit", (pg.is_visible("#banner") or re.search("not found", text(pg), re.I)) and btns(pg, "^Edit").count() == 0)
            done(pg, "detail notfound")

        # ------------------------------------------------------------ Edit
        WARN = "Saving will give this report a new number."

        def edit():
            def open_edit():
                pg = page("VENDOR")
                click(pg, "^My reports$")
                pg.get_by_text("Weld joint five").first.click()
                run(pg, 400)
                click(pg, "^Edit", 400)
                return pg

            warn = lambda pg: pg.get_by_text(WARN).is_visible()
            pg = open_edit()
            check("Edit prefilled", field(pg, "station").input_value() == "KP12+345" and field(pg, "discipline").input_value() == "Mechanical"
                  and field(pg, "system|package").input_value() == "Piping" and field(pg, "title").input_value() == "Weld joint five"
                  and field(pg, "remarks").input_value() == "first remark" and field(pg, "inspection|date").input_value().startswith("2026-12-05T14:30"),
                  [field(pg, "station").input_value(), field(pg, "discipline").input_value(), field(pg, "inspection|date").input_value()])
            check("no renumber warning at first", not warn(pg))
            field(pg, "title").fill("Weld joint five rev")
            check("title change: no warning", not warn(pg))
            field(pg, "station").fill("KP13+000")
            check("station change: warning shown", warn(pg))
            shot(pg, "d2_report_edit_warn")
            check("Edit with warning fits 320px", fits(pg))
            field(pg, "station").fill("KP12+345")
            check("station reverted: warning gone", not warn(pg))
            field(pg, "discipline").select_option("Civil")
            check("discipline change: warning shown", warn(pg))
            field(pg, "discipline").select_option("Mechanical")
            check("discipline reverted: warning gone", not warn(pg))
            check("discipline reverted: the chosen System/Package comes back", field(pg, "system|package").input_value() == "Piping", repr(field(pg, "system|package").input_value()))
            field(pg, "system|package").select_option("Piping")
            click(pg, "^Save", 500)
            c = calls(pg, "reportUpdate")[-1]
            check("reportUpdate sends the fields + updated_at as read + report_id", c["updated_at"] == "2026-12-05T15:00:00.000+07:00" and c["report_id"].startswith("1111")
                  and c["title"] == "Weld joint five rev" and c["remarks"] == "first remark" and c["system_package"] == "Piping", c)
            t = c["inspection_at"]
            check("unchanged inspection time is sent as the same instant", t.startswith("2026-12-05T14:30") or t.startswith("2026-12-05T07:30"), t)
            check("after save: detail shows the new title", "Weld joint five rev" in text(pg) and btns(pg, "^Edit").count() == 1)
            click(pg, "^Edit", 400)
            click(pg, "^Save", 500)
            u = [x["updated_at"] for x in calls(pg, "reportUpdate")]
            check("second edit sends the NEW updated_at", len(u) == 2 and u[1] != u[0], u)
            done(pg, "edit")

            pg = open_edit()
            pk = lambda: field(pg, "system|package").input_value()
            field(pg, "discipline").select_option("Civil")
            check("away to Civil: the Mechanical package is not offered", pk() == "" and not any(o.endswith("|Piping") for o in options(field(pg, "system|package"))), pk())
            field(pg, "discipline").select_option("Mechanical")
            check("back to Mechanical: package returns", pk() == "Piping", pk())
            field(pg, "system|package").select_option("")
            field(pg, "discipline").select_option("Civil")
            field(pg, "discipline").select_option("Mechanical")
            check("user chose None: stays None after switching away and back", pk() == "", pk())
            click(pg, "^Save", 500)
            check("... and Save sends blank", calls(pg, "reportUpdate")[-1]["system_package"] == "")
            done(pg, "package edit")

            pg = page("VENDOR")
            click(pg, "^New report$")
            field(pg, "station").fill("S07")
            field(pg, "title").fill("pkg")
            field(pg, "discipline").select_option("Mechanical")
            field(pg, "system|package").select_option("Piping")
            field(pg, "discipline").select_option("Civil")
            field(pg, "discipline").select_option("Mechanical")
            click(pg, "^Save", 500)
            check("New: package survives a discipline round trip and is sent", calls(pg, "reportCreate")[-1]["system_package"] == "Piping", calls(pg, "reportCreate")[-1])
            done(pg, "package new")

            pg = open_edit()
            field(pg, "title").fill("My local change")
            pg.evaluate("MODE.reportUpdate = 'Conflict'; S.reports[0] = S.reports[0]; S.reports.forEach(r => { if (r.report_id.indexOf('1111') === 0) { r.title = 'Changed by colleague'; r.updated_at = 'NEWSTAMP'; } })")
            click(pg, "^Save", 500)
            check("Conflict: exact message + Reload button", "This was changed by someone else. Reload and try again." in text(pg) and btns(pg, "^Reload").count() == 1, text(pg)[:300])
            shot(pg, "d2_conflict")
            n = len(calls(pg, "reportGet"))
            pg.evaluate("MODE.reportUpdate = ''")
            click(pg, "^Reload", 500)
            if btns(pg, "^Edit").count():
                click(pg, "^Edit", 400)
            check("Reload fetches the report again and shows the server's values", len(calls(pg, "reportGet")) > n and field(pg, "title").input_value() == "Changed by colleague",
                  field(pg, "title").input_value())
            click(pg, "^Save", 500)
            check("save after Reload sends the fresh updated_at; message gone", calls(pg, "reportUpdate")[-1]["updated_at"] == "NEWSTAMP"
                  and "changed by someone else" not in text(pg), calls(pg, "reportUpdate")[-1]["updated_at"])
            done(pg, "conflict")

            pg = open_edit()
            pg.evaluate("SILENT.reportUpdate = true")
            field(pg, "title").fill("slow")
            click(pg, "^Save", 26000)
            check("update timeout: banner, Save usable, text kept", pg.is_visible("#banner") and btns(pg, "^Save").first.is_enabled() and field(pg, "title").input_value() == "slow")
            done(pg, "edit timeout")

        for name, fn in (("home", home), ("users", users), ("companies", companies), ("new report", new_report), ("reports", reports), ("edit", edit)):
            section(name, fn)
        br.close()
    print("\n%d PASS, %d FAIL" % (results.count(True), results.count(False)))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
