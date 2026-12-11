/**
 * Native production server with the same surface as the Express entry in
 * `server.js`: static files from `dist/`, the webmanifest content type, and an
 * SPA fallback to `index.html` for anything unmatched. Written on `node:http`
 * only, so `scriptc build` can compile it to a single executable that needs no
 * Node.js and no `node_modules` at runtime (see docs/SCRIPTC_PLAN.md).
 *
 * Assets resolution order: explicit argument, `CITYLIT_DIST`, `dist/` beside
 * the executable, `dist/` under the working directory, then `dist/` two levels
 * above this file (the repo layout when run uncompiled). The distribution unit
 * is the executable plus the `dist/` directory; assets are not embedded.
 *
 * Set `CITYLIT_SERVER_NO_LISTEN=1` to import the server factory without
 * listening (used by the parity tests).
 */
import { existsSync, readFile, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.hdr': 'image/vnd.radiance',
  '.html': 'text/html',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.map': 'application/json',
  '.mjs': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

function isDirectoryWithIndex(candidate: string): boolean {
  return existsSync(path.join(candidate, 'index.html'));
}

function moduleRelativeDist(): string | null {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    return path.join(here, '..', '..', 'dist');
  } catch {
    return null;
  }
}

/** First candidate that looks like a `dist/` directory, or the best guess. */
export function resolveDistDir(explicit?: string): string {
  const candidates: string[] = [];
  if (explicit) candidates.push(explicit);
  const fromEnv = process.env.CITYLIT_DIST;
  if (fromEnv) candidates.push(fromEnv);
  candidates.push(path.join(path.dirname(process.execPath), 'dist'));
  candidates.push(path.join(process.cwd(), 'dist'));
  const fromModule = moduleRelativeDist();
  if (fromModule) candidates.push(fromModule);

  for (const candidate of candidates) {
    if (isDirectoryWithIndex(candidate)) return candidate;
  }
  return candidates.find((candidate) => candidate.length > 0) ?? path.join(process.cwd(), 'dist');
}

function sendText(res: ServerResponse, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

interface ByteRange {
  start: number;
  end: number;
}

/** Parse a single-range `Range` header; `null` means unsatisfiable. */
function parseRangeHeader(header: string, size: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, startText, endText] = match;
  if (startText === '' && endText === '') return null;
  if (startText === '') {
    const suffix = Number(endText);
    if (!Number.isInteger(suffix) || suffix <= 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(startText);
  if (!Number.isInteger(start) || start >= size) return null;
  const end = endText === '' ? size - 1 : Math.min(Number(endText), size - 1);
  if (end < start) return null;
  return { start, end };
}

function serveFile(req: IncomingMessage, res: ServerResponse, filePath: string): void {
  const stats = statSync(filePath);
  const contentType =
    MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  res.setHeader('Content-Type', contentType);
  // Matches the cache header the Express static middleware sends.
  res.setHeader('Cache-Control', 'public, max-age=0');
  res.setHeader('Accept-Ranges', 'bytes');

  const rangeHeader = req.headers.range;
  const range = typeof rangeHeader === 'string' ? parseRangeHeader(rangeHeader, stats.size) : null;
  if (typeof rangeHeader === 'string' && range === null) {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${stats.size}`);
    res.end();
    return;
  }

  const start = range ? range.start : 0;
  const end = range ? range.end : stats.size - 1;
  res.statusCode = range ? 206 : 200;
  if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${stats.size}`);
  res.setHeader('Content-Length', String(end - start + 1));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  // Buffered reads instead of streams: scriptc has no lowering for piping
  // into a ServerResponse, and its Windows runtime pack currently fails to
  // link the fs-stream object (`scr_rl_ui_open`). Precache assets are capped
  // at 5 MB by the PWA build, so buffering one file per request is fine here.
  readFile(filePath, (error, data: Buffer) => {
    if (error) {
      if (!res.headersSent) sendText(res, 500, 'Internal Server Error');
      else res.destroy();
      return;
    }
    res.end(range ? data.subarray(start, end + 1) : data);
  });
}

export function createCitylitServer(distDir: string): Server {
  const root = path.resolve(distDir);
  const indexFile = path.join(root, 'index.html');
  return createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendText(res, 405, 'Method Not Allowed');
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
    } catch {
      sendText(res, 400, 'Bad Request');
      return;
    }
    const filePath = path.resolve(root, `.${pathname}`);
    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
      sendText(res, 403, 'Forbidden');
      return;
    }
    if (existsSync(filePath) && statSync(filePath).isFile()) {
      serveFile(req, res, filePath);
      return;
    }
    // SPA fallback: same behaviour as the Express catch-all in `server.js`.
    if (existsSync(indexFile)) {
      serveFile(req, res, indexFile);
      return;
    }
    sendText(res, 404, 'Not Found');
  });
}

export function startServer(): Server {
  const distDir = resolveDistDir();
  if (!isDirectoryWithIndex(distDir)) {
    console.error(
      `Citylit: no dist/ directory found (looked relative to the executable, ` +
        `the working directory, and the server file). Set CITYLIT_DIST or build the PWA first.`
    );
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.CITYLIT_HOST || '0.0.0.0';
  const server = createCitylitServer(distDir);
  server.listen(port, host, () => {
    console.log(`Citylit production server listening on http://${host}:${port}`);
  });
  return server;
}

if (process.env.CITYLIT_SERVER_NO_LISTEN !== '1') {
  startServer();
}
