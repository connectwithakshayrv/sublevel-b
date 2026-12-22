// Wave 11.7 browser compatibility probe. Drives the REAL app in an installed
// GPU browser (headed) and records observable UI/behaviour facts as JSON.
// Not part of `npm test` (it needs an installed Chrome/Brave); run manually:
//   node tests/compat_check.mjs --browser=chrome --mode=prod --out=/tmp/compat.json
// Evidence JSONs from the release-candidate run are quoted in
// docs/WAVE_11_RELEASE_READINESS.md section 3.
// Drives the real app in an installed GPU browser and records observable UI/behaviour facts.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer, routeDevBundle } from './harness.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), 'true'];
}));
const BROWSER = args.browser || 'chrome';
const MODE = args.mode || 'prod';
const PORT = Number(args.port || 5241);
const os = await import('node:os');
const OUT_DIR = args['out-dir'] || path.join(os.tmpdir(), 'sublevel-b-compat');
await fs.promises.mkdir(OUT_DIR, { recursive: true });
const EXES = {
  chrome: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', process.env.CHROME_PATH].filter(Boolean),
  brave: ['/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', process.env.BRAVE_PATH].filter(Boolean),
};
const EXE = EXES[BROWSER].find((p) => fs.existsSync(p));
if (!EXE) { console.error('No installed ' + BROWSER + ' found; set CHROME_PATH/BRAVE_PATH or run on a machine with it installed.'); process.exit(2); }
const ARGS = [
  '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--hide-scrollbars',
  '--no-first-run', '--no-default-browser-check',
];

const out = { browser: BROWSER, mode: MODE, startedAt: new Date().toISOString(), checks: {} };
const { srv, url } = await startServer(PORT);
const browser = await chromium.launch({ executablePath: EXE, headless: false, args: ARGS });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, acceptDownloads: true });
const page = await context.newPage();
if (MODE === 'dev') await routeDevBundle(page);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const ok = (name, cond, detail = '') => { out.checks[name] = { ok: !!cond, detail: String(detail) }; };

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const t = document.getElementById('screen-title');
    return t && !t.classList.contains('hidden');
  }, null, { timeout: 20000 });
  out.browserVersion = await browser.version();
  out.userAgent = await page.evaluate(() => navigator.userAgent);

  // WebGL renderer + WebGL2 + pointer-lock / share / clipboard API availability
  out.env = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return {
      webgl2: !!gl,
      glVendor: gl ? gl.getParameter(dbg ? dbg.UNMASKED_VENDOR_WEBGL : gl.VENDOR) : null,
      glRenderer: gl ? gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null,
      hasRequestPointerLock: typeof document.body.requestPointerLock === 'function',
      hasShare: typeof navigator.share === 'function',
      hasClipboard: !!(navigator.clipboard && typeof navigator.clipboard.writeText === 'function'),
      hasLocalStorage: (() => { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch { return false; } })(),
      inner: [window.innerWidth, window.innerHeight],
      dpr: window.devicePixelRatio,
    };
  });
  ok('WebGL2 context created', out.env.webgl2 === true);
  ok('renderer is hardware (ANGLE Metal)', /ANGLE Metal Renderer/.test(out.env.glRenderer || ''), out.env.glRenderer);

  // Canvas rendering: non-blank title frame
  const titleCanvas = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    return { w: c.width, h: c.height, titleHidden: document.getElementById('screen-title').classList.contains('hidden') };
  });
  ok('title screen visible with sized canvas', titleCanvas.titleHidden === false && titleCanvas.w > 0 && titleCanvas.h > 0, JSON.stringify(titleCanvas));
  await page.screenshot({ path: path.join(OUT_DIR, `compat-${BROWSER}-${MODE}-title.png`) });

  // Start through the real button
  await page.click('#btn-start');
  await page.waitForFunction(() => !document.getElementById('hud').classList.contains('hidden'), null, { timeout: 10000 });
  await page.waitForTimeout(1200);
  const hud = await page.evaluate(() => ({
    fuse: document.getElementById('fuseCount').textContent.trim(),
    room: document.getElementById('roomLabel').textContent.trim(),
    battery: document.getElementById('batteryFill').style.width,
    stamina: document.getElementById('staminaFill').style.width,
    titleHidden: document.getElementById('screen-title').classList.contains('hidden'),
    pointerLocked: document.pointerLockElement === document.querySelector('canvas'),
  }));
  ok('start button enters the game and shows HUD', hud.titleHidden && /FUSES 0 \/ 5/.test(hud.fuse), JSON.stringify(hud));

  // Battery drains over 2.5 s
  await page.waitForTimeout(2500);
  const battery2 = await page.evaluate(() => document.getElementById('batteryFill').style.width);
  out.checks['battery drains while playing'] = { ok: parseFloat(battery2) < parseFloat(hud.battery), detail: `${hud.battery} -> ${battery2}` };

  // Flashlight toggle via F (no crash, battery continues)
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(250);
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(250);
  ok('flashlight toggle key handled without errors', errors.length === 0, errors.join(' | '));

  // Pause via P, open settings from pause, toggle reduced flashing, close, verify storage + reload persistence
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => !document.getElementById('screen-pause').classList.contains('hidden'), null, { timeout: 6000 }).catch(() => {});
  const paused = await page.evaluate(() => ({
    pauseVisible: !document.getElementById('screen-pause').classList.contains('hidden'),
    pointerLocked: !!document.pointerLockElement,
  }));
  ok('pause opens the pause screen', paused.pauseVisible, JSON.stringify(paused));
  if (!paused.pauseVisible) {
    // pointer lock loss may have paused already or not; try clicking canvas then Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
  const pauseVisible2 = await page.evaluate(() => !document.getElementById('screen-pause').classList.contains('hidden'));
  ok('pause screen reachable (P or Esc)', pauseVisible2);

  if (pauseVisible2) {
    await page.click('#btn-settings-pause');
    await page.waitForFunction(() => !document.getElementById('screen-settings').classList.contains('hidden'), null, { timeout: 5000 });
    const before = await page.isChecked('#set-reduced');
    await page.click('#set-reduced');
    await page.selectOption('#set-quality', 'low');
    await page.click('#btn-settings-close');
    await page.waitForFunction(() => document.getElementById('screen-settings').classList.contains('hidden'), null, { timeout: 5000 });
    const stored = await page.evaluate(() => {
      const raw = localStorage.getItem('sublevelb.settings.v2');
      return raw ? JSON.parse(raw) : null;
    });
    ok('settings change (reduced flashing + quality low) persisted to localStorage', !!stored && !!stored.reducedFlashing === !before && stored.quality === 'low', JSON.stringify({ before, reducedFlashing: stored && stored.reducedFlashing, quality: stored && stored.quality }));
    // resume and reload
    await page.click('#btn-resume');
    await page.waitForFunction(() => document.getElementById('screen-pause').classList.contains('hidden'), null, { timeout: 5000 });
    await page.waitForTimeout(300);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => { const t = document.getElementById('screen-title'); return t && !t.classList.contains('hidden'); }, null, { timeout: 20000 });
    await page.click('#btn-settings-title');
    await page.waitForFunction(() => !document.getElementById('screen-settings').classList.contains('hidden'), null, { timeout: 5000 });
    const afterReload = await page.evaluate(() => ({ reduced: document.getElementById('set-reduced').checked, quality: document.getElementById('set-quality').value }));
    ok('settings survive page reload', afterReload.reduced === !before && afterReload.quality === 'low', JSON.stringify({ before, afterReload }));
    await page.click('#btn-settings-close');
    await page.waitForFunction(() => document.getElementById('screen-settings').classList.contains('hidden'), null, { timeout: 5000 });
  }

  // Challenge link: fresh navigation recreates seed/difficulty/modifiers; start applies reduced starting battery
  await page.goto(url + '?challenge=1&seed=424242&difficulty=nightmare&nb=1&sr=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const t = document.getElementById('screen-title'); return t && !t.classList.contains('hidden'); }, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const opts = await page.locator('#titleRunOpts').innerText();
  ok('challenge link reflected in title run options', /424242/.test(opts) && /NIGHTMARE/i.test(opts) && /(NO BATTERIES|No batteries)/i.test(opts) && /(SPEEDRUN|Speedrun)/i.test(opts), opts.replace(/\s+/g, ' '));
  await page.click('#btn-start');
  await page.waitForFunction(() => !document.getElementById('hud').classList.contains('hidden'), null, { timeout: 10000 });
  await page.waitForTimeout(500);
  const challengeBattery = await page.evaluate(() => document.getElementById('batteryFill').style.width);
  // nightmare + no batteries: starting battery is lower (62% per production suite at full charge); just assert it started and is < normal start
  ok('challenge run starts with modified battery level', parseFloat(challengeBattery) > 0 && parseFloat(challengeBattery) < 82, challengeBattery);

  // Quit to title via pause -> title, confirms clean transition in this browser
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => !document.getElementById('screen-pause').classList.contains('hidden'), null, { timeout: 5000 }).catch(() => {});
  const p2 = await page.evaluate(() => !document.getElementById('screen-pause').classList.contains('hidden'));
  if (p2) {
    await page.click('#btn-title-pause');
    await page.waitForFunction(() => { const t = document.getElementById('screen-title'); return t && !t.classList.contains('hidden'); }, null, { timeout: 8000 });
    ok('quit to title from pause returns to title', true);
  } else ok('quit to title from pause returns to title', false, 'pause screen did not open');

  // Dev-mode only: shortcut checks for result screens, share/clipboard fallback, reduced-flash flag
  if (MODE === 'dev') {
    const dev0 = await page.evaluate(() => {
      const g = window.__game;
      if (!g) return null;
      g.start();
      return true;
    });
    let dev = { hooks: false };
    if (dev0) {
      await page.waitForFunction(() => window.__game.snap().state === 'playing', null, { timeout: 8000 });
      await page.waitForTimeout(350);
      await page.evaluate(() => { window.__game.die(); });
      await page.waitForFunction(() => !document.getElementById('screen-dead').classList.contains('hidden'), null, { timeout: 15000, polling: 60 });
      await page.waitForTimeout(350);
      dev = await page.evaluate(async () => {
        const g = window.__game;
        const r = { hooks: !!g };
        const snap = g.snap();
        r.state = snap.state; r.challenge = snap.challenge; r.difficulty = snap.difficulty; r.seed = snap.seed; r.mode = snap.mode; r.reducedFlash = snap.reducedFlash;
        r.deadVisible = !document.getElementById('screen-dead').classList.contains('hidden');
        r.deadStats = [...document.querySelectorAll('#deadStats .stat')].length;
        r.deadStatText = [...document.querySelectorAll('#deadStats .stat')].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
        r.shareBtn = !!document.getElementById('btn-share-dead');
        r.statusBefore = document.getElementById('shareStatus-dead').textContent;
        document.getElementById('btn-copy-dead').click();
        await new Promise((res) => setTimeout(res, 700));
        r.statusAfterCopy = document.getElementById('shareStatus-dead').textContent;
        r.fallbackVisible = !document.getElementById('shareFallback-dead').classList.contains('hidden');
        r.fallbackText = document.getElementById('shareFallback-dead').value.slice(0, 120);
        r.hasShare = typeof navigator.share === 'function';
        r.hasClipboard = !!(navigator.clipboard && navigator.clipboard.writeText);
        // native share path: calling the share button with navigator.share stubbed to resolve
        let sharePayload = null;
        const origShare = navigator.share;
        try {
          Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { sharePayload = data; } });
          document.getElementById('btn-share-dead').click();
          await new Promise((res) => setTimeout(res, 500));
        } catch (e) { r.shareStubError = String(e); }
        r.shareStatusAfterNative = document.getElementById('shareStatus-dead').textContent;
        r.sharePayload = sharePayload ? { title: sharePayload.title, hasText: typeof sharePayload.text === 'string' && sharePayload.text.length > 20, url: sharePayload.url || null } : null;
        try { Object.defineProperty(navigator, 'share', { configurable: true, value: origShare }); } catch { /* ignore */ }
        return r;
      });
    }
    out.dev = dev;
    ok('dev hooks exposed in dev bundle', dev.hooks === true);
    ok('challenge link recreates run config in dev bundle', dev.challenge === true && dev.difficulty === 'nightmare' && dev.seed === 424242 && dev.mode && dev.mode.noBatteries === true && dev.mode.speedrun === true, JSON.stringify({ d: dev.difficulty, s: dev.seed, m: dev.mode }));
    ok('death card renders 9 stats and copy report gives feedback or manual fallback', dev.deadVisible && dev.deadStats === 9 && ((dev.statusAfterCopy && dev.statusAfterCopy.length > 0) || dev.fallbackVisible), JSON.stringify({ st: dev.statusAfterCopy, fb: dev.fallbackVisible, txt: dev.fallbackText, stats: dev.deadStatText }));
    ok('native share path sends title + report text (stubbed navigator.share) and reports shared', dev.sharePayload && dev.sharePayload.hasText && /shared/i.test(dev.shareStatusAfterNative || '') && dev.sharePayload.url === null, JSON.stringify({ status: dev.shareStatusAfterNative, payload: dev.sharePayload }));
  } else {
    const noHooks = await page.evaluate(() => ({
      game: typeof window.__game, bench: typeof window.__benchEmit, dev: typeof window.__DEV_HOOKS__,
      renderer: typeof window.renderer, scene: typeof window.scene, camera: typeof window.camera,
      scripts: [...document.scripts].map((s) => s.getAttribute('src')),
    }));
    out.noHooks = noHooks;
    ok('production bundle exposes no debug hooks', noHooks.game === 'undefined' && noHooks.bench === 'undefined' && noHooks.dev === 'undefined' && noHooks.renderer === 'undefined' && noHooks.scene === 'undefined' && noHooks.camera === 'undefined' && noHooks.scripts.length === 1 && /dist\/bundle\.js$/.test(noHooks.scripts[0]), JSON.stringify(noHooks));
  }

  out.errors = errors;
  ok('zero console/page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  out.fatal = String(e && e.stack || e);
  console.error('FATAL', out.fatal);
} finally {
  out.finishedAt = new Date().toISOString();
  out.pass = Object.values(out.checks).filter((c) => c.ok).length;
  out.total = Object.keys(out.checks).length;
  if (args.out) fs.writeFileSync(args.out, JSON.stringify(out, null, 2));
  console.log(`${BROWSER}/${MODE}: ${out.pass}/${out.total} checks passed` + (out.fatal ? ' (FATAL)' : ''));
  for (const [k, v] of Object.entries(out.checks)) console.log(`  ${v.ok ? 'ok  ' : 'FAIL'} ${k}${v.ok ? '' : ' — ' + v.detail}`);
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
  srv.kill();
}
