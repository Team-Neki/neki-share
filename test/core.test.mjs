import { test } from "node:test";
import assert from "node:assert/strict";
import { isMobileUA, formatExpiry, classifyStatus, isInAppIOS, isValidToken, envQuery, isIOS, photoFileName } from "../public/assets/js/core.js";

const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5",
  android: "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  pcKakao: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) KAKAOTALK Chrome/120.0 Safari/537.36",
};

test("isMobileUA", () => {
  assert.equal(isMobileUA(UA.iphone), true);
  assert.equal(isMobileUA(UA.android), true);
  assert.equal(isMobileUA(UA.ipad, 5), true);
  assert.equal(isMobileUA(UA.ipad, 0), false);
  assert.equal(isMobileUA(UA.windows), false);
  assert.equal(isMobileUA(UA.pcKakao), false);
});

test("formatExpiry", () => {
  assert.equal(formatExpiry("2026-10-23T12:00:00+09:00"), "26.10.23");
  assert.equal(formatExpiry("2026-10-22T23:30:00Z"), "26.10.23");
  assert.equal(formatExpiry(null), null);
  assert.equal(formatExpiry(""), null);
  assert.equal(formatExpiry("x"), null);
});

test("classifyStatus", () => {
  assert.equal(classifyStatus(200), "ok");
  assert.equal(classifyStatus(404), "expired");
  assert.equal(classifyStatus(410), "expired");
  assert.equal(classifyStatus(500), "error");
  assert.equal(classifyStatus(0), "error");
});

test("isInAppIOS", () => {
  assert.equal(isInAppIOS(UA.iphone), true);
  assert.equal(isInAppIOS(UA.android), false);
  assert.equal(isInAppIOS("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1"), false);
});

test("isValidToken", () => {
  assert.equal(isValidToken("a".repeat(43)), true);
  assert.equal(isValidToken("Ab_-".repeat(10) + "xyz"), true);
  assert.equal(isValidToken("a".repeat(42)), false);
  assert.equal(isValidToken('"><script>'), false);
  assert.equal(isValidToken("__SHARE_TOKEN__"), false);
});

test("envQuery", () => {
  assert.equal(envQuery("?env=dev"), "?env=dev");
  assert.equal(envQuery("?foo=1&env=dev"), "?env=dev");
  assert.equal(envQuery(""), "");
  assert.equal(envQuery("?env=prod"), "");
  assert.equal(envQuery("?env=dev%22%3E"), "");
});

test("isIOS", () => {
  assert.equal(isIOS(UA.iphone), true);
  assert.equal(isIOS(UA.ipad, 5), true);
  assert.equal(isIOS(UA.ipad, 0), false);
  assert.equal(isIOS(UA.android), false);
});

test("photoFileName", () => {
  assert.equal(photoFileName("image/jpeg"), "neki-photo.jpg");
  assert.equal(photoFileName("image/png"), "neki-photo.png");
  assert.equal(photoFileName(""), "neki-photo.jpg");
});

test("appLink", async () => {
  const { appLink } = await import("../public/assets/js/core.js");
  const t = "a".repeat(43);
  assert.equal(appLink(t, ""), `https://neki.suitestudy.com/app/share/photo/${t}`);
  assert.equal(appLink(t, "?env=dev"), `https://neki.suitestudy.com/app/dev/share/photo/${t}`);
  assert.equal(appLink(t, "?env=prod"), `https://neki.suitestudy.com/app/share/photo/${t}`);
  assert.equal(appLink("__SHARE_TOKEN__", ""), null);
  assert.equal(appLink("a/b", ""), null);
});
