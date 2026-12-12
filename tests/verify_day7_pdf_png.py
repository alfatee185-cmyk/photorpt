#!/Users/tp/miniconda3/bin/python3
"""
Draw the PDF layout items (from verify_day7_pdf.js, fake Slides) with the real IBM Plex Sans Thai (Google Fonts)
and check with real glyph widths that no line would wrap or leave the page. PNGs are for comparing by eye with
the mockup. Photos and signatures are generated here; nothing from the mockup is used.

Run: /Users/tp/miniconda3/bin/python3 tests/verify_day7_pdf_png.py [out_dir]     (needs network for the font)
Not proven: Google Slides' own line height, wrapping and PDF export.
"""
import glob
import json
import os
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tempfile.gettempdir(), "photorpt_pdf_look")

PAGE = r"""<!doctype html><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;700&display=block" rel="stylesheet">
<style>html,body{margin:0;background:#fff}#pg{position:relative;width:595px;height:842px;overflow:hidden}
#pg>*{position:absolute;box-sizing:border-box;margin:0}.t{font-family:'IBM Plex Sans Thai';white-space:pre-wrap;overflow-wrap:anywhere;line-height:normal}</style>
<div id="pg"></div>"""

DRAW = r"""(els) => {
  const pg = document.getElementById('pg'); pg.innerHTML = '';
  const add = (css, html, cls) => { const d = document.createElement('div'); d.style.cssText = css; d.innerHTML = html || ''; if (cls) d.className = cls; pg.appendChild(d); return d; };
  const box = (e) => `left:${e.l}px;top:${e.t}px;width:${e.w}px;height:${e.h}px;`;
  const photo = (w, h, i) => { const sh = Math.round(h * 0.11), hue = (i * 67) % 360, f = w / 30;
    return `<svg width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><rect width="${w}" height="${h}" fill="hsl(${hue},28%,58%)"/>
    <path d="M0 ${h * 0.7}L${w * 0.35} ${h * 0.35}L${w * 0.6} ${h * 0.6}L${w * 0.8} ${h * 0.45}L${w} ${h * 0.62}V${h}H0z" fill="hsl(${hue},30%,38%)"/>
    <rect y="${h - sh}" width="${w}" height="${sh}" fill="rgba(0,0,0,.65)"/>
    <g fill="#fff" font-family="sans-serif" font-size="${f}"><text x="${f * 0.4}" y="${h - sh + f * 1.1}">2026-12-09 13:53:31 +07</text><text x="${f * 0.4}" y="${h - sh + f * 2.2}">14.104251, 100.496803 ±10 m</text><text x="${f * 0.4}" y="${h - sh + f * 3.3}">TestVendor</text></g></svg>`; };
  let n = 0;
  for (const e of els) {
    if (e.kind === 'image') {
      if (e.gif) add(box(e), `<img src="data:image/gif;base64,${e.gif}" style="width:100%;height:100%;image-rendering:pixelated">`);
      else if (e.iw === 600 && e.ih === 200) add(box(e), `<svg width="100%" height="100%" viewBox="0 0 600 200" preserveAspectRatio="none"><path d="M150 150C200 40 260 30 250 90S210 170 300 100S380 60 370 120S420 130 470 70" fill="none" stroke="#111827" stroke-width="6"/></svg>`);
      else if (e.iw === 300 && e.ih === 100) add(box(e) + 'background:#ddd;border:1px dashed #888;font:6px sans-serif', 'logo');
      else add(box(e) + (e.line ? `outline:${e.weight || 1}px solid ${e.line};` : ''), photo(e.iw, e.ih, ++n));
    } else if (e.kind === 'shape') {
      add(box(e) + (e.fill ? `background:${e.fill};` : '') + (e.line ? `border:${e.weight || 1}px solid ${e.line};` : ''));
    } else if (e.kind === 'line') {
      add(`left:${e.l}px;top:${e.t}px;width:${e.w || e.weight || 1}px;height:${e.h || e.weight || 1}px;background:${e.line || '#000'}`);
    }
  }
  const probs = [];
  const align = { CENTER: 'center', END: 'right' };
  for (const e of els.filter(x => x.kind === 'text')) {
    const P = 7.2, w = e.w - 2 * P, h = e.h - 2 * P;
    const d = add(`left:${e.l + P}px;top:${e.t + P}px;width:${w}px;font-size:${e.size}px;font-weight:${e.bold ? 700 : 400};color:${e.color || '#000'};text-align:${align[e.align] || 'left'}`, '', 't');
    d.textContent = e.text;
    const m = document.createElement('span'); m.style.cssText = `position:absolute;white-space:pre;visibility:hidden;font:${e.bold ? 700 : 400} ${e.size}px 'IBM Plex Sans Thai'`; pg.appendChild(m);
    e.text.split('\n').forEach(line => { m.textContent = line.replace(/\s+$/, ''); const lw = m.getBoundingClientRect().width;
      if (lw > w + 0.5) probs.push(`wraps: "${line.slice(0, 40)}" ${lw.toFixed(1)} > ${w.toFixed(1)} pt at ${e.size}`); });
    m.remove();
  }
  return probs;
}"""


def main():
    os.makedirs(OUT, exist_ok=True)
    dump = tempfile.mkdtemp(prefix="pdfdump")
    env = dict(os.environ, PDF_DUMP=dump)
    subprocess.run(["node", os.path.join(HERE, "verify_day7_pdf.js")], env=env, capture_output=True, text=True)
    files = sorted(glob.glob(os.path.join(dump, "*.json")))
    if not files:
        print("FAIL  no layout dumped")
        return 1
    fails = 0
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page(viewport={"width": 595, "height": 842}, device_scale_factor=1.5)
        pg.set_content(PAGE, wait_until="load")
        pg.evaluate("Promise.all([400, 700].map(w => document.fonts.load(w + ' 10px \"IBM Plex Sans Thai\"', 'กAก่')))")
        ok = pg.evaluate("Array.from(document.fonts).some(f => f.family.indexOf('IBM Plex Sans Thai') !== -1 && f.status === 'loaded')")
        print(("PASS" if ok else "FAIL") + "  IBM Plex Sans Thai loaded from Google Fonts")
        fails += 0 if ok else 1
        for f in files:
            name = os.path.basename(f)[:-5]
            probs = []
            for n, els in enumerate(json.load(open(f, encoding="utf-8"))):
                pg.evaluate(DRAW, els)
                pg.evaluate("document.fonts.ready.then(() => true)")
                probs += ["p%d %s" % (n + 1, x) for x in pg.evaluate(DRAW, els)]
                pg.screenshot(path=os.path.join(OUT, "%s_p%d.png" % (name, n + 1)))
            print("%s  %s: no line wraps with the real font%s" % ("FAIL" if probs else "PASS", name, "  — %d: %s" % (len(probs), " ; ".join(probs[:5])) if probs else ""))
            fails += bool(probs)
        br.close()
    print("PNGs: " + OUT)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
