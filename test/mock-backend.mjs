// nginx 테스트용 가짜 백엔드: GET|HEAD /api/media/shares/{token}
// expired* → 410, missing* → 404, png* → image/png. Origin 헤더가 있으면 403 (실제 백엔드 CORS 흉내)
import http from "node:http";
const PORT = Number(process.env.PORT || 5180);
const NAME = process.env.NAME || "prod";
http.createServer((req, res) => {
  if (req.headers.origin !== undefined && req.headers.origin !== "") { res.writeHead(403); return res.end(); }
  if (req.headers.authorization) { res.writeHead(401); return res.end(); }
  const m = req.url.match(/^\/api\/media\/shares\/([A-Za-z0-9_-]{43})$/);
  if (!m) { res.writeHead(404); return res.end("{}"); }
  const t = m[1];
  if (t.startsWith("expired")) { res.writeHead(410, { "Content-Type": "application/json" }); return res.end('{"resultCode":"D-20"}'); }
  if (t.startsWith("missing")) { res.writeHead(404, { "Content-Type": "application/json" }); return res.end('{"resultCode":"D-19"}'); }
  res.writeHead(200, {
    "Content-Type": t.startsWith("png") ? "image/png" : "image/jpeg",
    "X-Share-Expires-At": "2026-12-03T12:00:00+09:00",
    "Content-Disposition": "inline",
    "Set-Cookie": "leak=1",
    "X-Backend": NAME,
    "X-Got-Url": req.url,
  });
  res.end(req.method === "HEAD" ? undefined : "IMAGEBYTES");
}).listen(PORT, () => console.log(`mock backend :${PORT}`));
