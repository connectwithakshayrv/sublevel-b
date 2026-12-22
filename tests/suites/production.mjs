// Wave 11.6 production hardening suite: verifies the PRODUCTION bundle has no
// debug/test surface, loads and runs from the hardened server under its CSP,
// and that server.mjs enforces allowlisting, MIME types, caching, methods and
// traversal protections.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT, openApp, startPlaying, settle } from '../harness.mjs';

function rawRequest(port, rawPath, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

export default async function run({ t, browser, url, port }) {
  const prodFile = path.join(ROOT, 'dist', 'bundle.js');
  const prodSize = fs.statSync(prodFile).size;
  const prodSrc = fs.readFileSync(prodFile, 'utf8');
  const devFile = path.join(ROOT, 'dist', 'dev', 'bundle.js');
  t.ok('production bundle exists and is distinct from the dev bundle', fs.existsSync(prodFile) && fs.existsSync(devFile) && prodSize !== fs.statSync(devFile).size && prodSize < fs.statSync(devFile).size, `prod=${prodSize} dev=${fs.existsSync(devFile) ? fs.statSync(devFile).size : 'missing'}`);
  t.ok('production bundle contains no debug hook surface', !/window\.__game|__benchEmit|__DEV_HOOKS__|window\.renderer\s*=|window\.scene\s*=|window\.camera\s*=/.test(prodSrc));
  t.ok('production bundle contains no hardcoded localhost URL', !/https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|["'])/i.test(prodSrc));

  // ---------------- server headers / MIME / caching ----------------
  const home = await rawRequest(port, '/');
  t.ok('GET / serves index.html with 200', home.status === 200 && /<html/i.test(home.body));
  t.ok('HTML MIME includes charset', home.headers['content-type'] === 'text/html; charset=utf-8', home.headers['content-type']);
  t.ok('security headers are present on HTML', home.headers['x-content-type-options'] === 'nosniff' && home.headers['x-frame-options'] === 'DENY' && home.headers['referrer-policy'] === 'no-referrer' && home.headers['cross-origin-resource-policy'] === 'same-origin' && /default-src 'self'/.test(home.headers['content-security-policy'] || '') && /script-src 'self'/.test(home.headers['content-security-policy'] || ''));
  t.ok('HTML is not cached (Cache-Control no-cache)', home.headers['cache-control'] === 'no-cache');
  t.ok('index.html has no inline script blocks (CSP script-src self)', !/<script(?![^>]*\bsrc=)[^>]*>/i.test(home.body));

  const indexViaPath = await rawRequest(port, '/index.html?x=1');
  t.ok('GET /index.html (with query) serves the game', indexViaPath.status === 200 && /<html/i.test(indexViaPath.body));

  const js = await rawRequest(port, '/dist/bundle.js');
  t.ok('GET /dist/bundle.js serves the production bundle', js.status === 200 && js.body.length === prodSize && js.headers['content-type'] === 'text/javascript; charset=utf-8', `${js.status} ${js.body.length}/${prodSize} ${js.headers['content-type']}`);
  t.ok('production JS response has ETag + Last-Modified + no-cache', !!js.headers.etag && !!js.headers['last-modified'] && js.headers['cache-control'] === 'no-cache');
  t.ok('served production bundle has no debug hooks', !/window\.__game|__DEV_HOOKS__/.test(js.body));
  const notMod = await rawRequest(port, '/dist/bundle.js', { headers: { 'If-None-Match': js.headers.etag } });
  t.ok('conditional GET with matching ETag returns 304', notMod.status === 304 && notMod.body === '');

  const cfg = await rawRequest(port, '/deploy-config.json');
  t.ok('GET /deploy-config.json returns JSON with charset', cfg.status === 200 && cfg.headers['content-type'] === 'application/json; charset=utf-8' && (() => { try { return typeof JSON.parse(cfg.body).publicUrl === 'string'; } catch { return false; } })());

  const mapRes = await rawRequest(port, '/dist/bundle.js.map');
  t.ok('production source maps are not served or emitted', mapRes.status === 404 && !fs.existsSync(path.join(ROOT, 'dist', 'bundle.js.map')));

  const head = await rawRequest(port, '/dist/bundle.js', { method: 'HEAD' });
  t.ok('HEAD returns headers with an empty body', head.status === 200 && head.body === '' && Number(head.headers['content-length']) === prodSize);
  const post = await rawRequest(port, '/', { method: 'POST' });
  t.ok('non-GET/HEAD methods return 405 with Allow', post.status === 405 && post.headers.allow === 'GET, HEAD' && post.headers['x-content-type-options'] === 'nosniff', `${post.status} ${post.headers.allow}`);
  const del = await rawRequest(port, '/dist/bundle.js', { method: 'DELETE' });
  t.ok('DELETE returns 405', del.status === 405);

  // ---------------- path allowlist / traversal / dotfiles ----------------
  const blocked = [
    '/package.json', '/package-lock.json', '/server.mjs', '/README.md',
    '/src/main.js', '/tests/run.mjs', '/docs/WAVE_11_BASELINE_AUDIT.md', '/scripts/package.mjs',
    '/node_modules/three/package.json', '/.DS_Store', '/.git/config', '/deploy-config.json.bak',
    '/dist/dev/bundle.js', '/dist/dev/bundle.js.map', '/assets/', '/assets/../index.html',
    '/assets/.hidden.png',
    '/assets/nope.png', '/assets/app.js', '/index.html/', '/dist/', '/dist', '/nope',
  ];
  let leaked = [];
  for (const p of blocked) {
    const r = await rawRequest(port, p);
    if (r.status !== 404 || /import |createServer|"dependencies"|SUBLEVEL B/.test(r.body) && p !== '/index.html/') leaked.push(`${p}:${r.status}`);
  }
  t.ok('allowlist blocks source, tests, docs, dotfiles, directories and missing assets with clean 404', leaked.length === 0, leaked.join(', '));
  const trav = ['/../package.json', '/..%2fpackage.json', '/%2e%2e/package.json', '/%2e%2e%2fserver.mjs', '/dist/../server.mjs', '/dist/%2e%2e/package.json', '/assets/%2e%2e/index.html', '/assets/%2e%2e%2fserver.mjs', '/index.html%00.js', '/dist/bundle.js%00'];
  let travBad = [];
  for (const p of trav) {
    const r = await rawRequest(port, p);
    if (![400, 403, 404].includes(r.status)) travBad.push(`${p}:${r.status}`);
    if (/createServer|"dependencies"|"scripts"/.test(r.body)) travBad.push(`${p}:leak`);
  }
  t.ok('encoded/raw path traversal and null-byte probes never succeed', travBad.length === 0, travBad.join(', '));
  const badPct = await rawRequest(port, '/%E0%A4%A');
  t.ok('malformed percent-encoding returns 400', badPct.status === 400, String(badPct.status));
  const backslash = await rawRequest(port, '/assets/..\\index.html');
  t.ok('backslash paths are rejected', [400, 404].includes(backslash.status), String(backslash.status));
  const nf = await rawRequest(port, '/definitely-not-here');
  t.ok('404 response carries security headers and plain text', nf.status === 404 && nf.headers['x-content-type-options'] === 'nosniff' && /^text\/plain/.test(nf.headers['content-type'] || '') && !/<html/i.test(nf.body));

  // ---------------- production page: no hooks, real gameplay, CSP-clean ----------------
  const { context, page, errors } = await openApp(browser, url, { w: 1280, h: 720, dev: false, waitForGame: false });
  const hooks = await page.evaluate(() => ({
    game: typeof window.__game, renderer: typeof window.renderer, scene: typeof window.scene, camera: typeof window.camera,
    benchEmit: typeof window.__benchEmit,
    hasOwnGame: Object.prototype.hasOwnProperty.call(window, '__game'),
    loadingHidden: document.getElementById('loading').classList.contains('hidden'),
    titleVisible: !document.getElementById('screen-title').classList.contains('hidden'),
    canvasW: document.getElementById('c').width, canvasH: document.getElementById('c').height,
    resources: performance.getEntriesByType('resource').filter((e) => e.name.includes('/dist/')).map((e) => ({ name: e.name, size: e.decodedBodySize, transfer: e.transferSize })),
    scripts: [...document.scripts].map((s) => s.src),
  }));
  t.ok('production page exposes no __game/renderer/scene/camera hooks', hooks.game === 'undefined' && hooks.renderer === 'undefined' && hooks.scene === 'undefined' && hooks.camera === 'undefined' && hooks.benchEmit === 'undefined' && !hooks.hasOwnGame, JSON.stringify(hooks));
  t.ok('production page boots to a rendered title screen', hooks.loadingHidden && hooks.titleVisible && hooks.canvasW > 0 && hooks.canvasH > 0, JSON.stringify({ title: hooks.titleVisible, w: hooks.canvasW, h: hooks.canvasH }));
  t.ok('production page loaded only the production bundle', hooks.scripts.length === 1 && hooks.scripts[0].endsWith('/dist/bundle.js') && hooks.resources.some((r) => r.name.endsWith('/dist/bundle.js') && r.size === prodSize), JSON.stringify(hooks.resources));
  t.eq('production title load produces no console/page errors (CSP clean)', errors.length, 0);
  if (errors.length) t.note(errors.slice(0, 4).join(' | '));

  // start the game with real UI clicks (no hooks)
  await page.click('#btn-start');
  await page.waitForFunction(() => {
    const hud = document.getElementById('hud'), title = document.getElementById('screen-title');
    return hud && !hud.classList.contains('hidden') && title && title.classList.contains('hidden');
  }, null, { timeout: 10000 });
  await page.waitForFunction(() => /^\d/.test(document.getElementById('batteryFill').style.width), null, { timeout: 30000 });
  await settle(page, 250);
  const play0 = await page.evaluate(() => ({
    fuseText: document.getElementById('fuseCount').textContent,
    batteryWidth: document.getElementById('batteryFill').style.width,
    objective: document.getElementById('objectiveText').textContent,
    game: typeof window.__game,
  }));
  await settle(page, 1300);
  const play1 = await page.evaluate(() => ({
    batteryWidth: document.getElementById('batteryFill').style.width,
    game: typeof window.__game, renderer: typeof window.renderer,
    deadHidden: document.getElementById('screen-dead').classList.contains('hidden'),
    pauseHidden: document.getElementById('screen-pause').classList.contains('hidden'),
  }));
  const parsePct = (v) => parseFloat(v) || 0;
  t.ok('production gameplay starts via real UI with HUD visible', play0.fuseText === 'FUSES 0 / 5' && /fuses/i.test(play0.objective), JSON.stringify(play0));
  t.ok('production simulation loop runs (battery drains, no debug hooks added at runtime)', parsePct(play1.batteryWidth) < parsePct(play0.batteryWidth) && play1.game === 'undefined' && play1.renderer === 'undefined', `${play0.batteryWidth} → ${play1.batteryWidth}`);
  t.ok('production gameplay stays alive without errors', play1.deadHidden && play1.pauseHidden && errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();

  // production challenge link works purely through the UI/DOM
  {
    const { context: c2, page: p2, errors: e2 } = await openApp(browser, url + '?challenge=1&seed=123456&difficulty=hardcore&nb=1&sr=1', { w: 960, h: 540, dev: false, waitForGame: false });
    const meta = await p2.evaluate(() => ({ opts: document.getElementById('titleRunOpts').textContent, game: typeof window.__game }));
    t.ok('production challenge link updates the title screen without hooks', meta.game === 'undefined' && ['DAILY #123456', 'HARDCORE', 'NO BATTERIES', 'SPEEDRUN', 'CHALLENGE LINK'].every((x) => meta.opts.includes(x)), meta.opts);
    await startPlaying(p2, { useHooks: false });
    await p2.waitForFunction(() => /^\d/.test(document.getElementById('batteryFill').style.width), null, { timeout: 30000 });
    const fill = await p2.evaluate(() => document.getElementById('batteryFill').style.width);
    t.ok('production hardcore challenge link starts with reduced battery (62%)', parseFloat(fill) > 55 && parseFloat(fill) <= 63, fill);
    t.eq('no errors in production challenge context', e2.length, 0);
    await c2.close();
  }
}
