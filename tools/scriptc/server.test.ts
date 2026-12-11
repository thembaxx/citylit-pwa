/**
 * Parity tests for the native (scriptc) server against the surface the Express
 * entry in `server.js` serves today: static files, the webmanifest content
 * type, SPA fallback, HEAD and single-range requests.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

process.env.CITYLIT_SERVER_NO_LISTEN = '1';
const { createCitylitServer, resolveDistDir } = await import('./server.ts');

const INDEX_HTML = '<!doctype html><title>Citylit fixture</title><div id="root"></div>';
const APP_JS = 'console.log("fixture");\n';

let distDir = '';
let baseUrl = '';
let server: ReturnType<typeof createCitylitServer> | null = null;

before(async () => {
  distDir = mkdtempSync(path.join(tmpdir(), 'citylit-server-test-'));
  writeFileSync(path.join(distDir, 'index.html'), INDEX_HTML);
  writeFileSync(path.join(distDir, 'app.js'), APP_JS);
  writeFileSync(path.join(distDir, 'site.webmanifest'), '{"name":"fixture"}');
  mkdirSync(path.join(distDir, 'sub'));
  writeFileSync(path.join(distDir, 'sub', 'page.html'), '<p>nested</p>');
  server = createCitylitServer(distDir);
  await new Promise<void>((resolveListen) => {
    server?.listen(0, '127.0.0.1', resolveListen);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object', 'server must bind a TCP port');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  server?.close();
  if (distDir) rmSync(distDir, { recursive: true, force: true });
});

test('serves index.html at the root with the Express cache header', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /text\/html/);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=0');
  assert.equal(await res.text(), INDEX_HTML);
});

test('serves static assets with extension content types', async () => {
  const jsRes = await fetch(`${baseUrl}/app.js`);
  assert.equal(jsRes.status, 200);
  assert.match(jsRes.headers.get('content-type') ?? '', /javascript/);
  assert.equal(await jsRes.text(), APP_JS);

  const manifestRes = await fetch(`${baseUrl}/site.webmanifest`);
  assert.equal(manifestRes.headers.get('content-type'), 'application/manifest+json');
  await manifestRes.text();

  const nestedRes = await fetch(`${baseUrl}/sub/page.html`);
  assert.equal(nestedRes.status, 200);
  assert.equal(await nestedRes.text(), '<p>nested</p>');
});

test('falls back to index.html for unmatched routes (SPA behaviour)', async () => {
  const res = await fetch(`${baseUrl}/some/deep/route?x=1`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), INDEX_HTML);
});

test('answers HEAD with headers and no body', async () => {
  const res = await fetch(`${baseUrl}/app.js`, { method: 'HEAD' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-length'), String(APP_JS.length));
  assert.equal(await res.text(), '');
});

test('answers a single byte range with 206', async () => {
  const res = await fetch(`${baseUrl}/app.js`, { headers: { Range: 'bytes=0-3' } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('content-range'), `bytes 0-3/${APP_JS.length}`);
  assert.equal(res.headers.get('content-length'), '4');
  assert.equal(await res.text(), APP_JS.slice(0, 4));
});

test('rejects other methods with 405', async () => {
  const res = await fetch(`${baseUrl}/app.js`, { method: 'POST' });
  assert.equal(res.status, 405);
  await res.text();
});

test('refuses path traversal outside the dist directory', async () => {
  const status = await new Promise<number>((resolveRaw, rejectRaw) => {
    const req = request(
      { host: '127.0.0.1', port: new URL(baseUrl).port, path: '/%2e%2e%2fsecret.txt' },
      (res) => {
        res.resume();
        res.on('end', () => resolveRaw(res.statusCode ?? 0));
      }
    );
    req.on('error', rejectRaw);
    req.end();
  });
  assert.equal(status, 403);
});

test('resolveDistDir honours an explicit directory and CITYLIT_DIST', () => {
  assert.equal(resolveDistDir(distDir), distDir);
  const previous = process.env.CITYLIT_DIST;
  process.env.CITYLIT_DIST = distDir;
  try {
    assert.equal(resolveDistDir(), distDir);
  } finally {
    if (previous === undefined) delete process.env.CITYLIT_DIST;
    else process.env.CITYLIT_DIST = previous;
  }
});
