#!/usr/bin/env python3
"""전국 해수욕장 데이터(beaches.js) 재생성.

입력  tools/data/beaches_source.json — 해수욕장 이름·좌표·지역
      (원천: OpenStreetMap Overpass `natural=beach`, 대한민국 영역, 2026-12-05 조회.
       이름이 바다·해변과 무관한 항목(상점·항구·지형명)과 중복은 걸러 둔 목록입니다.)
출력  beaches.js — window.BEACHES, window.BEACH_REGIONS
      각 항목의 obs 는 stations.js 의 40개 조위관측소 중 가장 가까운 코드(조석예보 대체용)

    python3 tools/build_beaches.py
"""
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(HERE, 'data', 'beaches_source.json')
STATIONS_JS = os.path.join(ROOT, 'stations.js')
OUT = os.path.join(ROOT, 'beaches.js')

REGION_ORDER = ['수도권', '충남', '전북', '전남', '경남', '경북', '강원', '제주']


def load_stations():
    txt = open(STATIONS_JS, encoding='utf-8').read()
    out = []
    for m in re.finditer(
            r"\{ code: '(DT_\d+)', name: '([^']+)',\s*region: '([^']+)', lat: ([\d.]+), lon: ([-\d.]+)", txt):
        out.append({'code': m.group(1), 'name': m.group(2), 'region': m.group(3),
                    'lat': float(m.group(4)), 'lon': float(m.group(5))})
    return out


def haversine(a, b):
    R = 6371.0
    la1, la2 = math.radians(a['lat']), math.radians(b['lat'])
    dla = la2 - la1
    dlo = math.radians(b['lon'] - a['lon'])
    h = math.sin(dla / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(dlo / 2) ** 2
    return 2 * R * math.asin(min(1, math.sqrt(h)))


def main():
    sts = load_stations()
    rows = json.load(open(SRC, encoding='utf-8'))
    out = []
    for r in rows:
        best, bd = None, 9e9
        for s in sts:
            d = haversine(s, {'lat': r['lat'], 'lon': r['lon']})
            if d < bd:
                bd, best = d, s
        out.append(dict(r, obs=best['code'], kd=round(bd, 1)))
    out.sort(key=lambda x: (REGION_ORDER.index(x['region']), x['name']))

    lines = [
        '/* 물때랑 — 전국 해수욕장 목록 (자동 생성: tools/build_beaches.py)',
        ' * 원천: OpenStreetMap natural=beach, 대한민국 (2026-12-05 조회) · 좌표는 해수욕장 중심 부근',
        ' * obs = 가장 가까운 국립해양조사원 조위관측소 코드(조석예보 대체용)',
        ' * 검색은 공백·접미사(해수욕장/해변) 없이, 초성으로도 되도록 app.js 가 정규화합니다.',
        ' */',
        'window.BEACHES = [',
    ]
    for i, b in enumerate(out):
        q = "'" + b['name'].replace("'", "\\'") + "'"
        lines.append("  { id: 'b%03d', name: %s, region: '%s', sido: '%s', lat: %.5f, lon: %.5f, obs: '%s', kd: %.1f },"
                     % (i + 1, q, b['region'], b['sido'], b['lat'], b['lon'], b['obs'], b['kd']))
    lines.append('];')
    lines.append("window.BEACH_REGIONS = ['수도권', '충남', '전북', '전남', '경남', '경북', '강원', '제주'];")
    lines.append('')
    open(OUT, 'w', encoding='utf-8').write('\n'.join(lines))
    print('beaches', len(out))


if __name__ == '__main__':
    main()
