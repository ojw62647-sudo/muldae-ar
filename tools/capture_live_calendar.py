#!/usr/bin/env python3
"""Capture the live 달력 tab and verify its geometry on the deployed site."""
import json
import os
import sys

from playwright.sync_api import sync_playwright

URL = "https://muldae-ar-app.vercel.app/"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "screens")

CHECK = r"""
() => {
  const vw = window.innerWidth;
  const de = document.scrollingElement;
  const sc = document.querySelector('#view-cal .scroll');
  const out = {
    vw,
    doc: [de.scrollWidth, de.clientWidth],
    scroller: [sc.scrollWidth, sc.clientWidth],
    filled: document.querySelectorAll('#calGrid .rng:not(:empty)').length,
    cells: document.querySelectorAll('#calGrid .cal-cell').length,
  };
  const inside = (r) => r.left >= -0.5 && r.right <= vw + 0.5;
  out.dow = [...document.querySelectorAll('#view-cal .cal-dow span')].map(s => {
    const r = s.getBoundingClientRect();
    return s.textContent.trim() + (inside(r) ? '' : '(CUT)');
  });
  const card = document.querySelector('#view-cal .cal-card').getBoundingClientRect();
  const cells = [...document.querySelectorAll('#calGrid .cal-cell[data-dk]')];
  let overlaps = [], outside = 0;
  const inter = (a, b) => a && b && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
                           && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5;
  for (const c of cells) {
    const cr = c.getBoundingClientRect();
    if (cr.left < card.left - 0.5 || cr.right > card.right + 0.5) outside++;
    const d = c.querySelector('.d'), r = c.querySelector('.rng'), b = c.querySelector('.bar');
    const dR = d && d.getBoundingClientRect(), rR = r && r.getBoundingClientRect(), bR = b && b.getBoundingClientRect();
    if (inter(dR, rR) || inter(rR, bR) || inter(dR, bR)) overlaps.push(c.getAttribute('data-dk'));
  }
  out.overlaps = overlaps;
  out.cellsOutsideCard = outside;
  const badge = document.querySelector('#dayRange').getBoundingClientRect();
  const dayCard = document.querySelector('#view-cal .day-card').getBoundingClientRect();
  out.badge = { text: document.querySelector('#dayRange').textContent,
                right: +badge.right.toFixed(1), cardRight: +dayCard.right.toFixed(1),
                ok: badge.right <= dayCard.right + 0.5 && inside(badge) };
  return out;
}
"""


def main():
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        for w, h, name in ((390, 844, "calendar-fixed"), (360, 740, "calendar-fixed-360")):
            ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                is_mobile=True, has_touch=True)
            p = ctx.new_page()
            p.goto(URL, wait_until="load")
            p.wait_for_timeout(1500)
            p.click('button[data-tab="cal"]')
            try:
                p.wait_for_function("document.querySelectorAll('#calGrid .rng:not(:empty)').length > 20",
                                    timeout=25000)
            except Exception as e:
                print("warning: data did not fill all cells:", e)
            p.wait_for_timeout(1500)
            res = p.evaluate(CHECK)
            print(f"\n=== live {w}x{h} ===")
            print(json.dumps(res, ensure_ascii=False))
            shot = os.path.join(OUT, f"{name}.png")
            p.screenshot(path=shot)
            print("saved", shot)
            # second shot: scrolled so the day card + mini chart are visible
            p.evaluate("""() => { const sc = document.querySelector('#view-cal .scroll');
                                  const dc = document.querySelector('#view-cal .day-card');
                                  sc.scrollTop = dc.offsetTop - 12; }""")
            p.wait_for_timeout(1200)
            shot2 = os.path.join(OUT, f"{name}-day.png")
            p.screenshot(path=shot2)
            print("saved", shot2)
            ctx.close()
        b.close()


if __name__ == "__main__":
    main()
