#!/usr/bin/env python3
"""배포본(https://muldae-ar-app.vercel.app/)에서 AR 탭 카메라 자동 켜짐을 실제로 확인.

- 가짜 카메라(크로미움 플래그)로 실제 배포 URL 을 열어, AR 탭 진입만으로 카메라가 켜지는지
- 탭 이탈 시 스트림이 정리되고 복귀 시 다시 켜지는지
- 실제 /api/tide 조석 데이터가 함께 표시되는지
를 확인하고 스크린샷을 남깁니다.
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = "https://muldae-ar-app.vercel.app/"
OUT = sys.argv[1] if len(sys.argv) > 1 else "/workspace/tmp/ar-live"
FAKE = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]

INSTRUMENT = """
window.__cam = { gum: 0, stops: 0 };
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
    });
  };
})();
"""


def snap(page):
    return page.evaluate("""() => {
      const v = document.getElementById('arVideo');
      return {
        live: v.classList.contains('is-live'),
        button: document.getElementById('btnCamToggle').textContent.trim(),
        chip: document.getElementById('arModeChip').textContent.trim(),
        simHidden: document.getElementById('arSim').classList.contains('is-hidden'),
        level: document.getElementById('arLevel').textContent.trim(),
        station: document.getElementById('arStationName').textContent.trim(),
        gum: window.__cam.gum,
        stops: window.__cam.stops,
        sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller)
      };
    }""")


def main():
    os.makedirs(OUT, exist_ok=True)
    ok = True
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=FAKE)
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                                  has_touch=True, permissions=["camera"])
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append("console.%s: %s" % (m.type, m.text)) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append("pageerror: %s" % e))
        page.add_init_script(INSTRUMENT)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(1500)
        s0 = snap(page)
        page.click('button[data-tab="ar"]')
        page.wait_for_timeout(2500)
        s1 = snap(page)
        page.screenshot(path=os.path.join(OUT, "live-ar-camera-390.png"))
        page.click('button[data-tab="tide"]')
        page.wait_for_timeout(700)
        s2 = snap(page)
        page.click('button[data-tab="ar"]')
        page.wait_for_timeout(2000)
        s3 = snap(page)
        page.screenshot(path=os.path.join(OUT, "live-ar-camera-back-390.png"))
        print("initial:", json.dumps(s0, ensure_ascii=False))
        print("ar entry:", json.dumps(s1, ensure_ascii=False))
        print("left ar:", json.dumps(s2, ensure_ascii=False))
        print("back ar:", json.dumps(s3, ensure_ascii=False))
        if errs:
            print("errors:", errs[:8])
        checks = [
            ("진입 전 카메라 요청 없음", s0["gum"] == 0),
            ("AR 진입만으로 카메라 켜짐", s1["live"] and s1["simHidden"]),
            ("버튼 '카메라 끄기'", s1["button"] == "카메라 끄기"),
            ("실제 조위 표시", s1["level"] not in ("", "—")),
            ("이탈 시 스트림 정지", (not s2["live"]) and s2["stops"] >= 1),
            ("복귀 시 재켜짐", s3["live"] and s3["gum"] == s2["gum"] + 1),
            ("JS 오류 0", len(errs) == 0),
        ]
        for n, v in checks:
            print(("PASS " if v else "FAIL ") + n)
            ok = ok and v
        browser.close()
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
