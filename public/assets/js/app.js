import { isMobileUA, isIOS, isInAppIOS, formatExpiry, classifyStatus, isValidToken, envQuery, photoFileName, appLink } from "./core.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const ALERTS = {
  pc: { title: "모바일에서 확인해주세요", desc: "PC에서는 공유 사진을 열 수 없어요" },
  expired: { title: "열 수 없는 링크예요", desc: "만료됐거나 삭제된 링크예요" },
  error: { title: "사진을 불러오지 못했어요", desc: "잠시 후 다시 시도해 주세요" },
};

const token = document.querySelector('meta[name="share-token"]')?.content ?? "";
const env = envQuery(location.search);
const imageUrl = `/share/${token}${env}`;

function showLayer(name, show) {
  $$(`[data-layer="${name}"]`).forEach((el) => { el.hidden = !show; });
}

function showAlert(kind) {
  const { title, desc } = ALERTS[kind];
  $(".alert__title").textContent = title;
  $(".alert__desc").textContent = desc;
  showLayer("sheet", false);
  showLayer("alert", true);
}

let toastTimer;
function toast(message) {
  const el = $(".toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

// ---------- 사진 저장 ----------
// iOS 는 다운로드가 파일 앱으로 가거나(사파리) 아예 안 된다(카톡 등 인앱 웹뷰).
// 공유 시트의 "이미지 저장"을 쓰면 사진 앱에 바로 저장된다.
// 사파리는 비동기 작업 뒤에 share() 를 부르면 사용자 동작이 아니라며 막으므로, 파일을 미리 만들어 둔다.
// 사진을 불러올 때 받은 바이트를 그대로 쓰므로 추가 요청이 없다.
const ua = navigator.userAgent;
const useShareSheet = isIOS(ua, navigator.maxTouchPoints) && typeof navigator.canShare === "function";
let shareFile = null;

function prepareShareFile(blob) {
  if (!useShareSheet) return;
  try {
    const file = new File([blob], photoFileName(blob.type), { type: blob.type || "image/jpeg" });
    if (navigator.canShare({ files: [file] })) shareFile = file;
  } catch { /* 준비 실패 시 아래 대체 경로 사용 */ }
}

function savePhoto() {
  if (shareFile) {
    navigator.share({ files: [shareFile] }).catch((err) => {
      if (err?.name !== "AbortError") toast("사진을 길게 눌러 저장해 주세요"); // 사용자가 닫은 경우는 무시
    });
    return;
  }
  if (isInAppIOS(ua)) {
    toast("사진을 길게 눌러 저장해 주세요");
    return;
  }
  location.href = `/share/${token}/download${env}`;
}

function fail(kind) {
  $(".photo").hidden = true;
  $(".expiry").hidden = true;
  $$(".actions .btn").forEach((b) => { b.disabled = true; });
  showAlert(kind);
}

// <img src> 로는 상태 코드와 헤더를 읽을 수 없으므로 fetch 로 한 번만 받아
// 상태(200/404/410)·만료일 헤더를 확인하고, 받은 바이트를 그대로 화면에 붙인다.
// 상태 확인과 이미지 요청이 하나라 그 사이에 만료되는 경우도 없다.
async function loadPhoto() {
  let res;
  try {
    res = await fetch(imageUrl, { cache: "no-store" });
  } catch {
    return fail("error");
  }
  const state = classifyStatus(res.status);
  if (state !== "ok") return fail(state);

  let blob;
  try {
    blob = await res.blob();
  } catch {
    return fail("error");
  }

  const date = formatExpiry(res.headers.get("X-Share-Expires-At"));
  if (date) {
    $(".expiry__date").textContent = date;
    $(".expiry").hidden = false;
  }

  const objectUrl = URL.createObjectURL(blob);
  const front = $(".photo__front");
  const back = $(".photo__back");
  front.addEventListener("load", () => {
    $(".photo").hidden = false;
    $$(".actions .btn").forEach((b) => { b.disabled = false; });
    prepareShareFile(blob);
  }, { once: true });
  front.addEventListener("error", () => fail("error"), { once: true });
  front.src = objectUrl;
  back.src = objectUrl;
}

function bindActions() {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn || btn.disabled) return;
    switch (btn.dataset.action) {
      case "close-sheet":
        showLayer("sheet", false);
        break;
      case "open-app":
      case "app-save": {
        // 앱 전환은 OS 에 맡긴다. 앱이 안 열리면 앱 링크 호스트의 neki.html 이 스토어 등으로 보낸다
        const url = appLink(token, location.search);
        if (url) location.href = url;
        break;
      }
      case "save":
        savePhoto();
        break;
      case "close-alert":
        // 웹에는 앱 홈이 없으므로 창 닫기를 시도하고, 막히면 모달만 닫는다
        if (document.body.classList.contains("is-pc")) window.close();
        setTimeout(() => { if (!window.closed) showLayer("alert", false); }, 100);
        break;
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") showLayer("sheet", false);
  });
}

function main() {
  bindActions();
  if (!isMobileUA(navigator.userAgent, navigator.maxTouchPoints)) {
    document.body.classList.add("is-pc");
    showAlert("pc");
    return;
  }
  if (!isValidToken(token)) return fail("expired");
  showLayer("sheet", true);
  loadPhoto();
}

main();
