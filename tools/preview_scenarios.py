#!/usr/bin/env python3
"""시나리오 검증 — (1) 동해(속초) TideBED 미지원 → 관측소 대체 (2) 내 위치(GPS, 협재) 정밀 물때."""
import json
import os
import sys
import time
import threading
import functools
import http.server
import socketserver

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8766
LIVE_PROXY = "https://muldae-ar-app.vercel.app/api/tide"


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    return socketserver.TCPServer(("127.0.0.1", PORT), handler)


def main():
    httpd = serve()
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"
    out = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 360, "height": 800}, device_scale_factor=2,
                            is_mobile=True, has_touch=True,
                            geolocation={"latitude": 33.3951, "longitude": 126.2403},
                            permissions=["geolocation"])
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        page.add_init_script("localStorage.setItem('tidear.proxy.v1', JSON.stringify('%s'));" % LIVE_PROXY)
        page.goto(url, wait_until="load")
        page.wait_for_timeout(2500)

        # (1) 속초 — 동해, TideBED 미지원 예상
        page.click("#btnPlaceSearch")
        page.fill("#placeSearch", "속초")
        page.wait_for_timeout(300)
        t0 = time.time()
        page.click("#placeList .place-row[data-kind='beach']")
        page.wait_for_function("() => { const b = document.getElementById('srcBadge').textContent; return b.indexOf('TideBED') >= 0 || b.indexOf('가까운 관측소') >= 0; }", timeout=90000)
        page.wait_for_timeout(1500)
        out["sokcho"] = page.evaluate("""() => ({
            name: document.getElementById('stationName').textContent,
            badge: document.getElementById('srcBadge').textContent,
            text: document.getElementById('srcText').textContent,
            meta: document.getElementById('stationMeta').textContent,
            level: document.getElementById('curLevel').textContent,
            events: [...document.querySelectorAll('#eventList .event')].length,
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
        })""")
        out["sokcho"]["sec"] = round(time.time() - t0, 1)
        page.screenshot(path=os.path.join(ROOT, "screens", "tidebed-fallback-360.png"))

        # (2) 협재 좌표에서 '내 위치 정밀 물때' — 육지 좌표라 인근 해상 좌표 탐색
        t1 = time.time()
        page.click("#btnMyTide")
        page.wait_for_function("() => /인근|내 위치/.test(document.getElementById('stationName').textContent)", timeout=90000)
        page.wait_for_timeout(12000)
        out["gps"] = page.evaluate("""() => ({
            name: document.getElementById('stationName').textContent,
            badge: document.getElementById('srcBadge').textContent,
            text: document.getElementById('srcText').textContent,
            meta: document.getElementById('stationMeta').textContent,
            level: document.getElementById('curLevel').textContent,
            events: [...document.querySelectorAll('#eventList .event')].length,
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
        })""")
        out["gps"]["sec"] = round(time.time() - t1, 1)
        page.screenshot(path=os.path.join(ROOT, "screens", "tidebed-gps-360.png"))

        # (3) 달력 탭 — 선택한 날 TideBED
        page.click(".tab[data-tab='cal']")
        page.wait_for_timeout(4000)
        out["cal"] = page.evaluate("""() => ({
            title: document.getElementById('dayTitle').textContent,
            range: document.getElementById('dayRange').textContent,
            events: [...document.querySelectorAll('#dayEvents .event')].length,
            meta: document.getElementById('calStationMeta').textContent,
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
        })""")
        page.screenshot(path=os.path.join(ROOT, "screens", "tidebed-cal-360.png"))

        out["errors"] = errs[:10]
        b.close()
    httpd.shutdown()
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
