#!/usr/bin/env node
/*
  serve.mjs
  ---------
  Tiny static server for local testing (and for the Playwright tests).
  No dependencies. Serves the repo root with the MIME types the site
  needs (.wasm, .mjs, .onnx) and nothing else.

    node tools/serve.mjs            # http://127.0.0.1:8123
    PORT=9000 node tools/serve.mjs
*/
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +process.env.PORT || 8123;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".wasm": "application/wasm",
  ".onnx": "application/octet-stream", ".png": "image/png", ".webp": "image/webp",
  ".ico": "image/x-icon", ".svg": "image/svg+xml", ".xml": "application/xml", ".txt": "text/plain",
};

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT) || /[\\/]\.(git|claude)([\\/]|$)/.test(file)) { res.writeHead(403).end(); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found"); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": "no-cache" });
    fs.createReadStream(file).pipe(res);
  });
}).listen(PORT, "127.0.0.1", () => console.log(`UploadSure on http://127.0.0.1:${PORT}`));
