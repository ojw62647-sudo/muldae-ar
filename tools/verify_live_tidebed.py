#!/usr/bin/env python3
"""배포본 확인 — https://muldae-ar-app.vercel.app/ 에서
(1) 첫 화면 TideBED 배지/레이아웃 (2) '을왕리' 검색 → 해수욕장 선택 → TideBED 정밀 물때,
(3) 콘솔/페이지 오류 0건, (4) 390px 가로 넘침 없음 을 확인하고 스크린샷을 남깁니다.
"""
import json
import os

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "screens")
URL = os.environ.get("LIVE_URL", "https://muldae-ar-app.vercel.app/")


def main():
    out = {}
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
        page.wait_for_function("() => { const e = document.getElementById('curLevel'); return e && /^\\d+$/.test(e.textContent); }", timeout=40000)
        page.wait_for_timeout(2500)

        out["home"] = page.evaluate("""() => ({
            name: document.getElementById('stationName').textContent,
            badge: document.getElementById('srcBadge').textContent,
            src: document.getElementById('srcText').textContent,
            level: document.getElementById('curLevel').textContent,
            heroVisible: !!document.getElementById('btnMyTide').offsetParent,
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth],
            sw: null
        })""")
        page.screenshot(path=os.path.join(SHOTS, "tidebed-home-390.png"))

        page.click("#btnPlaceSearch")
        page.fill("#placeSearch", "을왕리")
        page.wait_for_timeout(500)
        out["search"] = page.evaluate("""() => ({
            heads: [...document.querySelectorAll('#placeList .region-head')].map(x => x.textContent.trim()),
            rows: [...document.querySelectorAll('#placeList .place-row .pr-name')].map(x => x.textContent),
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
        })""")
        page.screenshot(path=os.path.join(SHOTS, "tidebed-search-390.png"))

        page.click("#placeList .place-row[data-kind='beach']")
        page.wait_for_function("() => document.getElementById('srcBadge').textContent.indexOf('TideBED') >= 0", timeout=60000)
        page.wait_for_timeout(1200)
        out["beach"] = page.evaluate("""() => ({
            name: document.getElementById('stationName').textContent,
            badge: document.getElementById('srcBadge').textContent,
            src: document.getElementById('srcText').textContent,
            level: document.getElementById('curLevel').textContent,
            events: [...document.querySelectorAll('#eventList .event')].map(x => x.textContent.replace(/\\s+/g,' ').trim()),
            beachCard: [document.getElementById('beachCm').textContent, document.getElementById('beachPct').textContent],
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
        })""")
        page.screenshot(path=os.path.join(SHOTS, "tidebed-beach-390.png"))
        out["errors"] = errs
        b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
