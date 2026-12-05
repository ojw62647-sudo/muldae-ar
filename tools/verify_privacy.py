#!/usr/bin/env python3
"""개인정보처리방침 페이지·안내 문구 검증 (헤드리스 크롬, 360/390px).

    python3 tools/verify_privacy.py [출력폴더]

확인하는 것
  · index.html 하단의 '예보 참고용' 안내와 개인정보처리방침 링크가 보이고, 탭바에 가리지 않는지
  · privacy.html 이 360/390px 에서 가로로 넘치지 않고, 카드가 화면 안에 들어오는지
  · 두 페이지 모두 콘솔/페이지 JS 오류가 없는지
  · privacy.html 의 .card 들이 서로 겹치지 않는지
"""
import json
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8767
OUT = sys.argv[1] if len(sys.argv) > 1 else "/workspace/tmp/privacy"

# footer 안내/링크가 실제로 있는지(내용 검사)
REQUIRED_TEXT = ["예보 참고용", "개인정보처리방침", "픽서 로케이션"]


def main():
    os.makedirs(OUT, exist_ok=True)
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve_mock.py"), str(PORT)],
                           cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    ok = True
    report = {}
    try:
        with sync_playwright() as pw:
            for w, h in ((360, 740), (390, 844)):
                browser = pw.chromium.launch()
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                          is_mobile=True, has_touch=True)
                page = ctx.new_page()
                errs = []
                page.on("console", lambda m: errs.append(f"{m.type}: {m.text}")
                        if m.type == "error" and "Failed to load resource" not in m.text else None)
                page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))

                # ── 1) 메인 화면 하단 안내 · 링크 ──
                page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
                page.wait_for_timeout(900)
                # 데이터가 늦게 렌더되면 scrollHeight 가 커지므로 두 번 내려 확인
                for _ in range(3):
                    page.evaluate("""() => {
                      const sc = document.querySelector('.view.is-active .scroll');
                      sc.scrollTop = sc.scrollHeight;
                    }""")
                    page.wait_for_timeout(450)
                info = page.evaluate("""() => {
                  const foot = document.querySelector('.app-foot');
                  const link = foot && foot.querySelector('a[href="./privacy.html"]');
                  const tab = document.querySelector('.tabbar');
                  const r = foot ? foot.getBoundingClientRect() : null;
                  const lr = link ? link.getBoundingClientRect() : null;
                  const tr = tab ? tab.getBoundingClientRect() : null;
                  const txt = foot ? foot.innerText : '';
                  const de = document.scrollingElement;
                  const sc = document.querySelector('.view.is-active .scroll');
                  return {
                    hasFoot: !!foot, text: txt,
                    footBottom: r ? Math.round(r.bottom) : null,
                    linkBox: lr ? [Math.round(lr.top), Math.round(lr.bottom), Math.round(lr.left), Math.round(lr.right)] : null,
                    tabTop: tr ? Math.round(tr.top) : null,
                    linkCoveredByTab: (lr && tr) ? (lr.bottom > tr.top + 1) : null,
                    sw: de.scrollWidth, cw: de.clientWidth,
                    ssw: sc ? sc.scrollWidth : null, scw: sc ? sc.clientWidth : null,
                    atBottom: sc ? (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) : null
                  };
                }""")
                shot = os.path.join(OUT, f"index-foot-{w}.png")
                page.screenshot(path=shot)
                miss = [t for t in REQUIRED_TEXT if t not in info["text"]]
                overflow = info["sw"] > info["cw"] or (info["ssw"] and info["ssw"] > info["scw"])
                print(f"[{w}] index footer: hasFoot={info['hasFoot']} missing={miss} overflow={overflow} "
                      f"linkCoveredByTab={info['linkCoveredByTab']} atBottom={info.get('atBottom')} shot={shot}")
                if not info["hasFoot"] or miss or overflow or info["linkCoveredByTab"] or not info.get("atBottom"):
                    ok = False

                # 링크를 실제로 눌러 이동 확인
                page.click('a[href="./privacy.html"]')
                page.wait_for_load_state("load")
                page.wait_for_timeout(500)
                url = page.url
                print(f"[{w}] privacy link -> {url}")
                if "privacy.html" not in url:
                    ok = False

                # ── 2) 개인정보처리방침 페이지 ──
                p2 = page.evaluate("""() => {
                  const de = document.scrollingElement;
                  const cards = [...document.querySelectorAll('.card')].map(c => c.getBoundingClientRect());
                  let overlap = false;
                  for (let i = 1; i < cards.length; i++) {
                    if (cards[i].top < cards[i-1].bottom - 1) overlap = true;
                  }
                  const bad = [...document.querySelectorAll('body *')].filter(el => {
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && (r.right > de.clientWidth + 1 || r.left < -1);
                  }).map(el => el.tagName.toLowerCase() + '.' + (el.className || '')).slice(0, 6);
                  return {title: document.title, sw: de.scrollWidth, cw: de.clientWidth,
                          cards: cards.length, overlap, offscreen: bad,
                          h1: (document.querySelector('h1') || {}).textContent,
                          textLen: document.body.innerText.length};
                }""")
                shot2 = os.path.join(OUT, f"privacy-{w}.png")
                page.screenshot(path=shot2, full_page=True)
                print(f"[{w}] privacy: {json.dumps(p2, ensure_ascii=False)} shot={shot2}")
                if p2["sw"] > p2["cw"] or p2["overlap"] or p2["offscreen"] or p2["cards"] < 6:
                    ok = False

                report[w] = {"index": info, "privacy": p2}
                if errs:
                    ok = False
                    print(f"[{w}] console errors: {errs}")
                else:
                    print(f"[{w}] no console errors")
                browser.close()
    finally:
        srv.terminate()
    print("RESULT:", "PASS" if ok else "FAIL")
    print(json.dumps(report, ensure_ascii=False)[:400])
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
