// 브라우저·Node 양쪽에서 쓰는 순수 함수 모음 (DOM 접근 없음)

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function isValidToken(t) {
  return typeof t === "string" && TOKEN_RE.test(t);
}

// iPadOS 는 데스크톱 Safari UA(Macintosh)를 쓰므로 터치 포인트로 구분한다.
export function isMobileUA(ua, maxTouchPoints = 0) {
  if (/Android|iPhone|iPod|iPad|Mobile/i.test(ua)) return true;
  return /Macintosh/.test(ua) && maxTouchPoints > 1;
}

// iPadOS 는 Macintosh UA 를 쓰므로 터치 포인트로 구분한다.
export function isIOS(ua, maxTouchPoints = 0) {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

// 공유 시트로 넘길 파일 이름 (확장자는 이미지 MIME 기준)
export function photoFileName(mime) {
  const ext = { "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/gif": "gif" }[mime] ?? "jpg";
  return `neki-photo.${ext}`;
}

// iOS 인앱 브라우저(카톡 등)는 파일 다운로드를 처리하지 못한다.
export function isInAppIOS(ua) {
  return /iPhone|iPad|iPod/.test(ua) && /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER/i.test(ua);
}

// ISO-8601 → KST 기준 "YY.MM.DD"
export function formatExpiry(iso) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const kst = new Date(t + 9 * 60 * 60 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(kst.getUTCFullYear() % 100)}.${p(kst.getUTCMonth() + 1)}.${p(kst.getUTCDate())}`;
}

// 개발 서버 링크(?env=dev)면 이미지 요청에도 같은 쿼리를 붙인다. 허용 값은 dev 하나.
export function envQuery(search) {
  return new URLSearchParams(search).get("env") === "dev" ? "?env=dev" : "";
}

export function classifyStatus(status) {
  if (status === 200) return "ok";
  if (status === 404 || status === 410) return "expired";
  return "error";
}

// 앱 링크 (Android App Links / iOS Universal Links). 공유 웹과 다른 호스트여야 iOS 가 앱으로 넘긴다.
// 운영 /app/share/photo/{token}, 개발 /app/dev/share/photo/{token}
// 브라우저로 열리면 neki.html 이 앱 실행을 다시 시도하고, 안 되면 스토어(운영) 또는 공유 웹(개발·PC)으로 보낸다.
export const APP_LINK_ORIGIN = "https://neki.suitestudy.com";

export function appLink(token, search) {
  if (!isValidToken(token)) return null;
  const prefix = envQuery(search) ? "/app/dev" : "/app";
  return `${APP_LINK_ORIGIN}${prefix}/share/photo/${token}`;
}
