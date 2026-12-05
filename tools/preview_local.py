#!/usr/bin/env python3
"""로컬 미리보기 검증 — projects/tide-ar-pwa 를 임시 HTTP 서버로 띄우고
헤드리스 크롬(390px)에서 화면·검색·TideBED 동작을 확인합니다.

    python3 tools/preview_local.py [--live-proxy]

--live-proxy 를 주면 ./api/tide 대신 배포된 중계 서버(https://muldae-ar-app.vercel.app/api/tide)를
사용합니다(로컬에는 Vercel 함수가 없기 때문).
"""
import json
import os
import sys
import threading
import functools
import http.server
import socketserver

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "screens")
PORT = 8765
LIVE_PROXY = "https://muldae-ar-app.vercel.app/api/tide"


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd


def main():
    httpd = serve()
    url = f"http://127.0.0.1:{PORT}/index.html"
    out = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True,
                            geolocation={"latitude": 37.4469, "longitude": 126.3714},
                            permissions=["geolocation"])
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        page.add_init_script(
            "localStorage.setItem('tidear.proxy.v1', JSON.stringify('%s'));" % LIVE_PROXY
            if "--live-proxy" in sys.argv else ""
        )
        page.goto(url, wait_until="load")
        page.wait_for_timeout(3500)

        out["hero"] = page.evaluate("""() => ({
            name: document.getElementById('stationName').textContent,
            meta: document.getElementById('stationMeta').textContent,
            srcHidden: document.getElementById('heroSrc').hidden,
            badge: document.getElementById('srcBadge').textContent,
            srcText: document.getElementById('srcText').textContent,
            level: document.getElementById('curLevel').textContent,
            next: document.getElementById('nextEvent').textContent,
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
        })""")
        page.screenshot(path=os.path.join(SHOTS, "tidebed-home-390.png"), full_page=False)

        # 검색 시트 — '을왕리' 즉시 필터
        page.click("#btnPlaceSearch")
        page.wait_for_timeout(300)
        page.fill("#placeSearch", "을왕리")
        page.wait_for_timeout(400)
        out["search"] = page.evaluate("""() => ({
            heads: [...document.querySelectorAll('#placeList .region-head')].map(x => x.textContent.trim()),
            rows: [...document.querySelectorAll('#placeList .place-row')].slice(0,5).map(x => x.querySelector('.pr-name').textContent),
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
        })""")
        page.screenshot(path=os.path.join(SHOTS, "tidebed-search-390.png"), full_page=False)

        # 해수욕장 선택 → TideBED
        page.click("#placeList .place-row[data-kind='beach']")
        page.wait_for_timeout(6000)
        out["beach"] = page.evaluate("""() => ({
            name: document.getElementById('stationName').textContent,
            meta: document.getElementById('stationMeta').textContent,
            srcHidden: document.getElementById('heroSrc').hidden,
            badge: document.getElementById('srcBadge').textContent,
            srcText: document.getElementById('srcText').textContent,
            level: document.getElementById('curLevel').textContent,
            next: document.getElementById('nextEvent').textContent,
            events: [...document.querySelectorAll('#eventList .event')].map(x => x.textContent.replace(/\\s+/g,' ').trim()),
            overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
        })""")
        page.screenshot(path=os.path.join(SHOTS, "tidebed-beach-390.png"))

        # 초성 검색
        page.click("#btnPlaceSearch")
        page.wait_for_timeout(200)
        page.fill("#placeSearch", "ㅎㅇㄷ")
        page.wait_for_timeout(300)
        out["chosung"] = page.evaluate("""() => [...document.querySelectorAll('#placeList .place-row')].slice(0,3).map(x => x.querySelector('.pr-name').textContent)""")

        out["errors"] = errs[:12]
        b.close()
    httpd.shutdown()
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
