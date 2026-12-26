import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const port = Number(process.env.PORT || 4173);
const basePrefix = "/snapTab-widgets";
const localOrigin = `http://localhost:${port}${basePrefix}`;
const prodOrigin = "https://aakiliqbal.github.io/snapTab-widgets";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg"
};

function send(res, status, contentType, body, cacheControl = "no-store") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": cacheControl
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || "/", `http://localhost:${port}`);
  let pathname = reqUrl.pathname;

  if (pathname === "/index.json") {
    pathname = `${basePrefix}/index.json`;
  }

  if (!pathname.startsWith(basePrefix)) {
    send(res, 404, "text/plain", `Try ${localOrigin}/index.json`);
    return;
  }

  const relativePath = pathname.slice(basePrefix.length) || "/index.json";
  const safePath = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, "");

  // Rewrite prod GitHub Pages URLs to localhost for index.json and manifest.json on the fly.
  if (safePath === "/index.json" || /^\/widgets\/[^/]+\/manifest\.json$/.test(safePath)) {
    const sourceFile = path.join(rootDir, safePath);
    if (fs.existsSync(sourceFile)) {
      let content = fs.readFileSync(sourceFile, "utf8").replaceAll(prodOrigin, localOrigin);
      if (safePath === "/index.json") {
        const parsed = JSON.parse(content);
        parsed.id = "snaptab-local";
        parsed.name = "SnapTab Local Widgets";
        content = JSON.stringify(parsed, null, 2);
      }
      send(res, 200, "application/json; charset=utf-8", content);
      return;
    }
  }

  const distFile = path.join(distDir, safePath);
  if (fs.existsSync(distFile) && fs.statSync(distFile).isFile()) {
    const ext = path.extname(distFile);
    // Content-hashed Vite assets are safe to cache immutably so new tabs open instantaneously,
    // while HTML/catalog/manifests remain no-store to pick up local rebuilds immediately.
    const cacheControl = safePath.startsWith("/assets/") || safePath.startsWith("/audio/")
      ? "public, max-age=31536000, immutable"
      : "no-store";
    send(res, 200, MIME_TYPES[ext] || "application/octet-stream", fs.readFileSync(distFile), cacheControl);
    return;
  }

  // Serve examples directly from rootDir when not copied into dist/.
  if (safePath.startsWith("/examples/")) {
    const exampleFile = path.join(rootDir, safePath);
    if (fs.existsSync(exampleFile) && fs.statSync(exampleFile).isFile()) {
      const ext = path.extname(exampleFile);
      send(res, 200, MIME_TYPES[ext] || "application/octet-stream", fs.readFileSync(exampleFile));
      return;
    }
  }

  send(res, 404, "text/plain", `Not found: ${pathname}`);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Local SnapTab Widget Store running at:`);
  console.log(`  Catalog URL: ${localOrigin}/index.json`);
  console.log(`  Widgets dir: ${distDir}`);
});
