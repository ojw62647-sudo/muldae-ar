#!/usr/bin/env python3
"""플레이 스토어 자산 생성 — 스크린샷(1080x1920)·피처 그래픽(1024x500)·앱 아이콘(512).

    python3 tools/build_store_assets.py

1) 헤드리스 크롬(360x640 @3x = 1080x1920)으로 앱 화면을 캡처해
   playstore/screenshots/raw/ 에 저장하고,
2) 캡션을 얹은 9:16 스토어 스크린샷을 playstore/screenshots/01~05.png 로 만들고,
3) playstore/feature-graphic-1024x500.png, playstore/icon-512.png 를 만든다.
"""
import base64
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8769
STORE = os.path.join(ROOT, "playstore")
RAW = os.path.join(STORE, "screenshots", "raw")

FONT = '"Noto Sans CJK KR", "Noto Sans KR", sans-serif'


def shot_set(page, name, scroll_selector=None, scroll_to=None, wait=700, offset=8):
    """화면 하나를 1080x1920 으로 캡처."""
    if scroll_selector:
        page.evaluate(
            """([sel, target, off]) => {
                const sc = document.querySelector(sel);
                if (!sc) return;
                if (target === 'bottom') { sc.scrollTop = sc.scrollHeight; return; }
                const el = document.querySelector(target);
                if (el) sc.scrollTop = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - off;
            }""",
            [scroll_selector, scroll_to, offset],
        )
    page.wait_for_timeout(wait)
    path = os.path.join(RAW, name + ".png")
    page.screenshot(path=path)
    print("  capture", name, "->", path)
    return path


CAPTIONS = [
    ("01", "tide-top", "오늘의 물때, 한눈에", "지역 관측소의 지금 조위와 다음 만조·간조"),
    ("02", "beach", "탑뷰로 보는 백사장", "물이 어디까지 들어오는지 위에서 보듯이"),
    ("03", "fish", "물놀이·낚시 적기까지", "초들물·초날물 시간대와 실시간 바다 날씨"),
    ("04", "ar", "카메라 AR로 물높이", "지금 보이는 바다에 물높이 선을 겹쳐서"),
    ("05", "cal", "달력·즐겨찾기", "날짜별 조차와 물때를 달력으로 한 번에"),
]


SCREEN_HTML = """<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
  * {{ margin:0; padding:0; box-sizing:border-box; }}
  html,body {{ width:1080px; height:1920px; overflow:hidden; }}
  body {{
    font-family:{font};
    background:
      radial-gradient(120% 60% at 50% 0%, #103459 0%, rgba(9,27,51,0) 62%),
      radial-gradient(90% 50% at 100% 100%, #0a223c 0%, rgba(5,13,28,0) 70%),
      #050d1c;
    color:#eaf2ff;
    padding:76px 90px 40px;
  }}
  .cap {{ display:flex; flex-direction:column; gap:10px; margin-bottom:44px; }}
  .cap .k {{
    font-size:26px; font-weight:700; letter-spacing:.06em; color:#35e0d6;
  }}
  .cap h1 {{ font-size:62px; font-weight:800; letter-spacing:-0.035em; line-height:1.14; }}
  .cap p {{ font-size:33px; color:#8aa2be; letter-spacing:-0.01em; }}
  .phone {{
    width:900px; height:1600px; margin:0 auto; overflow:hidden;
    border-radius:44px;
    box-shadow:0 40px 90px -30px rgba(0,0,0,.95), 0 0 0 10px rgba(255,255,255,.07);
  }}
  .phone img {{ width:100%; height:100%; display:block; }}
</style></head><body>
  <div class="cap"><span class="k">물때랑</span><h1>{title}</h1><p>{sub}</p></div>
  <div class="phone"><img src="data:image/png;base64,{img}"></div>
</body></html>"""


FEATURE_HTML = """<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
  * {{ margin:0; padding:0; box-sizing:border-box; }}
  html,body {{ width:1024px; height:500px; overflow:hidden; }}
  body {{
    font-family:{font};
    position:relative; overflow:hidden;
    background:
      radial-gradient(90% 120% at 84% 6%, #12456e 0%, rgba(9,27,51,0) 62%),
      linear-gradient(160deg,#071b30 0%,#0a2b48 55%,#114b6d 100%);
    color:#eaf2ff;
  }}
  .glow {{ position:absolute; left:430px; top:-140px; width:620px; height:620px;
          background:radial-gradient(circle, rgba(255,196,86,.34) 0%, rgba(255,179,71,0) 62%); }}
  .wave {{ position:absolute; left:0; right:0; bottom:0; height:150px; }}
  .wave svg {{ width:100%; height:100%; display:block; }}
  .content {{ position:absolute; left:74px; top:86px; width:470px; }}
  .brand {{ display:flex; align-items:center; gap:16px; margin-bottom:22px; }}
  .brand img {{ width:72px; height:72px; border-radius:19px; box-shadow:0 12px 26px -12px #000; }}
  .brand b {{ font-size:66px; font-weight:800; letter-spacing:-0.045em; line-height:1; }}
  .tag {{ font-size:32px; font-weight:700; color:#bff2ee; letter-spacing:-0.02em; line-height:1.35; }}
  .sub {{ margin-top:10px; font-size:22px; color:#a9c2dc; letter-spacing:-0.01em; }}
  .pills {{ margin-top:24px; display:flex; flex-wrap:wrap; gap:9px; width:452px; }}
  .pill {{ font-size:19px; font-weight:600; color:#dceaff; padding:8px 15px; border-radius:999px;
          background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.16); }}
  .device {{ position:absolute; right:66px; top:62px; width:318px; height:560px; overflow:hidden;
            border-radius:32px; box-shadow:0 34px 70px -22px rgba(0,0,0,.92), 0 0 0 9px rgba(255,255,255,.08); }}
  .device img {{ width:100%; height:100%; display:block; }}
</style></head><body>
  <div class="glow"></div>
  <div class="wave"><svg viewBox="0 0 1024 190" preserveAspectRatio="none">
    <path d="M0 86 C 120 50, 210 118, 330 90 S 520 44, 640 82 S 860 124, 1024 86 L1024 190 L0 190 Z" fill="#1f7fd0" fill-opacity=".5"/>
    <path d="M0 120 C 140 86, 230 152, 360 122 S 560 78, 690 116 S 900 156, 1024 122 L1024 190 L0 190 Z" fill="#4ff0e2" fill-opacity=".7"/>
  </svg></div>
  <div class="content">
    <div class="brand"><img src="data:image/png;base64,{icon}"><b>물때랑</b></div>
    <div class="tag">AR로 보는<br>오늘의 물때</div>
    <div class="sub">밀물·썰물, 물높이, 바다 날씨까지 한 번에</div>
  </div>
  <div class="device"><img src="data:image/png;base64,{phone}"></div>
</body></html>"""


def main():
    os.makedirs(RAW, exist_ok=True)
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve_mock.py"), str(PORT)],
                           cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    raw = {}
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(viewport={"width": 360, "height": 640}, device_scale_factor=3,
                                      is_mobile=True, has_touch=True)
            page = ctx.new_page()
            page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
            page.wait_for_timeout(1500)

            raw["tide-top"] = shot_set(page, "tide-top")
            raw["beach"] = shot_set(page, "beach", ".view.is-active .scroll",
                                    '[data-section-id="beach"] .card', offset=-70)
            raw["fish"] = shot_set(page, "fish", ".view.is-active .scroll",
                                   '[data-section-id="fish"] .card')
            page.click('button[data-tab="ar"]')
            page.wait_for_timeout(4600)  # 카메라 없음 안내 토스트가 사라질 때까지
            page.locator(".ar-settings").is_visible()
            raw["ar"] = shot_set(page, "ar")
            page.click('button[data-tab="cal"]')
            page.wait_for_timeout(1200)
            raw["cal"] = shot_set(page, "cal")
            browser.close()

            # ── 스토어 스크린샷 합성 ──
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
            for idx, key, title, sub in CAPTIONS:
                img = base64.b64encode(open(raw[key], "rb").read()).decode()
                html = SCREEN_HTML.format(font=FONT, title=title, sub=sub, img=img)
                page.set_content(html)
                page.wait_for_timeout(220)
                out = os.path.join(STORE, "screenshots", f"{idx}-{key}.png")
                page.screenshot(path=out)
                print("  store screenshot ->", out)

            # ── 피처 그래픽 ──
            icon = base64.b64encode(open(os.path.join(ROOT, "icon-512.png"), "rb").read()).decode()
            page = browser.new_page(viewport={"width": 1024, "height": 500}, device_scale_factor=1)
            phone = base64.b64encode(open(raw["ar"], "rb").read()).decode()
            page.set_content(FEATURE_HTML.format(font=FONT, icon=icon, phone=phone))
            page.wait_for_timeout(250)
            fg = os.path.join(STORE, "feature-graphic-1024x500.png")
            page.screenshot(path=fg)
            print("  feature graphic ->", fg)
            browser.close()
    finally:
        srv.terminate()

    # 앱 아이콘(512) — 이미지 그대로 복사
    import shutil
    shutil.copyfile(os.path.join(ROOT, "icon-512.png"), os.path.join(STORE, "icon-512.png"))
    print("  icon -> playstore/icon-512.png")
    print("DONE")


if __name__ == "__main__":
    main()
