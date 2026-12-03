/* 물때 AR — 조위관측소 목록
 * 모든 obsCode 는 국립해양조사원 「조석예보(고·저조)」 API
 * (tideFcstHghLw/GetTideFcstHghLwApiService) 로 응답(resultCode "00")을 확인한 코드입니다.
 * 좌표(lat/lon)는 API 응답의 관측소 좌표를 그대로 사용했습니다.
 * 확인일: 2026-12-03
 */
window.STATIONS = [
  /* ── 수도권 (인천·경기) ───────────────────────────── */
  { code: 'DT_0001', name: '인천',      region: '수도권', lat: 37.45194, lon: 126.59222, alias: '월미도 송월동' },
  { code: 'DT_0052', name: '인천송도',  region: '수도권', lat: 37.33805, lon: 126.58611, alias: '송도 국제도시' },
  { code: 'DT_0008', name: '안산',      region: '수도권', lat: 37.19222, lon: 126.64722, alias: '대부도 시화방조제' },
  { code: 'DT_0002', name: '평택',      region: '수도권', lat: 36.96694, lon: 126.82277, alias: '평택항 포승' },
  { code: 'DT_0044', name: '영종대교',  region: '수도권', lat: 37.54555, lon: 126.58444, alias: '영종도 공항' },
  { code: 'DT_0032', name: '강화대교',  region: '수도권', lat: 37.73194, lon: 126.52222, alias: '강화도' },
  { code: 'DT_0058', name: '경인항',    region: '수도권', lat: 37.56083, lon: 126.60111, alias: '아라뱃길' },
  { code: 'DT_0065', name: '덕적도',    region: '수도권', lat: 37.22633, lon: 126.15655, alias: '덕적도 서포리' },

  /* ── 충남 ──────────────────────────────────────── */
  { code: 'DT_0050', name: '태안',      region: '충남', lat: 36.91305, lon: 126.23888, alias: '만리포 파도리' },
  { code: 'DT_0067', name: '안흥',      region: '충남', lat: 36.67463, lon: 126.12955, alias: '태안 안흥항' },
  { code: 'DT_0025', name: '보령',      region: '충남', lat: 36.40638, lon: 126.48611, alias: '대천해수욕장 무창포' },
  { code: 'DT_0017', name: '대산',      region: '충남', lat: 37.0075,  lon: 126.35277, alias: '서산 대산항' },
  { code: 'DT_0024', name: '장항',      region: '충남', lat: 36.00694, lon: 126.6875,  alias: '서천 장항항' },

  /* ── 전북 ──────────────────────────────────────── */
  { code: 'DT_0018', name: '군산',      region: '전북', lat: 35.97555, lon: 126.56305, alias: '군산항 선유도' },
  { code: 'DT_0068', name: '위도',      region: '전북', lat: 35.61808, lon: 126.30181, alias: '부안 위도' },

  /* ── 전남 ──────────────────────────────────────── */
  { code: 'DT_0007', name: '목포',      region: '전남', lat: 34.77972, lon: 126.37555, alias: '목포항' },
  { code: 'DT_0003', name: '영광',      region: '전남', lat: 35.42611, lon: 126.42055, alias: '영광 법성포' },
  { code: 'DT_0028', name: '진도',      region: '전남', lat: 34.37777, lon: 126.30861, alias: '진도 울돌목' },
  { code: 'DT_0027', name: '완도',      region: '전남', lat: 34.31555, lon: 126.75972, alias: '완도항' },
  { code: 'DT_0016', name: '여수',      region: '전남', lat: 34.74722, lon: 127.76555, alias: '여수 돌산' },
  { code: 'DT_0049', name: '광양',      region: '전남', lat: 34.90367, lon: 127.75483, alias: '광양항' },

  /* ── 경남 ──────────────────────────────────────── */
  { code: 'DT_0014', name: '통영',      region: '경남', lat: 34.82777, lon: 128.43472, alias: '통영 미륵도' },
  { code: 'DT_0029', name: '거제도',    region: '경남', lat: 34.80138, lon: 128.69916, alias: '거제 구조라' },
  { code: 'DT_0062', name: '마산',      region: '경남', lat: 35.1975,  lon: 128.57638, alias: '마산만' },
  { code: 'DT_0061', name: '삼천포',    region: '경남', lat: 34.92416, lon: 128.06972, alias: '사천 삼천포대교' },
  { code: 'DT_0005', name: '부산',      region: '경남', lat: 35.09638, lon: 129.03527, alias: '부산 영도' },
  { code: 'DT_0056', name: '부산항신항', region: '경남', lat: 35.0775,  lon: 128.78472, alias: '가덕도 신항' },

  /* ── 경북 ──────────────────────────────────────── */
  { code: 'DT_0091', name: '포항',      region: '경북', lat: 36.05177, lon: 129.37627, alias: '포항 영일대' },
  { code: 'DT_0011', name: '후포',      region: '경북', lat: 36.6775,  lon: 129.45305, alias: '울진 후포항' },

  /* ── 강원 ──────────────────────────────────────── */
  { code: 'DT_0006', name: '묵호',      region: '강원', lat: 37.55027, lon: 129.11638, alias: '동해 묵호항' },
  { code: 'DT_0057', name: '동해항',    region: '강원', lat: 37.49472, lon: 129.14388, alias: '동해항' },
  { code: 'DT_0012', name: '속초',      region: '강원', lat: 38.20722, lon: 128.59416, alias: '속초 청초호' },

  /* ── 제주 ──────────────────────────────────────── */
  { code: 'DT_0004', name: '제주',      region: '제주', lat: 33.5275,  lon: 126.54305, alias: '제주항 이호테우' },
  { code: 'DT_0010', name: '서귀포',    region: '제주', lat: 33.24,    lon: 126.56166, alias: '서귀포 중문' },
  { code: 'DT_0022', name: '성산포',    region: '제주', lat: 33.47472, lon: 126.92777, alias: '성산일출봉' },
  { code: 'DT_0023', name: '모슬포',    region: '제주', lat: 33.21444, lon: 126.25111, alias: '대정 모슬포항' },

  /* ── 도서 ──────────────────────────────────────── */
  { code: 'DT_0013', name: '울릉도',    region: '도서', lat: 37.49138, lon: 130.91361, alias: '울릉 저동항' },
  { code: 'DT_0035', name: '흑산도',    region: '도서', lat: 34.68416, lon: 125.43555, alias: '신안 흑산도' },
  { code: 'DT_0021', name: '추자도',    region: '도서', lat: 33.96194, lon: 126.30027, alias: '제주 추자도' },
  { code: 'DT_0059', name: '백령도',    region: '도서', lat: 37.95565, lon: 124.73608, alias: '인천 백령도' }
];

window.STATION_REGIONS = ['수도권', '충남', '전북', '전남', '경남', '경북', '강원', '제주', '도서'];
