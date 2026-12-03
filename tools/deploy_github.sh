#!/usr/bin/env bash
# 물때 AR — GitHub Pages 배포 스크립트
#
# 선행 조건: GitHub 에 빈 공개 저장소가 있어야 합니다.
#   1) github.com/new → Repository name: muldae-ar → Public → Create (README 추가하지 않음)
#   2) Pickle GitHub 연결이 "선택한 저장소" 라면 이 저장소를 목록에 추가
#
# 실행:
#   cd projects/tide-ar-pwa && ./tools/deploy_github.sh
#
# 저장소 이름/계정을 바꾸려면:
#   OWNER=myid REPO=muldae-ar ./tools/deploy_github.sh
set -euo pipefail

OWNER="${OWNER:-ojw62647-sudo}"
REPO="${REPO:-muldae-ar}"
BRANCH="main"
cd "$(dirname "$0")/.."

echo "▶ 대상 저장소: $OWNER/$REPO"

if ! gh repo view "$OWNER/$REPO" --json url >/dev/null 2>&1; then
  echo "✗ 저장소를 찾을 수 없습니다: $OWNER/$REPO"
  echo "  github.com/new 에서 공개 저장소를 먼저 만들어 주세요."
  exit 1
fi

echo "▶ 커밋 확인"
git add -A
git -c core.pager=cat diff --cached --quiet || git commit -m "물때 AR 배포"

echo "▶ 푸시"
git branch -M "$BRANCH"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$OWNER/$REPO.git"
gh auth setup-git 2>/dev/null || true
git push -u origin "$BRANCH" --force

echo "▶ GitHub Pages 활성화"
if gh api "repos/$OWNER/$REPO/pages" >/dev/null 2>&1; then
  echo "  이미 활성화되어 있습니다"
else
  gh api "repos/$OWNER/$REPO/pages" -X POST \
    -f "source[branch]=$BRANCH" -f "source[path]=/" >/dev/null
  echo "  Pages 활성화 요청 완료"
fi

URL="https://$(echo "$OWNER" | tr '[:upper:]' '[:lower:]').github.io/$REPO/"
echo "▶ 배포 주소: $URL"

for i in $(seq 1 20); do
  CODE=$(curl -s -o /dev/null -w "%{http_code}" "$URL" || true)
  echo "  [$i] HTTP $CODE"
  if [ "$CODE" = "200" ]; then
    echo "✓ 배포 완료: $URL"
    exit 0
  fi
  sleep 15
done

echo "△ 아직 빌드 중일 수 있습니다. GitHub → Actions/Pages 상태를 확인하세요."
gh api "repos/$OWNER/$REPO/pages" --jq '{status,url}' 2>/dev/null || true
