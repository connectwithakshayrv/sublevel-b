// Wave 11.6 — distribution packager.
// Builds a clean, deterministic ZIP of the distributable game:
//   player runtime (index.html, deploy-config.json, dist/bundle.js, assets/),
//   server (server.mjs), source (src/), docs, tests (code only), manifests,
//   README and LICENSE. Repository-only metadata (vercel.json, CI workflow,
//   .gitignore, curated screenshots/) is intentionally kept out of the zip.
// Excludes: node_modules, dist/dev, tests/shots, test artifacts, .DS_Store,
// __MACOSX, editor/OS junk and any local caches. No runtime dependencies:
// the ZIP is written directly with a small STORED-entry writer + CRC32.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const outDir = path.join(root, 'dist');
const outFile = path.join(outDir, `sublevel-b-${version}.zip`);

// ---------------- file selection ----------------
const EXCLUDE_NAME = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);
const EXCLUDE_DIR = new Set(['node_modules', '__MACOSX', '.git', '.cache', 'coverage', '.next', '.parcel-cache']);

function keepFile(rel) {
  const base = path.basename(rel);
  if (EXCLUDE_NAME.has(base)) return false;
  if (base.endsWith('.tmp') || base.endsWith('~') || base.startsWith('.#')) return false;
  return true;
}

function walk(dir, relPrefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (EXCLUDE_DIR.has(entry.name)) continue;
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) { out.push(...walk(path.join(dir, entry.name), rel)); continue; }
    if (!entry.isFile()) continue;
    if (!keepFile(rel)) continue;
    out.push(rel);
  }
  return out;
}

const files = [];
// explicit top-level runtime files
for (const f of ['index.html', 'deploy-config.json', 'server.mjs', 'package.json', 'package-lock.json', 'README.md', 'LICENSE']) {
  if (fs.existsSync(path.join(root, f))) files.push(f);
}
// production bundle only (dev bundles and maps are development artifacts)
const prodBundle = path.join(root, 'dist', 'bundle.js');
if (!fs.existsSync(prodBundle)) {
  console.error('ERROR: dist/bundle.js missing — run `npm run build` before packaging.');
  process.exit(1);
}
files.push('dist/bundle.js');
// generated asset output, if any
const assetsDir = path.join(root, 'assets');
if (fs.existsSync(assetsDir)) files.push(...walk(assetsDir, 'assets'));
// source, docs, tests (code only — no screenshots or measurement artifacts)
files.push(...walk(path.join(root, 'src'), 'src'));
files.push(...walk(path.join(root, 'scripts'), 'scripts'));
files.push(...walk(path.join(root, 'docs'), 'docs'));
const LEGACY_PROBES = new Set(['tests/smoke.mjs', 'tests/kill.mjs', 'tests/live-check.mjs']);
for (const rel of walk(path.join(root, 'tests'), 'tests')) {
  if (rel.startsWith('tests/shots/')) continue;
  if (/^tests\/perf-.*\.json$/.test(rel)) continue;
  if (LEGACY_PROBES.has(rel)) continue; // pre-Wave-11 ad-hoc probes (hardcoded local paths, not part of npm test)
  files.push(rel);
}
// de-duplicate + sanity
const seen = new Set();
const list = files.filter((f) => !seen.has(f) && seen.add(f));
for (const rel of list) {
  if (!fs.existsSync(path.join(root, rel))) { console.error(`ERROR: missing ${rel}`); process.exit(1); }
}

// ---------------- deterministic ZIP (STORED) ----------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
// Fixed DOS timestamp => byte-identical output for identical inputs.
const DOS_TIME = 0, DOS_DATE = ((2026 - 1980) << 9) | (12 << 5) | 20;

const chunks = [];
const central = [];
let offset = 0;
for (const rel of list) {
  const data = fs.readFileSync(path.join(root, rel));
  const nameBuf = Buffer.from(rel, 'utf8');
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);          // version needed
  local.writeUInt16LE(0x0800, 6);      // flags: UTF-8 names
  local.writeUInt16LE(0, 8);           // stored
  local.writeUInt16LE(DOS_TIME, 10);
  local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  chunks.push(local, nameBuf, data);

  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);             // version made by
  cd.writeUInt16LE(20, 6);             // version needed
  cd.writeUInt16LE(0x0800, 8);
  cd.writeUInt16LE(0, 10);
  cd.writeUInt16LE(DOS_TIME, 12);
  cd.writeUInt16LE(DOS_DATE, 14);
  cd.writeUInt32LE(crc, 16);
  cd.writeUInt32LE(data.length, 20);
  cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE(0, 30);             // extra len
  cd.writeUInt32LE(0, 34);             // comment len
  cd.writeUInt16LE(0, 36);             // disk start
  cd.writeUInt16LE(0, 38);             // internal attrs
  cd.writeUInt32LE(0o644 << 16, 40);   // external attrs
  cd.writeUInt32LE(offset, 42);
  central.push(cd, nameBuf);
  offset += local.length + nameBuf.length + data.length;
}
const cdBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(list.length, 8);
end.writeUInt16LE(list.length, 10);
end.writeUInt32LE(cdBuf.length, 12);
end.writeUInt32LE(offset, 16);
end.writeUInt16LE(0, 20);

fs.mkdirSync(outDir, { recursive: true });
const zip = Buffer.concat([...chunks, cdBuf, end]);
fs.writeFileSync(outFile, zip);

const sha = crypto.createHash('sha256').update(zip).digest('hex');
const bundleSha = crypto.createHash('sha256').update(fs.readFileSync(prodBundle)).digest('hex');
console.log(`Wrote ${path.relative(root, outFile)} (${(zip.length / 1024 / 1024).toFixed(2)} MB, ${list.length} files)`);
console.log(`zip sha256   ${sha}`);
console.log(`bundle sha256 ${bundleSha}`);
console.log(`bundle size  ${(fs.statSync(prodBundle).size / 1024).toFixed(1)} KB`);