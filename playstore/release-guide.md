# 물때랑 — 구글 플레이 출시 진행 가이드 (D-U-N-S · 조직 계정 · 업로드)

2026-12-05 기준으로 직접 열어 확인한 링크와 순서입니다. 화면과 금액은 바뀔 수 있으니 결제·신청 직전에 다시 확인하세요.

---

## 0. 지금 준비된 것

| 항목 | 상태 |
|---|---|
| 웹앱(운영 주소) | https://muldae-ar-app.vercel.app/ (Vercel 자동 배포) |
| 개인정보처리방침 | https://muldae-ar-app.vercel.app/privacy.html |
| Digital Asset Links | https://muldae-ar-app.vercel.app/.well-known/assetlinks.json (HTTP 200 확인) |
| 앱 번들(.aab) | `playstore/build-output/muldaerang-1.0.0-release.aab` (3.5MB, 업로드 키로 서명·검증 완료) |
| 설치 확인용 APK | `playstore/build-output/muldaerang-1.0.0-universal.apk` |
| 스토어 문구·자산 | `playstore/store-listing.md`, `playstore/icon-512.png`, `playstore/feature-graphic-1024x500.png`, `playstore/screenshots/` |
| 업로드 키 | `playstore/upload-keystore.jks` (비밀번호는 `playstore/KEYSTORE-README.md`, 둘 다 공개 저장소 제외) |

---

## 1. D-U-N-S 번호 — 공식 경로 (확인한 사실)

**왜 필요한가**: 구글 플레이 **조직(사업자) 계정**은 D-U-N-S 번호가 필수입니다. 조직 계정은 개인 계정과 달리
"테스터 12명 · 14일 비공개 테스트"를 거치지 않고 바로 출시할 수 있습니다.
(출처: Play Console 고객센터 「개발자 계정 유형 선택」 https://support.google.com/googleplay/android-developer/answer/13634885?hl=ko)

**구글 공식 안내**
- 「Play Console 개발자 계정 생성에 필요한 정보」(한국어)
  https://support.google.com/googleplay/android-developer/answer/13628312?hl=ko
  → 조직 계정 항목에 "DUNS 번호"가 필수로 적혀 있고,
  "**Dun & Bradstreet를 통해 DUNS 번호를 신청하는 절차는 완전히 무료입니다. 이 무료 등록에 높은 관리
  수수료를 청구하려고 시도하는 서드 파티 서비스에 유의하세요**"라고 명시되어 있습니다.
  처리 기간은 최대 30일로 안내됩니다.
  같은 페이지에서 연결되는 공식 신청 링크: **https://www.dnb.com/duns/get-a-duns.html**

**D&B 공식 신청 페이지에서 한국을 고르면**
1. https://www.dnb.com/en-us/smb/duns/get-a-duns.html 접속
2. 「I have an International-based business.」 선택
3. 「**I'm a Google developer**」 선택 → https://www.dnb.com/en-us/smb/duns/google-developers.html
4. 국가 목록 **ASIA PACIFIC → 대한민국** 클릭
5. → **Global NICE D&B(global.nicednb.com)** 로 이동합니다. (2026-12-05 실제 클릭으로 확인)

즉 한국은 D&B가 NICE D&B에 위임한 지역이라, D&B의 '구글 개발자' 창구로 들어가면 NICE D&B의
**유료 온라인 기업인증(OTS)** 상품으로 안내됩니다. NICE D&B 공지 기준 신규 발급이 7영업일 · 45만~50만원
선(VAT 별도, 등급에 따라 변동)이고, 인증서와 갱신이 함께 붙는 상품입니다.
**번호 자체는 무료**이고, 이 금액은 국내 대행·인증 서비스 값입니다.

**무료로 번호만 받는 방법(한국 개인사업자에게 실제로 쓰이는 경로)**
- 애플 개발자 D-U-N-S 조회/신청 도구: **https://developer.apple.com/enroll/duns-lookup/**
- D&B의 애플 개발자 전용 접수 창구: **https://support.dnb.com/?CUST=APPLEDEV**
- 애플 공식 안내(무료 요청, D&B가 최대 5영업일): https://developer.apple.com/kr/help/account/membership/D-U-N-S/
- D-U-N-S 번호는 **사업체마다 하나**이고 어느 창구로 받았든 같은 번호입니다. 애플 경로로 받은 번호를
  구글 플레이 조직 계정에 그대로 넣을 수 있습니다(구글이 발급 창구를 따지지 않음).
- 이미 번호가 있는지 먼저 조회: https://my.dnb.com/lookup (또는 위 애플 조회 화면)

> 정리: **구글이 문서로 안내하는 정문은 D&B 신청 페이지**이고, 그 길이 한국에서는 NICE D&B 유료 상품으로
> 연결됩니다. **돈을 내지 않고 번호만** 필요한 경우 애플/D&B 무료 창구를 쓰는 것이 현재 한국 개인사업자의
> 일반적인 방법입니다. 인증서·영문 보고서가 필요하지 않다면 유료 상품을 살 이유가 없습니다.

### 신청 전 준비물

1. **홈택스 영문 사업자등록증명** (무료, 즉시 발급)
   홈택스 → 증명·등록·신청 → 즉시발급증명 → 사업자등록증명 → 발급유형 **영문증명**
   - 상호·대표자명은 자동 음역이 안 되므로 직접 입력합니다.
   - **개인사업자는 상호 뒤에 Co., Ltd. / Inc. 를 붙이지 않습니다.**
   - 주소의 층·호수는 영문판에서 빠질 수 있으니 발급 후 확인하세요.
2. 사업장 전화번호(대표 번호), 사업 개시 연도, 업종(예: 서비스업/기타), 직원 수
3. 연락받을 이메일 — **ojw62647@gmail.com**

### 신청서에 넣을 값 (그대로 일치시킬 것)

| 항목 | 값 |
|---|---|
| Legal name (영문 상호) | 영문 사업자등록증명에 적힌 표기 (예: FIXER LOCATION) |
| Address | 영문 사업자등록증명의 주소 표기 |
| Owner / CEO | 오정우 (영문: 여권 표기, 예: JEONGWOO OH) |
| Legal structure | Sole Proprietorship (개인사업자) |
| Phone | 대표 전화번호 |
| Year established | 사업자등록증의 개업 연월일 연도 |
| Industry | 서비스 / 사진·촬영 장소 관련 서비스 |
| Employees | 1 |

> 영문 상호·주소는 **영문 사업자등록증명 · D&B 등록 정보 · Play Console 조직 정보** 세 곳이 글자 단위로
> 같아야 합니다. 한 번 정한 표기를 끝까지 쓰세요.

---

## 2. Play Console 조직 계정 만들기

1. https://play.google.com/console → 계정 만들기 → **조직(Organisation)** 선택
2. Google 결제 프로필 만들기 — **조직명·주소를 D&B 등록값과 똑같이** 입력
3. DUNS 번호 입력 (9자리)
4. 개발자 정보 입력: 개발자 이름(픽서 로케이션), 개발자 이메일(ojw62647@gmail.com),
   개발자 전화번호, 웹사이트(https://muldae-ar-app.vercel.app/)
5. **본인 인증** — 대표자 신분증(주민등록증/운전면허증) 촬영·제출
6. **웹사이트 인증** 단계가 나오면: Google Search Console에서 `muldae-ar-app.vercel.app`을
   "HTML 파일" 방식으로 인증하고, 그 파일을 이 저장소 루트에 올려 두면 됩니다
   (Vercel 도메인이라 DNS 방식은 쓸 수 없습니다). 필요하면 도와드릴 수 있습니다.
7. 이메일·전화번호 일회용 비밀번호(OTP) 인증
8. 1회 등록 수수료(현재 미화 25달러) 결제

> 조직 계정은 개인 계정과 달리 **12명·14일 비공개 테스트가 면제**됩니다.

---

## 3. 앱 만들기 · 업로드

1. Play Console → 앱 만들기
   - 앱 이름: `물때랑 - AR 바다 물때표` · 기본 언어: 한국어 · 앱 · 무료
2. **프로덕션 → 새 버전 만들기 → 앱 번들 업로드**
   `playstore/build-output/muldaerang-1.0.0-release.aab`
   (첫 업로드 때 **Play 앱 서명**을 켭니다. 구글이 배포 키를 만들고, 우리 `upload-keystore.jks`는 업로드 키가 됩니다.)
3. 스토어 등록정보: `playstore/store-listing.md` 의 문구·자산 그대로 입력
4. 데이터 보안 설문: `store-listing.md` 4번 표대로 답변
5. 콘텐츠 등급 설문: `store-listing.md` 6번 참고
6. 개인정보처리방침 URL: https://muldae-ar-app.vercel.app/privacy.html
7. 심사 제출

### 업로드 후 반드시 — assetlinks 지문 추가

Play 앱 서명을 켜면 배포에 쓰이는 **앱 서명 키**가 우리 업로드 키와 달라집니다.
Play Console → 설정 → 앱 무결성 → 앱 서명에서 **앱 서명 키 인증서의 SHA-256** 을 복사해
`.well-known/assetlinks.json` 의 `sha256_cert_fingerprints` 배열에 **한 줄 추가**하고 `main`에 푸시하세요.
(업로드 키 지문 `AE:B7:…:37:00` 은 그대로 두고 추가만 합니다.)
이 지문이 맞아야 설치한 앱이 주소창 없는 전체화면 앱으로 열립니다.

---

## 4. 실기기 확인용 APK

스토어 등록 전에 폰에서 먼저 확인하려면 `playstore/build-output/muldaerang-1.0.0-universal.apk` 를
폰으로 옮겨 설치하세요(설정 → 애플리케이션 → 출처를 알 수 없는 앱 설치 허용 필요).
설치 후 카메라·위치 권한을 허용하면 AR 화면과 '내 위치에서 가까운 관측소'가 실제 기기에서 동작합니다.
주소창이 보이면 assetlinks.json 반영(배포 완료 후 수 분)과 지문을 확인하세요.

---

## 5. 참고 링크 모음 (2026-12-05 확인)

- Play Console 계정 정보 요구사항(한국어): https://support.google.com/googleplay/android-developer/answer/13628312?hl=ko
- 개발자 계정 유형 선택(한국어): https://support.google.com/googleplay/android-developer/answer/13634885?hl=ko
- D&B D-U-N-S 무료 신청: https://www.dnb.com/en-us/smb/duns/get-a-duns.html
- D&B 구글 개발자 안내: https://www.dnb.com/en-us/smb/duns/google-developers.html
- 애플 D-U-N-S 조회/신청: https://developer.apple.com/enroll/duns-lookup/ · https://support.dnb.com/?CUST=APPLEDEV
- D-U-N-S 조회: https://my.dnb.com/lookup
- NICE D&B(국내 파트너, 유료 OTS): https://global.nicednb.com/
