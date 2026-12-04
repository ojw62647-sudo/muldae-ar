#!/usr/bin/env python3
"""Smoke-check all three tabs at phone widths: console errors, horizontal overflow, screenshots."""
import json
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

# 헤드리스 크롬이 쓰는 시스템 라이브러리 경로(이 실행 환경 전용)
_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8766
OUT = sys.argv[1] if len(sys.argv) > 1 else "/workspace/tmp/smoke"


def main():
    os.makedirs(OUT, exist_ok=True)
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve_mock.py"), str(PORT)],
                           cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    ok = True
    try:
        with sync_playwright() as pw:
            for w, h in ((360, 740), (390, 844)):
                browser = pw.chromium.launch()
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                          is_mobile=True, has_touch=True)
                page = ctx.new_page()
                errs = []
                page.on("console", lambda m: errs.append(f"{m.type}: {m.text}")
                        if m.type == "error" and "Failed to load resource" not in m.text else None)
                page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
                page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
                page.wait_for_timeout(900)
                for tab in ("tide", "ar", "cal"):
                    page.click(f'button[data-tab="{tab}"]')
                    page.wait_for_timeout(700)
                    info = page.evaluate("""() => {
                      const de = document.scrollingElement;
                      const sc = document.querySelector('.view.is-active .scroll');
                      return {sw: de.scrollWidth, cw: de.clientWidth,
                              ssw: sc ? sc.scrollWidth : null, scw: sc ? sc.clientWidth : null};
                    }""")
                    page.screenshot(path=os.path.join(OUT, f"{tab}-{w}.png"))
                    bad = info["sw"] > info["cw"] or (info["ssw"] and info["ssw"] > info["scw"])
                    print(f"{w}x{h} tab={tab}: {json.dumps(info)} {'OVERFLOW' if bad else 'ok'}")
                    if bad:
                        ok = False
                if errs:
                    ok = False
                    print("console errors:", errs)
                else:
                    print(f"{w}x{h}: no console errors")
                browser.close()
    finally:
        srv.terminate()
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
