// Wave 11.2: real-GPU performance benchmark (not part of `npm test`).
//
// Drives the built bundle with an installed, GPU-accelerated browser (Chrome /
// Brave on macOS via ANGLE Metal) or, for comparison, the bundled headless
// Chromium software rasteriser (SwiftShader). Hardware runs and SwiftShader
// runs are recorded separately and clearly labelled; a hardware run aborts if
// the WebGL renderer string turns out to be SwiftShader.
//
// Usage:
//   node tests/perf_real_gpu.mjs --browser=chrome --presets=high,medium,low
//   node tests/perf_real_gpu.mjs --browser=brave --presets=high
//   node tests/perf_real_gpu.mjs --browser=swiftshader --presets=high --width=960 --height=540 --dsf=1
//   node tests/perf_real_gpu.mjs --browser=chrome --presets=high,medium,low --uncapped --out=tests/perf-gpu-chrome-uncapped.json
//
// Options: --browser=chrome|brave|swiftshader (repeatable via commas)
//          --presets=low,medium,high
//          --scenarios=all or comma list
//          --windows=3 --window-ms=2000 --warmup-ms=900
//          --width=1440 --height=900 --dsf=2 (hardware) / 960x540 dsf 1 (swiftshader)
//          --uncapped   add --disable-gpu-vsync --disable-frame-rate-limit to the hardware
//                       browser so requestAnimationFrame is not limited by the host display
//                       cadence (measures GPU/CPU headroom instead of vsync-locked fps).
//          --out=tests/perf-gpu-<browser>.json
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ROOT, startServer, launchBrowser, routeDevBundle } from './harness.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)=(.*)$/);
  return m ? [m[1], m[2]] : [a.replace(/^--/, ''), 'true'];
}));

const BROWSERS = (args.browser || 'chrome').split(',').map((s) => s.trim()).filter(Boolean);
const PRESETS = (args.presets || 'high,medium,low').split(',').map((s) => s.trim()).filter(Boolean);
const WINDOWS = Number(args.windows || 3);
const UNCAPPED = args.uncapped === 'true' || args.uncapped === true;
const WINDOW_MS = Number(args['window-ms'] || 2000);
const WARMUP_MS = Number(args['warmup-ms'] || 900);
const PORT = Number(args.port || 5240);

const PROFILE_DEFS = {
  chrome: {
    kind: 'hardware', label: 'Google Chrome (installed, hardware)',
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false, width: 1440, height: 900, dsf: 2,
  },
  brave: {
    kind: 'hardware', label: 'Brave (installed, hardware)',
    executablePath: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    headless: false, width: 1440, height: 900, dsf: 2,
  },
  swiftshader: {
    kind: 'swiftshader', label: 'Bundled Chromium headless (SwiftShader, software)',
    bundled: true, headless: true, width: 960, height: 540, dsf: 1,
  },
};

const PRESET_MAP = {
  low: { quality: 'low', shadows: 'off', postfx: false },
  medium: { quality: 'medium', shadows: 'low', postfx: true },
  high: { quality: 'high', shadows: 'high', postfx: true },
};

const HW_ARGS = [
  '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required',
  '--mute-audio', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
];

const SCENARIOS = [
  { name: 'title', label: 'Title screen (idle camera)' },
  { name: 'reception', label: 'Reception (idle, flashlight on)' },
  { name: 'observing', label: 'Creature observing (unlit, 4.3 m)' },
  { name: 'hunting', label: 'Creature hunting (running down corridor, light off)' },
  { name: 'lit', label: 'Creature lit & frozen in flashlight beam (6.5 m)' },
  { name: 'highfear', label: 'High fear (close beam stare, fear → 1)' },
  { name: 'generator', label: 'Generator Room with steam + spark bursts' },
  { name: 'enraged', label: 'Creature enraged (red charge toward the player)' },
  { name: 'death', label: 'Death screen (result card)' },
  { name: 'win', label: 'Win screen (post-twist, result card)' },
];

// ---------- in-page measurement helpers ----------
const measureWindow = (page, ms) => page.evaluate((ms) => new Promise((resolve) => {
  const deltas = [];
  let last = performance.now();
  const start = last;
  const tick = (now) => {
    deltas.push(now - last); last = now;
    if (now - start < ms) { requestAnimationFrame(tick); return; }
    deltas.shift();
    const sorted = [...deltas].sort((a, b) => a - b);
    const sum = deltas.reduce((a, b) => a + b, 0);
    const mean = sum / deltas.length;
    const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
    resolve({
      frames: deltas.length,
      meanMs: +mean.toFixed(2),
      medianMs: +pick(0.5).toFixed(2),
      p95Ms: +pick(0.95).toFixed(2),
      p99Ms: +pick(0.99).toFixed(2),
      maxMs: +sorted[sorted.length - 1].toFixed(2),
      minMs: +sorted[0].toFixed(2),
      fps: +(1000 / mean).toFixed(1),
      over33ms: deltas.filter((d) => d > 33.4).length,
    });
  };
  requestAnimationFrame(tick);
}), ms);

// renderer.info.autoReset defaults to true and resets on every render() call,
// so accumulate two whole frames with autoReset disabled to get per-frame
// totals across the scene, shadow pass and every post-processing pass.
const readInfo = (page) => page.evaluate(async () => {
  const r = window.renderer, g = window.__game;
  const prevAuto = r.info.autoReset;
  r.info.autoReset = false;
  r.info.reset();
  await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  const acc = {
    calls: Math.round(r.info.render.calls / 2),
    triangles: Math.round(r.info.render.triangles / 2),
  };
  r.info.autoReset = prevAuto;
  r.info.reset();
  const gl = r.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const snap = g.snap();
  const e = g.entity.info;
  return {
    calls: acc.calls, triangles: acc.triangles,
    lines: Math.round(r.info.render.lines / 2), points: Math.round(r.info.render.points / 2),
    geometries: r.info.memory.geometries, textures: r.info.memory.textures,
    programs: r.info.programs ? r.info.programs.length : null,
    pixelRatio: r.getPixelRatio(),
    canvas: { w: r.domElement.width, h: r.domElement.height },
    shadowMap: r.shadowMap.enabled,
    postfx: { enabled: g.postfx.enabled, passes: g.postfx.passOrder().length },
    heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    audioVoices: g.audio.debug().voices,
    state: snap.state, room: snap.room, fear: +snap.fear.toFixed(3),
    entity: { state: snap.entity.state, frozen: snap.entity.frozen, enraged: snap.entity.enraged, dist: +snap.entity.dist.toFixed(2), active: snap.entity.active, lit: !!e.lit, visible: !!e.visible },
    particles: g.world.fxParts.filter((p) => p.life > 0 && p.mesh.visible).length,
    winTimer: snap.winTimer != null ? +snap.winTimer.toFixed(2) : null,
    winTwisted: !!snap.winTwisted,
    gl: {
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      version: gl.getParameter(gl.VERSION),
      shading: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
    },
  };
});

async function applyPreset(page, presetName) {
  const p = PRESET_MAP[presetName];
  await page.evaluate((p) => {
    const g = window.__game;
    g.setSetting('shadows', p.shadows);
    g.setSetting('postfx', p.postfx);
    g.setSetting('quality', p.quality);
  }, p);
  await page.waitForTimeout(350);
}

// ---------- scenario setup ----------
const restart = async (page) => {
  await page.evaluate(() => window.__game.restart());
  await page.waitForFunction(() => {
    const g = window.__game; return g.state === 'playing' && g.snap().t < 0.6;
  }, null, { timeout: 15000, polling: 40 });
};

const SCENARIO_SETUP = {
  async title(page) {
    await page.evaluate(() => { const g = window.__game; if (g.state !== 'title') g.quitToTitle(); });
    await page.waitForFunction(() => window.__game.state === 'title');
    await page.waitForTimeout(400);
  },

  async reception(page) {
    await restart(page);
    await page.evaluate(() => {
      const g = window.__game; g.director.enabled = false;
      g.setPos(11.2, 14.2); g.look(Math.atan2(-(4.6 - 11.2), -(11.2 - 14.2)), -0.06);
      g.player.lightOn = true; g.player.battery = 82;
    });
  },

  async observing(page) {
    await restart(page);
    await page.evaluate(() => {
      const g = window.__game; g.director.enabled = false;
      g.collectFuse(1);
      g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.03); g.player.lightOn = false; g.player.battery = 82;
      const e = g.entity;
      e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.active = true;
      e.x = 17.8; e.z = 22.3; e.yaw = Math.PI / 2; e.path = []; e.pathT = 0; e.seenPlayer = false;
      e.setState('observing', true); e.stateTime = 0; e.stunT = 0;
    });
  },
  async observingBeforeWindow(page) {
    await page.evaluate(() => {
      const g = window.__game, e = g.entity;
      e.teleCooldown = 999; e.enraged = false; e.x = 17.8; e.z = 22.3; e.yaw = Math.PI / 2;
      e.path = []; e.pathT = 0; e.seenPlayer = false;
      e.setState('observing', true); e.stateTime = 0;
      g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.03); g.player.lightOn = false; g.player.battery = 82;
    });
  },

  async hunting(page) {
    await restart(page);
    await page.evaluate(() => { const g = window.__game; g.director.enabled = false; g.collectFuse(1); });
    await huntingBeforeWindow(page);
  },

  async lit(page) {
    await restart(page);
    await page.evaluate(() => {
      const g = window.__game; g.director.enabled = false;
      g.collectFuse(1);
      g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.02); g.player.lightOn = true; g.player.battery = 90;
      const e = g.entity;
      e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.active = true;
      // 6.5 m away: inside the beam cone but past the 6 m close-proximity
      // flashlight flicker radius, so the frozen beam stare is deterministic.
      e.x = 20.0; e.z = 22.3; e.yaw = Math.PI / 2; e.path = []; e.pathT = 0; e.seenPlayer = false; e.stunT = 0;
      e.setState('stalking', true); e.stateTime = 0;
    });
  },

  async highfear(page) {
    await restart(page);
    await page.evaluate(() => {
      const g = window.__game; g.director.enabled = false;
      g.collectFuse(1);
      g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.03); g.player.lightOn = true; g.player.battery = 92;
      const e = g.entity;
      e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.active = true;
      e.x = 16.7; e.z = 22.3; e.yaw = Math.PI / 2; e.path = []; e.pathT = 0; e.seenPlayer = false; e.stunT = 0;
      e.setState('stalking', true); e.stateTime = 0;
    });
    // let fear climb to its ceiling before measuring
    await page.waitForFunction(() => window.__game.snap().fear > 0.93, null, { timeout: 12000, polling: 60 });
  },

  async generator(page) {
    await restart(page);
    await page.evaluate(() => {
      const g = window.__game; g.director.enabled = false;
      g.collectFuse(1);
      g.setPos(40.5, 34.5); g.look(Math.atan2(-(34.0 - 40.5), -(33.5 - 34.5)), -0.04); g.player.lightOn = true; g.player.battery = 95;
      // keep the creature far and dormant so the scenario isolates the particle load
      g.entity.active = false; g.entity.teleCooldown = 999;
      let tick = 0;
      window.__benchEmit = setInterval(() => {
        try {
          g.world.steamBurst(35.1, 33.3);
          if (tick % 3 === 0) g.world.sparkBurst(35.6, 33.0);
          tick++;
        } catch { /* page closed */ }
      }, 300);
    });
  },
  async generatorTeardown(page) {
    await page.evaluate(() => { clearInterval(window.__benchEmit); window.__benchEmit = null; });
  },

  async enraged(page) {
    await restart(page);
    await page.evaluate(() => { const g = window.__game; g.director.enabled = false; g.collectFuse(2); });
    await enragedBeforeWindow(page);
  },

  async death(page) {
    await restart(page);
    await page.evaluate(() => {
      const g = window.__game; g.director.enabled = false;
      g.collectFuse(1); g.collectFuse(2); g.collectFuse(3);
      g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.02);
      g.die();
    });
    await page.waitForFunction(() => {
      const g = window.__game; const face = document.getElementById('face');
      return g.state === 'dead' && face && !face.classList.contains('active');
    }, null, { timeout: 12000, polling: 60 });
    await page.waitForTimeout(250);
  },

  async win(page) {
    await restart(page);
    await page.evaluate(() => {
      const g = window.__game; g.director.enabled = false;
      for (let i = 1; i <= 5; i++) g.collectFuse(i);
      g.setPos(11.2, 14.2); g.look(0, 0);
      g.win();
    });
    await page.waitForFunction(() => {
      const g = window.__game; const s = g.snap();
      return g.state === 'win' && s.winTimer > 6.3 && s.winTwisted;
    }, null, { timeout: 25000, polling: 80 });
    await page.waitForTimeout(250);
  },
};

// Re-seat helpers run inside the page. Re-applying a small setup before every
// window keeps transient states (observing, hunting, beam stares, enraged
// charge) in-state across all windows and prevents accumulated damage/death.
function observingBeforeWindow(page) {
  return page.evaluate(() => {
    const g = window.__game, e = g.entity;
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.active = true;
    e.x = 17.8; e.z = 22.3; e.yaw = Math.PI / 2; e.path = []; e.pathT = 0; e.seenPlayer = false; e.stunT = 0;
    e.setState('observing', true); e.stateTime = 0;
    g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.03); g.player.lightOn = false; g.player.battery = 82;
  });
}
function huntingBeforeWindow(page) {
  return page.evaluate(() => {
    const g = window.__game, e = g.entity;
    g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.03); g.player.lightOn = false; g.player.battery = 82;
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.active = true;
    e.x = 30.5; e.z = 22.3; e.yaw = -Math.PI / 2; e.lastKnown = { x: 13.5, z: 22.5 }; e.memoryT = 8;
    e.path = []; e.pathT = 0; e.seenPlayer = true; e.stunT = 0;
    e.setState('hunting', true); e.stateTime = 0;
  });
}
function beamStareBeforeWindow(page, ex) {
  return page.evaluate((ex) => {
    const g = window.__game, e = g.entity;
    g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.02); g.player.lightOn = true; g.player.battery = 92;
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.active = true;
    e.x = ex; e.z = 22.3; e.yaw = Math.PI / 2; e.path = []; e.pathT = 0; e.seenPlayer = false; e.stunT = 0;
    e.beamLockT = 0;
    e.setState('stalking', true); e.stateTime = 0;
  }, ex);
}
function enragedBeforeWindow(page) {
  return page.evaluate(() => {
    const g = window.__game, e = g.entity;
    g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.06); g.player.lightOn = true; g.player.battery = 95;
    e.teleCooldown = 999; e.lastTeleport = 9999; e.active = true;
    e.x = 22.0; e.z = 22.3; e.yaw = Math.PI / 2; e.path = []; e.pathT = 0; e.lastKnown = { x: 13.5, z: 22.5 }; e.seenPlayer = true;
    e.startEnraged(0.15);
  });
}

// Scenarios that re-apply a small setup before every measurement window so
// transient states stay in-state across windows.
const BEFORE_WINDOW = {
  observing: observingBeforeWindow,
  hunting: huntingBeforeWindow,
  lit: (page) => beamStareBeforeWindow(page, 20.0),
  highfear: (page) => beamStareBeforeWindow(page, 16.7),
  enraged: enragedBeforeWindow,
};

// Post-window state checks: settle on a frame where the intended state is
// verifiable before reading final counters, and fail loudly if a scenario
// ended in the wrong state (e.g. player died during a live-creature scenario).
const AFTER_WINDOWS = {
  lit: (page) => page.waitForFunction(() => {
    const g = window.__game, e = g.entity.info;
    return g.state === 'playing' && e.lit && e.frozen;
  }, null, { timeout: 4000, polling: 30 }),
  highfear: (page) => page.waitForFunction(() => {
    const g = window.__game, e = g.entity.info;
    return g.state === 'playing' && e.lit && e.frozen;
  }, null, { timeout: 4000, polling: 30 }),
  enraged: (page) => page.waitForFunction(() => {
    const g = window.__game, e = g.entity;
    return g.state === 'playing' && e.active && e.enraged && e.info.dist > 1.6;
  }, null, { timeout: 4000, polling: 30 }),
  observing: (page) => page.waitForFunction(() => {
    const g = window.__game, e = g.entity;
    return g.state === 'playing' && e.state === 'observing' && e.active;
  }, null, { timeout: 4000, polling: 30 }),
  hunting: (page) => page.waitForFunction(() => {
    const g = window.__game, e = g.entity;
    return g.state === 'playing' && e.state === 'hunting' && e.active;
  }, null, { timeout: 4000, polling: 30 }),
  generator: (page) => page.waitForFunction(() => {
    const g = window.__game;
    return g.state === 'playing' && g.world.fxParts.filter((p) => p.life > 0 && p.mesh.visible).length > 0;
  }, null, { timeout: 4000, polling: 30 }),
};

function assertScenarioState(name, info) {
  if (name === 'death' || name === 'win' || name === 'title' || name === 'reception') return;
  if (info.state !== 'playing') throw new Error(`[scenario ${name}] expected playing, got ${info.state}`);
  if (name === 'observing' && info.entity.state !== 'observing') throw new Error(`[scenario ${name}] entity state ${info.entity.state}`);
  if (name === 'hunting' && info.entity.state !== 'hunting') throw new Error(`[scenario ${name}] entity state ${info.entity.state}`);
  if ((name === 'lit' || name === 'highfear') && !(info.entity.lit && info.entity.frozen)) throw new Error(`[scenario ${name}] not lit+frozen: ${JSON.stringify(info.entity)}`);
  if (name === 'highfear' && !(info.fear >= 0.93)) throw new Error(`[scenario ${name}] fear ${info.fear}`);
  if (name === 'generator' && !(info.particles > 0)) throw new Error(`[scenario ${name}] no live particles`);
  if (name === 'enraged' && !(info.entity.enraged && (info.entity.state === 'enraged' || info.entity.state === 'attacking'))) throw new Error(`[scenario ${name}] not enraged: ${JSON.stringify(info.entity)}`);
}

const aggregate = (wins) => {
  const n = wins.length;
  const totFrames = wins.reduce((a, w) => a + w.frames, 0);
  const totMs = wins.reduce((a, w) => a + w.frames * w.meanMs, 0);
  const meanMs = +(totMs / totFrames).toFixed(2);
  return {
    windows: wins,
    frames: totFrames,
    meanMs,
    fps: +(1000 / meanMs).toFixed(1),
    minWindowFps: Math.min(...wins.map((w) => w.fps)),
    maxWindowFps: Math.max(...wins.map((w) => w.fps)),
    p95Ms: +(wins.reduce((a, w) => a + w.p95Ms, 0) / n).toFixed(2),
    worstMs: Math.max(...wins.map((w) => w.maxMs)),
    over33ms: wins.reduce((a, w) => a + w.over33ms, 0),
  };
};

async function runProfile(profileName) {
  const def = PROFILE_DEFS[profileName];
  if (!def) throw new Error('unknown browser profile: ' + profileName);
  let browser;
  if (def.bundled) {
    browser = await launchBrowser();
  } else {
    if (!fs.existsSync(def.executablePath)) throw new Error(`browser not installed: ${def.executablePath}`);
    const launchArgs = UNCAPPED ? [...HW_ARGS, '--disable-gpu-vsync', '--disable-frame-rate-limit'] : HW_ARGS;
    browser = await chromium.launch({ executablePath: def.executablePath, headless: def.headless, args: launchArgs });
  }
  const { srv, url } = await startServer(PORT);
  const startedAt = new Date().toISOString();
  const out = {
    profile: profileName, kind: def.kind, label: def.label,
    framePacing: (UNCAPPED && !def.bundled) ? 'uncapped (--disable-gpu-vsync --disable-frame-rate-limit)' : 'compositor / vsync cadence',
    uncapped: !!(UNCAPPED && !def.bundled),
    browserVersion: browser.version(), startedAt,
    host: { platform: process.platform, arch: process.arch, release: (await import('node:os')).release(), cpus: (await import('node:os')).cpus()[0]?.model, cores: (await import('node:os')).cpus().length, totalMemGB: Math.round((await import('node:os')).totalmem() / 1073741824) },
    presets: {},
  };
  console.log(`\n=== ${def.label} — ${out.browserVersion}${out.uncapped ? ' [uncapped]' : ''} ===`);
  try {
    for (const presetName of PRESETS) {
      if (!PRESET_MAP[presetName]) throw new Error('unknown preset ' + presetName);
      const context = await browser.newContext({
        viewport: { width: Number(args.width || def.width), height: Number(args.height || def.height) },
        deviceScaleFactor: Number(args.dsf || def.dsf),
      });
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + (e.message || String(e))));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
      await routeDevBundle(page);
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 30000 });

      const env = await page.evaluate(() => {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
        return {
          userAgent: navigator.userAgent, platform: navigator.platform,
          viewport: [window.innerWidth, window.innerHeight], screen: [screen.width, screen.height],
          dpr: window.devicePixelRatio, hardwareConcurrency: navigator.hardwareConcurrency,
          deviceMemoryGB: navigator.deviceMemory ?? null,
          glVendor: gl ? (dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)) : null,
          glRenderer: gl ? (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : null,
          glVersion: gl ? gl.getParameter(gl.VERSION) : null,
        };
      });
      const isSwift = /swiftshader|llvmpipe|software/i.test(env.glRenderer || '');
      if (def.kind === 'hardware' && isSwift) {
        throw new Error(`[${profileName}] expected hardware GPU but got software renderer: ${env.glRenderer}`);
      }
      if (def.kind === 'swiftshader' && !isSwift) {
        console.warn(`[${profileName}] expected SwiftShader but got: ${env.glRenderer}`);
      }
      const presetResult = { env, preset: PRESET_MAP[presetName], scenarios: {}, errors };
      out.presets[presetName] = presetResult;
      await applyPreset(page, presetName);
      // warm up the title camera + postfx chain
      await page.waitForTimeout(600);

      const wanted = args.scenarios && args.scenarios !== 'all' ? args.scenarios.split(',') : SCENARIOS.map((s) => s.name);
      let memStart = null, memEnd = null;
      for (const sc of SCENARIOS) {
        if (!wanted.includes(sc.name)) continue;
        const t0 = Date.now();
        await SCENARIO_SETUP[sc.name](page);
        if (sc.name === 'title') {
          // warmup before first title window
          await page.waitForTimeout(WARMUP_MS);
        } else {
          await page.waitForTimeout(Math.min(WARMUP_MS, 900));
        }
        const wins = [];
        for (let w = 0; w < WINDOWS; w++) {
          if (BEFORE_WINDOW[sc.name]) await BEFORE_WINDOW[sc.name](page);
          wins.push(await measureWindow(page, WINDOW_MS));
        }
        if (AFTER_WINDOWS[sc.name]) await AFTER_WINDOWS[sc.name](page);
        let info = await readInfo(page);
        // A close-range flashlight flicker can land inside the two readInfo
        // frames; retry briefly so the reported snapshot is a non-flicker frame.
        if ((sc.name === 'lit' || sc.name === 'highfear') && !(info.entity.lit && info.entity.frozen)) {
          for (let k = 0; k < 16 && !(info.entity.lit && info.entity.frozen); k++) {
            await page.waitForTimeout(50);
            info = await readInfo(page);
          }
        }
        assertScenarioState(sc.name, info);
        const agg = aggregate(wins);
        presetResult.scenarios[sc.name] = { label: sc.label, ...agg, info, durationMs: Date.now() - t0 };
        if (SCENARIO_SETUP[sc.name + 'Teardown']) await SCENARIO_SETUP[sc.name + 'Teardown'](page);
        if (!memStart && sc.name !== 'title') memStart = { geometries: info.geometries, textures: info.textures, heapMB: info.heapMB };
        memEnd = { geometries: info.geometries, textures: info.textures, heapMB: info.heapMB, programs: info.programs };
        console.log(`  [${presetName}] ${sc.name.padEnd(10)} ${String(agg.fps).padStart(5)} fps  mean ${String(agg.meanMs).padStart(5)} ms  p95 ${String(agg.p95Ms).padStart(5)} ms  max ${String(agg.worstMs).padStart(5)} ms  calls ${String(info.calls).padStart(3)}  tris ${String(info.triangles).padStart(6)}  canvas ${info.canvas.w}x${info.canvas.h}  heap ${info.heapMB} MB  voices ${info.audioVoices}  state ${info.state}/${info.entity.state}  fear ${info.fear}`);
      }

      // ---------- hygiene / endurance (only on the high preset when all scenarios ran) ----------
      if (presetName === 'high' && (!args.scenarios || args.scenarios === 'all')) {
        const endure = await page.evaluate(async () => {
          const g = window.__game, r = window.renderer;
          const frame = () => new Promise((res) => requestAnimationFrame(res));
          const samples = [];
          const snap = () => ({ geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: r.info.programs ? r.info.programs.length : null, voices: g.audio.debug().voices, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null });
          for (let i = 0; i < 8; i++) {
            g.restart();
            await frame(); await frame(); await frame();
            // exercise events, particles, audio and a fuse pickup on every cycle
            g.collectFuse(1); g.world.steamBurst(35.1, 33.3); g.world.sparkBurst(35.6, 33.0);
            g.forceEvent('lights'); g.forceEvent('door'); g.forceEvent('steam');
            g.entity.hearNoise(g.player.x + 2, g.player.z, 0.8, 'sprint');
            await frame(); await frame(); await frame();
            await new Promise((res) => setTimeout(res, 180));
            samples.push(snap());
          }
          // settle and read a final steady sample
          await new Promise((res) => setTimeout(res, 400));
          return { samples, final: snap() };
        });
        presetResult.hygiene = { memStart, memEnd, endure };
        console.log(`  [hygiene] geometries ${memStart?.geometries}→${endure.final.geometries}, textures ${memStart?.textures}→${endure.final.textures}, programs ${memEnd?.programs}, heap ${memStart?.heapMB}→${endure.final.heapMB} MB, voices ${endure.samples.map((s) => s.voices).join(',')}`);
      }

      await context.close();
    }
  } finally {
    await browser.close().catch(() => {});
    srv.kill();
  }
  out.finishedAt = new Date().toISOString();
  return out;
}

const outFile = args.out || path.join(ROOT, 'tests', `perf-gpu-${BROWSERS.join('-')}.json`);
const combined = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : { runs: {} };
if (!combined.runs) combined.runs = {};
for (const b of BROWSERS) {
  combined.runs[b] = await runProfile(b);
}
fs.writeFileSync(outFile, JSON.stringify(combined, null, 2));
console.log('\nwrote ' + outFile);
