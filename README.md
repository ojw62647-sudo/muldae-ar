# 🌊 물때랑 (muldae-ar)

국립해양조사원 **조석예보(고·저조)** 공공데이터로 오늘의 밀물·썰물을 확인하고,
**카메라 AR**로 "몇 시에 물이 어디까지 들어오는지"를 미리 보는 PWA(설치형 웹앱)입니다.

**▶ 운영 주소: `https://muldae-ar-app.vercel.app/`** (폰에서 열고 "홈 화면에 추가" 하면 앱처럼 설치됩니다)

> GitHub Pages 주소(`https://ojw62647-sudo.github.io/muldae-ar/`)는 정적 미리보기라 중계 서버가 없어
> 조석 데이터가 나오지 않습니다. 데이터까지 보려면 위 Vercel 주소를 쓰세요.

- 빌드 도구 없음: 정적 파일 + Vercel 함수 하나(`api/tide.js`)로 동작 (`index.html` + `styles.css` + `app.js` + `stations.js` + `beaches.js`)
- 외부 라이브러리 0개, 프레임워크 0개 (바닐라 JS, ES2017)
- GitHub Pages / Netlify / Cloudflare Pages 어디든 폴더째 올리면 바로 동작
- 카메라·자이로는 **https 에서만** 동작합니다(GitHub Pages 주소 권장)

## 하단 탭 3개

| 탭 | 내용 |
|---|---|
| **지역 물때** | **📍 내 위치 정밀 물때**(브라우저 GPS 좌표를 국립해양조사원 TideBED로 계산해 이 자리의 조위·만조·간조를 보여줌), **🏖️ 해수욕장 · 관측소 통합 검색**(전국 해수욕장 309곳 + 관측소 40곳을 이름·지역·초성으로 즉시 필터, 즐겨찾기 ★), 관측소 선택(지역별·검색·내 위치 가까운 순), 현재 조위(cm), 밀물/썰물 판정, 다음 만조·간조까지 남은 시간, **🦀 아이들·가족 안전 배너**(지금 갯벌·모래놀이 가능한지 + 다음 만조까지 남은 시간, 만조 90분 전부터 안전 주의·사리 강조), **🏖️ 탑뷰 백사장**(위에서 내려다본 해수욕장 일러스트에 물이 차오르는 정도를 수위 %로 보여주고, 시각 슬라이더로 하루를 훑어보기 + 만조·간조 칩으로 바로 이동), **🎣 낚시 타이밍**(초들물=간조 직후 2시간·초날물=만조 직후 2시간 시간대와 '지금 피크!', 실시간 기온·바람·파고), **📖 물때·낚시 용어 설명**(만조·간조·밀물·썰물·초들물·초날물·사리·조금·보통·조차·물참 11개를 화면 속 점선 밑줄 용어를 눌러 뜻+현장 팁 팝업으로 확인, 팝업 안에서 다른 용어로 바로 이동), **↕ 섹션 순서 편집**(카드를 끌거나 ▲▼로 옮겨 낚시·아이들 안전 카드를 맨 위로, 기기에 저장), 오늘의 조석 곡선(24시간), 만조·간조 카드, 오늘 조차, 사리/조금 물때 |
| **AR 수위** | **탭에 들어가면 후면 카메라가 기본으로 켜집니다**(위쪽 `카메라 끄기`를 누르면 그 세션은 시뮬레이션 유지, 다른 탭에 다녀오면 자동으로 다시 켜짐). 후면 카메라 + 자이로(또는 드래그)로 수평선·수면선을 화면에 투영. 시각 슬라이더(00:00~23:55)로 하루 중 수면 높이를 미리보고, "지금"·"다음 만조"·"오늘 최고"·"오늘 최저"로 바로 이동. **시간별 점선**(`00:05 · 461cm` 처럼 몇 시에 수면이 화면 어디쯤인지 가로 점선+라벨, 밀물=청록·썰물=주황·지난 시간=흐리게, 버튼으로 켜고 끔)을 함께 보여줍니다. **눈높이·관측거리** 설정과 **현재 수면 맞추기(0점 보정)** 로 현장 물가에 선을 맞추면 `지금보다 +1.83m 높음` 처럼 정확한 차이를 보여줍니다. |
| **달력·즐겨찾기** | 월 달력에서 날짜별 조차 막대(사리=주황·보통=청록·조금=회청)와 그날의 만조·간조, 미니 조석 곡선. 즐겨찾는 관측소 저장(localStorage) 및 탭 한 번으로 전환. |

## 화면 순서 바꾸기 — 섹션 순서 편집

낚시하는 날엔 **🎣 낚시 타이밍**을, 아이와 갈 땐 **🦀 아이들 안전**을 맨 위에 두고 싶을 때가 있습니다.
`지역 물때` 탭 위쪽의 **↕ 순서 편집** 을 누르거나(카드를 0.5초쯤 길게 눌러도 됩니다) 카드마다 `≡ · ▲ · ▼` 가 붙습니다.

| 방법 | 설명 |
|---|---|
| **≡ 끌기** | 손잡이를 잡고 위아래로 끌면 이웃 카드와 자리가 바뀝니다. 화면 가장자리로 끌면 자동으로 스크롤돼요. |
| **▲ ▼** | 한 번 누를 때마다 한 칸. 손가락으로 정확히 옮길 때 편합니다. |
| **카드 길게 누르기** | 평소 화면에서 카드를 0.5초 길게 누르면 편집 모드가 켜지고 그대로 끌 수 있습니다. 카드 안의 버튼·슬라이더·용어는 원래대로 동작합니다. |
| **기본 순서** | 언제든 처음 배치로 되돌립니다(저장값도 삭제). |

바뀐 순서는 이 기기의 `localStorage`(`tidear.sectionOrder.v1`)에 저장돼 앱을 닫았다 열어도 그대로입니다.
기본 순서와 같아지면 저장값을 지워 두고, 조석 자료를 못 받아 숨은 카드는 편집 목록에서도 빠집니다.

| 순서 편집 모드 | 낚시 타이밍을 맨 위로 |
|---|---|
| ![순서 편집](screens/reorder-edit-390.png) | ![낚시 맨 위](screens/reorder-fishing-top-390.png) |

## 데이터

- 조석예보(고·저조): `https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService`
- **TideBED 예측 조위(1분)**: `https://apis.data.go.kr/1192136/tidebed/GetTidebedApiService`
  — 임의 좌표(lat/lot)의 조위를 10분 간격으로 받아(`service=tidebed`) 만조·간조를 뽑고, 기준항·조시차·조고비를 화면에 표시합니다.
  해변 좌표가 육지라 응답이 거부되면 2~4km 바다쪽 좌표를 자동 탐색해 가장 가까운 지점을 기억하고,
  그래도 안 되는 지역(동해 일부)은 가까운 관측소 예보로 대체하며 화면에 `📡 가까운 관측소 기준` 이라고 밝힙니다.
- 관측소 40곳(`stations.js`) — 국립해양조사원 조위관측소 코드(`DT_####`)와 좌표
- 해수욕장 309곳(`beaches.js`) — OpenStreetMap `natural=beach`(2026-12-05) 이름·중심 좌표 + 가장 가까운 관측소 코드
  (`python3 tools/build_beaches.py` 로 다시 만들 수 있습니다)
- 검증: `DATA_GO_KR_API_KEY=... python3 tools/verify_stations.py` → 40곳 × 2일 = **80/80 정상(resultCode 00)**
  (인증키는 파일에 두지 않고 환경변수로만 받습니다)
- 고·저조 사이의 수면은 **코사인 보간**으로 이어 부드러운 조석 곡선을 만듭니다.
  극값(만조·간조)은 예보값 그대로이고, 사이 값은 근사치입니다.
  (동해 일부 관측소는 하루에 고·저조가 2건만 나오며, 이 경우에도 곡선은 정상 동작합니다.)
- **API 키는 소스에 없습니다.** 브라우저는 중계 서버 `./api/tide` 만 부르고,
  data.go.kr 인증키는 서버 환경변수 `DATA_GO_KR_API_KEY` 에만 있습니다.
  같은 관측소·날짜 응답은 `s-maxage=300` 으로 CDN 캐시되어 하루 호출 한도를 아낍니다.

## 중계 서버(Vercel) 설정

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fojw62647-sudo%2Fmuldae-ar&env=DATA_GO_KR_API_KEY&envDescription=%EA%B3%B5%EA%B3%B5%EB%8D%B0%EC%9D%B4%ED%84%B0%ED%8F%AC%ED%84%B8%20%EC%9D%BC%EB%B0%98%20%EC%9D%B8%EC%A6%9D%ED%82%A4&project-name=muldae-ar)

Vercel 에 이 저장소를 연결하고 환경변수 한 개만 넣으면 `/api/tide` 가 살아납니다.

1. <https://vercel.com/new> → GitHub 계정으로 로그인 → `ojw62647-sudo/muldae-ar` Import
2. Framework Preset: **Other** (그대로 두면 됨) → **Environment Variables**
   - Name: `DATA_GO_KR_API_KEY`
   - Value: 공공데이터포털에서 발급받은 일반 인증키
3. **Deploy** → 나오는 주소(`https://muldae-ar-app.vercel.app` 등)를 앱 주소로 사용

공개 앱은 같은 주소의 `./api/tide` 중계 서버만 사용합니다(이용자가 서버 주소나 API 키를 입력하는 화면은 없습니다).
중계 서버가 없는 정적 호스팅(GitHub Pages 등) 미리보기에서는 조석 데이터가 나오지 않습니다.

## AR 계산 방식

- 카메라 세로 화각 58°(가정) 안에서 **고도각 → 화면 y** 로 변환합니다.
- 수면의 고도각 `θ = -atan((눈높이 - 수위상승) / 관측거리)`
  - `눈높이` : 보정 시점에 물가에서 눈(폰)까지 높이 (기본 1.6 m, 0.5~12 m)
  - `관측거리` : 물가까지 거리 (기본 30 m, 5~200 m)
  - `수위상승` : 선택 시각의 조위 − 보정 시점의 조위
- `+0.5 / +1 / +2 / +3 / +5 m` 등고선을 함께 그려 "물이 여기까지 온다"를 눈으로 확인할 수 있습니다.
- **시간별 점선**: 같은 투영식(`waterAngleDeg` → `angleToY`)으로 그날의 정시 수위를 가로 점선으로 그립니다.
  하루 조위는 화면 세로로 100~200px 안에 들어와 정시 24개를 다 그리면 빽빽해지므로,
  만조·간조는 항상, 정시는 선택 시각에 가까운 순서로 세로 21px 이상 떨어진 것만 남기고,
  라벨은 좌·우로 나눠 겹치지 않게 배치합니다(자리가 없으면 라벨만 생략하고 선은 유지).
  밀물 시간=청록 점선, 썰물 시간=주황 점선, 이미 지난 시간=흐린 점선, 만조·간조=흰 라벨.
  `시간별 점선` 버튼으로 끄고 켤 수 있고 상태는 기기에 저장됩니다.
- 보정 전에는 항상 **지금 수면이 0점**이 되고, "현재 수면 맞추기"로 물가에 맞춘 뒤 저장하면
  관측소별로 값이 저장됩니다(localStorage).

## 파일 구조

```
index.html          화면 뼈대(3탭 + 관측소 시트)
styles.css          다크 오션 테마, 모바일 우선, safe-area 대응
app.js              조석 모델·차트·AR·달력 로직(API 키 없음, `./api/tide` 호출)
api/tide.js         Vercel Serverless Function — 조석예보 중계(키는 환경변수)
stations.js         검증된 관측소 40곳
manifest.json       PWA 매니페스트
sw.js               서비스 워커(앱 껍데기 캐시, 조석 API는 항상 네트워크)
icon.svg / icon-*.png
tools/verify_stations.py   관측소 코드 일괄 검증(키는 환경변수)
tools/smoke_section_order.py  섹션 순서 편집 검증(편집 모드·▲▼·끌기·길게 누르기·저장·기본 순서)
tools/verify_live_section_order.py  배포본에서 섹션 순서 편집 확인
tools/gen_icons.py         아이콘 PNG 생성
screens/                   실제 화면 캡처
```

## 배포

```bash
# 정적 미리보기(GitHub Pages) — 중계 서버가 없어 데이터는 안 나옴
https://ojw62647-sudo.github.io/muldae-ar/

# 데이터까지 동작하는 운영 주소: Vercel
#   https://muldae-ar-app.vercel.app/

# 다른 곳에 배포하려면
Settings → Pages → Branch: main / (root)
# 또는
./tools/deploy_github.sh
```

`index.html` 이 저장소 루트에 있으므로 `https://<user>.github.io/muldae-ar/` 로 열립니다.
모든 경로가 상대경로(`./`)라 하위 경로 호스팅에서도 그대로 동작합니다.

## 플레이 스토어 출시 준비

앱 이름 **물때랑**으로 구글 플레이에 올리기 위한 파일이 `playstore/` 에 모여 있습니다.

| 경로 | 내용 |
|---|---|
| `privacy.html` | 개인정보처리방침 (공개: https://muldae-ar-app.vercel.app/privacy.html) |
| `.well-known/assetlinks.json` | TWA 주소창 제거용 Digital Asset Links (업로드 키 SHA-256 포함) |
| `playstore/twa/` | TWA 안드로이드 프로젝트 (`kr.fixerlocation.muldaerang`, targetSdk 36) |
| `playstore/build-output/` | 빌드 결과물 — `muldaerang-1.0.0-release.aab`, 설치용 `muldaerang-1.0.0-universal.apk` (git 제외) |
| `playstore/store-listing.md` | 스토어 문구·카테고리·데이터 보안 답변 가이드 |
| `playstore/release-guide.md` | D-U-N-S 발급부터 Play Console 업로드까지 순서 |
| `playstore/screenshots/`, `playstore/feature-graphic-1024x500.png`, `playstore/icon-512.png` | 스토어 자산 |
| `playstore/KEYSTORE-README.md` | 업로드 키 정보 (git 제외 — 절대 공개하지 말 것) |

```bash
# 1) 스토어 자산 다시 만들기(스크린샷·피처 그래픽)
python3 tools/build_store_assets.py

# 2) .aab 다시 빌드 (JDK 17 + Android SDK 36 + Gradle 8.13 필요)
cd playstore/twa && gradle --no-daemon bundleRelease
```

## 화면

실제 배포 화면(GitHub Pages):

![지역 물때](screens/06-live.png)

| AR 수위 (시간별 점선) | 달력·즐겨찾기 |
|---|---|
| ![AR](screens/ar-hourly.png) | ![달력](screens/05-calendar.png) |

**탑뷰 백사장 · 아이들 안전 배너 · 낚시 타이밍**

| 탑뷰 백사장 | 아이들 안전 배너 | 낚시 타이밍 |
|---|---|---|
| ![탑뷰](screens/tide-beach-390.png) | ![안전](screens/kids-warn.png) | ![낚시](screens/tide-fish-390.png) |

**용어 설명 팝업** — 화면 속 `만조·간조·초날물·사리·물참` 같은 용어를 누르면 뜻과 현장 팁이 뜨고,
아래 알약으로 팝업을 닫지 않고 다른 용어로 넘어갈 수 있습니다. 탑뷰 백사장 그림 아래에는
"해수욕장마다 백사장 길이·경사가 달라 실제 물 들어오는 위치와 다를 수 있으니 참고용으로 확인하세요" 안내가 붙습니다.

![용어 설명](screens/term-popup-390.png)

---

출처: 해양수산부 국립해양조사원 조석예보(공공데이터포털, 이용허락범위: 출처표시).
실제 바다는 바람·기압에 따라 예보와 다를 수 있습니다.
