#!/usr/bin/env python3
"""탑뷰·아이들 안전·낚시 기능 검증 (360·390 모바일 폭)

- 콘솔/페이지 에러 0
- 가로 오버플로 0 (문서·스크롤 영역·새 카드)
- 탑뷰 슬라이더 스크럽 → 수위/%/물가(path) 변화
- 낚시 시간대 개수, 아이들 배너 문구, 날씨 타일
- 스크린샷 저장 (screens/)

사용: python3 tools/smoke_tide_extras.py
"""
import json
import os
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

# 헤드리스 크롬이 쓰는 시스템 라이브러리 경로(이 실행 환경 전용)
_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8771
SHOTS = os.path.join(ROOT, "screens")


def main():
    os.makedirs(SHOTS, exist_ok=True)
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve_mock.py"), str(PORT)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    ok = True
    report = {}
    try:
        with sync_playwright() as pw:
            for w, h in ((360, 740), (390, 844)):
                tag = str(w)
                browser = pw.chromium.launch()
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                          is_mobile=True, has_touch=True)
                page = ctx.new_page()
                errs = []
                page.on("console", lambda m: errs.append(f"{m.type}: {m.text}") if m.type == "error" else None)
                page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
                page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
                page.wait_for_selector("#kidsTitle", timeout=10000)
                page.wait_for_function(
                    "() => { const e = document.getElementById('beachCm'); return e && /^\\d+$/.test(e.textContent); }",
                    timeout=20000)
                page.wait_for_timeout(1200)

                info = {}
                info["kids"] = page.evaluate("""() => ({
                    title: document.getElementById('kidsTitle').textContent,
                    sub: document.getElementById('kidsSub').textContent,
                    tag: document.getElementById('kidsTag').textContent,
                    note: document.getElementById('kidsNote').textContent,
                    cls: document.getElementById('kidsCard').className
                })""")
                info["beach"] = page.evaluate("""() => ({
                    time: document.getElementById('beachTime').textContent,
                    cm: document.getElementById('beachCm').textContent,
                    pct: document.getElementById('beachPct').textContent,
                    sum: document.getElementById('beachSum').textContent,
                    trend: document.getElementById('beachTrend').textContent,
                    jumps: [...document.querySelectorAll('.beach-jump')].map(b => b.textContent)
                })""")
                info["fish"] = page.evaluate("""() => ({
                    rows: [...document.querySelectorAll('.fish-row')].map(r => r.textContent.replace(/\\s+/g,' ').trim()),
                    peak: !document.getElementById('fishPeak').hidden,
                    peakText: document.getElementById('fishPeak').textContent
                })""")

                # ── 슬라이더 스크럽 ──
                scrub, waters = [], set()
                for v in (0, 360, 720, 1080, 1430):
                    page.evaluate("""(v) => {
                        const s = document.getElementById('beachSlider');
                        s.value = String(v);
                        s.dispatchEvent(new Event('input', { bubbles: true }));
                    }""", v)
                    page.wait_for_timeout(120)
                    row = page.evaluate("""() => ({
                        v: document.getElementById('beachSlider').value,
                        time: document.getElementById('beachTime').textContent,
                        cm: document.getElementById('beachCm').textContent,
                        pct: document.getElementById('beachPct').textContent,
                        water: document.getElementById('bwWater').getAttribute('d').slice(0, 16),
                        foam: document.getElementById('bwWater').parentNode
                                .querySelector('g[transform]').getAttribute('transform')
                    })""")
                    scrub.append(row)
                    waters.add(row["water"] + row["foam"])
                info["scrub"] = scrub
                info["waterShapes"] = len(waters)

                # 극값 칩 클릭
                chip = page.evaluate("""() => {
                    const b = document.querySelector('.beach-jump');
                    if (!b) return null;
                    b.click();
                    return {label: b.textContent, min: b.getAttribute('data-min')};
                }""")
                page.wait_for_timeout(180)
                info["jumpClick"] = {
                    "chip": chip,
                    "state": page.evaluate(
                        "() => ({time: document.getElementById('beachTime').textContent, on: document.querySelector('.beach-jump.is-on') ? document.querySelector('.beach-jump.is-on').textContent : null})")
                }

                # 지금 버튼
                page.click("#beachNow")
                page.wait_for_timeout(200)
                info["nowBtn"] = page.evaluate(
                    "() => ({time: document.getElementById('beachTime').textContent, off: document.getElementById('beachNow').classList.contains('is-off')})")

                # 날씨
                try:
                    page.wait_for_function("() => document.getElementById('wxTemp').textContent !== '—'", timeout=9000)
                except Exception:
                    pass
                info["wx"] = page.evaluate("""() => ({
                    temp: document.getElementById('wxTemp').textContent,
                    sky: document.getElementById('wxSky').textContent,
                    wind: document.getElementById('wxWind').textContent,
                    dir: document.getElementById('wxWindDir').textContent,
                    wave: document.getElementById('wxWave').textContent,
                    note: document.getElementById('wxWaveNote').textContent,
                    meta: document.getElementById('wxMeta').textContent,
                    arrow: document.getElementById('wxArrow').style.transform
                })""")

                # ── 오버플로 ──
                info["overflow"] = page.evaluate("""() => {
                    const de = document.scrollingElement;
                    const sc = document.querySelector('.view.is-active .scroll');
                    const cards = [...document.querySelectorAll('.card.kids, .card.beach, .card.fish')]
                        .map(c => ({cls: c.className, sw: c.scrollWidth, cw: c.clientWidth}));
                    const svg = document.getElementById('beachSvg').getBoundingClientRect();
                    const stage = document.querySelector('.beach-stage').getBoundingClientRect();
                    const jumps = document.getElementById('beachJumps');
                    return {doc: [de.scrollWidth, de.clientWidth],
                            scroller: sc ? [sc.scrollWidth, sc.clientWidth] : null,
                            cards: cards,
                            svgFits: Math.round(svg.width) <= Math.round(stage.width) + 1,
                            svgH: Math.round(svg.height),
                            jumpsOverflow: jumps ? jumps.scrollWidth - jumps.clientWidth : 0};
                }""")

                # ── 스크린샷 ──
                page.evaluate("""() => {
                    document.querySelector('.tabbar').style.visibility = 'hidden';
                    document.querySelector('#view-tide .scroll').scrollTop = 0;
                }""")
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(SHOTS, f"tide-extras-top-{tag}.png"))
                for sel, name in (("#kidsCard", "tide-kids"), (".card.beach", "tide-beach"), (".card.fish", "tide-fish")):
                    box = page.locator(sel).bounding_box()
                    page.evaluate("(y) => { document.querySelector('#view-tide .scroll').scrollTop = y; }",
                                  max(0, box["y"] - 90))
                    page.wait_for_timeout(250)
                    page.locator(sel).screenshot(path=os.path.join(SHOTS, f"{name}-{tag}.png"))
                page.locator("#beachSvg").screenshot(path=os.path.join(SHOTS, f"tide-beach-scene-{tag}.png"))
                # 간조 무렵 장면도 한 장
                low = page.evaluate("""() => {
                    const bs = [...document.querySelectorAll('.beach-jump')];
                    const lowBtn = bs.find(b => b.className.indexOf('down') >= 0) || bs[0];
                    if (lowBtn) lowBtn.click();
                    return lowBtn ? lowBtn.textContent : null;
                }""")
                page.wait_for_timeout(250)
                page.locator("#beachSvg").screenshot(path=os.path.join(SHOTS, f"tide-beach-scene-low-{tag}.png"))
                info["lowShot"] = low
                page.evaluate("() => { document.querySelector('.tabbar').style.visibility = ''; }")

                # 다른 탭들
                for tab in ("ar", "cal", "tide"):
                    page.click(f'button[data-tab="{tab}"]')
                    page.wait_for_timeout(600)
                    ov = page.evaluate("""() => {
                        const de = document.scrollingElement;
                        const sc = document.querySelector('.view.is-active .scroll');
                        return [de.scrollWidth, de.clientWidth, sc ? sc.scrollWidth : null, sc ? sc.clientWidth : null];
                    }""")
                    info["tab_" + tab] = ov
                info["tideAfterTabs"] = page.evaluate(
                    "() => ({cm: document.getElementById('beachCm').textContent, sum: document.getElementById('beachSum').textContent})")

                info["errors"] = errs
                report[tag] = info

                bad = (info["overflow"]["doc"][0] > info["overflow"]["doc"][1]
                       or (info["overflow"]["scroller"] and info["overflow"]["scroller"][0] > info["overflow"]["scroller"][1])
                       or any(c["sw"] > c["cw"] for c in info["overflow"]["cards"])
                       or not info["overflow"]["svgFits"]
                       or info["overflow"]["jumpsOverflow"] > 0
                       or info["waterShapes"] < 4
                       or bool(errs))
                for tab in ("ar", "cal", "tide"):
                    ov = info["tab_" + tab]
                    if ov[0] > ov[1] or (ov[2] is not None and ov[2] > ov[3]):
                        bad = True
                if bad:
                    ok = False
                browser.close()

            # ══ 극단 상황 ══
            # 1) 관측소 바꾸기 (제주) — 카드·날씨 다시 계산
            b2 = pw.chromium.launch()
            c2 = b2.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                is_mobile=True, has_touch=True)
            pg = c2.new_page()
            e2 = []
            pg.on("console", lambda m: e2.append(f"{m.type}: {m.text}") if m.type == "error" else None)
            pg.on("pageerror", lambda e: e2.append(f"pageerror: {e}"))
            pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
            pg.wait_for_function(
                "() => { const e = document.getElementById('beachCm'); return e && /^\\d+$/.test(e.textContent); }",
                timeout=20000)
            pg.click("#btnStation")
            pg.wait_for_timeout(400)
            pg.evaluate("() => { const r = document.querySelector('.station-row[data-code=\"DT_0004\"]'); if (r) r.click(); }")
            pg.wait_for_timeout(2500)
            switch = pg.evaluate("""() => ({
                station: document.getElementById('stationName').textContent,
                kids: document.getElementById('kidsTitle').textContent,
                beach: document.getElementById('beachCm').textContent,
                jumps: [...document.querySelectorAll('.beach-jump')].map(b => b.textContent),
                rows: document.querySelectorAll('.fish-row').length,
                wx: document.getElementById('wxTemp').textContent,
                wxMeta: document.getElementById('wxMeta').textContent,
                sum: document.getElementById('beachSum').textContent
            })""")
            pg.wait_for_timeout(2500)
            switch["wx2"] = pg.evaluate("() => document.getElementById('wxTemp').textContent + ' / ' + document.getElementById('wxWave').textContent")
            switch["errors"] = e2
            report["stationSwitch"] = switch
            if e2 or switch["station"] != "제주":
                ok = False
            b2.close()

            # 2) 조석 데이터를 못 받을 때 — 카드 숨김·배너 안내, 에러 0
            b3 = pw.chromium.launch()
            c3 = b3.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                is_mobile=True, has_touch=True)
            pg = c3.new_page()
            e3 = []
            pg.on("console", lambda m: e3.append(f"{m.type}: {m.text}") if m.type == "error" else None)
            pg.on("pageerror", lambda e: e3.append(f"pageerror: {e}"))
            pg.add_init_script("localStorage.setItem('tidear.proxy.v1', JSON.stringify('http://127.0.0.1:45999/api/tide'))")
            pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
            pg.wait_for_timeout(6000)
            nodata = pg.evaluate("""() => ({
                kids: document.getElementById('kidsTitle').textContent,
                beachHidden: document.querySelector('.card.beach').hidden,
                fishHidden: document.querySelector('.card.fish').hidden,
                next: document.getElementById('nextEvent').textContent
            })""")
            # 네트워크 실패 로그(Failed to load resource)는 이 시나리오에서 정상 — JS 에러만 본다
            nodata["errors"] = [e for e in e3 if 'Failed to load resource' not in e]
            nodata["networkLogs"] = len(e3) - len(nodata["errors"])
            report["noData"] = nodata
            if nodata["errors"] or not nodata["beachHidden"] or not nodata["fishHidden"]:
                ok = False
            b3.close()
    finally:
        srv.terminate()
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
