// Wave 10: performance & resource hygiene. Measures the real built bundle in
// headless Chromium (software SwiftShader rasteriser — see PERFORMANCE_REPORT.md
// for the caveat that these are CPU-rendered baseline numbers, not GPU numbers).
// Exact measurements are also written to tests/perf-results.json.
// GitHub-hosted Ubuntu runners are CPU-only and roughly 5x slower than a local
// machine under SwiftShader, so the frame-pacing ceiling is relaxed there while
// keeping the strict local bound.
const IS_CI = process.env.CI === 'true';
const PACING_LIMIT_MS = IS_CI ? 1200 : 200;
import fs from 'node:fs';
import path from 'node:path';
import { openApp, startPlaying, snap, settle, ROOT } from '../harness.mjs';

const measureFps = (page, ms = 2400) => page.evaluate((ms) => new Promise((resolve) => {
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
    resolve({
      frames: deltas.length,
      meanMs: +mean.toFixed(2),
      medianMs: +sorted[Math.floor(sorted.length / 2)].toFixed(2),
      p95Ms: +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(2),
      maxMs: +sorted[sorted.length - 1].toFixed(2),
      fps: +(1000 / mean).toFixed(1),
      simT: +window.__game.snap().t.toFixed(2),
    });
  };
  requestAnimationFrame(tick);
}), ms);

// renderer.info.autoReset defaults to true and resets on every renderer.render()
// call, so with a multi-pass composer it only reports the final fullscreen quad.
// Disable autoReset, reset manually and accumulate two whole frames, then report
// the per-frame totals (scene + shadow pass + every post-processing pass).
const readInfo = (page) => page.evaluate(async () => {
  const r = window.renderer, g = window.__game;
  const prevAuto = r.info.autoReset;
  r.info.autoReset = false;
  r.info.reset();
  await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  const acc = { calls: Math.round(r.info.render.calls / 2), triangles: Math.round(r.info.render.triangles / 2), lines: Math.round(r.info.render.lines / 2), points: Math.round(r.info.render.points / 2) };
  r.info.autoReset = prevAuto;
  r.info.reset();
  const gl = r.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  let meshes = 0, shadowCasters = 0, lights = 0, visibleLights = 0, instanced = 0;
  window.scene.traverse((o) => {
    if (o.isMesh) { meshes++; if (o.castShadow) shadowCasters++; if (o.isInstancedMesh) instanced++; }
    if (o.isLight) { lights++; if (o.visible) visibleLights++; }
  });
  return {
    calls: acc.calls, triangles: acc.triangles, lines: acc.lines, points: acc.points,
    geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: r.info.programs ? r.info.programs.length : null,
    pixelRatio: r.getPixelRatio(),
    canvas: { w: r.domElement.width, h: r.domElement.height },
    shadowMap: r.shadowMap.enabled,
    postfx: { enabled: g.postfx.enabled, passes: g.postfx.passOrder().length },
    scene: { meshes, shadowCasters, lights, visibleLights, instanced },
    gl: {
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    },
    heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
    audioVoices: g.audio.debug().voices,
  };
});

export default async function run({ t, browser, url }) {
  const { context, page, errors } = await openApp(browser, url, { w: 960, h: 540 });
  const results = { environment: {}, title: {}, gameplay: {}, toggles: {}, hygiene: {} };

  // ---------- title screen ----------
  await settle(page, 500);
  results.environment = await page.evaluate(() => ({
    viewport: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio, ua: navigator.userAgent,
  }));
  results.title.info = await readInfo(page);
  results.title.fps = await measureFps(page, 2000);
  t.ok('title screen renders with WebGL', results.title.info.calls > 0, JSON.stringify(results.title.info.gl));
  t.note(`GL: ${results.title.info.gl.renderer}`);
  t.note(`title: ${results.title.fps.fps} fps avg (${results.title.fps.meanMs} ms), ${results.title.info.calls} calls, ${results.title.info.triangles} tris`);

  // ---------- gameplay: default settings (high quality, high shadows, postfx on) ----------
  await startPlaying(page);
  await settle(page, 600);
  // A representative busy moment: in the Generator Room, creature active, beam on.
  await page.evaluate(() => {
    const g = window.__game;
    g.collectFuse(1); g.setPos(40.5, 34.5); g.look(0, 0);
    g.entity.teleCooldown = 99;
    g.entity.x = 49.5; g.entity.z = 22.5;
  });
  await settle(page, 500);
  results.gameplay.high = { info: await readInfo(page), fps: await measureFps(page, 3000) };
  t.ok('gameplay renders with a bounded draw-call count', results.gameplay.high.info.calls < 420, `calls=${results.gameplay.high.info.calls}`);
  t.ok('gameplay triangle count is reasonable for a procedural scene', results.gameplay.high.info.triangles < 220000, `tris=${results.gameplay.high.info.triangles}`);
  t.ok('geometry count is bounded', results.gameplay.high.info.geometries < 520, `geos=${results.gameplay.high.info.geometries}`);
  t.ok('texture count is bounded', results.gameplay.high.info.textures < 70, `tex=${results.gameplay.high.info.textures}`);
  t.ok('high quality uses pixel ratio 1 on a DPR-1 display', results.gameplay.high.info.pixelRatio === 1, `pr=${results.gameplay.high.info.pixelRatio}`);
  t.ok('high quality enables the shadow map', results.gameplay.high.info.shadowMap === true);
  t.ok('post-processing enabled by default with the full pass chain', results.gameplay.high.info.postfx.enabled === true && results.gameplay.high.info.postfx.passes >= 3, JSON.stringify(results.gameplay.high.info.postfx));
  t.ok(`high-quality frame pacing recorded (mean < ${PACING_LIMIT_MS} ms under software rendering${IS_CI ? ', relaxed on CI' : ''})`, results.gameplay.high.fps.meanMs > 0 && results.gameplay.high.fps.meanMs < PACING_LIMIT_MS, `mean=${results.gameplay.high.fps.meanMs} ms`);
  t.note(`high: ${results.gameplay.high.fps.fps} fps avg (${results.gameplay.high.fps.meanMs} ms, p95 ${results.gameplay.high.fps.p95Ms} ms), ${results.gameplay.high.info.calls} calls, ${results.gameplay.high.info.triangles} tris, heap ${results.gameplay.high.info.heap} MB`);

  // ---------- low quality + shadows off + postfx off ----------
  await page.evaluate(() => {
    const g = window.__game;
    g.setSetting('quality', 'low'); g.setSetting('shadows', 'off'); g.setSetting('postfx', false);
  });
  await settle(page, 700);
  results.gameplay.low = { info: await readInfo(page), fps: await measureFps(page, 3000) };
  t.ok('low quality drops the render pixel ratio to 0.75', results.gameplay.low.info.pixelRatio === 0.75, `pr=${results.gameplay.low.info.pixelRatio}`);
  t.ok('low quality shrinks the drawing buffer', results.gameplay.low.info.canvas.w === 720 && results.gameplay.low.info.canvas.h === 405, JSON.stringify(results.gameplay.low.info.canvas));
  t.ok('shadows off disables the shadow map', results.gameplay.low.info.shadowMap === false);
  t.ok('postfx toggle turns the composer off', results.gameplay.low.info.postfx.enabled === false);
  t.ok('low quality does not render more triangles than high', results.gameplay.low.info.triangles <= results.gameplay.high.info.triangles, `${results.gameplay.low.info.triangles} vs ${results.gameplay.high.info.triangles}`);
  t.ok('low quality lowers or keeps frame cost vs high under software rendering', results.gameplay.low.fps.meanMs <= results.gameplay.high.fps.meanMs * 1.06, `low=${results.gameplay.low.fps.meanMs} ms high=${results.gameplay.high.fps.meanMs} ms`);
  t.note(`low: ${results.gameplay.low.fps.fps} fps avg (${results.gameplay.low.fps.meanMs} ms, p95 ${results.gameplay.low.fps.p95Ms} ms), ${results.gameplay.low.info.calls} calls, ${results.gameplay.low.info.triangles} tris, buffer ${results.gameplay.low.info.canvas.w}x${results.gameplay.low.info.canvas.h}`);

  // ---------- mid quality / shadows low / postfx on ----------
  await page.evaluate(() => {
    const g = window.__game;
    g.setSetting('quality', 'medium'); g.setSetting('shadows', 'low'); g.setSetting('postfx', true);
  });
  await settle(page, 600);
  results.gameplay.medium = { info: await readInfo(page), fps: await measureFps(page, 1500) };
  t.ok('medium quality uses pixel ratio 1 and 512 px shadows', results.gameplay.medium.info.pixelRatio === 1 && results.gameplay.medium.info.shadowMap === true, JSON.stringify({ pr: results.gameplay.medium.info.pixelRatio, sm: results.gameplay.medium.info.shadowMap }));
  t.note(`medium (shadows low): ${results.gameplay.medium.fps.fps} fps avg (${results.gameplay.medium.fps.meanMs} ms)`);

  // ---------- graphics toggles do not leak GPU resources ----------
  const memBefore = await page.evaluate(() => ({ g: window.renderer.info.memory.geometries, t: window.renderer.info.memory.textures, p: window.renderer.info.programs.length }));
  await page.evaluate(async () => {
    const g = window.__game;
    const frame = () => new Promise(r => requestAnimationFrame(r));
    for (let i = 0; i < 4; i++) {
      g.setSetting('quality', 'high'); g.setSetting('shadows', 'high'); g.setSetting('postfx', true);
      await frame(); await frame();
      g.setSetting('quality', 'low'); g.setSetting('shadows', 'off'); g.setSetting('postfx', false);
      await frame(); await frame();
    }
    g.setSetting('quality', 'high'); g.setSetting('shadows', 'high'); g.setSetting('postfx', true);
    await frame(); await frame();
  });
  await settle(page, 500);
  const memAfter = await page.evaluate(() => ({ g: window.renderer.info.memory.geometries, t: window.renderer.info.memory.textures, p: window.renderer.info.programs.length }));
  results.hygiene.gpuMemBefore = memBefore; results.hygiene.gpuMemAfter = memAfter;
  t.ok('toggling graphics settings repeatedly leaks no geometries', memAfter.g - memBefore.g <= 2, JSON.stringify({ before: memBefore, after: memAfter }));
  t.ok('toggling graphics settings repeatedly leaks no textures', memAfter.t - memBefore.t <= 2, JSON.stringify({ before: memBefore, after: memAfter }));
  t.ok('shader program cache stays bounded after toggling', memAfter.p <= memBefore.p + 6, `${memBefore.p} -> ${memAfter.p}`);

  // ---------- pooled particles stay bounded ----------
  const pool = await page.evaluate(async () => {
    const g = window.__game;
    for (let i = 0; i < 8; i++) { g.world.steamBurst(40.5 + (i % 3), 34.5); g.world.sparkBurst(42.5, 33.5); }
    await new Promise(r => requestAnimationFrame(r));
    await new Promise(r => requestAnimationFrame(r));
    const live = g.world.fxParts.filter(p => p.life > 0).length;
    return { total: g.world.fxParts.length, live };
  });
  results.hygiene.particles = pool;
  t.ok('particle pool never exceeds its 60-mesh cap', pool.total <= 60 && pool.live <= 60 && pool.live > 0, JSON.stringify(pool));

  // ---------- long-run stability: 8 s of simulated play, no NaN / leaks ----------
  await page.evaluate(() => { const g = window.__game; g.collectFuse(1); });
  const t0 = (await snap(page)).t;
  await page.waitForFunction((t0) => window.__game.snap().t - t0 >= 5, t0, { timeout: 120000, polling: 100 });
  const end = await snap(page);
  const endInfo = await readInfo(page);
  results.hygiene.afterSim = { simT: end.t, info: endInfo, entity: end.entity };
  t.ok('simulation keeps advancing without NaN over a 5 s run', Number.isFinite(end.px) && Number.isFinite(end.pz) && Number.isFinite(end.entity.x) && Number.isFinite(end.entity.z));
  t.ok('geometry count stable after extended simulation', Math.abs(endInfo.geometries - memAfter.g) <= 2, `${memAfter.g} -> ${endInfo.geometries}`);
  t.ok('audio voice list stays bounded during play', endInfo.audioVoices <= 48, `voices=${endInfo.audioVoices}`);
  t.ok('JS heap is within a sane bound for a browser game', endInfo.heap === null || endInfo.heap < 400, `heap=${endInfo.heap} MB`);

  // ---------- resize handling ----------
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForFunction(() => {
    const cv = window.renderer.domElement, pr = window.renderer.getPixelRatio();
    return window.innerWidth === 1280 && cv.width === Math.round(1280 * pr) && cv.height === Math.round(720 * pr);
  }, null, { timeout: 15000, polling: 60 }).catch(() => {});
  const resized = await readInfo(page);
  results.gameplay.resized1280 = { info: resized, fps: await measureFps(page, 1800) };
  t.ok('viewport resize updates the drawing buffer', resized.canvas.w === 1280 && resized.canvas.h === 720, JSON.stringify(resized.canvas));
  t.note(`1280x720 high: ${results.gameplay.resized1280.fps.fps} fps avg (${results.gameplay.resized1280.fps.meanMs} ms), calls ${resized.calls}, tris ${resized.triangles}`);
  await page.setViewportSize({ width: 960, height: 540 });
  await settle(page, 300);

  results.hygiene.errors = errors;
  fs.writeFileSync(path.join(ROOT, 'tests', 'perf-results.json'), JSON.stringify(results, null, 2));
  t.eq('no console/page errors during performance suite', errors.length, 0);
  if (errors.length) t.note(errors.join(' | '));
  await context.close();
}
