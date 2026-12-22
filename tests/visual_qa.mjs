// Wave 11 visual QA capture. Walks the finished build through the full set of
// rooms, creature states, flashlight, hiding, Director events, generator
// activation, enraged, death, escape + twist, reduced flashing and low quality.
// Saves 1280x720 screenshots to tests/shots/w11-*.png plus a manifest with the
// live game state captured alongside each frame.
//
// Usage: node tests/visual_qa.mjs   (spawns its own server on :5218)
// Run `npm run build:all` first; the harness routes the dev bundle for hooks.
import fs from 'node:fs';
import path from 'node:path';
import { startServer, launchBrowser, openApp, startPlaying, settle, restartRun, ROOT, snap } from './harness.mjs';

const SHOTS = path.join(ROOT, 'tests', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const manifest = [];
const assertions = [];
const assertOk = (name, cond, detail = '') => {
  assertions.push({ name, ok: !!cond, detail });
  if (!cond) console.log('  ✗ ASSERT', name, detail ? '— ' + detail : '');
};

const ROOMS = ['Reception', 'Ward 3', 'Records', 'Morgue', 'Generator Room', 'Chapel Storage', 'Pump Room', 'Boiler Room', 'Cold Storage'];

const { srv, url } = await startServer(5218);
const browser = await launchBrowser();
const { context, page, errors } = await openApp(browser, url, { w: 1280, h: 720 });

const stateInfo = () => page.evaluate(() => {
  const g = window.__game;
  const s = g.snap();
  const view = {
    w: window.innerWidth, h: window.innerHeight,
    bufferW: window.renderer.domElement.width, bufferH: window.renderer.domElement.height,
    pixelRatio: window.renderer.getPixelRatio(),
    postfx: g.postfx.enabled,
    shadows: window.renderer.shadowMap.enabled,
  };
  const txt = (id) => { const el = document.getElementById(id); return el ? el.textContent.trim() : ''; };
  const vis = (id) => { const el = document.getElementById(id); return el && el.classList.contains('show') ? el.textContent.trim() : ''; };
  const has = (id, cls) => { const el = document.getElementById(id); return !!(el && el.classList.contains(cls)); };
  return {
    state: s.state, room: s.room, fuses: s.fuses, power: s.power, fear: +s.fear.toFixed(3),
    time: +s.t.toFixed(2), hidden: s.hidden, lightOn: s.lightOn, battery: +s.battery.toFixed(1),
    holdingBreath: s.holdingBreath, breath: +s.breath.toFixed(2),
    hides: s.hides, notes: s.notes, batteries: s.batteries, encounters: s.encounters,
    entity: s.entity, winTwisted: s.winTwisted, winTimer: typeof s.winTimer === 'number' ? +s.winTimer.toFixed(2) : s.winTimer,
    reducedFlash: s.reducedFlash, subtitles: s.subtitles, postfx: s.postfx, view,
    ui: {
      fuse: txt('fuseCount'), roomLabel: txt('roomLabel'),
      subtitle: vis('subtitle'), message: vis('message'), banner: vis('roomBanner'),
      faceActive: has('face', 'active'),
      deadVisible: !document.getElementById('screen-dead').classList.contains('hidden'),
      winVisible: !document.getElementById('screen-win').classList.contains('hidden'),
      deadStats: [...document.querySelectorAll('#deadStats .stat')].map((el) => `${el.firstChild.textContent.trim()}=${el.querySelector('b').textContent.trim()}`),
      winStats: [...document.querySelectorAll('#winStats .stat')].map((el) => `${el.firstChild.textContent.trim()}=${el.querySelector('b').textContent.trim()}`),
    },
  };
});

const shot = async (name, description) => {
  const file = name + '.png';
  await page.screenshot({ path: path.join(SHOTS, file) });
  const info = await stateInfo();
  const entry = { name, file, description, ...info };
  manifest.push(entry);
  console.log('  saved', file, '|', description);
  return entry;
};

// Look from (px,pz) toward (tx,tz). Camera yaw convention: forward = (-sin yaw, -cos yaw).
const pose = (px, pz, tx, tz, pitch = 0) => page.evaluate(({ px, pz, tx, tz, pitch }) => {
  const g = window.__game;
  g.setPos(px, pz);
  g.look(Math.atan2(px - tx, pz - tz), pitch);
}, { px, pz, tx, tz, pitch });

const cleanOverlays = () => page.evaluate(() => {
  const rb = document.getElementById('roomBanner');
  if (rb) {
    rb.classList.remove('show');
    const rn = rb.querySelector('.rn'), rl = rb.querySelector('.rl');
    if (rn) rn.textContent = ''; if (rl) rl.textContent = '';
  }
  for (const id of ['message', 'subtitle']) {
    const el = document.getElementById(id); if (el) { el.classList.remove('show'); el.textContent = ''; }
  }
  const pr = document.getElementById('prompt'); if (pr) pr.classList.remove('show');
  // Cancel any queued room-intro banner so it cannot leak into a later capture.
  const g = window.__game; if (g && g.director) g.director.roomIntroPending = null;
});

const suppressBanners = () => page.evaluate((rooms) => {
  const d = window.__game.director;
  for (const r of rooms) d.roomsSeen.add(r);
  d.roomIntroPending = null;
}, ROOMS);

const park = () => page.evaluate(() => {
  const g = window.__game, e = g.entity;
  g.director.enabled = false;
  e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.stunT = 0;
  e.active = false; e.x = 58; e.z = 58; e.hideTarget = null; e.hideFound = false; e.hideSearchT = 0;
  e.attackT = 0; e.attackPhase = ''; e.path = []; e.pathT = 0; e.target = null; e.seenPlayer = false;
  e.lastKnown = null; e.memoryT = 0; e.noise = null; e.noiseT = 0; e.alarm = 0; e.alert = 0;
  e.root.visible = true;
  e.setSpeedScale(1);
  e.setState('dormant', true);
});

const fresh = async ({ banners = false } = {}) => {
  await restartRun(page);
  await park();
  if (!banners) await suppressBanners();
  await cleanOverlays();
  await page.evaluate(() => { window.__game.player.lightOn = true; });
};
const waitScreen = (id) => page.waitForFunction((id) => !document.getElementById(id).classList.contains('hidden'), id, { timeout: 16000 });

try {
  // =====================================================================
  // 1. Title + settings
  // =====================================================================
  await settle(page, 1100);
  let e = await shot('w11-title', 'Title screen with lantern, run options and records');
  assertOk('title visible', e.state === 'title' && !e.ui.deadVisible && !e.ui.winVisible);

  await page.click('#btn-settings-title');
  await settle(page, 350);
  e = await shot('w11-settings', 'Settings + accessibility panel opened from title');
  assertOk('settings panel open', await page.evaluate(() => window.__game.settingsPanel.isOpen && !document.getElementById('screen-settings').classList.contains('hidden')));
  await page.click('#btn-settings-close');
  await settle(page, 250);

  // =====================================================================
  // 2. Start run / HUD (Reception spawn)
  // =====================================================================
  await startPlaying(page);
  await settle(page, 800);
  e = await shot('w11-hud-start', 'Run start: Reception spawn facing the elevator, objectives + HUD');
  assertOk('start room is Reception', e.room === 'Reception', e.room);
  assertOk('HUD shows objectives and fuse counter', e.ui.fuse === 'FUSES 0 / 5' && e.ui.message.length > 0, `${e.ui.fuse} | ${e.ui.message}`);

  // =====================================================================
  // 3. All nine rooms (fresh run each, flashlight on, Director parked)
  // =====================================================================
  const rooms = [
    ['reception', 'Reception', 9.6, 11.6, 3.9, 11.0, -0.02, 'Reception: desk, desk lamp, shelf with binders and waiting area'],
    ['ward3', 'Ward 3', 41.0, 14.8, 42.8, 10.4, 0.0, 'Ward 3: privacy curtains, fuse 1, IV stand and tiled floor'],
    ['records', 'Records', 60.0, 12.4, 57.4, 7.0, -0.02, 'Records: file shelving, binder boxes, scattered paper and wall markings'],
    ['morgue', 'Morgue', 13.5, 33.5, 17.5, 29.0, -0.02, 'Morgue: dissection table, overhead lamp, stainless drawer bank and cabinets'],
    ['generator', 'Generator Room', 38.5, 36.5, 35.0, 32.2, 0.0, 'Generator Room: generator block, exhaust stack, hazard stripes and conduits'],
    ['chapel', 'Chapel Storage', 61.6, 32.6, 58.3, 27.6, 0.06, 'Chapel Storage: altar with candles and cross, aisle runner and stored pews'],
    ['pump', 'Pump Room', 8.8, 56.2, 5.2, 51.8, 0.02, 'Pump Room: pump + motor, manifold pipes, gauges and wet floor'],
    ['boiler', 'Boiler Room', 34.8, 58.2, 28.4, 55.2, 0.02, 'Boiler Room: boiler tanks, gauges, pipe runs and valve wheels'],
    ['cold-storage', 'Cold Storage', 65.0, 58.0, 64.5, 51.6, 0.02, 'Cold Storage: plastic strip curtain, hanging hooks, chilled crates and drawers'],
  ];
  for (const [key, room, px, pz, tx, tz, pitch, desc] of rooms) {
    await fresh();
    await pose(px, pz, tx, tz, pitch);
    await page.evaluate(() => { window.__game.player.lightOn = true; });
    await settle(page, 600);
    await cleanOverlays();
    e = await shot(`w11-room-${key}`, desc);
    assertOk(`room shot ${room} lands in ${room}`, e.room === room, `got ${e.room}`);
  }

  // =====================================================================
  // 4. Room intro banner, note reader, flashlight on/off contrast
  // =====================================================================
  await fresh({ banners: true });
  await pose(40.5, 13.5, 40.5, 6.0, 0.0);
  await page.waitForFunction(() => document.getElementById('roomBanner').classList.contains('show'), null, { timeout: 12000, polling: 80 });
  await settle(page, 320);
  e = await shot('w11-room-banner', 'Ward 3 room-intro banner (room identity announced)');
  assertOk('room banner shows Ward 3', /WARD 3/i.test(e.ui.banner), e.ui.banner);

  await fresh();
  await page.evaluate(() => window.__game.collectNote(2));
  await settle(page, 420);
  e = await shot('w11-note-reader', 'Note reader overlay: Nursing Log — Ward 3');
  assertOk('note reader open and notes counted', await page.evaluate(() => window.__game.reading) && e.notes === 1, `notes=${e.notes}`);
  await page.evaluate(() => window.__game.closeNote());
  await settle(page, 200);

  // flashlight: same Records corner with beam on vs off (real F key toggle)
  await fresh();
  await pose(62.6, 13.8, 61.2, 7.6, 0.05);
  await page.evaluate(() => { window.__game.player.lightOn = true; });
  await settle(page, 520);
  await cleanOverlays();
  e = await shot('w11-flashlight-on', 'Flashlight beam on in the Records aisle: shelves, binders and fuse-4 lamp');
  assertOk('flashlight starts on', e.lightOn === true);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__game.snap().lightOn === false, null, { timeout: 5000, polling: 50 });
  await settle(page, 480);
  await cleanOverlays();
  e = await shot('w11-flashlight-off', 'Same Records aisle with flashlight off: ambient ceiling lamp + fuse glow only');
  assertOk('F key turns flashlight off', e.lightOn === false);
  await page.keyboard.press('KeyF');
  await settle(page, 120);

  // =====================================================================
  // 5. Locker hiding (hold breath)
  // =====================================================================
  await fresh();
  await page.evaluate(() => {
    const g = window.__game, s = g.hideSpots[5];
    g.setPos(s.ax, s.az); g.look(s.baseYaw, 0);
  });
  await settle(page, 300);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().hidden === true, null, { timeout: 5000, polling: 50 });
  await page.evaluate(() => { window.__game.player.pitch = 0.03; });
  await page.keyboard.down('ControlLeft');
  await page.waitForFunction(() => { const s = window.__game.snap(); return s.holdingBreath && s.breath < 0.9; }, null, { timeout: 8000, polling: 60 });
  // Wait for the hidden eye-adaptation (fill light widens) so the room reads through the slats.
  await page.waitForFunction(() => window.camera.children.some((c) => c.isPointLight && c.distance > 18), null, { timeout: 10000, polling: 60 });
  await cleanOverlays();
  await settle(page, 120);
  e = await shot('w11-locker-hiding', 'Hidden inside a Records locker, holding breath (slat view: shelves, desk lamp and fuse glow + breath meter)');
  assertOk('locker hiding active with breath hold', e.hidden === true && e.holdingBreath === true && e.hides === 1, JSON.stringify({ hidden: e.hidden, holdingBreath: e.holdingBreath, breath: e.breath, hides: e.hides }));
  assertOk('locker overlay active', await page.evaluate(() => document.getElementById('hideOverlay').classList.contains('active')));
  await page.keyboard.up('ControlLeft');
  await settle(page, 150);

  // =====================================================================
  // 6. Creature states: stalking, frozen, searching, locker search, attacking, enraged
  // =====================================================================
  // -- stalking: seen from behind in the main corridor, light off, unaware of player (distance 7 < 8.5, player behind it)
  await fresh();
  await pose(37.5, 22.5, 30.5, 22.5, 0.0);
  await page.evaluate(() => {
    const g = window.__game, e = g.entity, p = g.player;
    p.lightOn = false;
    g.collectFuse(1);
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.stunT = 0;
    e.active = true; e.x = 30.5; e.z = 22.5; e.yaw = -Math.PI / 2; // faces west, away from player
    e.seenPlayer = false; e.memoryT = 0; e.noiseT = 0; e.lastKnown = null;
    e.setSpeedScale(0); // hold the stalking pose for the capture
    e.setState('stalking', true); e.stateTime = 0; e.path = []; e.pathT = 0; e.target = { x: 18, z: 22.5 };
  });
  await cleanOverlays();
  await page.waitForFunction(() => { const s = window.__game.snap(); return s.entity.state === 'stalking' && s.entity.active === true && s.entity.seenPlayer === false; }, null, { timeout: 8000, polling: 60 });
  await settle(page, 220);
  await cleanOverlays();
  e = await shot('w11-creature-stalking', 'Creature stalking the main corridor (seen from behind, flashlight off, unaware of the player)');
  assertOk('creature is stalking (not frozen, not hunting)', e.entity.state === 'stalking' && e.entity.frozen === false && e.entity.seenPlayer === false && e.entity.active === true, JSON.stringify(e.entity));

  // -- frozen: held in the flashlight beam in the corridor (6.3 m: outside the proximity-flicker radius)
  await fresh();
  await pose(13.5, 22.5, 19.8, 22.5, 0.0);
  await page.evaluate(() => {
    const g = window.__game, e = g.entity, p = g.player;
    p.lightOn = true;
    g.collectFuse(1);
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.stunT = 0;
    e.active = true; e.x = 19.8; e.z = 22.5; e.yaw = Math.atan2(p.x - e.x, p.z - e.z);
    e.seenPlayer = false; e.memoryT = 0; e.path = []; e.pathT = 0; e.target = null;
    e.setState('stalking', true); e.stateTime = 0;
  });
  await cleanOverlays();
  await page.waitForFunction(() => { const s = window.__game.snap(); return s.entity.frozen === true && s.entity.active === true; }, null, { timeout: 8000, polling: 60 });
  await settle(page, 120);
  await cleanOverlays();
  e = await shot('w11-creature-frozen', 'Creature frozen in the flashlight beam (white-lit, arms slack, head tilted, tracking eyes)');
  assertOk('creature frozen in beam', e.entity.frozen === true && e.entity.active === true && e.lightOn === true, JSON.stringify(e.entity));

  // -- searching: paused scan in the corridor, creature 30 deg off the beam axis (outside the 28 deg
  //    freeze cone, inside the 52 deg view cone) and facing away, so it is visible, unfrozen and unaware.
  await fresh();
  await page.evaluate(() => {
    const g = window.__game, e = g.entity, p = g.player;
    p.lightOn = true;
    g.collectFuse(1);
    p.x = 13.5; p.z = 22.5; g.look(-Math.PI / 2 + 0.515, 0.015);
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.stunT = 0;
    e.active = true; e.x = 16.2; e.z = 22.5; e.yaw = Math.PI / 2; // faces east, away from the player
    e.seenPlayer = false; e.memoryT = 0; e.noiseT = 0; e.lastKnown = null;
    e.setState('searching', true); e.stateTime = 0; e.searchT = 0; e.searchPause = 999;
    e.searchList = [{ x: 17.7, z: 22.5 }]; e.path = []; e.pathT = 0; e.target = { x: 17.7, z: 22.5 };
    e.setSpeedScale(0); // hold the scan pose still for the capture
  });
  await cleanOverlays();
  await page.waitForFunction(() => { const s = window.__game.snap(); return s.entity.state === 'searching' && s.entity.active === true && s.entity.frozen === false && s.entity.seenPlayer === false; }, null, { timeout: 8000, polling: 60 });
  await settle(page, 320);
  await cleanOverlays();
  e = await shot('w11-creature-searching', 'Creature searching the main corridor (paused scan, lit in the beam penumbra just outside the freeze cone, facing away)');
  assertOk('creature searching, unfrozen, unseen, active', e.entity.state === 'searching' && e.entity.frozen === false && e.entity.active === true && e.entity.seenPlayer === false, JSON.stringify(e.entity));

  // -- locker search: hidden player watches the creature rattle the locker door from 2.5 m in front
  await fresh();
  await page.evaluate(() => {
    const g = window.__game, s = g.hideSpots[5];
    g.setPos(s.ax, s.az); g.look(s.baseYaw, 0);
  });
  await settle(page, 260);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().hidden === true, null, { timeout: 5000, polling: 50 });
  await page.evaluate(() => { window.__game.player.pitch = 0.30; });
  await page.keyboard.down('ControlLeft');
  await page.waitForFunction(() => { const s = window.__game.snap(); return s.holdingBreath && s.breath < 0.95; }, null, { timeout: 8000, polling: 60 });
  await page.waitForFunction(() => window.camera.children.some((c) => c.isPointLight && c.distance > 18), null, { timeout: 10000, polling: 60 });
  await page.evaluate(() => {
    const g = window.__game, e = g.entity, p = g.player, spot = p.hideSpot;
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.stunT = 0;
    e.active = true; e.x = spot.x + spot.fx * 2.5; e.z = spot.z + spot.fz * 2.5; e.yaw = spot.baseYaw; // faces the locker door
    e.seenPlayer = false; e.memoryT = 0; e.noiseT = 0;
    e.hideTarget = spot; e.hideSearchT = 0; e.hideFound = false;
    e.setSpeedScale(0); // hold the rattle position for the capture
    e.setState('hunting', true); e.path = []; e.pathT = 0; e.target = null;
  });
  await page.waitForFunction(() => { const s = window.__game.snap(); return s.entity.state === 'searching' && s.entity.hideTarget === true && s.hidden === true; }, null, { timeout: 8000, polling: 60 });
  await page.evaluate(() => { const g = window.__game, e = g.entity; e.hideSearchT = 999; g.player.pitch = 0.30; });
  await settle(page, 420);
  await cleanOverlays();
  e = await shot('w11-creature-locker-search', 'Creature rattling the Records locker while the player hides — creature framed through the slats, glowing eyes');
  assertOk('creature pinned searching the locker', e.entity.state === 'searching' && e.entity.hideTarget === true && e.hidden === true && e.hides === 1, JSON.stringify(e.entity));
  await page.keyboard.up('ControlLeft');
  await settle(page, 120);

  // -- attacking: held attack-lunge pose at 3.1 m (light off so the beam cannot cancel it).
  //    The recover branch ignores distance/light, so attackT=999 freezes the full attack pose
  //    (lean 0.38, arm reach, jaw distended) without lunging or killing the player.
  await fresh();
  await pose(13.0, 22.5, 16.1, 22.5, 0.10);
  await page.evaluate(() => {
    const g = window.__game, e = g.entity, p = g.player;
    p.lightOn = false;
    g.collectFuse(1); g.collectFuse(2);
    g.collectNote(3); g.closeNote();
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.stunT = 0;
    e.active = true; e.x = 16.1; e.z = 22.5; e.path = []; e.pathT = 0;
    e.yaw = Math.atan2(p.x - e.x, p.z - e.z); // face the player
    e.setSpeedScale(1);
    e.setState('attacking', true); e.attackPhase = 'recover'; e.attackT = 999; // hold the pose (no lunge / kill)
  });
  await cleanOverlays();
  await page.waitForFunction(() => window.__game.snap().entity.state === 'attacking', null, { timeout: 8000, polling: 60 });
  await settle(page, 340);
  await cleanOverlays();
  e = await shot('w11-creature-attacking', 'Creature in attack lunging pose at close range (arm reaching for the player, jaw distended, leaning in, red dread wash)');
  assertOk('creature attacking pose held', e.state === 'playing' && e.entity.state === 'attacking', JSON.stringify({ state: e.state, ent: e.entity }));

  // -- jumpscare face + death result card (from the attack setup)
  await page.evaluate(() => window.__game.die());
  await page.waitForFunction(() => document.getElementById('face').classList.contains('active'), null, { timeout: 4000, polling: 20 });
  e = await shot('w11-jumpscare', 'Jumpscare face flash during the death sequence');
  await waitScreen('screen-dead');
  await settle(page, 420);
  e = await shot('w11-death-card', 'Death result screen: 9-stat survival report card, badges, daily challenge line, share buttons');
  assertOk('death card shows 9 real stats', e.ui.deadStats.length === 9, e.ui.deadStats.join(', '));
  assertOk('death card reflects collected fuses and notes', e.ui.deadStats.includes('FUSES=2 / 5') && e.ui.deadStats.includes('NOTES=1 / 8'), e.ui.deadStats.join(', '));

  // =====================================================================
  // 7. Director events: silhouette, shadowPass, apparition, gurney, steam
  // =====================================================================
  await fresh();
  await pose(10.5, 22.5, 3.0, 22.5, 0.03);
  await page.evaluate(() => { window.__game.player.lightOn = true; });
  await settle(page, 420);
  await cleanOverlays();
  await page.evaluate(() => { const g = window.__game; g.director.forceEvent('silhouette'); });
  await page.waitForFunction(() => window.__game.director.lastEvent === 'silhouette' && window.__game.silhouette.visible === true, null, { timeout: 8000, polling: 40 });
  // Hold the figure 4.5 m ahead of the player against the flashlight-lit west wall.
  await page.evaluate(() => { window.__game.fx.silhouette({ x: 6.0, z: 22.5 }, 999); });
  await settle(page, 80);
  e = await shot('w11-event-silhouette', 'Director event "silhouette": black figure standing in the lit corridor ahead + directional subtitle');
  assertOk('silhouette event fired with figure visible', /figure|corridor/i.test(e.ui.subtitle) && await page.evaluate(() => window.__game.silhouette.visible), e.ui.subtitle);

  await fresh();
  await pose(13.5, 22.5, 36.0, 22.5, 0.02);
  await page.evaluate(() => { window.__game.player.lightOn = true; });
  await settle(page, 420);
  await cleanOverlays();
  await page.evaluate(() => { const g = window.__game; g.director.forceEvent('shadowPass'); });
  await page.waitForFunction(() => window.__game.director.lastEvent === 'shadowPass', null, { timeout: 8000, polling: 40 });
  e = await shot('w11-event-shadowpass', 'Director event "shadowPass": screen-space glitch/flicker pulse + "Something crosses the wall" subtitle');
  assertOk('shadowPass event fired', /crosses the wall/i.test(e.ui.subtitle), e.ui.subtitle);

  await fresh();
  await pose(13.5, 22.5, 40.5, 22.5, 0.02);
  await page.evaluate(() => {
    const g = window.__game; g.collectFuse(1);
    g.player.lightOn = true;
    g.entity.x = 49.5; g.entity.z = 22.5; g.entity.teleCooldown = 99;
  });
  await settle(page, 300);
  await cleanOverlays();
  await page.evaluate(() => { const g = window.__game; g.director.forceEvent('apparition'); });
  await page.waitForFunction(() => window.__game.director.lastEvent === 'apparition' && window.__game.snap().entity.state === 'apparition', null, { timeout: 8000, polling: 40 });
  await settle(page, 160);
  e = await shot('w11-event-apparition', 'Director event "apparition": figure manifestation standing in the corridor + subtitle');
  assertOk('apparition event fired', e.entity.state === 'apparition' && /standing in the corridor/i.test(e.ui.subtitle), `${e.entity.state} | ${e.ui.subtitle}`);

  await fresh();
  await pose(12.2, 34.2, 16.8, 28.8, 0.0);
  await page.evaluate(() => { window.__game.player.lightOn = true; });
  await settle(page, 450);
  await cleanOverlays();
  await page.evaluate(() => { const g = window.__game; g.director.forceEvent('gurney'); });
  await page.waitForFunction(() => window.__game.director.lastEvent === 'gurney', null, { timeout: 8000, polling: 40 });
  await settle(page, 220);
  e = await shot('w11-event-gurney', 'Director event "gurney": prop shifted in the Morgue + positional subtitle');
  assertOk('gurney event fired', /gurney/i.test(e.ui.subtitle), e.ui.subtitle);

  await fresh();
  await pose(35.6, 57.8, 30.9, 54.3, 0.05);
  await page.evaluate(() => { window.__game.player.lightOn = true; });
  await settle(page, 450);
  await cleanOverlays();
  await page.evaluate(() => { const g = window.__game; g.director.forceEvent('steam'); });
  await page.waitForFunction(() => window.__game.director.lastEvent === 'steam', null, { timeout: 8000, polling: 40 });
  // The event picks a random nearby pipe burst; emit a plume in frame (by the boiler tank and pipe run) so the shot shows it.
  await page.evaluate(() => { const w = window.__game.world; w.steamBurst(31.6, 54.2); w.steamBurst(31.1, 54.5); });
  await settle(page, 90);
  e = await shot('w11-event-steam', 'Director event "steam": steam plume bursting by the boiler tank and pipe run + subtitle');
  assertOk('steam event fired', /steam/i.test(e.ui.subtitle) && e.ui.subtitle.length > 0 && e.ui.banner === '', `${e.ui.subtitle} | banner=${e.ui.banner}`);

  // =====================================================================
  // 8. Generator activation (breaker powered), then escape card + twist
  // =====================================================================
  await fresh();
  await page.evaluate(() => {
    const g = window.__game;
    g.setPos(40.5, 34.4); g.look(0, 0.03); g.player.lightOn = true;
    for (let i = 1; i <= 5; i++) g.collectFuse(i);
    g.activatePower();
  });
  await page.waitForFunction(() => window.__game.snap().power === true && window.__game.snap().fuses === 5, null, { timeout: 10000, polling: 80 });
  await settle(page, 700);
  e = await shot('w11-generator-activated', 'Generator Room after breaker activation: fuse lamps green, lever thrown, "POWER RESTORED" alert');
  assertOk('generator powered and breaker view', e.power === true && e.fuses === 5 && /POWER RESTORED/i.test(e.ui.message), JSON.stringify({ power: e.power, fuses: e.fuses, msg: e.ui.message }));

  await page.evaluate(() => window.__game.win());
  await waitScreen('screen-win');
  await settle(page, 420);
  e = await shot('w11-escape-card', 'Escape result screen: 9-stat survival report card, badges, daily challenge line, share buttons');
  assertOk('escape card shows 9 stats and 5 fuses', e.ui.winStats.length === 9 && e.ui.winStats.includes('FUSES=5 / 5'), e.ui.winStats.join(', '));
  await page.waitForFunction(() => window.__game.snap().winTwisted === true, null, { timeout: 45000, polling: 100 });
  await page.waitForFunction(() => !document.getElementById('face').classList.contains('active'), null, { timeout: 8000, polling: 40 }).catch(() => {});
  await settle(page, 240);
  e = await shot('w11-escape-twist', 'Ending twist: "It followed you out." subtitle + refreshed report narrative');
  assertOk('twist fired and win screen visible', e.winTwisted === true && e.ui.winVisible === true, JSON.stringify({ twisted: e.winTwisted, win: e.ui.winVisible }));

  // Play again from the win screen, then pause
  await page.click('#btn-again');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 10000 });
  await park();
  await suppressBanners();
  await cleanOverlays();
  await settle(page, 380);
  await page.evaluate(() => window.__game.pause());
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: 5000 });
  await settle(page, 320);
  e = await shot('w11-pause', 'Pause screen over frozen gameplay');
  assertOk('pause state active', e.state === 'paused' && await page.evaluate(() => !document.getElementById('screen-pause').classList.contains('hidden')));

  // =====================================================================
  // 9. High-fear comparison: normal vs reduced flashing, then low quality
  // =====================================================================
  await page.evaluate(() => window.__game.resume());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 8000 });
  await fresh();
  await page.evaluate(() => { window.__game.setSetting('reducedFlashing', false); });
  await pose(13.5, 22.5, 19.8, 22.5, 0.02);
  await page.evaluate(() => {
    const g = window.__game, e = g.entity, p = g.player;
    p.lightOn = true;
    g.collectFuse(1);
    e.teleCooldown = 999; e.lastTeleport = 9999; e.active = true; e.x = 19.8; e.z = 22.5;
    e.yaw = Math.atan2(p.x - e.x, p.z - e.z);
    e.startEnraged(999);
    e.stunT = 999; // hold the enraged red-eyed pose stable for the A/B capture
    e.setSpeedScale(0); // enraged + lit still creeps at 0.3x; freeze position so both A/B frames match
  });
  await cleanOverlays();
  await page.waitForFunction(() => { const s = window.__game.snap(); return s.fear > 0.9 && s.entity.enraged === true; }, null, { timeout: 20000, polling: 80 });
  await cleanOverlays();
  await settle(page, 120);
  e = await shot('w11-highfear-normal', 'High-fear corridor with frozen enraged creature, standard post-FX (grain / chromatic aberration / pulsing red)');
  assertOk('fear built above 0.9 for comparison', e.fear > 0.9, `fear=${e.fear}`);
  assertOk('normal mode has calm post-FX off', e.postfx.calm === false && e.reducedFlash === false && e.entity.enraged === true && e.ui.banner === '', JSON.stringify({ post: e.postfx, banner: e.ui.banner, ent: e.entity }));

  await page.evaluate(() => { window.__game.setSetting('reducedFlashing', true); });
  await page.waitForFunction(() => window.__game.snap().postfx.calm === true && document.body.classList.contains('reduced-flash'), null, { timeout: 6000, polling: 40 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await cleanOverlays();
  e = await shot('w11-reduced-flashing', 'Reduced-flashing mode at the same high-fear moment (calm grain/aberration, no pulsing overlays, same creature pose)');
  assertOk('reduced-flashing drives calm post-FX + body class', e.postfx.calm === true && e.reducedFlash === true && e.entity.enraged === true && e.fear > 0.9, JSON.stringify({ post: e.postfx, fear: e.fear, ent: e.entity }));

  // low quality preset (quality low + shadows off + postfx off) in the frozen-beam corridor
  await fresh();
  await page.evaluate(() => {
    const g = window.__game;
    g.setSetting('reducedFlashing', false);
    g.setSetting('quality', 'low');
    g.setSetting('shadows', 'off');
    g.setSetting('postfx', false);
  });
  await pose(13.5, 22.5, 19.8, 22.5, 0.0);
  await page.evaluate(() => {
    const g = window.__game, e = g.entity, p = g.player;
    p.lightOn = true;
    g.collectFuse(1);
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.stunT = 0;
    e.active = true; e.x = 19.8; e.z = 22.5; e.yaw = Math.atan2(p.x - e.x, p.z - e.z);
    e.seenPlayer = false; e.memoryT = 0; e.path = []; e.pathT = 0; e.target = null;
    e.setSpeedScale(1);
    e.setState('stalking', true); e.stateTime = 0;
  });
  await cleanOverlays();
  await page.waitForFunction(() => { const s = window.__game.snap(); return s.entity.frozen === true && s.entity.active === true; }, null, { timeout: 10000, polling: 60 });
  await cleanOverlays();
  e = await shot('w11-low-quality', 'Low quality preset: 0.75 pixel ratio buffer (960x540), post-FX off, shadows off, creature frozen in beam');
  assertOk('low quality applies 0.75 pixel ratio and disables postfx + shadows', Math.abs(e.view.pixelRatio - 0.75) < 1e-6 && e.postfx.enabled === false && e.view.shadows === false, JSON.stringify(e.view));
  assertOk('low quality buffer matches 0.75 scale', Math.abs(e.view.bufferW - Math.round(e.view.w * 0.75)) <= 1 && Math.abs(e.view.bufferH - Math.round(e.view.h * 0.75)) <= 1, JSON.stringify(e.view));
  assertOk('low quality frozen creature state intact', e.entity.frozen === true && e.lightOn === true, JSON.stringify(e.entity));

  // =====================================================================
  // wrap up
  // =====================================================================
  const fin = await snap(page);
  const failedAssertions = assertions.filter((a) => !a.ok);
  const manifestPath = path.join(SHOTS, 'wave11_manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify({
    generatedAt: new Date().toISOString(),
    viewport: '1280x720',
    renderer: (await page.evaluate(() => {
      try {
        const gl = window.renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      } catch { return 'unknown'; }
    })),
    shots: manifest,
    assertions,
    consoleErrors: errors,
  }, null, 2));
  console.log(`visual QA complete: ${manifest.length} screenshots, ${assertions.length - failedAssertions.length}/${assertions.length} assertions passed, state = ${fin.state}, console errors = ${errors.length}`);
  console.log('manifest:', path.relative(ROOT, manifestPath));
  if (failedAssertions.length) for (const f of failedAssertions) console.log('  FAILED:', f.name, f.detail);
  if (errors.length) console.log(errors.join('\n'));
  if (failedAssertions.length || errors.length) process.exitCode = 1;
} catch (err) {
  console.error('visual QA failed with exception:', err);
  process.exitCode = 1;
} finally {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
  srv.kill();
}
