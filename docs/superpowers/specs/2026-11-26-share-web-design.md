# 공유 사진 웹페이지 (8-2 · C2 받는 사람) 설계

## 의도
앱에서 [공유하기] → 카톡으로 링크 전달 → 받는 사람이 링크를 열면 보는 웹페이지.
Figma `[기획/디자인] YAPP` 8-2 · C2 의 웹 화면(W-01, W-02, K-06, K-11)을 디자인대로 구현한다.
public 레포, 온프레미스 nginx 로 호스팅.

## 목표 / 비목표
- 목표: 토큰 링크로 공유 사진 보기, 원본 저장, 링크 미리보기(OG), PC 차단, 만료 안내.
- 비목표: 딥링크([앱에서 보기], [앱에 보관하기]) — "준비 중" 토스트만. 로그인·앱 홈 등 앱 화면.
- 반목표: `/file/image/**` 직접 사용(만료 무력화), 비밀값 커밋, 런타임 서버 추가.

## 접근 방식
| 안 | 내용 | 결과 |
|---|---|---|
| A. 정적 파일 + nginx | `sub_filter` 로 OG 주입, `/share` 프록시 | **채택** — 운영할 프로세스 없음 |
| B. Node 소서버 | 이미지 헤더로 og:image:width/height 정확히 | 프로세스 관리 부담 |
| C. JS 로 OG 수정 | 크롤러가 JS 실행 안 함 | 탈락 |

## 결정 사항
- 백엔드(neki-share 세션 확정): `GET|HEAD /share/{token}` → 200 이미지 바이너리 +
  `X-Share-Expires-At: 2026-12-03T12:00:00+09:00`. 404 = 형식 오류/없는 토큰, 410 = 만료·원본 삭제.
  토큰 `[A-Za-z0-9_-]{43}`. 탈퇴 사용자는 만료 전까지 200.
- 라우팅
  - `/s/{token}` → `share.html` 에 토큰/절대 URL 주입(`sub_filter`, 토큰은 정규식으로만 통과)
  - `/share/{token}` → 백엔드 프록시, `Origin` 헤더 제거
  - `/share/{token}/download` → 같은 프록시 + `Content-Disposition: attachment`
  - `/assets/**` 정적
- 화면 흐름: PC(비모바일 UA) → K-11. 모바일 → W-02 위에 W-01 바텀시트. [웹에서 계속 보기]/X → W-02.
  이미지 로드 실패 → K-06. 만료일 헤더 있으면 "YY.MM.DD까지 볼 수 있어요", 없으면 숨김.
- 저장: download 경로로 이동. iOS 인앱 브라우저는 다운로드 불가 → "길게 눌러 저장" 안내.
- OG: title "친구가 네컷 사진을 공유했어요", description "NEKI에서 7일 동안 볼 수 있어요",
  image `https://{host}/share/{token}`, `twitter:card=summary_large_image`.
- 카톡 말풍선(K-04) 비율은 앱의 카카오 피드 템플릿(`imageWidth`/`imageHeight`)이 결정 — README 에 예시.
- 레포 공개 대비: 실제 백엔드 주소·도메인은 `nginx/*.conf.example` 만 커밋, 실제 설정은 gitignore.
- 스택: 빌드 없는 HTML/CSS/vanilla JS, Pretendard(CDN).

## 빌더 재량
- 세부 스타일 수치는 Figma 노드(W-01 11652:74354, W-02 11652:74487, K-11 11569:79720, K-06 11569:79498)에서 가져온다.
- K-06 "확인" 은 웹에 앱 홈이 없으므로 팝업만 닫고 빈 상태 유지.
