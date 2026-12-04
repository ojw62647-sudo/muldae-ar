#!/usr/bin/env python3
"""배포본 확인 — https://muldae-ar-app.vercel.app/ 에서 섹션 순서 편집이 동작하는지.

    python3 tools/verify_live_section_order.py

확인 항목
  · sw.js 버전(tidear-v1.2.6)
  · [순서 편집] → ▲로 낚시 타이밍 맨 위 → 완료 → 새로고침 후에도 유지(localStorage)
  · 가로 오버플로 0 · JS 에러 0
  · [기본 순서]로 되돌리기(검증 뒤 사이트를 원래대로 돌려 둡니다)
  · screens/live-reorder-390.png 캡처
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
EXPECT_SW = "tidear-v1.2.6"
ORDER_JS = "() => [...document.querySelectorAll('#tideSections > .tide-sec')].map(s => s.getAttribute('data-section-id'))"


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
            timeout=40000)
        page.wait_for_timeout(1500)

        out = {}
        out["sw"] = page.evaluate(
            """async () => (await (await fetch('./sw.js?x=' + Date.now(), {cache:'no-store'})).text())
                .match(/tidear-v[0-9.]+/)[0]""")
        out["order"] = page.evaluate(ORDER_JS)
        out["hasButton"] = page.evaluate("() => !!document.getElementById('btnOrderEdit')")

        page.click("#btnOrderEdit")
        page.wait_for_timeout(350)
        for _ in range(4):
            page.evaluate("""() => {
                const f = [...document.querySelectorAll('#tideSections > .tide-sec')]
                    .find(s => s.getAttribute('data-section-id') === 'fish');
                f.querySelector('.sec-move[data-dir="-1"]').click();
            }""")
            page.wait_for_timeout(140)
        out["afterMove"] = page.evaluate(ORDER_JS)
        page.click("#btnOrderEdit")
        page.wait_for_timeout(300)

        page.reload(wait_until="load")
        page.wait_for_function(
            "() => { const e = document.getElementById('beachCm'); return e && /^\\d+$/.test(e.textContent); }",
            timeout=40000)
        page.wait_for_timeout(1200)
        out["afterReload"] = page.evaluate(ORDER_JS)
        out["overflow"] = page.evaluate("""() => {
            const de = document.scrollingElement, sc = document.querySelector('#view-tide .scroll');
            return [de.scrollWidth, de.clientWidth, sc.scrollWidth, sc.clientWidth];
        }""")

        page.evaluate("""() => {
            document.querySelector('.tabbar').style.visibility = 'hidden';
            document.querySelector('#view-tide .scroll').scrollTop = 0;
        }""")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(SHOTS, "live-reorder-390.png"))
        page.evaluate("() => { document.querySelector('.tabbar').style.visibility = ''; }")

        # 검증 뒤 원래 순서로 되돌리기
        page.click("#btnOrderEdit")
        page.wait_for_timeout(300)
        page.click("#btnOrderReset")
        page.wait_for_timeout(300)
        page.click("#btnOrderEdit")
        page.wait_for_timeout(200)
        out["afterReset"] = page.evaluate(ORDER_JS)
        out["stored"] = page.evaluate("() => localStorage.getItem('tidear.sectionOrder.v1')")
        out["errors"] = errs

        print(json.dumps(out, ensure_ascii=False, indent=2))
        ok = (out["sw"] == EXPECT_SW and out["hasButton"]
              and out["afterMove"][0] == "fish" and out["afterReload"][0] == "fish"
              and not errs
              and out["overflow"][0] <= out["overflow"][1]
              and out["overflow"][2] <= out["overflow"][3]
              and out["afterReset"][0] == "hero" and out["stored"] is None)
        b.close()
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
