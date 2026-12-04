#!/usr/bin/env python3
"""배포본 확인 — https://muldae-ar-app.vercel.app/ 에 새 카드가 실제로 뜨는지.

    python3 tools/verify_live_extras.py
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

URL = os.environ.get("LIVE_URL", "https://muldae-ar-app.vercel.app/")
SHOTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "screens")


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(f"{m.type}: {m.text}")
                if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        page.goto(URL, wait_until="load")
        page.wait_for_function(
            "() => { const e = document.getElementById('beachCm'); return e && /^\\d+$/.test(e.textContent); }",
            timeout=30000)
        page.wait_for_timeout(2500)
        info = page.evaluate("""() => ({
            sw: null,
            kids: [document.getElementById('kidsTitle').textContent,
                   document.getElementById('kidsSub').textContent,
                   document.getElementById('kidsTag').textContent],
            beach: [document.getElementById('beachTime').textContent, document.getElementById('beachCm').textContent,
                    document.getElementById('beachPct').textContent, document.getElementById('beachSum').textContent],
            jumps: [...document.querySelectorAll('.beach-jump')].map(x => x.textContent),
            fish: [...document.querySelectorAll('.fish-row')].map(x => x.textContent.replace(/\\s+/g,' ').trim()),
            wx: [document.getElementById('wxTemp').textContent, document.getElementById('wxWind').textContent,
                 document.getElementById('wxWave').textContent],
            overflow: (() => { const d = document.scrollingElement; return [d.scrollWidth, d.clientWidth]; })(),
            swText: document.querySelector('link[rel=manifest]') ? 'ok' : 'no-manifest'
        })""")
        try:
            info["sw"] = page.evaluate("""async () => {
                const r = await fetch('./sw.js?x=' + Date.now(), {cache: 'no-store'});
                const t = await r.text();
                const m = t.match(/tidear-v[0-9.]+/);
                return m ? m[0] : 'none';
            }""")
        except Exception as e:  # noqa: BLE001
            info["sw"] = "err " + str(e)[:60]
        page.evaluate("() => { document.querySelector('.tabbar').style.visibility = 'hidden'; }")
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(SHOTS, "live-extras-top.png"))
        info["errors"] = errs
        print(json.dumps(info, ensure_ascii=False, indent=2))
        ok = (info["sw"] == "tidear-v1.2.4" and not errs
              and info["overflow"][0] <= info["overflow"][1]
              and len(info["fish"]) > 0 and info["jumps"])
        b.close()
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
