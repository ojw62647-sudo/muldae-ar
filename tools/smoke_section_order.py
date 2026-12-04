#!/usr/bin/env python3
"""섹션 순서 편집 기능 검증 (360·390 모바일 폭)

확인 항목
  1) 기본 순서 · 가로 오버플로 0 · 콘솔/페이지 에러 0
  2) [순서 편집] 버튼 → 편집 모드(도구 줄 8개, 완료/기본 순서 버튼, 카드 내부 클릭 차단)
  3) ▲ 버튼으로 '낚시 타이밍'을 맨 위까지 → 순서 확인, 완료 후 새로고침해도 유지(localStorage)
  4) ≡ 핸들 포인터 드래그로 순서 바꾸기
  5) 카드 길게 누르기(450ms) → 편집 모드 진입
  6) [기본 순서] → 원래 순서 복원 + 저장값 삭제
  7) 재정렬 후에도 용어 팝업 · 백사장 슬라이더 · 관측소 전환이 동작
  8) 스크린샷 저장 (screens/reorder-edit-*.png, screens/reorder-fishing-top-*.png)

사용: python3 tools/smoke_section_order.py
"""
import json
import os
import subprocess
import sys
import time
import traceback

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8773
SHOTS = os.path.join(ROOT, "screens")
DEFAULT = ["hero", "gloss", "kids", "beach", "fish", "curve", "extremes", "stats"]
FISH_FIRST = ["fish"] + [x for x in DEFAULT if x != "fish"]

ORDER_JS = "() => [...document.querySelectorAll('#tideSections > .tide-sec')].map(s => s.getAttribute('data-section-id'))"
OVERFLOW_JS = """() => {
    const de = document.scrollingElement;
    const sc = document.querySelector('#view-tide .scroll');
    return [de.scrollWidth, de.clientWidth, sc.scrollWidth, sc.clientWidth];
}"""


def run_view(pw, w, h):
    tag = str(w)
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                              is_mobile=True, has_touch=True)
    page = ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(f"{m.type}: {m.text}")
            if m.type == "error" and "Failed to load resource" not in m.text else None)
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    info = {}
    checks = []

    def check(name, cond, detail=None):
        checks.append({"ok": bool(cond), "name": name, "detail": detail})

    def ready():
        page.wait_for_function(
            "() => { const e = document.getElementById('beachCm'); return e && /^\\d+$/.test(e.textContent); }",
            timeout=25000)
        page.wait_for_timeout(700)

    def pos(sel):
        page.locator(sel).first.scroll_into_view_if_needed()
        page.wait_for_timeout(150)
        return page.locator(sel).first.bounding_box()

    try:
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
        ready()

        # ── 1) 기본 상태 ──
        info["defaultOrder"] = page.evaluate(ORDER_JS)
        info["overflow0"] = page.evaluate(OVERFLOW_JS)
        info["toolsHiddenIdle"] = page.evaluate(
            "() => getComputedStyle(document.querySelector('#tideSections > .tide-sec .sec-tools')).display")
        info["toggleLabel"] = page.evaluate("() => document.getElementById('btnOrderEditLabel').textContent")
        info["resetHiddenIdle"] = page.evaluate("() => document.getElementById('btnOrderReset').hidden")
        info["hintHiddenIdle"] = page.evaluate("() => document.getElementById('orderHint').hidden")
        check("기본 순서 유지", info["defaultOrder"] == DEFAULT, info["defaultOrder"])
        check("기본 상태에 도구 줄 숨김", info["toolsHiddenIdle"] == "none")
        check("기본 상태 버튼 문구", info["toggleLabel"] == "순서 편집")
        check("기본 상태 [기본 순서] 숨김", info["resetHiddenIdle"] and info["hintHiddenIdle"])

        # ── 1-b) 길게 누르기가 조작 요소를 방해하지 않는지 ──
        term = pos("#tideSections > .tide-sec[data-section-id='fish'] .card .term")
        page.mouse.move(term["x"] + term["width"] / 2, term["y"] + term["height"] / 2)
        page.mouse.down()
        page.wait_for_timeout(700)
        info["holdOnTerm"] = page.evaluate("""() => ({
            editing: document.getElementById('tideSections').classList.contains('is-editing'),
            dragging: !!document.querySelector('.tide-sec.is-dragging')
        })""")
        page.mouse.up()
        page.wait_for_timeout(350)
        info["holdOnTerm"]["glossary"] = page.evaluate("() => !document.getElementById('sheetGloss').hidden")
        check("용어 버튼 길게 눌러도 편집 모드 아님",
              not info["holdOnTerm"]["editing"] and not info["holdOnTerm"]["dragging"]
              and info["holdOnTerm"]["glossary"], info["holdOnTerm"])
        page.click("#sheetGloss .sheet-close")
        page.wait_for_timeout(250)

        slider = pos("#beachSlider")
        page.mouse.move(slider["x"] + slider["width"] * 0.5, slider["y"] + slider["height"] / 2)
        page.mouse.down()
        page.wait_for_timeout(700)
        info["holdOnSlider"] = page.evaluate(
            "() => document.getElementById('tideSections').classList.contains('is-editing')")
        page.mouse.up()
        page.wait_for_timeout(200)
        check("슬라이더 길게 눌러도 편집 모드 아님", not info["holdOnSlider"], info["holdOnSlider"])

        gloss = pos("#btnGloss")
        page.mouse.move(gloss["x"] + gloss["width"] * 0.5, gloss["y"] + gloss["height"] / 2)
        page.mouse.down()
        page.wait_for_timeout(700)
        info["holdOnGlossStrip"] = page.evaluate("""() => ({
            editing: document.getElementById('tideSections').classList.contains('is-editing'),
            glossary: !document.getElementById('sheetGloss').hidden
        })""")
        page.mouse.up()
        page.wait_for_timeout(300)
        check("용어 보기 스트립은 원래대로 열림",
              not info["holdOnGlossStrip"]["editing"], info["holdOnGlossStrip"])
        if page.evaluate("() => !document.getElementById('sheetGloss').hidden"):
            page.click("#sheetGloss .sheet-close")
            page.wait_for_timeout(250)
        page.evaluate("() => { document.querySelector('#view-tide .scroll').scrollTop = 0; }")
        page.wait_for_timeout(200)

        # ── 2) 편집 모드 ──
        page.click("#btnOrderEdit")
        page.wait_for_timeout(300)
        info["edit"] = page.evaluate("""() => ({
            editing: document.getElementById('tideSections').classList.contains('is-editing'),
            pressed: document.getElementById('btnOrderEdit').getAttribute('aria-pressed'),
            label: document.getElementById('btnOrderEditLabel').textContent,
            resetHidden: document.getElementById('btnOrderReset').hidden,
            hintHidden: document.getElementById('orderHint').hidden,
            tools: [...document.querySelectorAll('#tideSections > .tide-sec')].map(s => ({
                id: s.getAttribute('data-section-id'),
                name: (s.querySelector('.sec-name') || {}).textContent,
                tools: getComputedStyle(s.querySelector('.sec-tools')).display,
                pe: getComputedStyle(s.querySelector('.card, .gloss-strip, .sec-head')).pointerEvents
            })),
            upDisabledFirst: document.querySelector('#tideSections > .tide-sec .sec-move[data-dir="-1"]').disabled,
            downDisabledLast: [...document.querySelectorAll('#tideSections > .tide-sec')].pop()
                .querySelector('.sec-move[data-dir="1"]').disabled,
            overflow: (() => {
                const de = document.scrollingElement;
                const sc = document.querySelector('#view-tide .scroll');
                return [de.scrollWidth, de.clientWidth, sc.scrollWidth, sc.clientWidth];
            })()
        })""")
        check("편집 모드 진입", info["edit"]["editing"] and info["edit"]["pressed"] == "true")
        check("편집 모드 버튼 문구=완료", info["edit"]["label"] == "완료")
        check("편집 모드 [기본 순서]·안내 표시", not info["edit"]["resetHidden"] and not info["edit"]["hintHidden"])
        check("섹션 8개 모두 도구 줄", len(info["edit"]["tools"]) == 8
              and all(t["tools"] == "flex" for t in info["edit"]["tools"]))
        check("편집 중 카드 내부 클릭 차단", all(t["pe"] == "none" for t in info["edit"]["tools"]), info["edit"]["tools"])
        check("첫 섹션 ▲ 비활성", info["edit"]["upDisabledFirst"])
        check("마지막 섹션 ▼ 비활성", info["edit"]["downDisabledLast"])
        check("편집 모드 가로 오버플로 0",
              info["edit"]["overflow"][0] <= info["edit"]["overflow"][1]
              and info["edit"]["overflow"][2] <= info["edit"]["overflow"][3], info["edit"]["overflow"])

        page.evaluate("""() => {
            document.querySelector('.tabbar').style.visibility = 'hidden';
            document.querySelector('#view-tide .scroll').scrollTop = 0;
        }""")
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(SHOTS, f"reorder-edit-{tag}.png"))

        # ── 3) ▲로 낚시를 맨 위로 ──
        for _ in range(DEFAULT.index("fish")):
            page.evaluate("""() => {
                const fish = [...document.querySelectorAll('#tideSections > .tide-sec')]
                    .find(s => s.getAttribute('data-section-id') === 'fish');
                fish.querySelector('.sec-move[data-dir="-1"]').click();
            }""")
            page.wait_for_timeout(130)
        info["afterMoveUp"] = page.evaluate(ORDER_JS)
        info["fishUpDisabled"] = page.evaluate("""() => {
            const fish = [...document.querySelectorAll('#tideSections > .tide-sec')]
                .find(s => s.getAttribute('data-section-id') === 'fish');
            return fish.querySelector('.sec-move[data-dir="-1"]').disabled;
        }""")
        info["storedWhileEditing"] = page.evaluate("() => localStorage.getItem('tidear.sectionOrder.v1')")
        check("▲로 낚시 맨 위 이동", info["afterMoveUp"] == FISH_FIRST, info["afterMoveUp"])
        check("맨 위 낚시 ▲ 비활성", info["fishUpDisabled"])
        check("이동 즉시 저장", info["storedWhileEditing"] == json.dumps(FISH_FIRST, separators=(",", ":")),
              info["storedWhileEditing"])

        page.click("#btnOrderEdit")
        page.wait_for_timeout(300)
        info["afterDone"] = page.evaluate("""() => {
            const sc = document.querySelector('#view-tide .scroll');
            const top = el => Math.round(el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop);
            return {
                order: [...document.querySelectorAll('#tideSections > .tide-sec')].map(s => s.getAttribute('data-section-id')),
                label: document.getElementById('btnOrderEditLabel').textContent,
                tools: getComputedStyle(document.querySelector('#tideSections > .tide-sec .sec-tools')).display,
                fishTop: top(document.querySelector('.card.fish')),
                heroTop: top(document.querySelector('.card.hero')),
                metaTop: top(document.getElementById('stationMeta'))
            };
        }""")
        check("완료 후 순서 유지", info["afterDone"]["order"] == FISH_FIRST, info["afterDone"]["order"])
        check("완료 후 도구 줄 숨김", info["afterDone"]["tools"] == "none"
              and info["afterDone"]["label"] == "순서 편집")
        check("낚시가 현재 조위보다 위", info["afterDone"]["fishTop"] < info["afterDone"]["heroTop"],
              [info["afterDone"]["fishTop"], info["afterDone"]["heroTop"]])

        page.evaluate("() => { document.querySelector('#view-tide .scroll').scrollTop = 0; }")
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(SHOTS, f"reorder-fishing-top-{tag}.png"))

        # ── 새로고침 후 유지 ──
        page.reload(wait_until="load")
        ready()
        info["afterReload"] = page.evaluate(ORDER_JS)
        info["fishFirstAfterReload"] = page.evaluate("""() => {
            const first = document.querySelector('#tideSections > .tide-sec');
            return {id: first.getAttribute('data-section-id'),
                    fishTop: Math.round(document.querySelector('.card.fish').getBoundingClientRect().top),
                    heroTop: Math.round(document.querySelector('.card.hero').getBoundingClientRect().top),
                    chartW: document.getElementById('tideChart').getBoundingClientRect().width,
                    beachH: Math.round(document.querySelector('.card.beach').getBoundingClientRect().height)};
        }""")
        info["overflowAfterReload"] = page.evaluate(OVERFLOW_JS)
        check("새로고침 후 낚시 맨 위 유지", info["afterReload"] == FISH_FIRST, info["afterReload"])
        check("새로고침 후 카드 그리기 정상",
              info["fishFirstAfterReload"]["chartW"] > 200 and info["fishFirstAfterReload"]["beachH"] > 300,
              info["fishFirstAfterReload"])

        # ── 7) 재정렬 후 기존 기능 ──
        # (a) 낚시 카드의 용어 버튼 → 용어 팝업
        page.evaluate("() => { document.querySelector('#view-tide .scroll').scrollTop = 0; }")
        page.wait_for_timeout(200)
        page.locator(".card.fish .term").first.click()
        page.wait_for_timeout(350)
        info["glossary"] = page.evaluate("""() => ({
            open: !document.getElementById('sheetGloss').hidden,
            title: document.getElementById('glossTitle').textContent,
            desc: document.getElementById('glossDesc').textContent.slice(0, 24),
            pills: document.querySelectorAll('#glossPills .gloss-pill').length
        })""")
        check("재정렬 후 용어 팝업", info["glossary"]["open"] and len(info["glossary"]["desc"]) > 5
              and info["glossary"]["pills"] == 11, info["glossary"])
        page.click("#sheetGloss .sheet-close")
        page.wait_for_timeout(250)

        # (b) 백사장 슬라이더
        page.evaluate("""() => {
            const s = document.getElementById('beachSlider');
            s.value = '600';
            s.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        page.wait_for_timeout(300)
        info["beachScrub"] = page.evaluate("""() => ({
            time: document.getElementById('beachTime').textContent,
            cm: document.getElementById('beachCm').textContent,
            pct: document.getElementById('beachPct').textContent,
            water: (document.getElementById('bwWater') || { getAttribute: () => '' }).getAttribute('d').slice(0, 14)
        })""")
        check("재정렬 후 백사장 슬라이더", info["beachScrub"]["cm"].isdigit()
              and info["beachScrub"]["time"] == "10:00", info["beachScrub"])
        page.click("#beachNow")
        page.wait_for_timeout(200)

        # (c) 관측소 전환
        page.click("#btnStation")
        page.wait_for_timeout(400)
        page.evaluate("() => { const r = document.querySelector('.station-row[data-code=\"DT_0004\"]'); if (r) r.click(); }")
        page.wait_for_timeout(2800)
        info["stationSwitch"] = page.evaluate("""() => ({
            station: document.getElementById('stationName').textContent,
            beach: document.getElementById('beachCm').textContent,
            rows: document.querySelectorAll('.fish-row').length,
            order: [...document.querySelectorAll('#tideSections > .tide-sec')].map(s => s.getAttribute('data-section-id'))
        })""")
        check("재정렬 후 관측소 전환", info["stationSwitch"]["station"] == "제주"
              and info["stationSwitch"]["rows"] >= 1, info["stationSwitch"])
        check("관측소 전환 후에도 순서 유지", info["stationSwitch"]["order"] == FISH_FIRST)

        # ── 5) 카드 길게 누르기 ──
        box = pos('#tideSections > .tide-sec[data-section-id="curve"] .card .card-head h2')
        page.mouse.move(box["x"] + 20, box["y"] + box["height"] / 2)
        page.mouse.down()
        page.wait_for_timeout(750)
        info["longPress"] = page.evaluate("""() => ({
            editing: document.getElementById('tideSections').classList.contains('is-editing'),
            label: document.getElementById('btnOrderEditLabel').textContent,
            toast: document.getElementById('toast').textContent,
            dragging: !!document.querySelector('.tide-sec.is-dragging')
        })""")
        page.mouse.up()
        page.wait_for_timeout(200)
        info["longPressTools"] = page.evaluate(
            "() => [...document.querySelectorAll('#tideSections > .tide-sec .sec-tools')].filter(t => getComputedStyle(t).display !== 'none').length")
        check("길게 누르면 편집 모드", info["longPress"]["editing"], info["longPress"])
        check("길게 누르면 도구 줄 표시", info["longPressTools"] == 8, info["longPressTools"])

        # ── 4) ≡ 드래그 ──
        page.evaluate("() => { document.querySelector('#view-tide .scroll').scrollTop = 0; }")
        page.wait_for_timeout(200)
        page.evaluate("""() => {
            const sc = document.querySelector('#view-tide .scroll');
            const hero = document.querySelector('#tideSections > .tide-sec[data-section-id="hero"]');
            const r1 = hero.getBoundingClientRect(), r2 = sc.getBoundingClientRect();
            sc.scrollTop += (r1.top - r2.top) - 150;
        }""")
        page.wait_for_timeout(250)
        drag = page.evaluate("""() => {
            const grip = document.querySelector('#tideSections > .tide-sec[data-section-id="hero"] .sec-grip')
                .getBoundingClientRect();
            return {x: grip.x + grip.width / 2, y: grip.y + grip.height / 2};
        }""")
        page.mouse.move(drag["x"], drag["y"])
        info["dragPts"] = drag
        info["dragPre"] = page.evaluate("""([x, y]) => {
            const el = document.elementFromPoint(x, y);
            return {editing: document.getElementById('tideSections').classList.contains('is-editing'),
                    el: el ? el.tagName + '.' + el.className : null};
        }""", [drag["x"], drag["y"]])
        page.mouse.down()
        info["dragPostDown"] = page.evaluate(
            "() => !!document.querySelector('.tide-sec.is-dragging')")
        for step in range(1, 12):
            page.mouse.move(drag["x"], drag["y"] + step * 30)
            page.wait_for_timeout(45)
        info["draggingClass"] = page.evaluate(
            "() => !!document.querySelector('#tideSections > .tide-sec.is-dragging')")
        page.mouse.up()
        page.wait_for_timeout(250)
        info["afterDrag"] = page.evaluate("""() => ({
            order: [...document.querySelectorAll('#tideSections > .tide-sec')].map(s => s.getAttribute('data-section-id')),
            dragging: !!document.querySelector('.tide-sec.is-dragging'),
            stored: localStorage.getItem('tidear.sectionOrder.v1')
        })""")
        check("끌기 중 표시", info["draggingClass"])
        check("끌기로 순서 변경",
              info["afterDrag"]["order"] != FISH_FIRST
              and info["afterDrag"]["order"][0] == "fish"
              and info["afterDrag"]["order"].index("hero") > 1
              and sorted(info["afterDrag"]["order"]) == sorted(DEFAULT),
              info["afterDrag"]["order"])
        check("끌기 끝나면 표시 해제", not info["afterDrag"]["dragging"])

        # ── 6) 기본 순서 ──
        page.click("#btnOrderReset")
        page.wait_for_timeout(350)
        info["afterReset"] = page.evaluate("""() => ({
            order: [...document.querySelectorAll('#tideSections > .tide-sec')].map(s => s.getAttribute('data-section-id')),
            stored: localStorage.getItem('tidear.sectionOrder.v1'),
            toast: document.getElementById('toast').textContent
        })""")
        check("기본 순서 복원", info["afterReset"]["order"] == DEFAULT, info["afterReset"]["order"])
        check("저장값 삭제", info["afterReset"]["stored"] is None, info["afterReset"]["stored"])

        page.click("#btnOrderEdit")
        page.wait_for_timeout(250)
        info["finalIdle"] = page.evaluate("""() => ({
            tools: getComputedStyle(document.querySelector('#tideSections > .tide-sec .sec-tools')).display,
            label: document.getElementById('btnOrderEditLabel').textContent,
            resetHidden: document.getElementById('btnOrderReset').hidden
        })""")
        info["overflowEnd"] = page.evaluate(OVERFLOW_JS)
        check("완료 후 원상 복귀", info["finalIdle"]["tools"] == "none"
              and info["finalIdle"]["label"] == "순서 편집" and info["finalIdle"]["resetHidden"])

        # 기본 순서로 되돌린 뒤 새로고침 → 그대로
        page.reload(wait_until="load")
        ready()
        info["afterResetReload"] = page.evaluate(ORDER_JS)
        check("기본 순서 새로고침 후 유지", info["afterResetReload"] == DEFAULT, info["afterResetReload"])

        page.evaluate("() => { document.querySelector('.tabbar').style.visibility = ''; }")
    except Exception as e:  # noqa: BLE001
        info["fatal"] = str(e).split("\n")[0][:300]
        check("예외 없음", False, traceback.format_exc().splitlines()[-3:])
    finally:
        info["overflowEnd"] = info.get("overflowEnd") or page.evaluate(OVERFLOW_JS)
        for key in ("overflow0", "overflowAfterReload", "overflowEnd"):
            v = info.get(key)
            if v and (v[0] > v[1] or v[2] > v[3]):
                check(f"가로 오버플로 0 ({key})", False, v)
        info["errors"] = errs
        check("JS 에러 0", not errs, errs[:4])
        browser.close()
    return info, checks


def main():
    os.makedirs(SHOTS, exist_ok=True)
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve_mock.py"), str(PORT)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    report = {}
    ok = True
    try:
        with sync_playwright() as pw:
            for w, h in ((360, 740), (390, 844)):
                info, checks = run_view(pw, w, h)
                report[str(w)] = {"info": info, "checks": checks}
                for c in checks:
                    if not c["ok"]:
                        ok = False
                        print(f"[FAIL {w}] {c['name']} :: {c['detail']}")
                    else:
                        print(f"[ok   {w}] {c['name']}")
    finally:
        srv.terminate()
    with open(os.path.join(ROOT, ".section-order-report.json"), "w") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
