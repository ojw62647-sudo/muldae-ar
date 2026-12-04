#!/usr/bin/env python3
"""AR 탭 '카메라 기본 켜짐' 동작 검증.

확인 항목
  1) AR 수위 탭에 들어가면 getUserMedia 가 자동으로 호출되는가 (버튼 안 눌러도)
  2) 카메라가 없거나 권한이 거부되면 조용히 시뮬레이션으로 넘어가고 콘솔/페이지 오류가 0인가
  3) 다른 탭으로 나가면 스트림을 정리(stop)하고, 돌아오면 자동으로 다시 켜는가
  4) 사용자가 직접 '카메라 끄기'를 누르면 그 세션에서는 시뮬레이션 유지(탭 재진입에도 안 켜짐)인가
  5) '카메라 켜기'를 누르면 즉시 켜지는가

로컬 정적 서버가 /api/tide 를 스텁으로 응답하므로, 404 같은 네트워크 잡음 없이
'진짜 JS 오류 0' 만 남습니다. (실행: LD_LIBRARY_PATH=/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu)
"""
import json
import os
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("PORT", "8771"))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/workspace/tmp/ar-camera"
URL = "http://127.0.0.1:%d/index.html" % PORT

INSTRUMENT = """
window.__cam = { gum: 0, stops: 0, lastError: null };
(function () {
  if (!navigator.mediaDevices) return;
  var orig = navigator.mediaDevices.getUserMedia;
  navigator.mediaDevices.getUserMedia = function (c) {
    window.__cam.gum++;
    return orig.call(navigator.mediaDevices, c).then(function (s) {
      s.getTracks().forEach(function (t) {
        var st = t.stop.bind(t);
        t.stop = function () { window.__cam.stops++; return st(); };
      });
      return s;
    }).catch(function (e) {
      window.__cam.lastError = (e && e.name) || String(e);
      throw e;
    });
  };
})();
"""

DENY = """
(function () {
  navigator.mediaDevices.getUserMedia = function () {
    window.__cam.gum++;
    window.__cam.lastError = 'NotAllowedError';
    return Promise.reject(new DOMException('denied', 'NotAllowedError'));
  };
})();
"""

NO_API = """
(function () {
  try {
    Object.defineProperty(navigator, 'mediaDevices', {
      get: function () { return undefined; }, configurable: true
    });
  } catch (e) {}
})();
"""

FAKE_CAM_ARGS = [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
]


class Handler(SimpleHTTPRequestHandler):
    """정적 파일 + /api/tide 스텁(중계 서버가 있는 실제 배포와 같은 조건)."""

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def do_GET(self):
        u = urlparse(self.path)
        if u.path.rstrip("/").endswith("/api/tide"):
            q = parse_qs(u.query)
            req = (q.get("reqDate") or [""])[0]
            y, m, d = req[:4], req[4:6], req[6:8]
            items = []
            for kind, hh in (("1", "04"), ("2", "10"), ("1", "16"), ("2", "22")):
                items.append({
                    "predcDt": "%s-%s-%s %s:00" % (y, m, d, hh),
                    "predcTdlvVl": "430" if kind == "1" else "80",
                    "extrSe": kind,
                    "obsvtrNm": "인천",
                })
            body = json.dumps({"header": {"resultCode": "00", "resultMsg": "OK"},
                               "body": {"items": {"item": items}}}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


def snap(page):
    return page.evaluate("""() => {
      const v = document.getElementById('arVideo');
      const t = document.getElementById('btnCamToggle');
      return {
        live: v.classList.contains('is-live'),
        hasStream: !!(v && v.srcObject),
        button: t.textContent.trim(),
        chip: document.getElementById('arModeChip').textContent.trim(),
        simHidden: document.getElementById('arSim').classList.contains('is-hidden'),
        gum: window.__cam.gum,
        stops: window.__cam.stops,
        lastError: window.__cam.lastError
      };
    }""")


def new_page(ctx, script=None):
    page = ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append("console.%s: %s" % (m.type, m.text)) if m.type == "error" else None)
    page.on("pageerror", lambda e: errs.append("pageerror: %s" % e))
    page.on("response", lambda r: errs.append("http %s %s" % (r.status, r.url)) if r.status >= 400 else None)
    page.add_init_script(INSTRUMENT)
    if script:
        page.add_init_script(script)
    return page, errs


def case_real_headless(pw, results):
    """카메라 없는 실제 headless Chromium — 자동 시도 후 시뮬레이션 폴백."""
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page, errs = new_page(ctx)
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(800)
    s0 = snap(page)
    page.click('button[data-tab="ar"]')
    page.wait_for_timeout(1500)
    s1 = snap(page)
    page.screenshot(path=os.path.join(OUT, "ar-fallback-390.png"))
    print("[A] 카메라 없음 → ", json.dumps({**s1, "initialGum": s0["gum"]}, ensure_ascii=False))
    results.append(("A 자동 시도(getUserMedia 호출)", s0["gum"] == 0 and s1["gum"] >= 1))
    results.append(("A 시뮬레이션 폴백", (not s1["live"]) and s1["simHidden"] is False))
    results.append(("A 재시도 버튼 노출", s1["button"] == "카메라 켜기"))
    results.append(("A 콘솔·페이지 오류 0", len(errs) == 0))
    if errs:
        print("    errors:", errs[:6])
    browser.close()


def case_denied(pw, results):
    """권한 거부(NotAllowedError)로 명시적 거절."""
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page, errs = new_page(ctx, DENY)
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(700)
    page.click('button[data-tab="ar"]')
    page.wait_for_timeout(700)
    s = snap(page)
    page.click('button[data-tab="tide"]')
    page.wait_for_timeout(300)
    page.click('button[data-tab="ar"]')
    page.wait_for_timeout(600)
    s2 = snap(page)
    print("[B] 권한 거부 → ", json.dumps({"first": s, "afterReenterGum": s2["gum"]}, ensure_ascii=False))
    results.append(("B 거부 시 오류 없이 폴백", (not s["live"]) and s["lastError"] == "NotAllowedError"))
    results.append(("B 거부 후 반복 요청 안 함", s2["gum"] == s["gum"]))
    results.append(("B 콘솔·페이지 오류 0", len(errs) == 0))
    if errs:
        print("    errors:", errs[:6])
    browser.close()


def case_no_api(pw, results):
    """mediaDevices 자체가 없는 브라우저(비보안 컨텍스트 등)."""
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page, errs = new_page(ctx, NO_API)
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(700)
    page.click('button[data-tab="ar"]')
    page.wait_for_timeout(600)
    s = snap(page)
    print("[C] mediaDevices 없음 → ", json.dumps(s, ensure_ascii=False))
    results.append(("C API 없음 시 오류 없이 폴백", (not s["live"]) and s["simHidden"] is False))
    results.append(("C 콘솔·페이지 오류 0", len(errs) == 0))
    if errs:
        print("    errors:", errs[:6])
    browser.close()


def case_fake_camera(pw, results):
    """가짜 카메라로 실제 '켜짐 → 탭 이탈 시 정지 → 복귀 시 재켜짐 → 수동 끄기 유지' 확인."""
    browser = pw.chromium.launch(args=FAKE_CAM_ARGS)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                              permissions=["camera"])
    page, errs = new_page(ctx)
    page.goto(URL, wait_until="load")
    page.wait_for_timeout(800)
    s0 = snap(page)
    page.click('button[data-tab="ar"]')
    page.wait_for_timeout(1800)
    s1 = snap(page)
    page.screenshot(path=os.path.join(OUT, "ar-camera-auto-390.png"))
    print("[D1] AR 진입 → ", json.dumps({**s1, "initialGum": s0["gum"]}, ensure_ascii=False))
    results.append(("D1 진입만으로 카메라 켜짐", s1["live"] and s1["hasStream"] and s0["gum"] == 0))
    results.append(("D1 버튼이 '카메라 끄기'", s1["button"] == "카메라 끄기"))
    results.append(("D1 시뮬레이션 배경 숨김", s1["simHidden"] is True))
    results.append(("D1 모드 칩 '카메라'", s1["chip"] in ("카메라", "카메라 AR")))

    page.click('button[data-tab="tide"]')
    page.wait_for_timeout(500)
    s2 = snap(page)
    print("[D2] 탭 이탈 → ", json.dumps(s2, ensure_ascii=False))
    results.append(("D2 이탈 시 스트림 정지", (not s2["live"]) and s2["stops"] >= 1 and not s2["hasStream"]))

    page.click('button[data-tab="ar"]')
    page.wait_for_timeout(1500)
    s3 = snap(page)
    print("[D3] AR 복귀 → ", json.dumps(s3, ensure_ascii=False))
    results.append(("D3 복귀 시 자동 재켜짐", s3["live"] and s3["gum"] == s2["gum"] + 1))

    page.click("#btnCamToggle")
    page.wait_for_timeout(600)
    s4 = snap(page)
    page.click('button[data-tab="cal"]')
    page.wait_for_timeout(400)
    page.click('button[data-tab="ar"]')
    page.wait_for_timeout(1200)
    s5 = snap(page)
    print("[D4] 수동 끄기 → ", json.dumps({"off": s4, "reenter": s5}, ensure_ascii=False))
    results.append(("D4 수동 끄면 즉시 시뮬레이션", (not s4["live"]) and s4["button"] == "카메라 켜기"))
    results.append(("D4 재진입해도 시뮬레이션 유지", (not s5["live"]) and s5["gum"] == s4["gum"]))

    page.click("#btnCamToggle")
    page.wait_for_timeout(1500)
    s6 = snap(page)
    print("[D5] 다시 켜기 → ", json.dumps(s6, ensure_ascii=False))
    results.append(("D5 버튼으로 다시 켜짐", s6["live"] and s6["gum"] == s5["gum"] + 1))
    results.append(("D 콘솔·페이지 오류 0", len(errs) == 0))
    if errs:
        print("    errors:", errs[:8])
    browser.close()


def main():
    os.makedirs(OUT, exist_ok=True)
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    time.sleep(0.4)
    results = []
    try:
        with sync_playwright() as pw:
            case_real_headless(pw, results)
            case_denied(pw, results)
            case_no_api(pw, results)
            case_fake_camera(pw, results)
    finally:
        httpd.shutdown()

    print("\n=== 결과 ===")
    for name, ok in results:
        print(("PASS " if ok else "FAIL ") + name)
    bad = [n for n, ok in results if not ok]
    print("RESULT:", "PASS" if not bad else "FAIL (%d)" % len(bad))
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
