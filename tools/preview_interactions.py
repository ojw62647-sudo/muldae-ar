#!/usr/bin/env python3
"""상호작용 검증 — 즐겨찾기(해수욕장), AR 탭, 새로고침, 재방문(저장된 장소)."""
import json
import os
import threading
import functools
import http.server
import socketserver

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8767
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
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        page.add_init_script("localStorage.setItem('tidear.proxy.v1', JSON.stringify('%s'));" % LIVE_PROXY)
        page.goto(url, wait_until="load")
        page.wait_for_timeout(2500)

        # 해수욕장 선택 + 즐겨찾기
        page.click("#btnPlaceSearch")
        page.fill("#placeSearch", "해운대")
        page.wait_for_timeout(300)
        page.click("#placeList .place-row[data-kind='beach']")
        page.wait_for_function("() => document.getElementById('srcBadge').textContent.indexOf('TideBED') >= 0", timeout=60000)
        page.wait_for_timeout(500)
        out["beach"] = page.evaluate("""() => ({
            name: document.getElementById('stationName').textContent,
            src: document.getElementById('srcText').textContent,
            events: [...document.querySelectorAll('#eventList .event')].length,
            kids: document.getElementById('kidsTitle').textContent,
            beach: [document.getElementById('beachCm').textContent, document.getElementById('beachPct').textContent],
            fish: [...document.querySelectorAll('.fish-row')].length,
            wx: document.getElementById('wxMeta').textContent
        })""")

        page.click("#btnFav")
        page.wait_for_timeout(300)
        out["fav"] = page.evaluate("""() => ({ on: document.getElementById('btnFav').classList.contains('is-on'), stored: JSON.parse(localStorage.getItem('tidear.favs.v1')) })""")

        # AR 탭
        page.click(".tab[data-tab='ar']")
        page.wait_for_timeout(2000)
        out["ar"] = page.evaluate("""() => ({
            level: document.getElementById('arLevel').textContent,
            station: document.getElementById('arStationName').textContent,
            scrub: document.getElementById('scrubTime').textContent
        })""")
        page.screenshot(path=os.path.join(ROOT, "screens", "tidebed-ar-390.png"))

        # 달력 탭 즐겨찾기 목록
        page.click(".tab[data-tab='cal']")
        page.wait_for_timeout(2500)
        out["cal"] = page.evaluate("""() => ({
            favs: [...document.querySelectorAll('#favList .fav-item')].map(x => x.textContent.replace(/\\s+/g,' ').trim()),
            meta: document.getElementById('calStationMeta').textContent
        })""")
        page.screenshot(path=os.path.join(ROOT, "screens", "tidebed-cal-fav-390.png"))

        # 새로고침 후에도 해수욕장 유지 (저장된 장소)
        page.click(".tab[data-tab='tide']")
        page.wait_for_timeout(500)
        page.reload(wait_until="load")
        page.wait_for_timeout(3500)
        out["persist"] = page.evaluate("""() => ({
            name: document.getElementById('stationName').textContent,
            badge: document.getElementById('srcBadge').textContent
        })""")
        out["errors"] = errs[:10]
        b.close()
    httpd.shutdown()
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
