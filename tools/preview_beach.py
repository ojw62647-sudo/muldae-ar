#!/usr/bin/env python3
"""탑뷰 장면만 여러 수위로 빠르게 캡처 (일러스트 다듬기용).

    python3 tools/preview_beach.py [출력폴더]
"""
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8772
OUT = sys.argv[1] if len(sys.argv) > 1 else "/workspace/tmp/beach"

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")


def main():
    os.makedirs(OUT, exist_ok=True)
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve_mock.py"), str(PORT)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.1)
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                is_mobile=True, has_touch=True)
            page = ctx.new_page()
            page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
            page.wait_for_function(
                "() => { const e = document.getElementById('beachCm'); return e && /^\\d+$/.test(e.textContent); }",
                timeout=20000)
            page.evaluate("() => { document.querySelector('.tabbar').style.display = 'none'; }")
            for v in (0, 200, 400, 600, 720, 900, 1200, 1430):
                page.evaluate("""(v) => {
                    const s = document.getElementById('beachSlider');
                    s.value = String(v);
                    s.dispatchEvent(new Event('input', { bubbles: true }));
                }""", v)
                page.wait_for_timeout(180)
                info = page.evaluate("""() => ({
                    t: document.getElementById('beachTime').textContent,
                    cm: document.getElementById('beachCm').textContent,
                    pct: document.getElementById('beachPct').textContent,
                    sum: document.getElementById('beachSum').textContent})""")
                page.locator("#beachSvg").screenshot(path=os.path.join(OUT, f"v{v:04d}.png"))
                print(v, info)
            b.close()
    finally:
        srv.terminate()


if __name__ == "__main__":
    main()
