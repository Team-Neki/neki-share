import { isMobileUA, isIOS, isInAppIOS, formatExpiry, classifyStatus, isValidToken, envQuery, photoFileName } from "./core.js";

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
// 사파리는 비동기 작업 뒤에 share() 를 부르면 사용자 동작이 아니라며 막으므로, 파일을 미리 받아 둔다.
const ua = navigator.userAgent;
const useShareSheet = isIOS(ua, navigator.maxTouchPoints) && typeof navigator.canShare === "function";
let shareFile = null;

async function prepareShareFile() {
  if (!useShareSheet) return;
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) return;
    const blob = await res.blob();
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

async function loadPhoto() {
  let res;
  try {
    // HEAD: 바디 없이 상태 코드와 만료일 헤더만 받는다
    res = await fetch(imageUrl, { method: "HEAD", cache: "no-store" });
  } catch {
    return fail("error");
  }
  const state = classifyStatus(res.status);
  if (state !== "ok") return fail(state);

  const date = formatExpiry(res.headers.get("X-Share-Expires-At"));
  if (date) {
    $(".expiry__date").textContent = date;
    $(".expiry").hidden = false;
  }

  const front = $(".photo__front");
  const back = $(".photo__back");
  front.addEventListener("load", () => {
    $(".photo").hidden = false;
    $$(".actions .btn").forEach((b) => { b.disabled = false; });
    prepareShareFile();
  }, { once: true });
  // HEAD 와 GET 사이에 만료될 수 있으므로 실패 시 상태를 다시 확인한다
  front.addEventListener("error", async () => {
    try {
      const again = await fetch(imageUrl, { method: "HEAD", cache: "no-store" });
      const s = classifyStatus(again.status);
      fail(s === "ok" ? "error" : s);
    } catch {
      fail("error");
    }
  }, { once: true });
  front.src = imageUrl;
  back.src = imageUrl;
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
      case "app-save":
        // TODO: 딥링크 연결 (앱에서 보기 / 앱에 보관하기)
        toast("준비 중인 기능이에요");
        break;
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
