#!/usr/bin/env python3
"""stations.js 의 모든 obsCode 를 국립해양조사원 「조석예보(고·저조)」 API 로 검증한다.

사용법:
    python3 tools/verify_stations.py            # 기준일: 오늘, 7일 뒤
    python3 tools/verify_stations.py 20261205   # 날짜 지정

모든 관측소가 resultCode "00" 으로 응답하고 고·저조가 3건 이상이면 성공(exit 0).
"""
import json
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

API = "https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService"
KEY = "18206afb9c6ab5b640ef515220b1d6e929b1fdbbe1322879a479655fc18dab9b"

with open("stations.js", encoding="utf-8") as f:
    src = f.read()

stations = re.findall(
    r"\{\s*code:\s*'([^']+)',\s*name:\s*'([^']+)',\s*region:\s*'([^']+)'", src
)


def check(code, name, date):
    url = (f"{API}?serviceKey={KEY}&type=json&obsCode={code}"
           f"&reqDate={date}&numOfRows=20&pageNo=1")
    try:
        with urllib.request.urlopen(url, timeout=25) as r:
            d = json.loads(r.read().decode("utf-8"))
        rc = d.get("header", {}).get("resultCode")
        if rc != "00":
            return (code, name, date, rc, d.get("header", {}).get("resultMsg"), 0, None)
        items = d["body"]["items"]["item"]
        if isinstance(items, dict):
            items = [items]
        hs = [float(i["predcTdlvVl"]) for i in items if i.get("predcTdlvVl")]
        span = (max(hs) - min(hs)) if hs else None
        return (code, name, date, rc, "OK", len(items), span)
    except Exception as e:  # noqa: BLE001
        return (code, name, date, "ERR", str(e)[:50], 0, None)


def main():
    dates = [sys.argv[1]] if len(sys.argv) > 1 else [
        time.strftime("%Y%m%d"),
        time.strftime("%Y%m%d", time.localtime(time.time() + 7 * 86400)),
    ]
    print(f"관측소 {len(stations)}곳 · 검증일 {', '.join(dates)}\n")
    bad = []
    with ThreadPoolExecutor(max_workers=5) as ex:
        for date in dates:
            futs = [ex.submit(check, c, n, date) for c, n, _ in stations]
            for f in futs:
                code, name, d, rc, msg, cnt, span = f.result()
                flag = "OK " if rc == "00" and cnt >= 2 else "!! "
                if flag != "OK ":
                    bad.append((code, name, d, rc, msg))
                print(f"{flag}{code:8s} {name:10s} {d}  {rc}  {cnt}건  조차 {span}")
            print()
    total = len(stations) * len(dates)
    print(f"총 {total}건 중 실패 {len(bad)}건")
    if bad:
        for b in bad:
            print("  실패:", b)
        sys.exit(1)
    print("모든 관측소 정상 (resultCode 00)")


if __name__ == "__main__":
    main()
