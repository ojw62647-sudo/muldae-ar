#!/usr/bin/env python3
"""푸터 정리 배포 확인 — '홈 화면에 추가' 카드 제거 + 원형 AR 수위 버튼과 푸터 겹침 0.

    python3 tools/verify_footer_clean.py                 # 배포본(https://muldae-ar-app.vercel.app/)
    LOCAL_URL=http://127.0.0.1:8766/index.html python3 tools/verify_footer_clean.py

390x844 모바일 뷰포트에서
  - #btnInstall / '홈 화면에 추가' 문구가 없는지
  - '지역 물때' 화면과 '달력·즐겨찾기' 화면을 맨 아래까지 내렸을 때
    푸터 링크 줄(개인정보처리방침 · 픽서 로케이션 · 문의)과
    탭바 위로 솟은 원형 .ar-fab 사각형이 겹치지 않는지(세로 간격 포함)
  - 콘솔 오류·페이지 오류·가로 넘침이 없는지
를 확인하고 screens/footer-clean-390.png 를 저장합니다.
"""
import os
import sys
import threading
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "screens")
UPSTREAM = "https://muldae-ar-app.vercel.app/api/tide"
PORT = int(os.environ.get("LOCAL_PORT", "8766"))
URL = os.environ.get("LOCAL_URL") or "https://muldae-ar-app.vercel.app/"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.split("?")[0].rstrip("/") == "/api/tide":
            q = urllib.parse.urlparse(self.path).query
            try:
                with urllib.request.urlopen(UPSTREAM + ("?" + q if q else ""), timeout=25) as r:
                    body = r.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as e:  # noqa: BLE001
                msg = ('{"error":"upstream %s"}' % str(e).replace('"', "'")).encode()
                self.send_response(502)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(msg)))
                self.end_headers()
                self.wfile.write(msg)
            return
        super().do_GET()


def start_server():
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


MEASURE = """() => {
  const links = document.querySelector('.app-foot .foot-links');
  const fab = document.querySelector('.ar-fab');
  const scroller = document.querySelector('#view-tide .scroll');
  const r = links.getBoundingClientRect();
  const f = fab.getBoundingClientRect();
  return {
    links: {top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right)},
    fab: {top: Math.round(f.top), bottom: Math.round(f.bottom), left: Math.round(f.left), right: Math.round(f.right)},
    gap: Math.round(f.top - r.bottom),
    atBottom: Math.round(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    text: links.textContent.replace(/\\s+/g, ' ').trim()
  };
}"""

MEASURE_CAL = """() => {
  const links = document.querySelector('#view-cal .cal-foot');
  const fab = document.querySelector('.ar-fab');
  const scroller = document.querySelector('#view-cal .scroll');
  const r = links.getBoundingClientRect();
  const f = fab.getBoundingClientRect();
  return {
    links: {top: Math.round(r.top), bottom: Math.round(r.bottom)},
    fab: {top: Math.round(f.top), left: Math.round(f.left), right: Math.round(f.right)},
    gap: Math.round(f.top - r.bottom),
    atBottom: Math.round(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    text: links.textContent.replace(/\\s+/g, ' ').trim()
  };
}"""


def main():
    local = bool(os.environ.get("LOCAL_URL"))
    srv = start_server() if local else None
    ok = True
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
        # 조석 데이터를 세 날짜(전날·당일·다음날) 불러오느라 몇 초 걸린다 — 데이터가 그려질 때까지 기다린다.
        try:
            page.wait_for_selector("#eventList .event", timeout=20000)
        except Exception:  # noqa: BLE001
            pass
        page.wait_for_timeout(1500)

        banner = page.locator("#btnInstall").count()
        banner_text = page.get_by_text("홈 화면에 추가").count()
        print(f"URL: {URL}")
        print(f"#btnInstall 개수: {banner}  |  '홈 화면에 추가' 문구 개수: {banner_text}")

        # 지역 물때: 맨 아래까지
        page.evaluate("() => { const s = document.querySelector('#view-tide .scroll'); s.scrollTop = s.scrollHeight; }")
        page.wait_for_timeout(900)
        tide = page.evaluate(MEASURE)
        print("지역 물때:", tide)
        page.screenshot(path=os.path.join(SHOTS, "footer-clean-390.png"))

        # 달력·즐겨찾기: 맨 아래까지
        page.click('.tab[data-tab="cal"]')
        page.wait_for_timeout(1600)
        page.evaluate("() => { const s = document.querySelector('#view-cal .scroll'); s.scrollTop = s.scrollHeight; }")
        page.wait_for_timeout(900)
        cal = page.evaluate(MEASURE_CAL)
        print("달력·즐겨찾기:", cal)
        page.screenshot(path=os.path.join(SHOTS, "footer-clean-cal-390.png"))

        checks = [
            ("홈 화면에 추가 카드 제거", banner == 0 and banner_text == 0),
            ("지역 물때 푸터가 AR 버튼과 겹치지 않음(간격>=12px)", tide["gap"] >= 12),
            ("달력 푸터가 AR 버튼과 겹치지 않음(간격>=12px)", cal["gap"] >= 12),
            ("지역 물때 맨 아래 도달", tide["atBottom"] <= 2),
            ("달력 맨 아래 도달", cal["atBottom"] <= 2),
            ("가로 넘침 없음", tide["overflowX"] <= 0 and cal["overflowX"] <= 0),
            ("콘솔 오류 없음", len(errs) == 0),
        ]
        for name, good in checks:
            print(("  ✅ " if good else "  ❌ ") + name)
            ok = ok and good
        if errs:
            print("콘솔 오류:", errs)

        b.close()
    if srv:
        srv.shutdown()
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
