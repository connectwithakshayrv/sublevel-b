// Shared test harness: local server, Chromium launch, assertion collector and
// simulation-time waits. Every suite reports into one Checker so the runner can
// print exact executed pass/fail counts.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROMIUM_PATH || '';

// Track browser contexts opened by suites so the runner can close stragglers
// after a suite fails; an orphaned WebGL page on a software-rendered runner
// otherwise starves every following suite.
const openContexts = new Set();
export async function closeOpenContexts() {
  const ctxs = [...openContexts];
  openContexts.clear();
  for (const c of ctxs) { try { await c.close(); } catch { /* already closed */ } }
}

export async function startServer(port) {
  const srv = spawn('node', ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  // server.mjs binds 127.0.0.1; use the same literal address so the harness is
  // not sensitive to localhost -> ::1 resolution order on Linux CI runners.
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(url); if (r.ok) return { srv, url }; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 150));
  }
  srv.kill();
  throw new Error('server did not start on ' + url);
}

export async function launchBrowser() {
  return chromium.launch({
    // Use CHROMIUM_PATH when provided; otherwise Playwright's installed browser.
    executablePath: CHROME && fs.existsSync(CHROME) ? CHROME : undefined,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
}

export class Checker {
  constructor() { this.passed = 0; this.failed = 0; this.failures = []; this.bySuite = {}; this.suite = '?'; }
  begin(name) { this.suite = name; this.bySuite[name] = { passed: 0, failed: 0 }; }
  ok(name, cond, detail = '') {
    const full = `[${this.suite}] ${name}`;
    if (cond) { this.passed++; this.bySuite[this.suite].passed++; return true; }
    this.failed++; this.bySuite[this.suite].failed++;
    this.failures.push(`${full}${detail ? ' — ' + detail : ''}`);
    console.log(`  ✗ ${full}${detail ? ' — ' + detail : ''}`);
    return false;
  }
  eq(name, actual, expected) { return this.ok(name, Object.is(actual, expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); }
  approx(name, actual, expected, tol) { return this.ok(name, typeof actual === 'number' && isFinite(actual) && Math.abs(actual - expected) <= tol, `expected ${expected} ± ${tol}, got ${actual}`); }
  note(msg) { console.log(`  · ${msg}`); }
}

// Dev/test builds live in dist/dev/bundle.js and contain the window.__game
// hooks; the production bundle (dist/bundle.js) has them compiled out. Tests
// that need hooks route /dist/bundle.js to the dev bundle without touching the
// production server or production bundle.
export const DEV_BUNDLE = path.join(ROOT, 'dist', 'dev', 'bundle.js');

export async function routeDevBundle(page) {
  if (!fs.existsSync(DEV_BUNDLE)) throw new Error('missing dist/dev/bundle.js — run `npm run build:dev` first');
  await page.route('**/dist/bundle.js', (route) => route.fulfill({
    path: DEV_BUNDLE, contentType: 'text/javascript; charset=utf-8',
  }));
}

export async function openApp(browser, url, { w = 960, h = 540, storage = null, trackTimers = false, dev = true, waitForGame = dev } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h } });
  openContexts.add(context);
  context.on('close', () => openContexts.delete(context));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  if (storage) {
    await page.addInitScript((kv) => { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v); }, storage);
  }
  if (trackTimers) {
    await page.addInitScript(() => {
      window.__timers = new Set();
      const st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window);
      window.setTimeout = (fn, ms, ...a) => {
        let id;
        id = st(() => { window.__timers.delete(id); if (typeof fn === 'function') fn(...a); }, ms);
        window.__timers.add(id); return id;
      };
      window.clearTimeout = (id) => { window.__timers.delete(id); ct(id); };
    });
  }
  if (dev) await routeDevBundle(page);
  await page.goto(url, { waitUntil: 'load' });
  if (waitForGame) {
    await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 25000 });
  } else {
    await page.waitForFunction(() => {
      const loading = document.getElementById('loading');
      const title = document.getElementById('screen-title');
      return loading && loading.classList.contains('hidden') && title && !title.classList.contains('hidden');
    }, null, { timeout: 25000 });
  }
  return { context, page, errors };
}

export async function startPlaying(page, { useHooks = true } = {}) {
  await page.click('#btn-start');
  if (useHooks) {
    await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 10000 });
    return page.evaluate(() => window.__game.snap());
  }
  await page.waitForFunction(() => {
    const hud = document.getElementById('hud'), title = document.getElementById('screen-title');
    return hud && !hud.classList.contains('hidden') && title && title.classList.contains('hidden');
  }, null, { timeout: 10000 });
  return null;
}

export const snap = (page) => page.evaluate(() => window.__game.snap());

// Wait until the simulation clock (runT) advances by `seconds`.
export async function simWait(page, seconds, timeout = 45000) {
  const t0 = await page.evaluate(() => window.__game.snap().t);
  await page.waitForFunction(({ t0, seconds }) => {
    const g = window.__game; return g && g.state !== 'playing' ? true : g.snap().t - t0 >= seconds;
  }, { t0, seconds }, { timeout, polling: 60 });
  return snap(page);
}

export async function settle(page, ms = 250) { await page.waitForTimeout(ms); }

// Wait for N rendered animation frames so simulation updates that run once per
// frame are guaranteed to have observed the staged state on slow CI renderers.
export async function waitFrames(page, n = 2) {
  await page.evaluate((count) => new Promise((resolve) => {
    let seen = 0;
    const tick = () => (++seen >= count ? resolve() : requestAnimationFrame(tick));
    requestAnimationFrame(tick);
  }), n);
}

// Wait until the HUD interaction prompt matches a string or RegExp. The prompt
// is written by the simulation loop, so a fixed wall-clock delay is unreliable
// on slow software-rendered CI runners where a single frame can take >300 ms.
export async function waitPrompt(page, pattern, timeout = 15000) {
  const src = pattern instanceof RegExp ? pattern.source : String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flags = pattern instanceof RegExp ? pattern.flags : '';
  return page.waitForFunction(({ src, flags }) => {
    const el = document.getElementById('prompt');
    return !!el && new RegExp(src, flags).test(el.textContent || '');
  }, { src, flags }, { timeout, polling: 60 }).then(() => true).catch(() => false);
}

// Trigger a fresh run through the debug hook and wait until the reset has landed.
export async function restartRun(page) {
  await page.evaluate(() => window.__game.restart());
  await page.waitForFunction(() => {
    const g = window.__game; return g.state === 'playing' && g.snap().t < 0.6;
  }, null, { timeout: 10000, polling: 40 });
  await settle(page, 120);
  return snap(page);
}

export function finiteSnapshot(s) {
  const keys = ['fear', 't', 'battery', 'stamina', 'px', 'pz', 'yaw', 'breath'];
  const bad = keys.filter(k => typeof s[k] !== 'number' || !isFinite(s[k]));
  const e = s.entity || {};
  for (const k of ['x', 'z', 'dist', 'strain']) if (typeof e[k] !== 'number' || !isFinite(e[k])) bad.push('entity.' + k);
  return bad;
}
