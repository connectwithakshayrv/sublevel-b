// Vercel static export builder.
// Recreates vercel-output/ from scratch with ONLY the public runtime files:
//   index.html, deploy-config.json, dist/bundle.js, and any real runtime assets
//   (root assets/ or esbuild-emitted dist/assets/).
// Validates the production bundle, runtime asset references, deploy config,
// output allowlist and vercel.json wiring. Fails loudly on any problem.
// Cross-platform: uses Node fs/path APIs only (no shell/macOS-specific tools).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isPublicUrl, normalizePublicUrl } from '../src/share.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(root, 'vercel-output');
const EXPECTED = ['index.html', 'deploy-config.json', 'dist/bundle.js'];
const SAFE_SEG = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function fail(msg) { throw new Error(msg); }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function readText(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

function walkFiles(dir, relPrefix = '') {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db' || entry.name === 'desktop.ini') continue;
    const abs = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) fail(`refusing to export symlink: ${rel}`);
    if (entry.isDirectory()) { out.push(...walkFiles(abs, rel)); continue; }
    if (!entry.isFile()) continue;
    if (entry.name.startsWith('.')) fail(`refusing to export dotfile: ${rel}`);
    for (const seg of rel.split('/')) if (!SAFE_SEG.test(seg) || seg === '..') fail(`unsafe asset path: ${rel}`);
    out.push(rel);
  }
  return out;
}

function copyAssetTree(srcDir, outSubdir, label) {
  const rels = walkFiles(srcDir);
  for (const rel of rels) {
    const dst = path.join(outDir, ...outSubdir.split('/'), ...rel.split('/'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(srcDir, ...rel.split('/')), dst);
    console.log(`  asset ${label}${rel} (${fs.statSync(dst).size} B)`);
  }
  return rels;
}

try {
  // Refuse to touch anything except <root>/vercel-output.
  if (path.basename(outDir) !== 'vercel-output' || path.dirname(outDir) !== root) {
    fail('unexpected export path: ' + outDir);
  }

  // 1. Require the build inputs.
  for (const rel of EXPECTED) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) fail(`missing ${rel} — run \`npm run build\` before exporting`);
  }
  const bundleSrc = readText('dist/bundle.js');
  if (!bundleSrc.length) fail('dist/bundle.js is empty');
  if (/window\.__game|__benchEmit|__DEV_HOOKS__|window\.renderer\s*=|window\.scene\s*=|window\.camera\s*=|sourceMappingURL/.test(bundleSrc)) {
    fail('dist/bundle.js contains debug/test hooks or a source map reference — rebuild the production bundle');
  }

  // 2. Validate index.html (single external module entry, no inline scripts, local refs resolve).
  const indexSrc = readText('index.html');
  if (!/<script\s+type="module"\s+src="\.\/dist\/bundle\.js"\s*><\/script>/.test(indexSrc)) {
    fail('index.html must load ./dist/bundle.js as a module script');
  }
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(indexSrc)) fail('index.html contains an inline script (CSP script-src \'self\' would block it)');
  const localRefs = [];
  for (const m of indexSrc.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    const ref = m[1].trim();
    if (!ref || /^(?:data:|https?:|mailto:|javascript:|#)/i.test(ref)) continue;
    localRefs.push(ref);
  }
  for (const ref of localRefs) {
    if (/^\/\//.test(ref) || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(ref)) continue;
    const clean = ref.split('#')[0].split('?')[0].replace(/^\.\//, '').replace(/^\//, '');
    const segs = clean.split('/');
    if (!clean || segs.some((s) => s === '..' || s === '.')) fail(`index.html references an unsafe local path: ${ref}`);
  }

  // 3. Validate + normalise deploy-config.json.
  let cfgRaw;
  try { cfgRaw = JSON.parse(readText('deploy-config.json')); } catch (e) { fail(`deploy-config.json is not valid JSON: ${e.message}`); }
  if (!cfgRaw || typeof cfgRaw !== 'object' || typeof cfgRaw.publicUrl !== 'string') fail('deploy-config.json must be an object with a string publicUrl');
  let publicUrl = '';
  if (cfgRaw.publicUrl.trim()) {
    if (!isPublicUrl(cfgRaw.publicUrl)) fail(`deploy-config.json publicUrl is not a public http(s) URL: ${cfgRaw.publicUrl}`);
    publicUrl = normalizePublicUrl(cfgRaw.publicUrl);
  }
  const deployConfigText = JSON.stringify({ publicUrl }, null, 2) + '\n';

  // 4. Validate vercel.json wiring.
  let vcfg;
  try { vcfg = JSON.parse(readText('vercel.json')); } catch (e) { fail(`vercel.json is not valid JSON: ${e.message}`); }
  if (vcfg.outputDirectory !== 'vercel-output') fail('vercel.json outputDirectory must be "vercel-output"');
  if (vcfg.buildCommand !== 'npm run build:vercel') fail('vercel.json buildCommand must be "npm run build:vercel"');
  if (vcfg.installCommand !== 'npm ci') fail('vercel.json installCommand must be "npm ci"');
  if (vcfg.framework !== null) fail('vercel.json framework must be null (Vercel "Other" preset)');
  const headerBlocks = Array.isArray(vcfg.headers) ? vcfg.headers : [];
  const headerKeys = new Set(headerBlocks.flatMap((b) => (b.headers || []).map((h) => String(h.key || '').toLowerCase())));
  for (const k of ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'permissions-policy']) {
    if (!headerKeys.has(k)) fail(`vercel.json is missing the ${k} header`);
  }

  // 5. Recreate output directory safely.
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, 'dist'), { recursive: true });

  // 6. Copy the public runtime files only.
  fs.copyFileSync(path.join(root, 'index.html'), path.join(outDir, 'index.html'));
  fs.writeFileSync(path.join(outDir, 'deploy-config.json'), deployConfigText);
  fs.copyFileSync(path.join(root, 'dist', 'bundle.js'), path.join(outDir, 'dist', 'bundle.js'));

  // 7. Copy any genuinely required runtime asset trees (currently none in this procedural build).
  const assetRels = [];
  for (const rel of copyAssetTree(path.join(root, 'assets'), 'assets', 'assets/')) assetRels.push('assets/' + rel);
  for (const rel of copyAssetTree(path.join(root, 'dist', 'assets'), 'dist/assets', 'dist/assets/')) assetRels.push('dist/assets/' + rel);

  // 8. Validate expected files + every index.html local reference exists in the export.
  for (const rel of EXPECTED) {
    const p = path.join(outDir, ...rel.split('/'));
    if (!fs.existsSync(p) || !fs.statSync(p).isFile() || fs.statSync(p).size === 0) fail(`export validation failed: missing or empty ${rel}`);
  }
  for (const ref of localRefs) {
    if (/^\/\//.test(ref) || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(ref)) continue;
    const clean = ref.split('#')[0].split('?')[0].replace(/^\.\//, '').replace(/^\//, '');
    if (!fs.existsSync(path.join(outDir, ...clean.split('/')))) fail(`index.html references ${ref} but it is missing from vercel-output/`);
  }

  // 9. Output allowlist: nothing except the public runtime files (no src/tests/docs/config/credentials/dev bundles/maps).
  const outFiles = walkFiles(outDir);
  const isAllowed = (rel) =>
    EXPECTED.includes(rel) ||
    rel.startsWith('assets/') ||
    rel.startsWith('dist/assets/');
  for (const rel of outFiles) {
    if (!isAllowed(rel)) fail(`forbidden file in vercel-output/: ${rel}`);
    if (/\.(?:map|zip|log|env)$/i.test(rel) || /(^|\/)\.env(?:\.|$)/.test(rel)) fail(`forbidden artifact in vercel-output/: ${rel}`);
    if (/(^|\/)(?:src|tests|docs|node_modules|\.git|\.vercel)(?:\/|$)/.test(rel)) fail(`forbidden directory content in vercel-output/: ${rel}`);
    if (/(^|\/)(?:server\.mjs|package\.json|package-lock\.json|vercel\.json|README\.md|LICENSE)$/i.test(rel)) fail(`forbidden file in vercel-output/: ${rel}`);
  }

  // 10. Validate the exported deploy-config.json round-trips.
  const cfgOut = JSON.parse(fs.readFileSync(path.join(outDir, 'deploy-config.json'), 'utf8'));
  if (cfgOut.publicUrl !== publicUrl) fail('exported deploy-config.json does not match validated publicUrl');

  // 11. Summary + checksums.
  const totalBytes = outFiles.reduce((n, rel) => n + fs.statSync(path.join(outDir, ...rel.split('/'))).size, 0);
  console.log(`Vercel static export ready: vercel-output/ (${outFiles.length} files, ${totalBytes} bytes)`);
  for (const rel of outFiles) {
    const buf = fs.readFileSync(path.join(outDir, ...rel.split('/')));
    console.log(`  ${rel.padEnd(22)} ${String(buf.length).padStart(8)} B  sha256 ${sha256(buf)}`);
  }
  console.log(`  deploy-config publicUrl: ${publicUrl ? publicUrl : '(empty — runtime uses the deployed origin)'}`);
  if (assetRels.length) console.log(`  runtime assets: ${assetRels.length}`);
} catch (err) {
  console.error('ERROR: ' + (err && err.message ? err.message : String(err)));
  process.exitCode = 1;
}
