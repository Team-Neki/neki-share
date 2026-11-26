// 로컬 확인용 서버 (배포에 쓰지 않음). nginx 의 치환·프록시 동작을 흉내 낸다.
//   npm run dev  → http://localhost:5173/s/<43자 토큰>
//   토큰이 "expired" 로 시작하면 410, "missing" 으로 시작하면 404 를 돌려준다.
//   DEV_IMAGE=/path/to/photo.jpg 로 테스트 사진 지정 (없으면 회색 플레이스홀더 SVG)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../public/", import.meta.url));
const PORT = Number(process.env.PORT || 5173);
const TOKEN = "[A-Za-z0-9_-]{43}";
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg" };
const PLACEHOLDER = `<svg xmlns="http://www.w3.org/2000/svg" width="262" height="296"><rect width="100%" height="100%" fill="#d9dbe1"/><text x="50%" y="50%" text-anchor="middle" font-size="16" fill="#74788b">DEV PHOTO</text></svg>`;

async function image() {
  if (process.env.DEV_IMAGE) {
    const p = process.env.DEV_IMAGE;
    return { body: await readFile(p), type: TYPES[extname(p).toLowerCase()] || "image/jpeg" };
  }
  return { body: Buffer.from(PLACEHOLDER), type: "image/svg+xml" };
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let m;
  try {
    if ((m = url.pathname.match(new RegExp(`^/s/(${TOKEN})/?$`)))) {
      const html = (await readFile(join(ROOT, "share.html"), "utf8"))
        .replaceAll("__SHARE_TOKEN__", m[1])
        .replaceAll("__ENV_QS__", url.searchParams.get("env") === "dev" ? "?env=dev" : "")
        .replaceAll("__SITE_ORIGIN__", `http://${req.headers.host}`);
      res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" });
      return res.end(html);
    }
    if ((m = url.pathname.match(new RegExp(`^/share/(${TOKEN})(/download)?$`)))) {
      if (m[1].startsWith("expired")) { res.writeHead(410); return res.end(); }
      if (m[1].startsWith("missing")) { res.writeHead(404); return res.end(); }
      const { body, type } = await image();
      const headers = { "Content-Type": type, "X-Share-Expires-At": "2026-12-03T12:00:00+09:00" };
      if (m[2]) headers["Content-Disposition"] = 'attachment; filename="neki-photo.jpg"';
      res.writeHead(200, headers);
      return res.end(req.method === "HEAD" ? undefined : body);
    }
    if (url.pathname.startsWith("/assets/")) {
      const p = normalize(join(ROOT, url.pathname));
      if (!p.startsWith(ROOT)) throw new Error("traversal");
      const body = await readFile(p);
      res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" });
      return res.end(body);
    }
  } catch { /* fallthrough → 404 */ }
  res.writeHead(404, { "Content-Type": TYPES[".html"] });
  res.end(await readFile(join(ROOT, "404.html")));
}).listen(PORT, () => console.log(`dev: http://localhost:${PORT}/s/${"a".repeat(43)}`));
