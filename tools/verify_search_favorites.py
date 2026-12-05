#!/usr/bin/env python3
"""검색 시트 ⭐ 즐겨찾기 맨 위 섹션 배포본 확인.

    python3 tools/verify_search_favorites.py            # 배포본(LIVE_URL)
    LOCAL_URL=http://127.0.0.1:8000/index.html python3 tools/verify_search_favorites.py

을왕리해수욕장(beach) + 인천(관측소)을 즐겨찾기에 담아 두고
390px 화면에서 검색 시트를 열어 ⭐ 즐겨찾기 섹션이 🏖️ 해수욕장·📡 관측소보다
위에 뜨는지, 콘솔 오류·가로 넘침이 없는지 확인하고 스크린샷을 저장합니다.
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

_LIBS = "/workspace/.tmp/libs/usr/lib/x86_64-linux-gnu"
if os.path.isdir(_LIBS):
    os.environ["LD_LIBRARY_PATH"] = _LIBS + ((":" + os.environ["LD_LIBRARY_PATH"]) if os.environ.get("LD_LIBRARY_PATH") else "")

URL = os.environ.get("LOCAL_URL") or os.environ.get("LIVE_URL", "https://muldae-ar-app.vercel.app/")
SHOTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "screens")
FAVS = ["B:b032", "DT_0001"]  # 을왕리해수욕장(인천) · 인천 관측소


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
        ctx.add_init_script(
            "try { localStorage.setItem('tidear.favs.v1', JSON.stringify(%s)); } catch (e) {}" % json.dumps(FAVS))
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(f"{m.type}: {m.text}")
                if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        page.goto(URL, wait_until="load")
        page.wait_for_timeout(3500)

        # 홈 탭의 '해수욕장 · 관측소 검색' 버튼으로 시트 열기
        page.click("#btnPlaceSearch")
        page.wait_for_selector("#sheetPlace:not([hidden]) .place-row", timeout=15000)
        page.wait_for_timeout(700)

        info = page.evaluate("""() => {
            const box = document.getElementById('placeList');
            const heads = [...box.querySelectorAll('.region-head')].map(h => h.textContent.replace(/\\s+/g, ' ').trim());
            const favHead = box.querySelector('.region-head.is-fav');
            const rows = [...box.querySelectorAll('.place-row')].map(r => r.textContent.replace(/\\s+/g, ' ').trim());
            const favRows = [...box.querySelectorAll('.place-row')].slice(0, 2)
                .map(r => ({ name: r.querySelector('.pr-name').textContent,
                             ico: r.querySelector('.pr-ico').textContent,
                             sub: r.querySelector('.pr-sub').textContent,
                             star: r.querySelector('.pr-star').className }));
            const boxTop = box.getBoundingClientRect().top;
            const bHead = [...box.querySelectorAll('.region-head')].find(h => /해수욕장/.test(h.textContent));
            return {
                heads, favHeadTop: favHead ? Math.round(favHead.getBoundingClientRect().top) : null,
                beachHeadTop: bHead ? Math.round(bHead.getBoundingClientRect().top) : null,
                favRows, rowCount: rows.length,
                overflow: [document.scrollingElement.scrollWidth, document.scrollingElement.clientWidth],
                panelOverflow: (() => { const p = box.closest('.sheet-panel');
                    return [p.scrollWidth, p.clientWidth]; })(),
                sheetHidden: document.getElementById('sheetPlace').hidden
            };
        }""")
        page.evaluate("() => { document.querySelector('.sheet-grab')?.style.setProperty('visibility','hidden'); }")
        page.wait_for_timeout(200)
        shot = os.path.join(SHOTS, "search-favorites-top-390.png")
        page.screenshot(path=shot)

        # 검색어로 좁혔을 때도 맞는 즐겨찾기만 맨 위에
        page.fill("#placeSearch", "을왕")
        page.wait_for_timeout(400)
        query = page.evaluate("""() => {
            const box = document.getElementById('placeList');
            return { heads: [...box.querySelectorAll('.region-head')].map(h => h.textContent.replace(/\\s+/g,' ').trim()),
                     rows: [...box.querySelectorAll('.place-row .pr-name')].slice(0, 3).map(x => x.textContent) };
        }""")
        page.fill("#placeSearch", "")
        page.wait_for_timeout(300)
        # 별을 끄면 목록이 바로 새로 그려지는지 (인천 관측소 → 즐겨찾기 1)
        page.locator("#placeList .place-row .pr-star").first.click()
        page.wait_for_timeout(400)
        afterToggle = page.evaluate("""() => ({
            fav: localStorage.getItem('tidear.favs.v1'),
            heads: [...document.querySelectorAll('#placeList .region-head')].map(h => h.textContent.replace(/\\s+/g,' ').trim())
        })""")
        page.evaluate("""() => { localStorage.setItem('tidear.favs.v1', JSON.stringify(%s)); }""" % json.dumps(FAVS))

        # 즐겨찾기가 하나도 없을 때 섹션이 비어 보이지 않는지 (별도 브라우저 문맥)
        ctx2 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                             is_mobile=True, has_touch=True)
        ctx2.add_init_script("try { localStorage.setItem('tidear.favs.v1', '[]'); } catch (e) {}")
        page2 = ctx2.new_page()
        page2.on("pageerror", lambda e: errs.append(f"pageerror(zero): {e}"))
        page2.goto(URL, wait_until="load")
        page2.wait_for_timeout(3000)
        page2.click("#btnPlaceSearch")
        page2.wait_for_selector("#sheetPlace:not([hidden]) .place-row", timeout=15000)
        page2.wait_for_timeout(600)
        zero = page2.evaluate("""() => {
            const box = document.getElementById('placeList');
            return { heads: [...box.querySelectorAll('.region-head')].map(h => h.textContent.replace(/\\s+/g,' ').trim()),
                     firstRow: box.querySelector('.place-row')?.querySelector('.pr-name').textContent };
        }""")

        page2.evaluate("() => { document.querySelector('.sheet-grab')?.style.setProperty('visibility','hidden'); }")
        page2.wait_for_timeout(150)
        page2.screenshot(path=os.path.join(SHOTS, "search-no-favorites-390.png"))
        info["query"] = query
        info["afterToggle"] = afterToggle
        info["zeroFavs"] = zero
        info["errors"] = errs
        info["shot"] = os.path.relpath(shot, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        print(json.dumps(info, ensure_ascii=False, indent=2))

        ok = (not errs
              and info["heads"] and info["heads"][0].startswith("⭐ 즐겨찾기")
              and info["favHeadTop"] is not None and info["beachHeadTop"] is not None
              and info["favHeadTop"] <= info["beachHeadTop"]
              and "을왕리해수욕장" in info["favRows"][0]["name"]
              and info["favRows"][0]["ico"] == "🏖️"
              and info["favRows"][1]["ico"] == "📡"
              and "is-on" in info["favRows"][0]["star"]
              and info["overflow"][0] <= info["overflow"][1]
              and info["panelOverflow"][0] <= info["panelOverflow"][1] + 1
              and not any(h.startswith("⭐") for h in zero["heads"]))
        b.close()
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
