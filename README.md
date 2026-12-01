# neki-share-web

앱에서 카카오톡으로 공유한 네컷 사진을 받는 사람이 여는 웹페이지입니다.
(Figma `[기획/디자인] YAPP` 8-2 · C2 — W-01, W-02, K-06, K-11)

빌드 과정 없는 정적 파일(`public/`) + nginx 로 동작합니다.

## 흐름

```
앱 [공유하기] → POST /api/media/shares { mediaId } → { token, url, expiresAt }
            → 카카오톡으로 url 전송 (url = https://neki-share.suitestudy.com/s/{token}, 서버 설정 app.share.web-url)
받는 사람 → /s/{token}
   ├─ PC            → "모바일에서 확인해주세요" (K-11)
   ├─ 404 / 410     → "열 수 없는 링크예요" (K-06)
   └─ 정상          → 앱 유도 바텀시트(W-01) → 사진 보기·저장(W-02)
```

| 경로 | 역할 |
|---|---|
| `/s/{token}` | 공유 페이지. nginx 가 `share.html` 의 `__SHARE_TOKEN__`, `__SITE_ORIGIN__` 을 치환 (OG 미리보기용) |
| `/share/{token}` | 백엔드 `GET\|HEAD /api/media/shares/{token}` 프록시. 이미지 + `X-Share-Expires-At`. 바깥 주소는 `/share/{token}` 으로 고정하고 백엔드 경로는 nginx 만 안다 |
| `/share/{token}/download` | 같은 이미지에 `Content-Disposition: attachment` 를 붙여 저장 |
| `/assets/*` | 정적 파일 |

- `?env=dev` 가 붙으면 페이지·이미지·다운로드 모두 개발 백엔드로 갑니다 (그 외 값·없음은 운영).
  백엔드 dev 프로필의 공유 url 이 `https://neki-share.suitestudy.com/s/{token}?env=dev` 형태로 나갑니다.
- 토큰은 `[A-Za-z0-9_-]{43}` 만 통과합니다. 다른 문자가 HTML 에 들어갈 수 없습니다.
- 공유 이미지는 반드시 `/share/{token}` 으로만 받습니다. `/file/image/**` 를 쓰면 만료가 적용되지 않습니다.
- 백엔드가 허용되지 않은 `Origin` 을 403 으로 막기 때문에 nginx 가 `Origin` 헤더를 지워 보냅니다.

## 배포

운영 주소: `https://neki-share.suitestudy.com`

- **정적 파일**: `main` 에 `public/**` 변경이 머지되면 `.github/workflows/deploy.yml` 이
  Tailscale 로 서버에 붙어 `public/` 을 `DEPLOY_PATH` 로 rsync 한다 (neki-landing 과 같은 방식, 시크릿 목록은 워크플로 상단 주석).
  `DEPLOY_PATH` 는 공유 페이지 전용 디렉토리여야 한다 (`--delete`).
  - org 시크릿의 `SSH_USER`/`SSH_PRIVATE_KEY` 는 랜딩 디렉토리로 제한된 계정이므로, 이 레포에는
    공유 페이지 디렉토리로 제한된 별도 계정을 **레포 시크릿**으로 등록해 덮어쓴다.
  - 배포 대상 디렉토리에 `.neki-share-web` 마커 파일이 없으면 배포가 중단된다 (최초 1회 서버에서 직접 생성).
- **nginx 설정**: 서버에서 따로 관리한다. `nginx/neki-share.conf.example` 을 기준으로 아래 값을 채운다.
  - `server_name neki-share.suitestudy.com;`
  - `set $neki_site_origin "https://neki-share.suitestudy.com";`
  - `root` = `DEPLOY_PATH` 를 마운트한 경로
  - upstream / `Host` / `proxy_ssl_name` = 컨테이너 안에서 닿는 백엔드 주소
- PR·push 마다 `.github/workflows/check.yml` 이 단위 테스트와 nginx 통합 테스트를 돌린다.

CSS·JS 는 1시간 동안 캐시된다.

## 링크 미리보기

### 카카오톡 말풍선 (K-04) — 앱에서 설정

K-04 디자인(사진 + "친구가 네컷 사진을 공유했어요" + [사진 보기] 버튼)은
**앱이 카카오 SDK 피드 템플릿으로 보내는 메시지**입니다. 사진 비율도 여기서 정해집니다.

| 필드 | 값 |
|---|---|
| `title` | `친구가 네컷 사진을 공유했어요` |
| `description` | `NEKI에서 7일 동안 볼 수 있어요` |
| `imageUrl` | `https://{웹도메인}/share/{token}` |
| `imageWidth` / `imageHeight` | 원본 사진의 실제 픽셀 크기 (비율이 그대로 말풍선에 반영됨) |
| `link.mobileWebUrl` / `link.webUrl` | 응답의 `url` 그대로 (`https://{웹도메인}/s/{token}`) |
| 버튼 | `사진 보기` → 위와 같은 링크 |

Android (Kotlin) 예시:

```kotlin
val shareUrl = "https://$WEB_DOMAIN/s/$token"
val link = Link(webUrl = shareUrl, mobileWebUrl = shareUrl)
val template = FeedTemplate(
    content = Content(
        title = "친구가 네컷 사진을 공유했어요",
        description = "NEKI에서 7일 동안 볼 수 있어요",
        imageUrl = "https://$WEB_DOMAIN/share/$token",
        imageWidth = photo.width,   // 원본 픽셀
        imageHeight = photo.height,
        link = link,
    ),
    buttons = listOf(Button("사진 보기", link)),
)
ShareClient.instance.shareDefault(context, template) { sharingResult, error -> /* ... */ }
```

iOS(`FeedTemplate` / `Content`)와 Flutter(`kakao_flutter_sdk_share`)도 필드 이름이 같습니다.

카카오 개발자 콘솔에서 확인할 것:
- **[앱] > [플랫폼] > Web 사이트 도메인**에 웹 도메인을 등록해야 링크가 열립니다.
- 앱 키는 앱 쪽에만 둡니다. 이 웹 레포에는 카카오 키가 필요 없습니다.
- 말풍선 이미지가 지원 비율을 벗어나면 카카오가 잘라서 보여줍니다. 지원 범위는 카카오 메시지 템플릿 문서에서 확인하세요.

### 그 밖의 경우 (링크 직접 붙여넣기, 다른 메신저, SNS)

`/s/{token}` 응답 HTML 의 OG 태그가 쓰입니다.

- `og:title` 친구가 네컷 사진을 공유했어요
- `og:description` NEKI에서 7일 동안 볼 수 있어요
- `og:image` `https://{웹도메인}/share/{token}`
- `twitter:card` summary_large_image

카카오는 스크랩 결과를 캐시합니다. 바뀐 미리보기를 확인하려면
[카카오 공유 디버거](https://developers.kakao.com/tool/debugger/sharing)에서 캐시를 초기화하세요.

## 화면 동작

- 사진: `fetch("/share/{token}")` GET 한 번으로 상태(200/404/410)와 헤더를 확인하고, 받은 바이트를 `blob:` URL 로 앞·뒤 카드에 붙입니다. (`<img src>` 는 상태·헤더를 읽을 수 없어서)
- 날짜 문구: 같은 응답의 `X-Share-Expires-At` 을 KST `YY.MM.DD` 로 보여줍니다. 헤더가 없으면 숨깁니다.
- [사진 저장하기]
  - iOS: 공유 시트(`navigator.share` + 이미지 파일)를 띄워 "이미지 저장"으로 사진 앱에 바로 저장합니다.
    사파리 제약 때문에 사진을 불러올 때 받은 바이트로 파일을 미리 만들어 둡니다(추가 요청 없음). 공유 시트를 못 쓰는 환경(구형 iOS, 일부 인앱 웹뷰)은
    "사진을 길게 눌러 저장해 주세요" 안내로 대체합니다.
  - 그 외(안드로이드 등): `/share/{token}/download` 로 이동해 바로 다운로드합니다.
- [앱에서 보기], [앱에 보관하기]: 같은 앱 링크로 이동합니다. 아래 "앱 링크" 참고.

## 앱 링크 (App Links / Universal Links)

호스트는 공유 웹과 다른 `https://neki.suitestudy.com` 입니다 (같은 도메인 안 이동은 iOS 가 앱으로 넘기지 않음).

| 환경 | 주소 | 앱이 안 열리면 |
|---|---|---|
| 운영 (`/s/{token}`) | `https://neki.suitestudy.com/app/share/photo/{token}` | Android → Play 스토어, iOS → App Store, PC → `/s/{token}` |
| 개발 (`/s/{token}?env=dev`) | `https://neki.suitestudy.com/app/dev/share/photo/{token}` | `/s/{token}?env=dev` |

- 웹은 주소만 열고 앱 전환은 OS 에 맡깁니다. 토큰은 공유 페이지의 토큰을 그대로 씁니다 (`storageKey` 는 넣지 않음).
- 앱 링크가 브라우저로 열리면(앱 미설치, 카톡 등 인앱 브라우저) 앱 링크 호스트가 모든 경로에 내려주는
  `neki.html`(서버에서 따로 관리, 이 레포에 없음)이 경로를 읽어 한 번 더 앱을 엽니다.
  - Android: `intent://neki.suitestudy.com/app[/dev]/share/photo/{token}#Intent;scheme=https;package=…` (실패 시 위 표의 목적지)
  - iOS: `neki://neki.suitestudy.com/app[/dev]/share/photo/{token}` 시도 후 1.5초 안에 앱으로 안 넘어가면 위 표의 목적지
- 개발 경로를 `/app/dev/…` 로 둔 이유: 환경을 맨 앞에 두면 앨범·포즈 공유가 추가돼도 개발 빌드는 `/app/dev/` 하나만
  등록하면 되고, 운영 빌드는 `/app/dev/` 만 제외하면 됩니다.

## 개발

```bash
npm test                              # 순수 로직 단위 테스트 (Node 20+)
npm run dev                           # http://localhost:5173/s/aaaa…(43자)
DEV_IMAGE=~/photo.jpg npm run dev     # 테스트 사진 지정
bash test/nginx.test.sh               # nginx 설정 통합 테스트 (Docker 필요)
```

dev 서버에서 토큰이 `expired` 로 시작하면 410, `missing` 으로 시작하면 404 를 돌려줍니다.
