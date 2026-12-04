#!/usr/bin/env python3
"""물때·낚시 용어 설명(팝업/바텀시트) 자동 검증.

- 360x740 · 390x844 두 폭에서 콘솔 오류 0, 가로 넘침 0
- 용어를 누르면 팝업이 열리고 제목·설명이 맞는지
- 팝업 안의 '다른 용어' 알약으로 내용이 바뀌는지
- ✕ 버튼 / 바탕(백드롭) / Escape 세 가지로 닫히는지
- 탑뷰 백사장 그림 아래 참고 문구가 있는지
- 팝업 열린 화면을 screens/term-popup-*.png 로 저장

    python3 tools/test_glossary.py            # 검증 + 스크린샷
"""
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("GLOSS_PORT", "8771"))
SHOTS = os.path.join(ROOT, "screens")
TMP_SHOTS = "/workspace/tmp/gloss-test"

DISCLAIMER = "해수욕장마다 백사장 길이·경사가 달라 실제 물 들어오는 위치와 다를 수 있으니 참고용으로 확인하세요."

# 용어 -> (여는 곳, 팝업 제목, 설명에 들어 있어야 하는 낱말)
CASES = [
    ("간조", "#rangeLow .term", "간조", "가장 많이 빠진"),
    ("만조", "#rangeHigh .term", "만조", "가장 높이 차오른"),
    ("초날물", "#fishList .fw-name.term >> nth=0", None, "만조 직후 물이 막 빠지기"),
    ("초들물", "#fishList .fw-name.term >> nth=1", None, "간조 직후 물이 막 들어오기"),
    ("물참", "#beachPct", None, None),  # 물참은 라벨(.br-k.term)이 버튼 — 아래에서 따로 처리
]


def fail(msg):
    print("  FAIL:", msg)
    return False


def run_width(pw, w, h, results):
    ok = True
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                              is_mobile=True, has_touch=True)
    page = ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(f"console {m.type}: {m.text}")
            if m.type == "error" and "Failed to load resource" not in m.text else None)
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
    page.wait_for_timeout(1500)

    def sheet_open():
        return page.evaluate("() => { const s = document.getElementById('sheetGloss'); "
                             "return !!s && !s.hidden; }")

    def title():
        return page.inner_text("#glossTitle")

    def desc():
        return page.inner_text("#glossDesc")

    def close_x():
        page.click("#sheetGloss .sheet-close")

    # ── 0. 데이터가 실제로 그려졌는지
    try:
        page.wait_for_selector("#fishList .fish-row", timeout=15000)
    except Exception:
        ok = fail(f"{w}: 낚시 타이밍 목록이 그려지지 않음(조석 데이터 로드 실패)")
        return ok, errs

    # ── 1. 참고 문구(백사장 그림 아래)
    disc = page.inner_text(".beach-disc")
    if DISCLAIMER not in disc:
        ok = fail(f"{w}: 백사장 참고 문구 없음 → {disc!r}")
    else:
        # 그림(.beach-stage) 다음에 오는지
        after = page.evaluate("""() => {
          const stage = document.querySelector('.beach-stage');
          const node = stage.nextElementSibling;
          return node ? (node.className + '|' + node.textContent.slice(0, 20)) : null;
        }""")
        print(f"  {w}: beach-stage 다음 요소 = {after}")

    # ── 2. 용어 열기/닫기
    page.evaluate("() => document.querySelector('#tideScroll').scrollTo(0,0)")
    page.wait_for_timeout(200)
    page.click("#rangeLow .term")
    page.wait_for_timeout(350)
    if not sheet_open():
        ok = fail(f"{w}: #rangeLow 간조 → 팝업이 열리지 않음")
    elif title() != "간조" or "가장 많이 빠진" not in desc():
        ok = fail(f"{w}: 간조 팝업 내용 다름 → {title()} / {desc()[:40]}")
    else:
        print(f"  {w}: 간조 팝업 ok")

    # 팝업 안에서 다른 용어로 전환
    page.click("#glossPills .gloss-pill:has-text('초날물')")
    page.wait_for_timeout(300)
    if title() != "초날물" or "만조 직후" not in desc():
        ok = fail(f"{w}: 팝업 내부 전환 실패 → {title()} / {desc()[:40]}")
    elif not sheet_open():
        ok = fail(f"{w}: 팝업 내부 전환 시 팝업이 닫힘")
    else:
        print(f"  {w}: 팝업 내부 용어 전환 ok")

    # ✕ 닫기
    close_x()
    page.wait_for_timeout(300)
    if sheet_open():
        ok = fail(f"{w}: ✕ 로 닫히지 않음")
    else:
        print(f"  {w}: ✕ 닫기 ok")

    # 백드롭 닫기
    page.click("#rangeLow .term")
    page.wait_for_timeout(300)
    page.click("#sheetGloss .sheet-backdrop", position={"x": 20, "y": 20})
    page.wait_for_timeout(300)
    if sheet_open():
        ok = fail(f"{w}: 바탕 탭으로 닫히지 않음")
    else:
        print(f"  {w}: 바탕 탭 닫기 ok")

    # Escape 닫기
    page.click("#rangeLow .term")
    page.wait_for_timeout(300)
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)
    if sheet_open():
        ok = fail(f"{w}: Escape 로 닫히지 않음")
    else:
        print(f"  {w}: Escape 닫기 ok")

    # ── 3. 각 화면의 용어들
    def check_term(selector, expect_title, must_text, label):
        nonlocal ok
        page.evaluate("() => document.querySelectorAll('.view.is-active .scroll').forEach(e => e.scrollTo(0,0))")
        page.wait_for_timeout(150)
        try:
            el = page.query_selector(selector)
            if not el:
                ok = fail(f"{w}: {label} 요소 없음 ({selector})")
                return
            el.scroll_into_view_if_needed()
            page.wait_for_timeout(120)
            el.click()
            page.wait_for_timeout(320)
        except Exception as e:  # noqa: BLE001
            ok = fail(f"{w}: {label} 클릭 실패 {e}")
            return
        if not sheet_open():
            ok = fail(f"{w}: {label} → 팝업이 열리지 않음")
            return
        t = title()
        d = desc()
        good = (expect_title is None or t == expect_title) and (must_text is None or must_text in d)
        if not good:
            ok = fail(f"{w}: {label} 팝업 내용 다름 → {t} / {d[:40]}")
        else:
            print(f"  {w}: {label} ({t}) ok")
        close_x()
        page.wait_for_timeout(220)

    check_term("#rangeHigh .term", "만조", "가장 높이 차오른", "현재 조위 범례 만조")
    check_term("#nextEvent .term", None, None, "다음 만조 안내")
    check_term(".beach-cap .term", "만조", "가장 높이 차오른", "탑뷰 캡션 만조")
    check_term(".br-k.term", "물참", "몇 % 차", "탑뷰 물참")
    check_term("#fishList .fw-name.term >> nth=0", None, "직후", "낚시 초날물/초들물")
    check_term(".fish-note .term >> nth=1", "간조", "가장 많이 빠진", "낚시 설명 간조")
    check_term(".stat-k .term", "조차", "높이 차이", "오늘 조차")

    # AR 탭 — 시간별 범례의 밀물/썰물
    page.click('button[data-tab="ar"]')
    page.wait_for_timeout(900)
    check_term("#hourLegend .term >> nth=0", "밀물", "점점 들어오는", "AR 시간별 범례 밀물")

    # 달력 탭
    page.click('button[data-tab="cal"]')
    page.wait_for_timeout(900)
    for label, txt in (("사리", "보름"), ("보통", "사리와 조금 사이"), ("조금", "상현·하현")):
        check_term(f".cal-legend .term:has-text('{label}')", label, txt, f"달력 {label}")
    check_term(".foot-note .term >> nth=0", "조차", "높이 차이", "달력 안내 조차")

    # '용어 보기' 목록 모드
    page.click("#btnGlossCal")
    page.wait_for_timeout(320)
    if not sheet_open() or title() != "물때·낚시 용어":
        ok = fail(f"{w}: 용어 보기(목록) 열기 실패 → {title() if sheet_open() else 'closed'}")
    else:
        n = page.eval_on_selector_all("#glossPills .gloss-pill", "els => els.length")
        if n < 11:
            ok = fail(f"{w}: 목록 알약 개수 부족 {n}")
        else:
            print(f"  {w}: 용어 목록 모드 ok (알약 {n}개)")
        # 목록에서 용어 선택 → 같은 시트에서 전환
        page.click("#glossPills .gloss-pill:has-text('사리')")
        page.wait_for_timeout(300)
        if title() != "사리":
            ok = fail(f"{w}: 목록에서 사리 선택 실패 → {title()}")
        else:
            print(f"  {w}: 목록에서 사리 선택 ok")
            if w == 390:
                page.screenshot(path=os.path.join(SHOTS, "term-popup-390.png"))
                print("  shot: screens/term-popup-390.png")
            if w == 360:
                page.screenshot(path=os.path.join(SHOTS, "term-popup-360.png"))
                print("  shot: screens/term-popup-360.png")
        close_x()
        page.wait_for_timeout(250)

    # ── 4. 넘침 검사(모든 탭)
    for tab in ("tide", "ar", "cal"):
        page.click(f'button[data-tab="{tab}"]')
        page.wait_for_timeout(650)
        info = page.evaluate("""() => {
          const de = document.scrollingElement;
          const sc = document.querySelector('.view.is-active .scroll');
          return {sw: de.scrollWidth, cw: de.clientWidth,
                  ssw: sc ? sc.scrollWidth : null, scw: sc ? sc.clientWidth : null};
        }""")
        bad = info["sw"] > info["cw"] or (info["ssw"] and info["ssw"] > info["scw"])
        print(f"  {w}x{h} tab={tab}: {info} {'OVERFLOW' if bad else 'ok'}")
        if bad:
            ok = fail(f"{w}: {tab} 탭 가로 넘침")
        if tab == "tide":
            page.evaluate("() => document.querySelector('#beachCard').scrollIntoView({block:'start'})")
            page.wait_for_timeout(350)
            page.screenshot(path=os.path.join(TMP_SHOTS, f"tide-beach-{w}.png"))
            if w == 390:
                page.screenshot(path=os.path.join(SHOTS, "beach-disclaimer-390.png"))
            page.evaluate("() => document.querySelector('#tideScroll').scrollTo(0,0)")
            page.wait_for_timeout(200)

    # 팝업 안쪽 넘침
    page.click('button[data-tab="tide"]')
    page.wait_for_timeout(500)
    page.click("#rangeLow .term")
    page.wait_for_timeout(350)
    over = page.evaluate("""() => {
      const de = document.scrollingElement;
      const panel = document.querySelector('#sheetGloss .sheet-panel');
      return {sw: de.scrollWidth, cw: de.clientWidth,
              pw: panel.scrollWidth, pc: panel.clientWidth};
    }""")
    if over["sw"] > over["cw"] or over["pw"] > over["pc"]:
        ok = fail(f"{w}: 팝업 가로 넘침 {over}")
    else:
        print(f"  {w}: 팝업 넘침 없음")
    page.keyboard.press("Escape")
    page.wait_for_timeout(250)

    if errs:
        ok = fail(f"{w}: 콘솔 오류 {errs[:5]}")
    else:
        print(f"  {w}x{h}: 콘솔 오류 0")

    browser.close()
    return ok, errs


def main():
    os.makedirs(SHOTS, exist_ok=True)
    os.makedirs(TMP_SHOTS, exist_ok=True)
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve_mock.py"), str(PORT)],
                           cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.4)
    ok = True
    try:
        with sync_playwright() as pw:
            for w, h in ((360, 740), (390, 844)):
                print(f"[{w}x{h}]")
                good, _ = run_width(pw, w, h, {})
                ok = ok and good
    finally:
        srv.terminate()
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
