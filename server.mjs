// SUBLEVEL B static server — hardened for release (Wave 11.6).
// Serves only the allowlisted game runtime files from the repository root:
//   /  or /index.html, /deploy-config.json, /dist/bundle.js, /assets/<file>
// Everything else (source, tests, docs, node_modules, dotfiles, directories)
// returns a clean 404. No directory listing, no path traversal, no dynamic code.
import http from 'node:http';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8731);
const host = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const EXACT_FILES = new Set([
  '/index.html',
  '/deploy-config.json',
  '/dist/bundle.js',
]);
const ASSET_DIR = 'assets';
const ASSET_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.woff2', '.ico']);
const SAFE_ASSET_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Content-Security-Policy': CSP,
};

function cacheControlFor(rel) {
  if (rel === '/index.html' || rel === '/deploy-config.json') return 'no-cache';
  if (rel.startsWith('/assets/')) return 'public, max-age=3600';
  return 'no-cache';
}

function contentTypeFor(rel) {
  return MIME[path.extname(rel).toLowerCase()] || 'application/octet-stream';
}

function isAllowedPath(rel) {
  if (EXACT_FILES.has(rel)) return true;
  const segs = rel.split('/').filter(Boolean);
  if (segs.length !== 2 || segs[0] !== ASSET_DIR) return false;
  const name = segs[1];
  if (!SAFE_ASSET_NAME.test(name) || name.includes('..')) return false;
  return ASSET_EXT.has(path.extname(name).toLowerCase());
}

function write(res, status, headers, body, method) {
  res.writeHead(status, headers);
  if (method === 'HEAD' || body == null) res.end();
  else res.end(body);
}

const server = http.createServer(async (req, res) => {
  const method = (req.method || 'GET').toUpperCase();
  const baseHeaders = { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' };
  try {
    if (method !== 'GET' && method !== 'HEAD') {
      write(res, 405, {
        ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD',
      }, 'Method not allowed', method);
      return;
    }
    // Inspect the RAW request target before any URL normalisation: WHATWG URL
    // parsing collapses "/assets/../index.html" and treats "\\" as "/", which
    // would hide traversal attempts. Only canonical, unencoded paths are served.
    const rawTarget = req.url || '/';
    const rawPath = rawTarget.split('?')[0].split('#')[0];
    const badRequest = () => write(res, 400, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad request', method);
    if (!rawPath.startsWith('/') || rawPath.includes('\0') || rawPath.includes('\\') || rawPath.includes('//') || /%[0-9a-fA-F]{2}/.test(rawPath) || /%(?![0-9a-fA-F]{2})/.test(rawPath)) {
      // malformed percent-encoding gets 400; other oddities that could be probes also 400
      badRequest();
      return;
    }
    const pathname = rawPath === '/' ? '/index.html' : rawPath;
    if (pathname.length > 1 && pathname.endsWith('/')) {
      write(res, 404, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found', method);
      return;
    }
    const segs = pathname.split('/').filter(Boolean);
    if (segs.some((s) => s === '.' || s === '..' || s.startsWith('.'))) {
      write(res, 404, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found', method);
      return;
    }
    const rel = '/' + segs.join('/');
    if (!isAllowedPath(rel)) {
      write(res, 404, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found', method);
      return;
    }
    const filePath = path.join(root, ...segs);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      write(res, 404, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found', method);
      return;
    }
    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      write(res, 404, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found', method);
      return;
    }
    if (!stat.isFile()) {
      write(res, 404, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found', method);
      return;
    }
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const headers = {
      ...SECURITY_HEADERS,
      'Content-Type': contentTypeFor(rel),
      'Cache-Control': cacheControlFor(rel),
      ETag: etag,
      'Last-Modified': stat.mtime.toUTCString(),
    };
    if (req.headers['if-none-match'] === etag) {
      write(res, 304, headers, null, method);
      return;
    }
    let data;
    try {
      data = await fsp.readFile(filePath);
    } catch {
      write(res, 404, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found', method);
      return;
    }
    headers['Content-Length'] = String(data.length);
    write(res, 200, headers, data, method);
  } catch {
    if (!res.headersSent) {
      write(res, 500, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' }, 'Internal server error', method);
    } else {
      try { res.end(); } catch { /* socket already closed */ }
    }
  }
});

server.on('error', (err) => {
  console.error(`SUBLEVEL B server failed on ${host}:${port}: ${err.message}`);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log(`SUBLEVEL B -> http://localhost:${port} (bound to ${host})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { server.close(() => process.exit(0)); });
}
