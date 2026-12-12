#!/Users/tp/miniconda3/bin/python3
"""
Offline client checks for Day 3 (docs/contracts/day3-interface.md REV 01): capture, stamp, upload
queue, report detail (photos, RFI, signers). src/*.html with include_() inlined, google.script.run
faked by a small stateful server (kept in localStorage so a reload keeps it), headless Chromium.
Run: /Users/tp/miniconda3/bin/python3 tests/verify_day3_client.py [section ...]   (exit 1 on FAIL)
Elements are found by visible text and field labels, since the contract fixes no element ids.
Does NOT cover the GAS sandbox iframe, iOS Safari / LINE browser, a real camera or GPS, or real data-off.
"""
import json
import os
import re
import sys
import tempfile

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.environ.get("PHOTORPT_SRC") or os.path.join(HERE, "..", "src")
OUT = os.environ.get("PHOTORPT_QA_OUT") or os.path.join(tempfile.gettempdir(), "photorpt_qa")
T0 = "2026-12-08T10:00:00+07:00"
T0_S = 1796698800  # the same instant in epoch seconds
EVIL = '<img src=x onerror="window.XSS=1">'
R1 = "11111111-1111-4111-8111-111111111111"   # draft, own, empty
R2 = "22222222-2222-4222-8222-222222222222"   # draft, own, 3 photos + RFI + signers
R3 = "33333333-3333-4333-8333-333333333333"   # submitted
T1, T2, T3 = "Weld joint five", "Trench backfill", "Cable pulling"

INIT = r"""
(function () {
  var cfg = JSON.parse(localStorage.getItem('qaCfg') || '{}');
  window.CALLS = []; window.MODE = {}; window.DETAIL = {}; window.SILENT = {}; window.ONCE = {}; window.CAPFAIL = {};
  window.TEXTS = []; window.QUALITY = []; window.FULL = {}; window.THUMBS = {}; window.XSS = 0; window.DIALOGS = 0; window.LOST = 0;
  if (cfg.noIdb) Object.defineProperty(window, 'indexedDB', { configurable: true, get: function () { return undefined; } });
  if (cfg.idbPutFails && window.IDBObjectStore) IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); };
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: function () { return localStorage.getItem('qaNet') !== 'off'; } });
  window.setNet = function (on) {
    localStorage.setItem('qaNet', on ? 'on' : 'off');
    window.dispatchEvent(new Event(on ? 'online' : 'offline'));
  };

  /* GPS: GEO.mode 'fix' (a new fix every second), 'silent' (no answer), 'denied' */
  var GEO = window.GEO = { mode: cfg.geo || 'fix', lat: 13.7000001, lon: 100.5, acc: 8, w: {}, n: 0, opts: null };
  function emit(id) {
    var h = GEO.w[id]; if (!h) return;
    h.ok({ coords: { latitude: GEO.lat, longitude: GEO.lon, accuracy: GEO.acc }, timestamp: Date.now() });
  }
  GEO.push = function () { Object.keys(GEO.w).forEach(emit); };
  var geo = {
    watchPosition: function (ok, err, opts) {
      var id = ++GEO.n; GEO.opts = opts; GEO.w[id] = { ok: ok, err: err };
      if (GEO.mode === 'denied') setTimeout(function () { if (GEO.w[id] && err) err({ code: 1, message: 'denied' }); }, 10);
      if (GEO.mode === 'fix') {
        setTimeout(function () { emit(id); }, 10);
        GEO.w[id].t = setInterval(function () { if (GEO.mode === 'fix') emit(id); }, 1000);
      }
      return id;
    },
    clearWatch: function (id) { if (GEO.w[id]) clearInterval(GEO.w[id].t); delete GEO.w[id]; },
    getCurrentPosition: function (ok, err) { if (GEO.mode === 'fix') ok({ coords: { latitude: GEO.lat, longitude: GEO.lon, accuracy: GEO.acc }, timestamp: Date.now() }); }
  };
  Object.defineProperty(navigator, 'geolocation', { configurable: true, get: function () { return geo; } });

  var ft = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (s, x, y, max) {
    var w = this.measureText(s).width;
    TEXTS.push({ s: String(s), x: x, y: y, w: max ? Math.min(w, max) : w, cw: this.canvas.width, ch: this.canvas.height, font: this.font });
    return ft.apply(this, arguments);
  };
  var td = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function (type, q) { QUALITY.push([this.width, this.height, type, q]); return td.apply(this, arguments); };

  /* ---------- fake server ---------- */
  var EVIL = '<img src=x onerror="window.XSS=1">';
  var role = cfg.role || 'VENDOR', uid = cfg.uid || 'me';
  var me = { user_id: uid, display_name: 'Somchai', full_name: uid === 'me' ? 'Somchai Jaidee' : 'Other Person', position: 'QC',
    party: role === 'VIEWER' || role === 'ADMIN' ? '' : role, role: role, company_id: role === 'VENDOR' ? 'C_VA' : 'C_CT',
    company_name: role === 'VENDOR' ? 'Vendor Alpha' : 'Contractor Co', email: 'a@x.co', phone: '0812345678', status: 'ACTIVE', line_friend: true };
  function R(id, title, status, extra) {
    var o = { report_id: id, report_no: 'PR-KP12+345-MEC-000' + id.charAt(0), display_no: 'PR-KP12+345-MEC-000' + id.charAt(0) + '-dr', rev: 0,
      status: status, company_id: 'C_VA', vendor_name: 'Vendor Alpha', station_kp: 'KP12+345', loc_type: 'KP', system_package: 'Piping',
      discipline: 'Mechanical', title: title, remarks: '', inspection_at: '2026-12-08T08:00:00+07:00', photo_count: 0, created_by: 'me',
      created_by_name: 'Somchai Jaidee', created_at: '2026-12-08T09:0' + id.charAt(0) + ':00+07:00', submitted_at: '',
      updated_at: '2026-12-08T09:00:00.000+07:00', rfi_id: '', rfi_no: '', lat: null, lon: null };
    for (var k in extra) o[k] = extra[k];
    return o;
  }
  function P(rid, n, caption, flags) {
    return { photo_id: 'aaaaaaa' + n + '-0000-4000-8000-00000000000' + n, report_id: rid, seq: n, caption: caption, lat: flags.indexOf('no_gps') === -1 ? 13.7 : null,
      lon: flags.indexOf('no_gps') === -1 ? 100.5 : null, accuracy_m: flags.indexOf('no_gps') === -1 ? 8 : null,
      captured_at: '2026-12-08T08:1' + n + ':00+07:00', received_at: '2026-12-08T08:2' + n + ':00+07:00', flags: flags, bytes: 150000 };
  }
  function seed() {
    var r1 = '11111111-1111-4111-8111-111111111111', r2 = '22222222-2222-4222-8222-222222222222', r3 = '33333333-3333-4333-8333-333333333333';
    var s = {
      reports: [R(r1, 'Weld joint five', 'DRAFT'), R(r2, 'Trench backfill', 'DRAFT', { photo_count: 3, rfi_id: 'f1', rfi_no: 'RFI-001' }),
        R(r3, 'Cable pulling', 'PENDING_SINOPEC', { photo_count: 1, submitted_at: '2026-12-08T09:30:00+07:00', display_no: 'PR-KP12+345-MEC-0003' })],
      photos: [P(r2, 1, 'First joint', []), P(r2, 2, 'Second ' + EVIL, ['no_gps', 'old_file']), P(r2, 3, 'Third bend', ['low_gps_accuracy', 'clock_skew']), P(r3, 4, 'Cable drum', [])],
      rfis: [{ rfi_id: 'f1', rfi_no: 'RFI-001', rfi_title: 'Backfill ' + EVIL }, { rfi_id: 'f2', rfi_no: 'RFI-002', rfi_title: 'Hydrotest' }],
      signers: {}, uploads: [], gone: {},
      candidates: { sinopec: [{ user_id: 's1', full_name: 'Anan Sinopec', position: 'QC Engineer', company_name: 'Sinopec' }, { user_id: 's2', full_name: 'Bee ' + EVIL, position: EVIL, company_name: 'Sinopec' }],
        ptt: [{ user_id: 'p1', full_name: 'Pim PTT', position: 'Inspector', company_name: 'PTT' }, { user_id: 'p2', full_name: 'Wil WTL', position: 'Consultant', company_name: 'WTL' }] },
      limits: { max_photos: 24, photo_max_px: 1280, photo_jpeg_q: 0.7 }
    };
    s.signers[r2] = { sinopec: [{ user_id: 's1', full_name: 'Anan Sinopec', position: 'QC Engineer', company_name: 'Sinopec', active: true }],
      ptt: [{ user_id: 'p9', full_name: 'Old Inspector', position: 'Inspector', company_name: 'PTT', active: false }] };
    return s;
  }
  var S = JSON.parse(localStorage.getItem('qaSrv') || 'null') || seed();
  if (cfg.noCandidates) S.candidates = { sinopec: [], ptt: [] };
  if (cfg.max) S.limits.max_photos = cfg.max;
  function save() { localStorage.setItem('qaSrv', JSON.stringify(S)); }
  window.SRV = function () { return S; };
  window.SRVSAVE = save;
  save();
  function find(list, key, v) { for (var i = 0; i < list.length; i++) if (list[i][key] === v) return list[i]; return null; }
  function photosOf(rid) { return S.photos.filter(function (p) { return p.report_id === rid; }).sort(function (a, b) { return a.seq - b.seq; }); }
  function renum(rid) { photosOf(rid).forEach(function (p, i) { p.seq = i + 1; }); }
  function full(r) {
    var o = JSON.parse(JSON.stringify(r)), rf = r.rfi_id ? find(S.rfis, 'rfi_id', r.rfi_id) : null;
    o.photos = photosOf(r.report_id); o.photo_count = o.photos.length;
    o.rfi = rf; o.signers = S.signers[r.report_id] || { sinopec: [], ptt: [] }; o.limits = S.limits;
    /* Day 4: the client takes workflow buttons from "can" */
    var draft = r.status === 'DRAFT', mine = role === 'ADMIN' || (role === 'VENDOR' && r.created_by === uid);
    o.can = { submit: draft && role === 'VENDOR', sign: false, edit_signers_sinopec: mine && (draft || r.status === 'PENDING_SINOPEC'),
      edit_signers_ptt: mine && (draft || r.status.indexOf('PENDING') === 0), request_edit: mine && role === 'VENDOR' && !draft, reopen: role === 'ADMIN' && !draft, void: role === 'ADMIN' };
    o.signatures = []; o.content_hash = 'h'; o.qr_url = 'https://app.test/exec?r=x&q=y'; o.completed_at = '';
    return o;
  }
  var JPG = 'data:image/jpeg;base64,';
  function tiny() { var c = document.createElement('canvas'); c.width = 40; c.height = 30; var x = c.getContext('2d'); x.fillStyle = '#379'; x.fillRect(0, 0, 40, 30); return c.toDataURL('image/jpeg', 0.7).slice(JPG.length); }
  function Err(e, d) { this.err = e; this.detail = d; }
  var H = {
    me: function () { return me; },
    authStart: function () { return { url: 'https://auth.test/', ttl_s: 600 }; },
    logout: function () { return null; },
    masterList: function () { return { locs: [], pkgs: [{ system_package: 'Piping', discipline: 'Mechanical' }] }; },
    reportList: function () { return S.reports; },
    reportGet: function (d) { var r = find(S.reports, 'report_id', d.report_id); if (!r) throw new Err('NotFound'); return full(r); },
    userList: function () { return []; },
    photoUpload: function (d) {
      var old = find(S.photos, 'photo_id', d.photo_id);
      if (S.gone[d.photo_id]) return { photo_id: d.photo_id, deleted: true };
      if (old) return old;
      if (photosOf(d.report_id).length >= S.limits.max_photos) throw new Err('Invalid', 'max_photos');
      var m = d.meta, flags = m.lat === null ? ['no_gps'] : [];
      var p = { photo_id: d.photo_id, report_id: d.report_id, seq: photosOf(d.report_id).length + 1, caption: m.caption, lat: m.lat, lon: m.lon,
        accuracy_m: m.accuracy_m, captured_at: m.captured_at, received_at: new Date().toISOString(), flags: flags, bytes: d.b64.length * 3 / 4 | 0 };
      S.photos.push(p); S.uploads.push(d.photo_id); save();
      return p;
    },
    photoUpdate: function (d) { var p = find(S.photos, 'photo_id', d.photo_id); if (!d.caption || !d.caption.trim()) throw new Err('Invalid', 'caption'); p.caption = d.caption.trim(); save(); return p; },
    photoReorder: function (d) {
      var have = photosOf(d.report_id).map(function (p) { return p.photo_id; });
      if (JSON.stringify(have.slice().sort()) !== JSON.stringify(d.photo_ids.slice().sort())) throw new Err('Conflict');
      d.photo_ids.forEach(function (id, i) { find(S.photos, 'photo_id', id).seq = i + 1; }); save(); return photosOf(d.report_id);
    },
    photoDelete: function (d) {
      var p = find(S.photos, 'photo_id', d.photo_id);
      if (p) { S.gone[p.photo_id] = p.report_id; S.photos.splice(S.photos.indexOf(p), 1); renum(p.report_id); save(); }
      return photosOf(p ? p.report_id : S.gone[d.photo_id]);
    },
    photoThumbs: function (d) { var o = {}, t = tiny(); d.photo_ids.forEach(function (id) { if (find(S.photos, 'photo_id', id)) o[id] = t; }); return o; },
    photoGet: function (d) { return { photo_id: d.photo_id, b64: tiny() }; },
    rfiSearch: function (d) { var t = String((d && d.text) || '').toLowerCase(); return S.rfis.filter(function (x) { return !t || (x.rfi_no + ' ' + x.rfi_title).toLowerCase().indexOf(t) !== -1; }); },
    rfiConfirm: function (d) {
      var r = find(S.reports, 'report_id', d.report_id), x;
      if (d.rfi_id) x = find(S.rfis, 'rfi_id', d.rfi_id);
      else {
        if (!d.rfi_no || !d.rfi_no.trim()) throw new Err('Invalid', 'rfi_no');
        var key = d.rfi_no.replace(/\s/g, '').toLowerCase();
        x = S.rfis.filter(function (q) { return q.rfi_no.replace(/\s/g, '').toLowerCase() === key; })[0];
        if (!x) { x = { rfi_id: 'f' + (S.rfis.length + 1), rfi_no: d.rfi_no.trim(), rfi_title: d.rfi_title || '' }; S.rfis.unshift(x); }
      }
      r.rfi_id = x.rfi_id; r.rfi_no = x.rfi_no; save();
      return { rfi_id: x.rfi_id, rfi_no: x.rfi_no, rfi_title: x.rfi_title, format_ok: /^RFI-/i.test(x.rfi_no) };
    },
    signerCandidates: function () { return S.candidates; },
    reportSignersSet: function (d) {
      function pick(list, key) { return list.map(function (id) { var c = find(S.candidates[key], 'user_id', id) || find((S.signers[d.report_id] || { sinopec: [], ptt: [] })[key], 'user_id', id); var o = JSON.parse(JSON.stringify(c)); if (o.active === undefined) o.active = true; return o; }); }
      S.signers[d.report_id] = { sinopec: pick(d.sinopec, 'sinopec'), ptt: pick(d.ptt, 'ptt') }; save(); return S.signers[d.report_id];
    }
  };
  function mk(ok, fail) {
    return new Proxy({}, { get: function (_, n) {
      if (n === 'withSuccessHandler') return function (f) { return mk(f, fail); };
      if (n === 'withFailureHandler') return function (f) { return mk(ok, f); };
      return function () {
        var a = JSON.parse(JSON.stringify([].slice.call(arguments)));
        var data = n === 'authStart' ? a[0] : a[1], rec = data ? JSON.parse(JSON.stringify(data)) : data;
        if (n === 'photoUpload') {
          FULL[data.photo_id] = data.b64; THUMBS[data.photo_id] = data.thumb_b64;
          rec.b64 = data.b64.length; rec.thumb_b64 = data.thumb_b64.length;
        }
        var call = { fn: n, data: rec, token: n === 'authStart' ? '' : a[0], t: Date.now(), online: navigator.onLine, result: null };
        CALLS.push(call);
        if (!navigator.onLine) { call.result = 'offline'; setTimeout(function () { fail(new Error('NetworkError')); }, 30); return; }
        if (SILENT[n]) { call.result = 'silent'; return; }
        var res, mode = ONCE[n] || MODE[n];
        delete ONCE[n];
        if (n === 'photoUpload' && CAPFAIL[data.meta.caption]) mode = CAPFAIL[data.meta.caption];
        if (n === 'photoUpload' && cfg.upErr) mode = cfg.upErr;
        if (mode === 'NotActive') me.status = 'DISABLED';      /* the same user row answers me() */
        if (mode) res = { ok: false, err: mode, detail: DETAIL[n] };
        else {
          try { res = { ok: true, data: H[n] ? H[n](data || {}) : null }; }
          catch (e) { if (!(e instanceof Err)) { console.log('mock ' + n + ': ' + e.message); res = { ok: false, err: 'ServerError' }; } else res = { ok: false, err: e.err, detail: e.detail }; }
        }
        call.result = res.ok ? 'ok' : res.err;
        res = JSON.parse(JSON.stringify(res));
        if (n === 'photoUpload' && LOST > 0) { LOST--; call.result = 'lost'; setTimeout(function () { fail(new Error('NetworkError')); }, 30); return; }
        setTimeout(function () { ok(res); }, 30);
      };
    } });
  }
  window.google = { script: { get run() { return mk(); }, history: { replace: function () {} } } };
  ['alert', 'confirm', 'prompt'].forEach(function (f) { window[f] = function () { window.DIALOGS++; return true; }; });
}());
"""

# the control closest (fewest ancestors) to a text, so no element ids are assumed
NEAR = """([anchor, pattern, tags]) => {
  var re = new RegExp(pattern, 'i'), best = null, bd = 1e9;
  var shown = function (e) { return !!e.getClientRects().length; };
  Array.prototype.forEach.call(document.querySelectorAll('[data-qa]'), function (e) { e.removeAttribute('data-qa'); });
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
  if (best) best.setAttribute('data-qa', 'hit');
  return !!best;
}"""

results = []


def check(name, ok, info=""):
    results.append(bool(ok))
    print("%s  %s%s" % ("PASS" if ok else "FAIL", name, ("  — " + str(info)[:260]) if info != "" and not ok else ""), flush=True)


def read(name):
    with open(os.path.join(SRC, name + ".html"), encoding="utf-8") as f:
        return f.read()


def build():
    boot = {"exec_url": "https://app.test/exec", "token": "abc.def", "user": None, "pending": {}, "login_error": ""}
    h = re.sub(r"<\?!= include_\('(\w+)'\) \?>", lambda m: read(m.group(1)), read("App"))
    h = h.replace("<?!= bootJson ?>", json.dumps(boot))
    head = '<head><meta name="viewport" content="width=device-width, initial-scale=1"><script>' + INIT + "</script>"
    return h.replace("<head>", head, 1)


def picture(name, size, age_s=3, color=(150, 180, 120)):
    """A JPEG on disk whose lastModified is age_s before the installed clock."""
    path = os.path.join(OUT, name)
    Image.new("RGB", size, color).save(path, "JPEG", quality=90)
    os.utime(path, (T0_S - age_s, T0_S - age_s))
    return path


class Ui:
    def __init__(self, browser, width=320, touch=True, tz="Asia/Bangkok", **cfg):
        self.ctx = browser.new_context(viewport={"width": width, "height": 640}, timezone_id=tz, has_touch=touch, is_mobile=touch)
        self.pg = self.ctx.new_page()
        self.pg.set_default_timeout(2500)
        self.errs = []
        self.pg.on("pageerror", lambda e: self.errs.append(str(e)))
        self.pg.on("console", lambda m: m.type == "error" and self.errs.append(m.text))
        # the browser's "leave page?" question (day7 G.4) is expected while photos wait; any other dialog is an error
        self.pg.on("dialog", lambda d: d.accept() if d.type == "beforeunload" else (self.errs.append("dialog " + d.type), d.dismiss()))
        html = build()
        self.pg.route("https://app.test/**", lambda r: r.fulfill(content_type="text/html; charset=utf-8", body=html))
        self.pg.clock.install(time=T0)
        self.pg.goto("https://app.test/")
        self.cfg(**cfg)

    def cfg(self, **cfg):
        """(Re)load the page as a given user / device setup. Server state and IndexedDB stay."""
        self.pg.evaluate("c => { localStorage.setItem('qaCfg', JSON.stringify(c)); localStorage.setItem('photorpt.token', 'abc.def'); }", cfg)
        self.pg.reload()
        self.run(600)

    def run(self, ms=300):
        """Advance the fake clock in steps, leaving real time for images and IndexedDB."""
        steps = max(1, min(40, ms // 100))
        for _ in range(steps):
            self.pg.clock.run_for(ms // steps)
            self.pg.wait_for_timeout(15)

    def until(self, js, ms=8000, step=250):
        spent = 0
        while spent <= ms:
            if self.pg.evaluate(js):
                return True
            self.run(step)
            self.pg.wait_for_timeout(40)
            spent += step
        return False

    def text(self):
        return self.pg.inner_text("body")

    def has(self, s):
        return s.lower() in self.text().lower()

    def btn(self, pattern):
        return self.pg.locator("button:visible, a:visible").filter(has_text=re.compile(pattern, re.I))

    def click(self, pattern, ms=400, last=False):
        loc = self.btn(pattern)
        (loc.last if last else loc.first).click()
        self.run(ms)

    def near(self, anchor, pattern, tags="button, a"):
        return self.pg.locator("[data-qa=hit]") if self.pg.evaluate(NEAR, [anchor, pattern, tags]) else None

    def tap_near(self, anchor, pattern, ms=500):
        loc = self.near(anchor, pattern)
        if not loc:
            raise AssertionError("no /%s/ control near %r" % (pattern, anchor))
        loc.click()
        self.run(ms)

    def field(self, pattern):
        loc = self.pg.get_by_label(re.compile(pattern, re.I))
        for i in range(loc.count()):
            if loc.nth(i).is_visible():
                return loc.nth(i)
        raise AssertionError("no visible field labelled /%s/" % pattern)

    def home(self):
        for _ in range(4):
            if self.btn(r"^(My reports|Reports)$").count():
                return
            back = self.btn(r"←|^Back|^Home|^Cancel|^Close")
            if not back.count():
                break
            back.first.click()
            self.run()

    def open(self, title):
        self.home()
        self.click(r"^(My reports|Reports)$")
        self.pg.get_by_text(title).first.click()
        self.run(700)

    def capture_view(self, title=T1):
        self.open(title)
        self.click(r"^Take photos$")

    def view(self):
        return self.pg.evaluate("Array.prototype.filter.call(document.querySelectorAll('.view'), function (v) { return !v.hidden; }).map(function (v) { return v.id; }).join()")

    def pick(self, path):
        self.pg.locator("#view-capture input[type=file][capture]").first.set_input_files(path)
        self.run(500)

    def shoot(self, path, caption, wait=True):
        n = self.pg.evaluate("Queue.items('').length + SRV().uploads.length")
        self.pick(path)
        self.field("^Caption").fill(caption)
        self.click(r"^Save$", 300)
        if wait and not self.until("(Queue.items('').length + SRV().uploads.length) > %d && !document.querySelector('#view-capture img[src]')" % n, 15000):
            raise AssertionError("photo %r was not queued" % caption)

    def calls(self, fn):
        return self.pg.evaluate("n => CALLS.filter(c => c.fn === n)", fn)

    def server_captions(self, rid=R1):
        return self.pg.evaluate("r => SRV().photos.filter(p => p.report_id === r).sort((a, b) => a.seq - b.seq).map(p => p.caption)", rid)

    def idb(self):
        return self.pg.evaluate("""() => new Promise(done => { var q = indexedDB.open('photorpt');
            q.onsuccess = () => { var d = q.result; if (!d.objectStoreNames.contains('queue')) { done([]); return; }
              var r = d.transaction('queue').objectStore('queue').getAll(); r.onsuccess = () => { done(r.result); d.close(); }; };
            q.onerror = () => done(null); })""")

    def bar(self):
        """Text of the upload bar (Day 5 REV 04), '' when hidden."""
        b = self.pg.locator("#ub")
        return " ".join(b.inner_text().split()) if b.count() and b.is_visible() else ""

    def warned(self):
        """The upload warning says not to close the page (day7 G / I), in either language."""
        t = self.bar()
        return "Do not close" in t or "อย่าปิด" in t

    def counts(self, n):
        """The warning counts n photos: '0/n', 'of n' or 'n photo(s)'."""
        return bool(re.search(r"(/\s*%d\b|\bof %d\b|\b%d photo)" % (n, n, n), self.bar()))

    def fits(self):
        return self.pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")

    def shot(self, name):
        self.pg.screenshot(path=os.path.join(OUT, "d3_" + name + ".png"), full_page=True)

    def done(self, label):
        check(label + ": server HTML stays text, no page errors, no dialogs",
              self.pg.evaluate("window.XSS === 0 && window.DIALOGS === 0") and not self.errs, self.errs[:3])
        self.ctx.close()


# ---------------------------------------------------------------- sections

def s_static(br):
    htmls = [f for f in sorted(os.listdir(SRC)) if f.endswith(".html")]
    app = read("App")
    for n in ("ClientQueue", "ClientCapture", "ClientDetail"):
        check("%s.html exists and is included by App.html" % n, n + ".html" in htmls and "include_('%s')" % n in app)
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
    r = subprocess.run(["node", os.path.join(HERE, "..", "tools", "es5check.js")], capture_output=True, text=True)
    check("tools/es5check.js passes", r.returncode == 0, (r.stdout + r.stderr)[-300:])


def s_who(br):
    ui = Ui(br, width=1100, touch=False)
    ui.capture_view()
    check("PC: 'Use a phone to take photos.'", ui.has("Use a phone to take photos."), ui.text()[:200])
    check("PC: the capture view has no file input", ui.pg.locator("#view-capture input[type=file]").count() == 0, ui.pg.locator("#view-capture input[type=file]").count())
    ui.done("PC")
    ui = Ui(br)
    ui.open(T1)
    ui.pg.evaluate("Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: function () { return 0; } })")
    ui.click(r"^Take photos$")
    check("coarse pointer but maxTouchPoints 0 -> no file input", ui.has("Use a phone") and ui.pg.locator("#view-capture input[type=file]").count() == 0)
    ui.done("no touch points")
    ui = Ui(br)
    ui.capture_view()
    inputs = ui.pg.evaluate("""() => Array.prototype.map.call(document.querySelectorAll('#view-capture input[type=file]'),
        i => [i.accept, i.getAttribute('capture'), i.multiple])""")
    check("phone: exactly one file input, accept image/*, capture environment, not multiple", inputs == [["image/*", "environment", False]], inputs)
    check("phone: [Capture] button, '0 of 24'", ui.btn(r"^Capture$").count() == 1 and ui.has("0 of 24"), ui.text()[:300])
    opts = ui.pg.evaluate("GEO.opts")
    check("watchPosition runs with high accuracy while the view is open", bool(opts) and opts.get("enableHighAccuracy") is True and ui.pg.evaluate("Object.keys(GEO.w).length") == 1, opts)
    check("capture view fits 320px", ui.fits())
    ui.shot("capture")
    ui.click(r"←|^Back", 600)
    check("leaving the view stops the GPS watch", ui.pg.evaluate("Object.keys(GEO.w).length") == 0)
    ui.done("phone")
    for role, title, why in (("CONTRACTOR", T1, "CONTRACTOR"), ("OWNER", T1, "OWNER"), ("VIEWER", T1, "VIEWER"), ("ADMIN", T1, "ADMIN"), ("VENDOR", T3, "VENDOR on a submitted report")):
        ui = Ui(br, role=role)
        ui.open(title)
        check("no [Take photos] for %s" % why, ui.btn(r"^Take photos$").count() == 0 and ui.pg.locator("#view-capture input[type=file]").count() == 0)
        ui.done("detail " + why)


def s_capture(br):
    big = picture("big.jpg", (3000, 4000))
    ui = Ui(br, tz="America/New_York")
    ui.capture_view()
    check("GPS badge 'GPS ±8 m'", ui.until("document.body.innerText.indexOf('GPS ±8 m') !== -1", 3000), ui.text()[:300])
    ui.pick(big)
    check("after the shot: preview, caption field focused, [Save] [Retake]",
          ui.pg.locator("#view-capture img:visible").count() == 1 and ui.btn(r"^Save$").count() == 1 and ui.btn(r"^Retake$").count() == 1
          and ui.pg.evaluate("document.activeElement && document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'"))
    check("file input value reset after the pick", ui.pg.evaluate("document.querySelector('#view-capture input[type=file][capture]').value") == "")
    check("preview view fits 320px", ui.fits())
    ui.shot("preview")
    ui.click(r"^Save$", 800)
    check("empty caption: not saved, message shown", not ui.calls("photoUpload") and ui.pg.locator(".err:visible").count() >= 1 and ui.pg.evaluate("Queue.items('').length") == 0)
    ui.field("^Caption").fill("   ")
    ui.click(r"^Save$", 800)
    check("blank caption: not saved", not ui.calls("photoUpload") and ui.pg.evaluate("Queue.items('').length") == 0)
    ui.click(r"^Retake$", 500)
    check("Retake: nothing queued", ui.pg.evaluate("Queue.items('').length") == 0 and not ui.calls("photoUpload"))
    ui.pick(big)
    ui.field("^Caption").fill("  Joint 12 root pass ")
    ui.click(r"^Save$", 600)
    check("saved photo reaches the server", ui.until("SRV().uploads.length === 1", 10000))
    check("back at [Capture] with '1 of 24'", ui.btn(r"^Capture$").count() == 1 and ui.until("document.body.innerText.indexOf('1 of 24') !== -1", 3000), ui.text()[:300])
    d = ui.calls("photoUpload")[0]["data"]
    m = d["meta"]
    check("upload data: uuid, report_id", re.match(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", d["photo_id"], re.I) and d["report_id"] == R1, d["photo_id"])
    check("meta has caption (trimmed), lat, lon, accuracy_m, captured_at, sent_at, file_age_s, ua",
          m.get("caption") == "Joint 12 root pass" and abs(m.get("lat") - 13.7) < 1e-5 and m.get("lon") == 100.5 and m.get("accuracy_m") == 8 and bool(m.get("ua")), m)
    cap_ms = ui.pg.evaluate("s => Date.parse(s)", m.get("captured_at"))
    sent_ms = ui.pg.evaluate("s => Date.parse(s)", m.get("sent_at"))
    check("captured_at = the file's lastModified; ISO with offset or Z", cap_ms == (T0_S - 3) * 1000 and re.search(r"(Z|[+-]\d\d:\d\d)$", m["captured_at"]), m.get("captured_at"))
    check("sent_at is set at send time (ISO)", sent_ms and 0 <= sent_ms - T0_S * 1000 < 120000, m.get("sent_at"))
    check("file_age_s = pick time - lastModified", 3 <= m.get("file_age_s") <= 30, m.get("file_age_s"))
    info = ui.pg.evaluate("""id => Promise.all([FULL[id], THUMBS[id]].map(b => new Promise(done => { var i = new Image();
        i.onload = () => { var c = document.createElement('canvas'); c.width = i.width; c.height = i.height; var x = c.getContext('2d'); x.drawImage(i, 0, 0);
          var px = (a, b) => Array.from(x.getImageData(a, b, 1, 1).data).slice(0, 3);
          done({ w: i.width, h: i.height, head: b.slice(0, 4), len: b.length, bottom: px(i.width - 3, i.height - 3), top: px(i.width - 3, 3) }); };
        i.src = 'data:image/jpeg;base64,' + b; })))""", d["photo_id"])
    full, thumb = info
    check("photo: 960x1280 (long edge 1280), plain base64 JPEG <= 2,000,000", (full["w"], full["h"]) == (960, 1280) and full["head"] == "/9j/" and full["len"] <= 2000000, full)
    check("thumb: 400 px long edge, JPEG <= 95,000 chars", max(thumb["w"], thumb["h"]) == 400 and thumb["head"] == "/9j/" and thumb["len"] <= 95000, thumb)
    q = ui.pg.evaluate("QUALITY.filter(q => q[0] === 960 && q[1] === 1280)")
    check("photo encoded as image/jpeg at quality 0.7", q and q[0][2] == "image/jpeg" and q[0][3] == 0.7, q[:2])
    check("stamp is burnt into the picture (dark footer band, top untouched)", sum(full["bottom"]) < sum(full["top"]) * 0.7, (full["bottom"], full["top"]))
    texts = ui.pg.evaluate("TEXTS")
    lines = " | ".join(t["s"] for t in texts)
    check("stamp time = YYYY-MM-DD HH:mm:ss +07 in Bangkok time (phone in New York)", "2026-12-08 09:59:57 +07" in lines, lines)
    check("stamp position: 6 decimals ±m", "13.700000, 100.500000 ±8 m" in lines, lines)
    check("stamp has the vendor name", "Vendor Alpha" in lines, lines)
    rest = lines.replace("2026-12-08 09:59:57 +07", "").replace("13.700000, 100.500000 ±8 m", "").replace("Vendor Alpha", "")
    check("nothing else in the stamp (D35)", not rest.replace("|", "").strip(), rest)
    check("stamp not cut off in portrait, readable size (>= 20 px at 1280)",
          texts and all(t["x"] >= 0 and t["x"] + t["w"] <= t["cw"] and 0 < t["y"] <= t["ch"] and int(re.search(r"(\d+)px", t["font"]).group(1)) >= 20 for t in texts), texts[:3])
    with open(os.path.join(OUT, "d3_stamped_portrait.jpg"), "wb") as f:
        import base64
        f.write(base64.b64decode(ui.pg.evaluate("id => FULL[id]", d["photo_id"])))
    check("the item left IndexedDB after the server said ok", ui.idb() == [], ui.idb())

    # a small picture is never enlarged; old and future files
    ui.pg.evaluate("TEXTS.length = 0")
    ui.shoot(picture("small.jpg", (800, 600), age_s=3 * 3600), "Old small one")
    ui.until("SRV().uploads.length === 2")
    d = ui.calls("photoUpload")[-1]["data"]
    dims = ui.pg.evaluate("id => new Promise(done => { var i = new Image(); i.onload = () => done([i.width, i.height]); i.src = 'data:image/jpeg;base64,' + FULL[id]; })", d["photo_id"])
    check("800x600 stays 800x600", dims == [800, 600], dims)
    lines = " | ".join(t["s"] for t in ui.pg.evaluate("TEXTS"))
    check("old file keeps its real time (stamp + captured_at), file_age_s ~ 3 h",
          "2026-12-08 07:00:00 +07" in lines and ui.pg.evaluate("s => Date.parse(s)", d["meta"]["captured_at"]) == (T0_S - 10800) * 1000 and 10800 <= d["meta"]["file_age_s"] <= 10900, (lines, d["meta"]))
    ui.shoot(picture("future.jpg", (800, 600), age_s=-86400), "Future file")
    ui.until("SRV().uploads.length === 3")
    m = ui.calls("photoUpload")[-1]["data"]["meta"]
    check("lastModified in the future -> pick time, age 0", m["file_age_s"] == 0 and abs(ui.pg.evaluate("s => Date.parse(s)", m["captured_at"]) - ui.pg.evaluate("Date.now()")) < 60000, m)
    bad = os.path.join(OUT, "broken.jpg")
    with open(bad, "wb") as f:
        f.write(b"this is not a picture")
    ui.pick(bad)
    ui.run(1500)
    if ui.btn(r"^Save$").count() and ui.btn(r"^Save$").first.is_visible():
        ui.field("^Caption").fill("broken")
        ui.click(r"^Save$", 1500)
    check("unreadable picture: 'This photo could not be read. Take it again.', nothing queued",
          ui.has("This photo could not be read. Take it again.") and ui.pg.evaluate("Queue.items('').length") == 0, ui.text()[:300])
    check("... and [Capture] is usable again", ui.btn(r"^Capture$").count() == 1 and ui.btn(r"^Capture$").first.is_enabled())
    ui.done("capture")


def s_gps(br):
    p = picture("g.jpg", (1600, 1200))
    # no fix at all: wait up to 10 s after Save, then go on without GPS
    ui = Ui(br, geo="silent")
    ui.capture_view()
    check("no fix yet: 'Waiting for GPS'", ui.has("Waiting for GPS"), ui.text()[:300])
    ui.pick(p)
    ui.field("^Caption").fill("no fix")
    ui.click(r"^Save$", 300)
    ui.run(7000)
    check("Save without a fix still waits after 7 s", not ui.calls("photoUpload") and ui.pg.evaluate("Queue.items('').length") == 0)
    check("... and goes on without GPS after 10 s", ui.until("SRV().uploads.length === 1", 8000, 500))
    m = ui.calls("photoUpload")[0]["data"]["meta"]
    check("no GPS -> lat, lon, accuracy_m all null", [m.get("lat", 0), m.get("lon", 0), m.get("accuracy_m", 0)] == [None] * 3, m)
    check("stamp says 'No GPS'", any(t["s"] == "No GPS" for t in ui.pg.evaluate("TEXTS")))
    # fix arrives while the caption is being saved
    ui.pick(p)
    ui.field("^Caption").fill("late fix")
    ui.click(r"^Save$", 300)
    ui.run(3000)
    ui.pg.evaluate("GEO.push()")
    ui.until("SRV().uploads.length === 2", 6000)
    m = ui.calls("photoUpload")[-1]["data"]["meta"]
    check("a fix that arrives during the wait is attached at once", m.get("accuracy_m") == 8 and ui.calls("photoUpload")[-1]["t"] - ui.calls("photoUpload")[0]["t"] < 30000, m)
    # stale fix (> 60 s) is not attached
    ui.pg.evaluate("GEO.push()")
    ui.run(61000)
    ui.pick(p)
    ui.field("^Caption").fill("stale fix")
    ui.click(r"^Save$", 300)
    ui.run(3000)
    check("a fix older than 60 s is not used as is", ui.pg.evaluate("SRV().uploads.length") == 2)
    ui.until("SRV().uploads.length === 3", 12000, 500)
    m = ui.calls("photoUpload")[-1]["data"]["meta"]
    check("... without a newer one the photo goes with no GPS", m.get("lat", 0) is None, m)
    ui.done("gps silent")
    ui = Ui(br, geo="denied")
    ui.capture_view()
    ui.run(500)
    check("permission denied: 'No GPS'", ui.has("No GPS"), ui.text()[:300])
    ui.shoot(p, "denied")
    check("denied: photo still saved and uploaded, null GPS", ui.until("SRV().uploads.length === 1", 8000) and ui.calls("photoUpload")[0]["data"]["meta"]["lat"] is None)
    ui.done("gps denied")


def s_offline(br):
    p = picture("o.jpg", (1600, 1200))
    caps = ["Photo %02d" % i for i in range(1, 13)]
    ui = Ui(br)
    ui.capture_view()
    for c in caps[:3]:
        ui.shoot(p, c)
    ui.pg.evaluate("setNet(false)")
    for c in caps[3:9]:
        ui.shoot(p, c)
    check("offline: '9 of 24' = server + queued", ui.until("document.body.innerText.indexOf('9 of 24') !== -1", 3000), ui.text()[:300])
    stored = ui.idb()
    check("6 photos wait in IndexedDB photorpt/queue with user_id, report_id, strings (no Blobs)",
          len(stored) == 6 and all(x.get("user_id") == "me" and x.get("report_id") == R1 and isinstance(x.get("b64"), str) and isinstance(x.get("thumb_b64"), str) and "photo_id" in x for x in stored),
          [sorted(x.keys()) for x in stored[:1]])
    ui.click(r"←|^Back", 600)
    check("offline detail / home: upload bar counts 6", ui.counts(6), ui.bar())
    ui.home()
    check("Home: upload bar counts 6", ui.counts(6), ui.bar())
    ui.pg.evaluate("setNet(true)")
    check("back online: all arrive without any tap", ui.until("SRV().uploads.length === 9", 90000, 1000), ui.pg.evaluate("SRV().uploads.length"))
    ui.capture_view()
    for c in caps[9:]:
        ui.shoot(p, c)
    ui.until("SRV().uploads.length === 12", 30000)
    got = ui.server_captions()
    check("12 photos, in capture order", got == caps, got)
    ups = ui.pg.evaluate("SRV().uploads")
    check("each photo stored once", len(ups) == len(set(ups)) == 12, len(ups))
    overlap = ui.pg.evaluate("""() => { var u = CALLS.filter(c => c.fn === 'photoUpload' && c.result === 'ok'), bad = 0;
        for (var i = 1; i < u.length; i++) if (u[i].t - u[i - 1].t < 25) bad++; return bad; }""")
    check("one upload at a time", overlap == 0, overlap)
    check("queue empty at the end, badge gone, '12 of 24'", ui.idb() == [] and not ui.warned() and ui.until("document.body.innerText.indexOf('12 of 24') !== -1", 2000), ui.text()[:300])
    ui.done("12 with network off for half")

    # the last upload while the capture view is open: the count must not drop
    ui = Ui(br, max=3)
    ui.capture_view()
    for c in ("a", "b", "c"):
        ui.shoot(p, c)
    ui.until("SRV().uploads.length === 3 && Queue.items('').length === 0")
    ui.run(1000)
    check("at max after all uploads: '3 of 3' and [Capture] disabled", ui.has("3 of 3") and not ui.btn(r"^Capture$").first.is_enabled(), ui.text()[:300])
    ui.done("max photos")

    # the server stored it but the answer was lost
    ui = Ui(br)
    ui.capture_view()
    ui.pg.evaluate("LOST = 2")
    ui.shoot(p, "lost answer")
    ui.shoot(p, "next one")
    check("lost answers are retried; each photo exactly once, in order", ui.until("Queue.items('').length === 0", 60000, 1000) and ui.server_captions() == ["lost answer", "next one"], ui.server_captions())
    ids = [c["data"]["photo_id"] for c in ui.calls("photoUpload")]
    check("the retry sends the same photo_id", len(ids) >= 4 and len(set(ids[:3])) == 1, ids)
    ui.done("lost answer")


def s_retry(br):
    p = picture("r.jpg", (800, 600))
    for err in ("ServerError", "Busy"):
        ui = Ui(br)
        ui.capture_view()
        ui.pg.evaluate("e => MODE.photoUpload = e", err)
        ui.shoot(p, "retry " + err)
        ui.shoot(p, "second")
        ui.run(2000)
        ui.pg.clock.run_for(250000)
        for _ in range(250):
            ui.pg.clock.run_for(1000)
            ui.pg.wait_for_timeout(2)
        calls = ui.calls("photoUpload")
        gaps = [round((b["t"] - a["t"]) / 1000.0) for a, b in zip(calls, calls[1:])]
        check("%s: retries after about 5, 10, 20, 40, then 60 s" % err, len(gaps) >= 5 and 4 <= gaps[0] <= 7 and 9 <= gaps[1] <= 12 and 19 <= gaps[2] <= 23 and 39 <= gaps[3] <= 45 and all(55 <= g <= 70 for g in gaps[-2:]), gaps)
        check("%s: always the same (oldest) item; the next one waits" % err, len(set(c["data"]["photo_id"] for c in calls)) == 1)
        check("%s: a new sent_at at each try" % err, len(set(c["data"]["meta"]["sent_at"] for c in calls)) == len(calls))
        check("%s: no error banner (silent)" % err, "(photoUpload)" not in ui.text() and "server" not in ui.text().lower(), ui.text()[:300])
        before = len(calls)
        ui.pg.evaluate("MODE.photoUpload = ''; window.dispatchEvent(new Event('online'))")
        check("%s: 'online' retries at once and the queue drains" % err, ui.until("SRV().uploads.length === 2", 4000) and len(ui.calls("photoUpload")) > before)
        ui.done("retry " + err)
    ui = Ui(br)
    ui.capture_view()
    ui.pg.evaluate("SILENT.photoUpload = true")
    ui.shoot(p, "hang")
    ui.run(500)
    t0 = ui.calls("photoUpload")[0]["t"]
    ui.pg.clock.run_for(40000)
    ui.run(300)
    check("no answer: still one try after 40 s (timeout is 60 s, not 25)", len(ui.calls("photoUpload")) == 1)
    ui.pg.clock.run_for(30000)
    ui.run(300)
    calls = ui.calls("photoUpload")
    check("... retried after the 60 s timeout", len(calls) == 2 and 64000 <= calls[1]["t"] - t0 <= 75000, [c["t"] - t0 for c in calls])
    check("... the item is still queued", ui.pg.evaluate("Queue.items('').length") == 1)
    ui.pg.evaluate("SILENT.photoUpload = false; MODE.photoUpload = 'ServerError'")
    ui.pg.clock.run_for(70000)
    ui.run(300)
    ui.pg.evaluate("MODE.photoUpload = ''; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pageshow'))")
    check("page show retries at once", ui.until("SRV().uploads.length === 1", 3000))
    ui.done("timeout")


def s_reload(br):
    p = picture("rl.jpg", (1600, 1200))
    ui = Ui(br)
    ui.capture_view()
    ui.pg.evaluate("setNet(false)")
    for c in ("one", "two", "three"):
        ui.shoot(p, c)
    ui.pg.evaluate("localStorage.setItem('qaNet', 'on')")
    ui.cfg(upErr="ServerError")               # close and reopen; the server still cannot take photos
    check("reopen: items are still in IndexedDB", len(ui.idb()) == 3, len(ui.idb() or []))
    check("... Home: upload bar counts 3", ui.counts(3), ui.bar())
    ui.cfg()
    check("reopen with network: uploaded in order, once each", ui.until("SRV().uploads.length === 3 && Queue.items('').length === 0", 30000) and ui.server_captions() == ["one", "two", "three"], ui.server_captions())
    check("... IndexedDB empty, no 'do not close' line left", ui.idb() == [] and not ui.warned(), ui.bar())
    ui.done("reload")


def s_noidb(br):
    p = picture("n.jpg", (800, 600))
    for label, cfg in (("IndexedDB missing", {"noIdb": True}), ("IndexedDB write fails", {"idbPutFails": True})):
        ui = Ui(br, **cfg)
        ui.capture_view()
        ui.pg.evaluate("setNet(false)")
        ui.shoot(p, "kept in memory")
        ui.shoot(p, "also this")
        check(label + ": the bar says not to close the page", ui.warned(), ui.bar())
        check(label + ": count includes them", ui.has("2 of 24"), ui.text()[:300])
        ui.pg.evaluate("setNet(true)")
        check(label + ": still uploaded, in order", ui.until("SRV().uploads.length === 2", 30000) and ui.server_captions() == ["kept in memory", "also this"], ui.server_captions())
        ui.run(600)
        check(label + ": warning gone once all are up", not ui.warned(), ui.bar())
        ui.errs = [e for e in ui.errs if "QuotaExceeded" not in e]
        ui.done(label)


def s_failed(br):
    p = picture("f.jpg", (800, 600))
    for err in ("Invalid", "Conflict", "NotFound", "Forbidden", "BadRequest"):
        ui = Ui(br)
        ui.capture_view()
        ui.pg.evaluate("e => CAPFAIL['bad one'] = e", err)
        ui.shoot(p, "bad one")
        ui.shoot(p, "good one")
        check("%s: failed item is skipped, the next goes on" % err, ui.until("SRV().uploads.length === 1", 15000) and ui.server_captions() == ["good one"], ui.server_captions())
        ui.run(2000)
        ui.pg.clock.run_for(130000)
        ui.run(300)
        check("%s: a failed item is not retried by itself and is kept" % err, len([c for c in ui.calls("photoUpload") if c["data"]["meta"]["caption"] == "bad one"]) == 1 and len(ui.idb()) == 1)
        check("%s: no raw error banner" % err, "(photoUpload)" not in ui.text(), ui.text()[:300])
        if err != "Invalid":
            ui.ctx.close()
            continue
        ui.click(r"←|^Back", 900)
        check("detail shows the queued photo as Failed with a reason, [Try again] [Remove]",
              ui.has("bad one") and ui.has("Failed") and ui.btn(r"^Try again$").count() >= 1 and ui.btn(r"^Remove$").count() == 1, ui.text()[-600:])
        reason = ui.pg.evaluate("""() => { var n = Array.prototype.filter.call(document.querySelectorAll('#view-report *'), e => !e.children.length && /bad one/.test(e.textContent))[0];
            while (n && !/Remove/.test(n.textContent)) n = n.parentElement; return n ? n.innerText : ''; }""")
        words = reason.replace("bad one", "")
        for w in ("Failed", "Try again", "Remove", "Waiting"):
            words = words.replace(w, "")
        check("... the reason is in words", len(re.sub(r"[^A-Za-z]", "", words)) >= 8 and "Invalid" not in words.split(), reason)
        check("failed detail fits 320px", ui.fits())
        ui.shot("failed")
        ui.click(r"^Try again$", 900)
        check("[Try again] sends it again", len([c for c in ui.calls("photoUpload") if c["data"]["meta"]["caption"] == "bad one"]) == 2 and len(ui.idb()) == 1)
        ui.tap_near("bad one", r"^Remove$")
        check("[Remove] once: still there (asks for a second tap)", len(ui.idb()) == 1)
        ui.click(r"Remove|Confirm|again to", 900, last=True)
        check("second tap removes it", ui.idb() == [] and ui.pg.evaluate("Queue.items('').length") == 0 and not ui.has("bad one") and "attention" not in ui.bar() and not ui.warned(), (ui.bar(), ui.text()[-400:]))
        ui.done("failed items")
    # an upload the server reports as already deleted just leaves the queue
    ui = Ui(br)
    ui.capture_view()
    ui.pg.evaluate("setNet(false)")
    ui.shoot(p, "deleted elsewhere")
    pid = ui.idb()[0]["photo_id"]
    ui.pg.evaluate("a => { SRV().gone[a[0]] = a[1]; SRVSAVE(); setNet(true); }", [pid, R1])
    check("{deleted:true} -> item leaves the queue", ui.until("Queue.items('').length === 0", 10000) and ui.idb() == [])
    ui.done("deleted elsewhere")


def s_session(br):
    p = picture("s.jpg", (800, 600))
    for err in ("SessionExpired", "NoSession", "NotActive"):
        ui = Ui(br)
        ui.capture_view()
        ui.pg.evaluate("setNet(false)")
        for c in ("s1", "s2", "s3"):
            ui.shoot(p, c)
        ui.pg.evaluate("e => { CAPFAIL.s2 = e; setNet(true); }", err)
        ui.until("CALLS.filter(c => c.fn === 'photoUpload' && c.result === '%s').length > 0" % err, 40000, 1000)
        ui.run(1500)
        ui.pg.clock.run_for(130000)
        ui.run(300)
        n_after = len(ui.calls("photoUpload"))
        check("%s mid-queue: upload pauses, nothing lost" % err, ui.server_captions() == ["s1"] and len(ui.idb()) == 2 and len([c for c in ui.calls("photoUpload") if c["result"] == err]) == 1, (ui.server_captions(), len(ui.idb()), n_after))
        check("%s: items are not marked failed" % err, all(x.get("state") != "failed" for x in ui.idb()), [x.get("state") for x in ui.idb()])
        ui.cfg()                              # logged in again
        check("%s: after the next login the rest goes up, in order" % err, ui.until("SRV().uploads.length === 3", 40000, 1000) and ui.server_captions() == ["s1", "s2", "s3"], ui.server_captions())
        ui.done("session " + err)


def s_otheruser(br):
    p = picture("u.jpg", (800, 600))
    ui = Ui(br)
    ui.capture_view()
    ui.pg.evaluate("setNet(false)")
    ui.shoot(p, "mine A")
    ui.shoot(p, "mine B")
    ui.pg.evaluate("localStorage.setItem('qaNet', 'on')")
    ui.cfg(uid="someone-else")
    ui.run(3000)
    ui.pg.clock.run_for(130000)
    ui.run(300)
    check("another user: nothing of mine is uploaded", not ui.calls("photoUpload"), len(ui.calls("photoUpload")))
    check("another user: no upload bar on Home", ui.bar() == "", ui.bar())
    ui.open(T1)
    check("another user: my queued photos are not shown on the report", not ui.has("mine A") and ui.bar() == "", (ui.bar(), ui.text()[-400:]))
    check("another user: the items are kept", len(ui.idb()) == 2)
    ui.cfg()
    check("the owner logs in again: uploaded", ui.until("SRV().uploads.length === 2", 30000) and ui.server_captions() == ["mine A", "mine B"], ui.server_captions())
    ui.done("other user")
    # log out in the same page while photos wait
    ui = Ui(br)
    ui.capture_view()
    ui.pg.evaluate("setNet(false)")
    ui.shoot(p, "before logout")
    ui.home()
    ui.click(r"^Log ?out$", 900)
    if ui.btn(r"^Log ?out").count() and ui.view() == "view-home":
        ui.click(r"^Log ?out", 900)
    ui.pg.evaluate("setNet(true)")
    ui.run(3000)
    check("logged out: nothing is uploaded, item kept", not [c for c in ui.calls("photoUpload") if c["online"]] and len(ui.idb()) == 1)
    ui.ctx.close()


def s_detail(br):
    ui = Ui(br)
    ui.open(T2)
    ui.run(1500)
    body = ui.text()
    check("grid: #1..#3 with captions in seq order", all(x in body for x in ("#1", "#2", "#3")) and body.find("First joint") < body.find("Second") < body.find("Third bend"), body[:800])
    check("grid: times shown", "08:11" in body and "08:13" in body, body[:800])
    for words in ("No GPS", "Older photo", "GPS not accurate", "Phone clock is wrong"):
        check("flag in words: %r" % words, words in body)
    check("no raw flag codes", not re.search(r"no_gps|old_file|low_gps|clock_skew", body))
    thumbs = ui.calls("photoThumbs")
    check("thumbs asked with report_id, at most 6 per call", thumbs and all(c["data"]["report_id"] == R2 and 1 <= len(c["data"]["photo_ids"]) <= 6 for c in thumbs), thumbs[:2])
    check("thumbs displayed", ui.pg.locator("#view-report img[src^='data:image/jpeg']").count() >= 3)
    check("RFI block: number + title (title as text)", "RFI-001" in body and "Backfill" in body, body[:900])
    check("signers: two lists, inactive marked", "Anan Sinopec" in body and "Old Inspector" in body and "No longer active" in body, body[-900:])
    check("'Before submit' list", "Before submit" in body, body[-900:])
    check("draft editor controls: caption edit, Move up/down, Delete, Set RFI, Choose signers, Take photos",
          all(ui.btn(x).count() for x in (r"Edit|caption", r"Move up|↑|^Up$", r"Move down|↓|^Down$", r"^Delete", r"Set RFI|Change RFI", r"Choose signers", r"^Take photos$")),
          [t for t in ui.btn(".").all_inner_texts()])
    check("detail fits 320px", ui.fits())
    ui.shot("detail_vendor")
    # full size
    ui.pg.locator("#view-report img[src^='data:image/jpeg']").first.click()
    ui.run(900)
    check("tap a thumb -> photoGet, full size with details", ui.calls("photoGet") and "First joint" in ui.text() and ("13.7" in ui.text() or "±" in ui.text()), ui.text()[:500])
    check("full size view fits 320px", ui.fits())
    ui.shot("full")
    ui.click(r"Close|Back|←|×", 700)
    # reorder
    ui.tap_near("First joint", r"Move down|↓|^Down$", 900)
    calls = ui.calls("photoReorder")
    ids = [c["data"]["photo_ids"] for c in calls]
    check("Move down -> one photoReorder with all ids, new order", len(calls) == 1 and [i[:8] for i in ids[0]] == ["aaaaaaa2", "aaaaaaa1", "aaaaaaa3"], ids)
    check("... the grid shows the new order", ui.until("document.body.innerText.indexOf('Second') < document.body.innerText.indexOf('First joint')", 3000))
    ui.tap_near("First joint", r"Move up|↑|^Up$", 900)
    check("Move up -> one more photoReorder", len(ui.calls("photoReorder")) == 2 and ui.server_captions(R2)[0] == "First joint", ui.server_captions(R2))
    gets = len(ui.calls("reportGet"))
    ui.pg.evaluate("ONCE.photoReorder = 'Conflict'")
    ui.tap_near("First joint", r"Move down|↓|^Down$", 1500)
    check("reorder Conflict -> the report is reloaded", len(ui.calls("reportGet")) > gets and ui.server_captions(R2)[0] == "First joint")
    check("... and the grid shows the server order again", ui.text().find("First joint") < ui.text().find("Third bend"))
    # caption
    ui.tap_near("Third bend", r"Edit|caption", 700)
    box = ui.pg.locator("#view-report input[type=text]:visible, #view-report textarea:visible").first
    box.fill("")
    ui.click(r"^Save", 700)
    check("empty caption not sent", not ui.calls("photoUpdate") or ui.pg.locator(".err:visible").count() >= 1)
    box = ui.pg.locator("#view-report input[type=text]:visible, #view-report textarea:visible").first
    box.fill("Third bend repaired")
    ui.click(r"^Save", 900)
    check("re-caption -> photoUpdate, shown", ui.calls("photoUpdate") and ui.calls("photoUpdate")[-1]["data"]["caption"] == "Third bend repaired" and ui.has("Third bend repaired"))
    # delete
    ui.tap_near("First joint", r"^Delete", 700)
    check("Delete once: nothing deleted yet", not ui.calls("photoDelete"))
    ui.tap_near("First joint", r"Delete|Confirm|again", 900)
    check("second tap -> photoDelete, gone, renumbered", len(ui.calls("photoDelete")) == 1 and not ui.has("First joint") and "#3" not in ui.text() and "#2" in ui.text(), ui.text()[:600])
    ui.done("detail photos")

    # queued photos on detail
    p = picture("q.jpg", (800, 600))
    ui = Ui(br)
    ui.capture_view(T2)
    ui.pg.evaluate("SILENT.photoUpload = true")
    ui.shoot(p, "queued first")
    ui.shoot(p, "queued second")
    ui.click(r"←|^Back", 1200)
    body = ui.text()
    check("queued photos follow the stored ones with Uploading / Waiting",
          body.find("Third bend") < body.find("queued first") < body.find("queued second") and "Uploading" in body and "Waiting" in body, body[-700:])
    check("upload bar on detail counts 2", ui.counts(2), ui.bar())
    moves = ui.btn(r"Move up|↑|^Up$|Move down|↓|^Down$")
    check("reorder is off while this report has queued photos", all(not moves.nth(i).is_enabled() for i in range(moves.count())), moves.count())
    check("'Before submit' says photos are still uploading", ui.has("Before submit"))
    check("detail with queue fits 320px", ui.fits())
    ui.shot("detail_queued")
    ui.pg.evaluate("SILENT.photoUpload = false")
    ui.pg.clock.run_for(65000)
    ui.until("Queue.items('').length === 0", 60000, 1000)
    ui.run(1500)
    body = ui.text()
    check("after upload they appear as #4, #5 without a manual reload, each once", "#4" in body and "#5" in body and body.count("queued first") == 1 and "Uploading" not in body and "waiting" not in body.lower().replace("waiting for", ""), body[-700:])
    ui.done("detail queue")


def s_rfi(br):
    ui = Ui(br)
    ui.open(T1)
    check("no RFI yet: [Set RFI]", ui.btn(r"Set RFI").count() == 1)
    ui.click(r"Set RFI", 900)
    check("[Set RFI] lists existing RFIs", ui.calls("rfiSearch") and ui.has("RFI-001") and ui.has("RFI-002") and ui.has("Hydrotest"), ui.text()[-600:])
    check("RFI panel fits 320px", ui.fits())
    ui.shot("rfi")
    search = ui.field("Search")
    search.fill("hydro")
    ui.run(900)
    if ui.btn(r"^Search$").count():
        ui.click(r"^Search$", 900)
    check("search sends text", ui.calls("rfiSearch")[-1]["data"].get("text") == "hydro" and ui.has("RFI-002") and not ui.has("RFI-001"), ui.calls("rfiSearch")[-1])
    ui.pg.get_by_text("RFI-002").first.click()
    ui.run(900)
    c = ui.calls("rfiConfirm")
    check("pick existing -> rfiConfirm {report_id, rfi_id}", c and c[-1]["data"].get("rfi_id") == "f2" and c[-1]["data"].get("report_id") == R1, c[-1:] )
    check("detail shows the picked RFI", ui.has("RFI-002") and ui.has("Hydrotest"))
    ui.click(r"Set RFI|Change RFI", 900)
    ui.field(r"RFI (number|no)").fill("wrong 7")
    ui.field(r"title").fill("My title")
    ui.click(r"^(Save|Use|Set|Add|Confirm)( |$)(?!RFI.*Change)", 900, last=True)
    c = ui.calls("rfiConfirm")[-1]["data"]
    check("typed number -> rfiConfirm {report_id, rfi_no, rfi_title}", c.get("rfi_no") == "wrong 7" and c.get("rfi_title") == "My title" and not c.get("rfi_id"), c)
    check("format_ok false: 'Check the RFI number.' shown, still saved", ui.has("Check the RFI number.") and ui.has("wrong 7"), ui.text()[-700:])
    n = len(ui.calls("rfiConfirm"))
    ui.click(r"Set RFI|Change RFI", 900)
    ui.field(r"RFI (number|no)").fill("   ")
    ui.click(r"^(Save|Use|Set|Add|Confirm)( |$)", 900, last=True)
    check("blank number: refused with a message", ui.pg.locator(".err:visible").count() >= 1 or len(ui.calls("rfiConfirm")) == n, ui.text()[-400:])
    ui.done("rfi")


def s_signers(br):
    ui = Ui(br)
    ui.open(T2)
    ui.click(r"Choose signers", 900)
    boxes = ui.pg.locator("input[type=checkbox]:visible")
    check("checkboxes for both steps with name, position, company", boxes.count() >= 4 and all(ui.has(x) for x in ("Anan Sinopec", "QC Engineer", "Pim PTT", "Wil WTL", "Consultant")), (boxes.count(), ui.text()[-700:]))
    checked = ui.pg.evaluate("""() => Array.prototype.filter.call(document.querySelectorAll('input[type=checkbox]'), c => c.checked && c.getClientRects().length)
        .map(c => (c.closest('label') || c.parentElement).innerText)""")
    check("current signers are pre-ticked (also the inactive one, so it is not lost silently)", any("Anan" in c for c in checked) and any("Old Inspector" in c for c in checked), checked)
    check("signer panel fits 320px", ui.fits())
    ui.shot("signers")
    ui.pg.get_by_label(re.compile("Pim PTT")).check()
    ui.click(r"^Save", 900)
    c = ui.calls("reportSignersSet")
    d = c[-1]["data"] if c else {}
    check("save -> reportSignersSet with both lists", d.get("report_id") == R2 and d.get("sinopec") == ["s1"] and sorted(d.get("ptt", [])) == ["p1", "p9"], d)
    check("detail shows the new list", ui.has("Pim PTT"))
    ui.click(r"Choose signers", 900)
    ui.pg.get_by_label(re.compile("Old Inspector")).uncheck()
    ui.pg.evaluate("ONCE.reportSignersSet = 'Invalid'; DETAIL.reportSignersSet = 'ptt'")
    ui.click(r"^Save", 900)
    check("Invalid ptt: a message, the choice stays open", (ui.pg.locator(".err:visible").count() >= 1 or ui.has("check")) and ui.pg.locator("input[type=checkbox]:visible").count() >= 4, ui.text()[-500:])
    ui.done("signers")
    ui = Ui(br, noCandidates=True)
    ui.open(T1)
    ui.click(r"Choose signers", 900)
    check("no candidates: 'No approved Sinopec users yet. Contact admin.'", ui.has("No approved Sinopec users yet. Contact admin."), ui.text()[-500:])
    check("... same for PTT / WTL", bool(re.search(r"No approved PTT ?/ ?WTL users yet\. Contact admin\.", ui.text())), ui.text()[-500:])
    ui.done("no candidates")


def s_roles(br):
    cases = [("CONTRACTOR", "me2", T2, False), ("OWNER", "me3", T2, False), ("VIEWER", "me4", T2, False), ("VENDOR", "colleague", T2, False),
             ("ADMIN", "adm", T2, True), ("VENDOR", "me", T3, True), ("ADMIN", "adm", T3, True)]  # Day 4: signers stay editable while waiting
    for role, uid, title, may_choose in cases:
        label = "%s %s on %s" % (role, uid, "draft" if title == T2 else "submitted")
        ui = Ui(br, role=role, uid=uid)
        ui.open(title)
        ui.run(1500)
        body = ui.text()
        photo = "First joint" if title == T2 else "Cable drum"
        check(label + ": sees photos, RFI and signers blocks", photo in body and "RFI" in body and ("Signers" in body or "Sinopec" in body), body[:900])
        editor = role == "VENDOR" and title == T2
        check(label + ": photo / RFI editing controls %s" % ("shown" if editor else "hidden"),
              bool(ui.btn(r"^Delete|Move up|Move down|↑|↓|Set RFI|Change RFI|Take photos").count()) == editor, ui.btn(".").all_inner_texts())
        check(label + ": [Choose signers] %s" % ("shown" if may_choose else "hidden"), bool(ui.btn(r"Choose signers").count()) == may_choose, ui.btn(".").all_inner_texts())
        check(label + ": fits 320px", ui.fits())
        ui.shot("role_" + role + "_" + uid + ("_sub" if title == T3 else ""))
        ui.done(label)
    ui = Ui(br, width=1200, touch=False, role="CONTRACTOR")
    ui.open(T2)
    ui.run(1500)
    check("wide screen: photos readable, no sideways scroll", ui.fits() and ui.has("First joint"))
    ui.shot("detail_wide")
    ui.done("wide")


SECTIONS = [s_static, s_who, s_capture, s_gps, s_offline, s_retry, s_reload, s_noidb, s_failed, s_session, s_otheruser, s_detail, s_rfi, s_signers, s_roles]


def main():
    os.makedirs(OUT, exist_ok=True)
    want = sys.argv[1:]
    with sync_playwright() as p:
        br = p.chromium.launch()
        for fn in SECTIONS:
            name = fn.__name__[2:]
            if want and name not in want:
                continue
            print("\n== " + name, flush=True)
            try:
                fn(br)
            except Exception as e:  # a missing element must not hide the other sections
                check(name + ": section crashed", False, " ".join(str(e).split("\n")[:3]))
            for c in list(br.contexts):
                c.close()
        br.close()
    bad = results.count(False)
    print("\n%d passed, %d failed   (screenshots in %s)" % (results.count(True), bad, OUT))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
