#!/usr/bin/env python3
"""시간대별 상태(안전 주의 / 여유 / 낚시 피크)를 강제로 만들어 캡처.

    python3 tools/preview_states.py
"""
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8773
SHOTS = os.path.join(ROOT, "screens")

CASES = [
    ("warn", "2026-12-04T12:30:00+09:00"),   # 만조 13:23 63분 전 — 안전 주의
    ("mid", "2026-12-04T09:40:00+09:00"),   # 물 들어오는 중, 만조까지 3시간 43분
    ("lowtide", "2026-12-04T07:10:00+09:00"),  # 간조 직후 — 초들물 피크
]


def main():
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve_mock.py"), str(PORT)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.1)
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            for name, iso in CASES:
                ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                    is_mobile=True, has_touch=True)
                page = ctx.new_page()
                page.add_init_script("""
                    (() => {
                      const fixed = new Date('%s').getTime();
                      const Real = Date;
                      function Fake(...a) {
                        if (a.length === 0) return new Real(fixed);
                        return new Real(...a);
                      }
                      Fake.prototype = Real.prototype;
                      Fake.now = () => fixed;
                      Fake.parse = Real.parse;
                      Fake.UTC = Real.UTC;
                      window.Date = Fake;
                    })();
                """ % iso)
                page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
                page.wait_for_function(
                    "() => { const e = document.getElementById('beachCm'); return e && /^\\d+$/.test(e.textContent); }",
                    timeout=20000)
                page.wait_for_timeout(1500)
                page.evaluate("() => { document.querySelector('.tabbar').style.visibility = 'hidden'; }")
                info = page.evaluate("""() => ({
                    kids: [document.getElementById('kidsTitle').textContent,
                           document.getElementById('kidsSub').textContent,
                           document.getElementById('kidsTag').textContent,
                           document.getElementById('kidsNote').textContent,
                           document.getElementById('kidsCard').className],
                    fish: [...document.querySelectorAll('.fish-row')].map(r => r.textContent.replace(/\\s+/g,' ').trim()),
                    peak: document.getElementById('fishPeak').hidden ? null : document.getElementById('fishPeak').textContent,
                    beach: [document.getElementById('beachTime').textContent, document.getElementById('beachCm').textContent,
                            document.getElementById('beachPct').textContent, document.getElementById('beachSum').textContent]
                })""")
                print(name, info)
                page.locator("#kidsCard").screenshot(path=os.path.join(SHOTS, f"kids-{name}.png"))
                page.locator(".card.fish").screenshot(path=os.path.join(SHOTS, f"fish-{name}.png"))
                page.locator("#beachSvg").screenshot(path=os.path.join(SHOTS, f"beach-{name}.png"))
                ctx.close()
            b.close()
    finally:
        srv.terminate()


if __name__ == "__main__":
    main()
