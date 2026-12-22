// Core gameplay smoke suite (replaces the old recording-only smoke script).
// Covers boot, movement, fuse pickup, entity freeze in the beam, death, retry
// and the full win path including the delayed ending twist.
import { openApp, startPlaying, snap, simWait, finiteSnapshot, waitPrompt } from '../harness.mjs';

export default async function run({ t, browser, url }) {
  const { context, page, errors } = await openApp(browser, url, { w: 1280, h: 720 });

  // ---- boot / title ----
  const title = await snap(page);
  t.eq('boot lands on title screen', title.state, 'title');
  const bootInfo = await page.evaluate(() => ({
    meta: document.getElementById('titleRecords').textContent,
    opts: document.getElementById('titleRunOpts').textContent,
    loadingHidden: document.getElementById('loading').classList.contains('hidden'),
    titleVisible: !document.getElementById('screen-title').classList.contains('hidden'),
    calls: renderer.info.render.calls,
  }));
  t.ok('title renders at least one draw call', bootInfo.calls > 0, `calls=${bootInfo.calls}`);
  t.ok('loading overlay dismissed', bootInfo.loadingHidden);
  t.ok('title screen visible', bootInfo.titleVisible);
  t.ok('title shows records summary', /ESCAPES \d+ \/ RUNS \d+/.test(bootInfo.meta), bootInfo.meta);
  t.ok('title shows next-run options', bootInfo.opts.startsWith('NEXT RUN:'), bootInfo.opts);

  // ---- start ----
  const s0 = await startPlaying(page);
  t.eq('start enters playing state', s0.state, 'playing');
  t.ok('HUD visible while playing', await page.evaluate(() => !document.getElementById('hud').classList.contains('hidden')));
  t.eq('run starts with zero fuses', s0.fuses, 0);
  t.eq('first fuse difficulty snapshot is normal', s0.difficulty, 'normal');
  t.ok('entity starts dormant before first fuse', s0.entity.state === 'dormant' && !s0.entity.active);
  t.ok('snapshot values finite at start', finiteSnapshot(s0).length === 0, finiteSnapshot(s0).join(','));

  // ---- walking ----
  await page.keyboard.down('KeyW');
  await page.waitForFunction((pz0) => window.__game.snap().pz < pz0 - 0.3, s0.pz, { timeout: 20000, polling: 80 }).catch(() => {});
  await page.keyboard.up('KeyW');
  const walked = await snap(page);
  t.ok('W moves the player forward (north)', s0.pz - walked.pz > 0.3, `dz=${(s0.pz - walked.pz).toFixed(2)}`);
  t.ok('flashlight battery drains while playing', walked.battery < s0.battery, `${s0.battery.toFixed(2)} -> ${walked.battery.toFixed(2)}`);

  // ---- fuse 1 interaction ----
  await page.evaluate(() => { const g = window.__game; const p = g.fusePos(1); g.setPos(p.x, p.z + 1.45); g.look(0, -0.35); });
  await waitPrompt(page, 'TAKE FUSE');
  t.ok('fuse prompt appears near fuse', (await page.locator('#prompt').innerText()).includes('TAKE FUSE'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().fuses === 1, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const f1 = await snap(page);
  t.eq('E collects fuse 1', f1.fuses, 1);
  t.ok('first fuse wakes the entity', f1.entity.active && f1.entity.state !== 'dormant', `state=${f1.entity.state}`);
  t.eq('HUD fuse counter matches', await page.locator('#fuseCount').innerText(), 'FUSES 1 / 5');
  const promptCleared = await page.waitForFunction(() => !document.getElementById('prompt').classList.contains('show'), null, { timeout: 15000, polling: 80 }).then(() => true).catch(() => false);
  t.ok('collected fuse prompt is cleared', promptCleared);

  // ---- freeze in beam ----
  await page.evaluate(() => {
    const g = window.__game;
    g.setPos(19.5, 22.5); g.look(-Math.PI / 2, 0.02);
    g.entity.apparitionT = 0;
    g.entity.apparitionInView(19.5, 22.5, { x: 1, z: 0 }, 9);
  });
  await simWait(page, 0.05);
  const eA = (await snap(page)).entity;
  await simWait(page, 0.9);
  const eB = (await snap(page)).entity;
  t.ok('lit entity is held in place by the beam', Math.hypot(eA.x - eB.x, eA.z - eB.z) < 0.05, `moved=${Math.hypot(eA.x - eB.x, eA.z - eB.z).toFixed(3)}`);
  t.ok('entity appears frozen while lit', eB.frozen === true);
  t.ok('beam lock builds strain on the entity', eB.strain > 0.08, `strain=${eB.strain}`);
  t.ok('apparition does not kill on sight', (await snap(page)).state === 'playing');

  // look away: apparition vanishes and the entity resumes moving
  await page.evaluate(() => {
    const g = window.__game;
    g.entity.vanish();
    g.look(Math.PI / 2, 0);
  });
  const v0 = (await snap(page)).entity;
  await page.waitForFunction(({ x, z }) => {
    const e = window.__game.snap().entity;
    return window.__game.state !== 'playing' || Math.hypot(e.x - x, e.z - z) > 0.45;
  }, { x: v0.x, z: v0.z }, { timeout: 20000, polling: 100 });
  const v1 = (await snap(page)).entity;
  t.ok('entity moves again once the beam is off it', Math.hypot(v0.x - v1.x, v0.z - v1.z) > 0.45, `moved=${Math.hypot(v0.x - v1.x, v0.z - v1.z).toFixed(2)}`);

  // ---- death + retry ----
  await page.evaluate(() => window.__game.die());
  await page.waitForFunction(() => document.getElementById('face').classList.contains('active'), null, { timeout: 8000, polling: 60 }).catch(() => {});
  t.ok('jumpscare face displayed on death', await page.evaluate(() => document.getElementById('face').classList.contains('active')));
  await page.waitForFunction(() => window.__game.state === 'dead', null, { timeout: 8000 });
  const dead = await snap(page);
  t.eq('death transitions to dead state', dead.state, 'dead');
  await page.waitForFunction(() => !document.getElementById('screen-dead').classList.contains('hidden'), null, { timeout: 8000 });
  t.ok('death screen becomes visible after face flash', true);
  t.ok('death result card renders stats', (await page.locator('#deadStats').innerText()).includes('FUSES'));
  t.ok('death recorded locally', (await page.evaluate(() => window.__game.records.deaths)) >= 1);
  await page.click('#btn-retry');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 10000 });
  const retry = await snap(page);
  t.ok('retry restarts a clean run', retry.fuses === 0 && retry.power === false && retry.state === 'playing');
  t.ok('retry closes death screen', await page.evaluate(() => document.getElementById('screen-dead').classList.contains('hidden')));

  // ---- win path + ending twist ----
  await page.evaluate(() => { const g = window.__game; for (let i = 1; i <= 5; i++) g.collectFuse(i); });
  await page.waitForFunction(() => window.__game.snap().fuses === 5, null, { timeout: 10000, polling: 60 }).catch(() => {});
  await page.evaluate(() => window.__game.activatePower());
  await page.waitForFunction(() => {
    const s = window.__game.snap();
    return s.power && s.entity.enraged && s.entity.active;
  }, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const powered = await snap(page);
  t.ok('breaker activation sets power and enrages entity', powered.power && powered.entity.enraged && powered.entity.active);
  await page.evaluate(() => { const g = window.__game; const e = g.world.interactables.exit; g.setPos(e.x, e.z + 1.2); g.look(0, 0.05); });
  await page.waitForFunction(() => window.__game.state === 'win', null, { timeout: 8000 });
  const win0 = await snap(page);
  t.eq('reaching the unlocked elevator wins', win0.state, 'win');
  await page.waitForFunction(() => !document.getElementById('screen-win').classList.contains('hidden'), null, { timeout: 8000 });
  t.ok('win screen shows after elevator transition', true);
  t.ok('win card lists 5/5 fuses', (await page.locator('#winStats').innerText()).includes('5 / 5'));
  t.ok('ending twist has not fired before 5.5 s', (await snap(page)).winTwisted === false);
  await page.waitForFunction(() => window.__game.snap().winTwisted === true, null, { timeout: 120000, polling: 100 });
  t.ok('ending twist fires after 5.5 s of cinematic', (await page.locator('#winSub').innerText()).includes('followed you out'));
  const rec = await page.evaluate(() => window.__game.records);
  t.ok('escape recorded with fastest time', rec.escapes >= 1 && typeof rec.fastest === 'number' && rec.fastest > 0, JSON.stringify({ escapes: rec.escapes, fastest: rec.fastest }));
  const winPos = await snap(page);
  t.ok('snapshot finite in win state', finiteSnapshot(winPos).length === 0, finiteSnapshot(winPos).join(','));

  t.eq('no console/page errors during core suite', errors.length, 0);
  if (errors.length) t.note(errors.join(' | '));
  await context.close();
}
