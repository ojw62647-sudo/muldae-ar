#!/usr/bin/env python3
"""Render the 달력 tab in headless Chromium at phone widths and measure layout.

Usage: python3 tools/check_calendar_layout.py [outdir]

Checks, per viewport:
  - document has no horizontal scroll (scrollWidth <= clientWidth)
  - the .scroll container has no horizontal scroll
  - the 7 weekday headers (월..일) are fully inside the viewport
  - every date cell: date number, tide range number, bar pill do not overlap
  - the day card header (title + range badge) fits inside the card
"""
import json
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8765
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "screens")

MEASURE = r"""
() => {
  const vw = window.innerWidth;
  const de = document.scrollingElement;
  const sc = document.querySelector('#view-cal .scroll');
  const out = {
    vw,
    innerHeight: window.innerHeight,
    docScrollWidth: de.scrollWidth,
    docClientWidth: de.clientWidth,
    scrollScrollWidth: sc ? sc.scrollWidth : null,
    scrollClientWidth: sc ? sc.clientWidth : null,
    bodyScrollWidth: document.body.scrollWidth,
  };
  const inside = (r) => r && r.left >= -0.5 && r.right <= vw + 0.5;
  const rel = (r, base) => ({
    left: +(r.left - base.left).toFixed(2),
    top: +(r.top - base.top).toFixed(2),
    right: +(r.right - base.left).toFixed(2),
    bottom: +(r.bottom - base.top).toFixed(2),
    w: +r.width.toFixed(2),
    h: +r.height.toFixed(2),
  });

  const dow = [...document.querySelectorAll('#view-cal .cal-dow span')].map(s => {
    const r = s.getBoundingClientRect();
    return { t: s.textContent.trim(), left: +r.left.toFixed(1), right: +r.right.toFixed(1), w: +r.width.toFixed(1), inside: inside(r) };
  });
  out.dow = dow;
  out.dowAllInside = dow.every(d => d.inside);

  const grid = document.querySelector('#calGrid');
  const card = document.querySelector('#view-cal .cal-card');
  const gr = grid.getBoundingClientRect();
  const cr = card.getBoundingClientRect();
  out.grid = { left: +gr.left.toFixed(1), right: +gr.right.toFixed(1), w: +gr.width.toFixed(2),
               insideCard: gr.left >= cr.left - 0.5 && gr.right <= cr.right + 0.5,
               card: { left: +cr.left.toFixed(1), right: +cr.right.toFixed(1), w: +cr.width.toFixed(2) } };

  const cells = [...document.querySelectorAll('#calGrid .cal-cell')];
  out.cellCount = cells.length;
  let overlaps = [], outOfCard = [], boxes = [];
  for (const c of cells) {
    if (c.classList.contains('is-empty')) continue;
    const crr = c.getBoundingClientRect();
    if (!(crr.left >= cr.left - 0.5 && crr.right <= cr.right + 0.5)) outOfCard.push(c.getAttribute('data-dk'));
    const d = c.querySelector('.d');
    const rng = c.querySelector('.rng');
    const bar = c.querySelector('.bar');
    const dR = d ? d.getBoundingClientRect() : null;
    const rR = rng ? rng.getBoundingClientRect() : null;
    const bR = bar ? bar.getBoundingClientRect() : null;
    const inter = (a, b) => a && b && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
                             && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5;
    const problems = [];
    if (inter(dR, rR)) problems.push('date/rng');
    if (inter(rR, bR)) problems.push('rng/bar');
    if (inter(dR, bR)) problems.push('date/bar');
    if (rng && rng.textContent.trim()) {
      const box = rng.getBoundingClientRect();
      // the range number must not spill outside its own cell
      if (box.left < crr.left - 0.5 || box.right > crr.right + 0.5) problems.push('rng-outside-cell');
    }
    if (problems.length) overlaps.push({ dk: c.getAttribute('data-dk'), problems,
      d: dR && rel(dR, crr), rng: rR && rel(rR, crr), bar: bR && rel(bR, crr), cell: { w: +crr.width.toFixed(1), h: +crr.height.toFixed(1) } });
    if (boxes.length < 3) boxes.push({ dk: c.getAttribute('data-dk'), d: dR && rel(dR, crr), rng: rR && rel(rR, crr), bar: bR && rel(bR, crr), cell: { w: +crr.width.toFixed(1), h: +crr.height.toFixed(1) } });
  }
  out.overlaps = overlaps.slice(0, 6);
  out.overlapCount = overlaps.length;
  out.cellsOutOfCard = outOfCard.slice(0, 6);
  out.cellsOutOfCardCount = outOfCard.length;
  out.sampleBoxes = boxes;

  const dayCard = document.querySelector('#view-cal .day-card');
  const dr = dayCard.getBoundingClientRect();
  const title = document.querySelector('#dayTitle').getBoundingClientRect();
  const badge = document.querySelector('#dayRange').getBoundingClientRect();
  out.dayCard = {
    w: +dr.width.toFixed(1), right: +dr.right.toFixed(1),
    title: { text: document.querySelector('#dayTitle').textContent, left: +title.left.toFixed(1), right: +title.right.toFixed(1), inside: inside(title) },
    badge: { text: document.querySelector('#dayRange').textContent, left: +badge.left.toFixed(1), right: +badge.right.toFixed(1), inside: inside(badge),
             insideCard: badge.right <= dr.right + 0.5, h: +badge.height.toFixed(1) },
    inside: inside(dr),
  };
  // anything inside the cal tab that pokes outside the viewport horizontally
  const bad = [];
  for (const el of document.querySelectorAll('#view-cal .scroll *')) {
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > vw + 1 || r.left < -1)) {
      bad.push({ cls: (el.className || el.tagName).toString().slice(0, 40), left: +r.left.toFixed(1), right: +r.right.toFixed(1) });
      if (bad.length > 8) break;
    }
  }
  out.outsideViewport = bad;
  return out;
}
"""

# mock tide ranges so the cells look like real data (인천 12월 values from the screenshot)
MOCK = r"""
() => {
  const vals = [566, 421, 432, 494, 505, 481, 774, 788, 790, 410, 411, 414, 415, 416, 417, 418,
                512, 481, 432, 494, 505, 481, 774, 788, 790, 410, 411, 414, 415, 416, 417];
  const apply = () => {
    const cells = [...document.querySelectorAll('#calGrid .cal-cell[data-dk]')];
    cells.forEach((c, i) => {
    const rng = c.querySelector('.rng');
    const bar = c.querySelector('.bar');
    const v = vals[i % vals.length];
    if (rng) rng.textContent = v;
    if (bar) {
      bar.style.width = Math.max(30, Math.min(100, Math.round(v / 900 * 100))) + '%';
      bar.className = 'bar ' + (v > 700 ? 'sari' : (v < 450 ? 'jogeum' : ''));
    }
    });
    const dayRange = document.querySelector('#dayRange');
    if (dayRange) { dayRange.textContent = '조차 494cm · 조금 물때'; dayRange.className = 'badge jogeum'; }
  };
  apply();
  clearInterval(window.__mockTimer);
  window.__mockTimer = setInterval(apply, 80);
}
"""

# simulate a phone whose system font size is turned up (Samsung Internet / Chrome text zoom).
# Text grows but layout boxes do not: this is what pushed 토·일 off screen on the user's phone.
TEXT_ZOOM = r"""
(scale) => {
  const root = document.querySelector('#view-cal');
  const walk = (el) => {
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize);
    if (fs) el.style.fontSize = (fs * scale) + 'px';
    for (const ch of el.children) walk(ch);
  };
  walk(root);
}
"""


def run(pw, width, height, label, outdir, text_scale=1.0):
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": width, "height": height},
                              device_scale_factor=2, is_mobile=True, has_touch=True,
                              user_agent=("Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 "
                                          "(KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"))
    page = ctx.new_page()
    page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
    page.wait_for_timeout(400)
    page.click('button[data-tab="cal"]')
    page.wait_for_timeout(600)
    page.evaluate(MOCK)
    if text_scale != 1.0:
        page.evaluate(TEXT_ZOOM, text_scale)
    page.wait_for_timeout(300)
    res = page.evaluate(MEASURE)
    shot = os.path.join(outdir, f"calendar-{label}.png")
    page.screenshot(path=shot)
    # also a taller full-tab capture for eyeballing
    page.screenshot(path=os.path.join(outdir, f"calendar-{label}-full.png"), full_page=True)
    res["_shot"] = shot
    browser.close()
    return res, shot


def main():
    os.makedirs(OUT, exist_ok=True)
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                           cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    ok = True
    try:
        with sync_playwright() as pw:
            cases = [(360, 740, "360x740", 1.0), (390, 844, "390x844", 1.0),
                     (360, 740, "360x740-text150", 1.5), (390, 844, "390x844-text170", 1.7)]
            for w, h, label, scale in cases:
                res, shot = run(pw, w, h, label, OUT, scale)
                problems = []
                if res["docScrollWidth"] > res["docClientWidth"]:
                    problems.append(f"document horizontal scroll {res['docScrollWidth']} > {res['docClientWidth']}")
                if res["scrollScrollWidth"] and res["scrollScrollWidth"] > res["scrollClientWidth"]:
                    problems.append(f".scroll horizontal scroll {res['scrollScrollWidth']} > {res['scrollClientWidth']}")
                if not res["dowAllInside"]:
                    problems.append("weekday headers clipped: " + json.dumps(res["dow"], ensure_ascii=False))
                if not res["grid"]["insideCard"]:
                    problems.append(f"grid wider than card: {res['grid']}")
                if res["overlapCount"]:
                    problems.append(f"{res['overlapCount']} cells with overlapping date/range/bar")
                if res["cellsOutOfCardCount"]:
                    problems.append(f"{res['cellsOutOfCardCount']} cells outside the card")
                if not res["dayCard"]["inside"] or not res["dayCard"]["badge"]["insideCard"]:
                    problems.append("day card / range badge clipped: " + json.dumps(res["dayCard"], ensure_ascii=False))
                if res["outsideViewport"]:
                    problems.append("elements outside viewport: " + json.dumps(res["outsideViewport"], ensure_ascii=False))
                print(f"\n=== {label} ({w}x{h}) ===")
                print("screenshot:", shot)
                print(json.dumps({k: res[k] for k in ("docScrollWidth", "docClientWidth", "scrollScrollWidth",
                                                      "scrollClientWidth", "dowAllInside", "grid", "overlapCount",
                                                      "cellsOutOfCardCount")}, ensure_ascii=False, indent=1))
                print("sample boxes:", json.dumps(res["sampleBoxes"], ensure_ascii=False))
                if problems:
                    ok = False
                    print("PROBLEMS:")
                    for p in problems:
                        print(" -", p)
                    if res["overlaps"]:
                        print(" overlaps:", json.dumps(res["overlaps"], ensure_ascii=False, indent=1))
                else:
                    print("OK: no horizontal overflow, no overlap, all 7 columns inside")
    finally:
        srv.terminate()
    print("\nRESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
