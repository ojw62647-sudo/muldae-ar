#!/usr/bin/env python3
"""UX 확인 — 문구 순화(TideBED 노출 0) + 검색 시트가 키보드에 가리지 않는지.

    python3 tools/verify_ux_text_sheet.py            # 배포본(https://muldae-ar-app.vercel.app/)
    python3 tools/verify_ux_text_sheet.py --local    # 로컬 파일 + 라이브 중계 서버

(1) 첫 화면에 'TideBED' 글자가 하나도 없는지(보이는 글자 전체),
(2) 390x844 에서 검색 시트가 위에서 열리고 '을왕' 결과가 검색창 바로 아래에 보이는지,
(3) 키보드가 올라온 상태(visualViewport 420px)에서도 결과가 가리지 않는지
를 확인하고 screens/ux-home-390.png, screens/ux-search-top-390.png 를 남깁니다.
"""
import json
import os
import sys
import threading
import functools
import http.server
import socketserver
import urllib.parse
import urllib.request

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "screens")
PORT = 8767
UPSTREAM = "https://muldae-ar-app.vercel.app/api/tide"
URL = "https://muldae-ar-app.vercel.app/"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.split("?")[0].rstrip("/") == "/api/tide":
            q = urllib.parse.urlparse(self.path).query
            try:
                with urllib.request.urlopen(UPSTREAM + ("?" + q if q else ""), timeout=20) as r:
                    body = r.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as e:  # noqa: BLE001
                self.send_error(502, "upstream %s" % e)
            return
        super().do_GET()


def start_server():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Handler))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def visible_text(page):
    return page.evaluate("() => document.body.innerText")


def sheet_probe(page):
    """검색창 아래 첫 결과가 실제로 '보이는 영역' 안에 있는지 잰다."""
    return page.evaluate("""() => {
      const box = document.querySelector('#placeList .place-row');
      const inp = document.querySelector('#placeSearch');
      if (!box || !inp) return {rows: 0};
      const b = box.getBoundingClientRect(), i = inp.getBoundingClientRect();
      const vv = window.visualViewport;
      const visBottom = vv ? vv.height + vv.offsetTop : window.innerHeight;
      return {
        rows: document.querySelectorAll('#placeList .place-row').length,
        firstRowName: box.querySelector('.pr-name') ? box.querySelector('.pr-name').textContent : '',
        firstRowText: box.textContent.replace(/\\s+/g, ' ').trim(),
        inputTop: Math.round(i.top), inputBottom: Math.round(i.bottom),
        firstRowTop: Math.round(b.top), firstRowBottom: Math.round(b.bottom),
        visibleBottom: Math.round(visBottom),
        panelTop: Math.round(document.querySelector('#sheetPlace .sheet-panel').getBoundingClientRect().top),
        gapInputToRow: Math.round(b.top - i.bottom),
        fullyVisible: b.top >= i.bottom - 1 && b.bottom <= visBottom,
        listScrollable: (() => { const l = document.getElementById('placeList'); return l.scrollHeight > l.clientHeight; })(),
        placeListClient: document.getElementById('placeList').clientHeight,
        overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]
      };
    }""")


def main():
    local = "--local" in sys.argv
    out = {}
    httpd = start_server() if local else None
    url = "http://127.0.0.1:%d/index.html" % PORT if local else URL
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append("%s: %s" % (m.type, m.text))
                if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("pageerror", lambda e: errs.append("pageerror: %s" % e))
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => { const e = document.getElementById('curLevel'); return e && /^\\d+$/.test(e.textContent); }",
            timeout=45000)
        page.wait_for_timeout(2500)

        txt = visible_text(page)
        out["home"] = {
            "tidebedHits": txt.count("TideBED") + txt.lower().count("tidebed") - txt.count("TideBED"),
            "heroSub": page.text_content("#btnMyTide small").strip(),
            "stationMeta": page.text_content("#stationMeta").strip(),
            "badge": page.text_content("#srcBadge").strip(),
            "srcText": page.text_content("#srcText").strip(),
            "footNote": page.text_content(".foot-note").strip(),
            "overflow": page.evaluate("[document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth]"),
        }
        page.screenshot(path=os.path.join(SHOTS, "ux-home-390.png"))

        # ── 검색 시트 (보통 화면) ──────────────────────────────
        page.click("#btnPlaceSearch")
        page.wait_for_timeout(500)
        page.fill("#placeSearch", "을왕")
        page.wait_for_timeout(600)
        out["searchNormal"] = sheet_probe(page)
        page.screenshot(path=os.path.join(SHOTS, "ux-search-top-390.png"))

        # ── 키보드가 올라온 상태 흉내: 보이는 영역만 420px ─────────
        page.evaluate("""() => {
          const vv = window.visualViewport;
          try {
            Object.defineProperty(vv, 'height', { configurable: true, get: () => 420 });
            Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => 0 });
          } catch (e) {}
          vv.dispatchEvent(new Event('resize'));
        }""")
        page.wait_for_timeout(400)
        out["searchKeyboard"] = sheet_probe(page)
        out["keyboardCss"] = page.evaluate("""() => ({
          vvh: getComputedStyle(document.documentElement).getPropertyValue('--vvh').trim(),
          sheetH: Math.round(document.getElementById('sheetPlace').getBoundingClientRect().height),
          panelH: Math.round(document.querySelector('#sheetPlace .sheet-panel').getBoundingClientRect().height)
        })""")
        page.screenshot(path=os.path.join(SHOTS, "ux-search-keyboard-390.png"))

        # 결과 하나를 눌러 실제 반영되는지
        page.evaluate("""() => {
          const vv = window.visualViewport;
          try { Object.defineProperty(vv, 'height', { configurable: true, get: () => 844 }); } catch (e) {}
          vv.dispatchEvent(new Event('resize'));
        }""")
        page.wait_for_timeout(200)
        page.click("#placeList .place-row[data-kind='beach']")
        page.wait_for_timeout(3500)
        txt2 = visible_text(page)
        out["afterSelect"] = {
            "station": page.text_content("#stationName").strip(),
            "badge": page.text_content("#srcBadge").strip(),
            "srcText": page.text_content("#srcText").strip(),
            "stationMeta": page.text_content("#stationMeta").strip(),
            "calMeta": page.text_content("#calStationMeta").strip(),
            "tidebedInVisible": "TideBED" in txt2,
        }
        page.screenshot(path=os.path.join(SHOTS, "ux-home-beach-390.png"))

        # ── 짧은 화면(390x420)에서도 확인 ─────────────────────
        page2 = ctx.new_page()
        page2.set_viewport_size({"width": 390, "height": 420})
        page2.goto(url, wait_until="load")
        page2.wait_for_timeout(3000)
        page2.click("#btnPlaceSearch")
        page2.wait_for_timeout(400)
        page2.fill("#placeSearch", "을왕")
        page2.wait_for_timeout(600)
        out["searchShortViewport"] = sheet_probe(page2)
        page2.screenshot(path=os.path.join(SHOTS, "ux-search-top-390x420.png"))

        out["errors"] = errs
        b.close()
    if httpd:
        httpd.shutdown()
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
