import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');

// Baseline security headers that remain compatible with embedded iframes.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

const NO_CACHE_FILES = new Set(['index.html', 'sw.js', 'registerSW.js', 'manifest.webmanifest']);

app.use(
  express.static(distDir, {
    setHeaders(res, filePath) {
      const normalized = filePath.replace(/\\/g, '/');
      const basename = path.posix.basename(normalized);
      if (basename.endsWith('.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json');
      }
      if (
        NO_CACHE_FILES.has(basename) ||
        /^workbox-[A-Za-z0-9_-]+\.js$/.test(basename)
      ) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      } else if (normalized.includes('/assets/')) {
        // Every file under dist/assets is emitted by Vite with a content hash
        // (chunks and imported binaries such as the sky HDR).
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (normalized.includes('/fonts/')) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    },
  })
);

// Express 5 no longer accepts the bare '*' wildcard path.
app.use((_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Citylit production server listening on http://${HOST}:${PORT}`);
});
