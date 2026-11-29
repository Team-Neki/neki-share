#!/usr/bin/env bash
# nginx 설정 통합 테스트 (Docker 필요): bash test/nginx.test.sh
set -euo pipefail
cd "$(dirname "$0")/.."
WORK=$(mktemp -d); trap 'docker rm -f neki-share-nginx-test >/dev/null 2>&1 || true; kill $MOCK_PID $MOCK_DEV_PID 2>/dev/null || true; rm -rf "$WORK"' EXIT

PORT=5180 NAME=prod node test/mock-backend.mjs >/dev/null & MOCK_PID=$!
PORT=5181 NAME=dev  node test/mock-backend.mjs >/dev/null & MOCK_DEV_PID=$!

# 예시 설정을 테스트 환경에 맞게 변환: 백엔드 → 호스트의 mock(http), root → 컨테이너 경로
sed -e 's#server api.example.com:8080;#server host.docker.internal:5180;#' \
    -e 's#server dev-api.example.com:8080;#server host.docker.internal:5181;#' \
    -e 's#proxy_pass https://#proxy_pass http://#' \
    -e '/proxy_ssl_/d' \
    -e 's#root /srv/neki-share-web/public;#root /srv/public;#' \
    -e 's#server_name share.example.com;#server_name _;#' \
    -e 's#"https://share.example.com"#"https://share.test"#' \
    nginx/neki-share.conf.example > "$WORK/default.conf"

docker run -d --name neki-share-nginx-test -p 8088:80 \
  --add-host host.docker.internal:host-gateway \
  -v "$WORK/default.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$PWD/public:/srv/public:ro" nginx:1.27-alpine >/dev/null
for _ in $(seq 1 30); do curl -s -o /dev/null http://localhost:8088/ && break; sleep 0.5; done

B=http://localhost:8088
T=$(printf 'a%.0s' {1..43}); EXP=expired$(printf 'a%.0s' {1..36}); MISS=missing$(printf 'a%.0s' {1..36}); PNG=png$(printf 'a%.0s' {1..40})
fail=0
# grep -q 가 먼저 끝나면 앞단(tr 등)이 SIGPIPE 를 받아 pipefail 에 걸린다. 판정식 안에서는 pipefail 을 끈다
check() { if (set +o pipefail; eval "$2"); then echo "ok   - $1"; else echo "FAIL - $1"; fail=1; fi; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

html=$(curl -s -H 'Host: share.test' "$B/s/$T")
check "공유 페이지 200"                  '[ "$(code "$B/s/$T")" = 200 ]'
check "og:image 절대 URL 주입"           'grep -q "og:image\" content=\"https://share.test/share/$T\"" <<<"$html"'
check "Host 헤더가 HTML 에 안 들어감"     '! curl -s -H "Host: x\"onfocus=alert(1)" "$B/s/$T" | grep -q onfocus'
check "플레이스홀더 남지 않음"            '! grep -q "__SHARE_TOKEN__\|__SITE_ORIGIN__" <<<"$html"'
check "Cache-Control no-store"           'curl -sI "$B/s/$T" | grep -qi "cache-control: no-store"'
check "XSS 토큰 404"                     '[ "$(code "$B/s/%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E")" = 404 ]'
check "짧은 토큰 404"                    '[ "$(code "$B/s/abc")" = 404 ]'
check "share.html 직접 접근 404"         '[ "$(code "$B/share.html")" = 404 ]'
check "이미지 200 (Origin 제거됨)"       '[ "$(code -H "Origin: https://evil.test" "$B/share/$T")" = 200 ]'
check "Authorization 제거됨"              '[ "$(code -H "Authorization: Bearer bad" "$B/share/$T")" = 200 ]'
check "만료일 헤더 전달"                  'curl -sI "$B/share/$T" | grep -qi "x-share-expires-at: 2026-12-03T12:00:00+09:00"'
check "HEAD 바디 없음"                   '[ -z "$(curl -s -I "$B/share/$T" -o /dev/null -w "%{size_download}" | tr -d 0)" ]'
check "이미지 응답에 첨부 헤더 없음"      '! curl -sI "$B/share/$T" | grep -qi "content-disposition"'
check "Set-Cookie 숨김"                  '! curl -sI "$B/share/$T" | grep -qi "set-cookie"'
check "410 그대로 전달"                   '[ "$(code "$B/share/$EXP")" = 410 ]'
check "404 그대로 전달"                   '[ "$(code "$B/share/$MISS")" = 404 ]'
check "download jpg 첨부"                'curl -s -D - -o /dev/null "$B/share/$T/download" | grep -qi "content-disposition: attachment; filename=\"neki-photo.jpg\""'
check "download png 확장자"              'curl -s -D - -o /dev/null "$B/share/$PNG/download" | grep -qi "filename=\"neki-photo.png\""'
check "만료 download 에 첨부 헤더 없음"  '! curl -s -D - -o /dev/null "$B/share/$EXP/download" | grep -qi "content-disposition"'
check "POST 거부"                        '[ "$(code -X POST "$B/share/$T")" = 403 ]'
check "정적 에셋 200"                    '[ "$(code "$B/assets/js/core.js")" = 200 ]'
check "경로 탈출 차단"                   '[ "$(code --path-as-is "$B/assets/../share.html")" != 200 ]'
# ---------- ?env=dev 개발 서버 우회 ----------
hdr() { curl -s -D - -o /dev/null "$@" | tr -d '\r'; }
check "env 없음 → 운영 백엔드"            'hdr "$B/share/$T" | grep -qi "x-backend: prod"'
check "env=dev → 개발 백엔드"             'hdr "$B/share/$T?env=dev" | grep -qi "x-backend: dev"'
check "env=prod 등 → 운영 백엔드"         'hdr "$B/share/$T?env=prod" | grep -qi "x-backend: prod"'
check "백엔드 경로 /api/media/shares, 쿼리 전달 안 함" 'hdr "$B/share/$T?env=dev" | grep -qi "x-got-url: /api/media/shares/$T\$"'
check "env=dev HEAD 만료일 헤더"          'curl -sI "$B/share/$T?env=dev" | grep -qi "x-share-expires-at"'
check "env=dev 만료 410"                  '[ "$(code "$B/share/$EXP?env=dev")" = 410 ]'
check "env=dev download 첨부"             'hdr "$B/share/$T/download?env=dev" | grep -qi "x-backend: dev" && hdr "$B/share/$T/download?env=dev" | grep -qi "content-disposition: attachment"'
check "env=dev 페이지 og:image 쿼리"      'curl -s -H "Host: share.test" "$B/s/$T?env=dev" | grep -q "og:image\" content=\"https://share.test/share/$T?env=dev\""'
check "env=dev 페이지 og:url 쿼리"        'curl -s "$B/s/$T?env=dev" | grep -q "og:url\" content=\"https://share.test/s/$T?env=dev\""'
check "env 없음 og:image 쿼리 없음"       'curl -s "$B/s/$T" | grep -q "og:image\" content=\"https://share.test/share/$T\""'
check "env 주입 시도 무시"                'h=$(curl -s "$B/s/$T?env=%22%3E%3Cx"); ! grep -q "<x" <<<"$h" && grep -q "og:image\" content=\"https://share.test/share/$T\"" <<<"$h"'

exit $fail
