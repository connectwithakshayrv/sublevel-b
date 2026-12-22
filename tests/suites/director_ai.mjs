// Live integration suite for the Horror Director, entity AI, audio engine and
// timer hygiene. Everything here runs against the built bundle in Chromium.
import { openApp, startPlaying, snap, simWait, settle, restartRun, finiteSnapshot, waitPrompt } from '../harness.mjs';

export default async function run({ t, browser, url }) {
  const { context, page, errors } = await openApp(browser, url, { w: 800, h: 450, trackTimers: true });
  await startPlaying(page);
  // Let the simulation run at least one tick at spawn so Reception is recorded
  // before teleporting (slow software-GL CI frames can exceed the old 250 ms settle).
  await page.waitForFunction(() => window.__game.director.roomsSeen.has('Reception'), null, { timeout: 20000, polling: 80 }).catch(() => {});

  // ---------- room tracking + intro banner ----------
  await page.evaluate(() => { const g = window.__game; g.setPos(40.5, 10.5); g.look(0, 0); });
  await page.waitForFunction(() => window.__game.director.roomsSeen.has('Ward 3'), null, { timeout: 20000, polling: 80 }).catch(() => {});
  await simWait(page, 1.05);
  const ward = await page.evaluate(() => ({
    room: window.__game.director.room, banner: document.getElementById('roomBanner').className,
    rn: document.querySelector('#roomBanner .rn').textContent, rl: document.querySelector('#roomBanner .rl').textContent,
    label: document.getElementById('roomLabel').textContent, seen: [...window.__game.director.roomsSeen],
  }));
  t.eq('director tracks current room (Ward 3)', ward.room, 'Ward 3');
  t.eq('HUD room label updates', ward.label, 'WARD 3');
  t.ok('first visit shows room intro banner with name + line', ward.banner.includes('show') && ward.rn === 'WARD 3' && ward.rl.length > 8, JSON.stringify({ rn: ward.rn, rl: ward.rl }));
  t.ok('rooms seen include Reception and Ward 3', ward.seen.includes('Reception') && ward.seen.includes('Ward 3'));

  // ---------- forced events (non-lethal, contextual) ----------
  await page.evaluate(() => { const g = window.__game; g.setPos(10.5, 34.5); g.look(0, 0); });
  await simWait(page, 0.4);
  t.eq('teleport into Morgue tracked', await page.evaluate(() => window.__game.director.room), 'Morgue');

  const morgueEvents = await page.evaluate(async () => {
    const g = window.__game, out = {};
    const waitEvent = async (id, maxFrames = 45) => {
      for (let i = 0; i < maxFrames; i++) {
        await new Promise(r => requestAnimationFrame(r));
        if (g.director.lastEvent === id && g.director.lastEventAt >= 0) return true;
      }
      return false;
    };
    for (const id of ['whisper', 'distantSteps', 'metalImpact', 'breathClose', 'gurney', 'silence', 'door']) {
      const beforeAt = g.director.lastEventAt;
      const doorsBefore = g.world.doors.filter(d => d.open).length;
      g.forceEvent(id);
      await waitEvent(id);
      let changed = g.director.lastEventAt !== beforeAt && g.director.lastEvent === id;
      if (id === 'door' && !changed) {
        // a door may already have been the last event; retry once after clearing
        g.director.lastEvent = '';
        g.forceEvent(id);
        await waitEvent(id);
        changed = g.director.lastEvent === id;
      }
      out[id] = { ran: changed, state: g.state, doorsDelta: g.world.doors.filter(d => d.open).length - doorsBefore, sub: document.getElementById('subtitle').textContent };
    }
    return out;
  });
  for (const id of ['whisper', 'distantSteps', 'metalImpact', 'breathClose', 'gurney', 'silence', 'door']) {
    t.ok(`forced event "${id}" runs and keeps game alive`, morgueEvents[id].ran && morgueEvents[id].state === 'playing', JSON.stringify(morgueEvents[id]));
  }
  t.ok('door event toggles exactly one door', Math.abs(morgueEvents.door.doorsDelta) === 1, `delta=${morgueEvents.door.doorsDelta}`);
  t.ok('audio event emits directional subtitle text', /(Whispering|footsteps|Metal|Breathing|gurney|quiet|door)/i.test(morgueEvents.whisper.sub + morgueEvents.breathClose.sub + morgueEvents.gurney.sub));

  // corridor events: silhouette, shadowPass
  await page.evaluate(() => { const g = window.__game; g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.02); });
  await simWait(page, 0.25);
  const corridor = await page.evaluate(async () => {
    const g = window.__game, out = {};
    const frame = () => new Promise(r => requestAnimationFrame(r));
    g.director.lastEvent = '';
    g.forceEvent('silhouette');
    for (let i = 0; i < 40 && g.director.lastEvent !== 'silhouette'; i++) await frame();
    out.sil = { ran: g.director.lastEvent === 'silhouette', visible: g.silhouette.visible, x: g.silhouette.position.x };
    g.director.lastEvent = '';
    g.forceEvent('shadowPass');
    for (let i = 0; i < 40 && g.director.lastEvent !== 'shadowPass'; i++) await frame();
    out.shadow = { ran: g.director.lastEvent === 'shadowPass', state: g.state };
    return out;
  });
  t.ok('corridor silhouette event stages a distant figure', corridor.sil.ran && corridor.sil.visible, JSON.stringify(corridor.sil));
  t.ok('silhouette appears ahead of the player in the corridor', corridor.sil.x > 20, `x=${corridor.sil.x}`);
  t.ok('shadowPass event runs without harm', corridor.shadow.ran && corridor.shadow.state === 'playing');
  await simWait(page, 1.9);
  t.ok('silhouette disappears after its lifetime', await page.evaluate(() => !window.__game.silhouette.visible));

  // Boiler Room: steam + sparks particles
  await page.evaluate(() => { const g = window.__game; g.setPos(37.5, 58.5); g.look(0, 0); });
  await simWait(page, 0.3);
  const boiler = await page.evaluate(async () => {
    const g = window.__game, out = {};
    const frame = () => new Promise(r => requestAnimationFrame(r));
    const visibleParts = () => g.world.fxParts.filter(p => p.life > 0 && p.mesh.visible).length;
    g.director.lastEvent = '';
    g.forceEvent('steam');
    for (let i = 0; i < 40 && g.director.lastEvent !== 'steam'; i++) await frame();
    out.steam = { ran: g.director.lastEvent === 'steam', parts: visibleParts(), room: g.director.room };
    g.director.lastEvent = '';
    g.forceEvent('sparks');
    for (let i = 0; i < 40 && g.director.lastEvent !== 'sparks'; i++) await frame();
    out.sparks = { ran: g.director.lastEvent === 'sparks', parts: visibleParts() };
    return out;
  });
  t.eq('teleport into Boiler Room tracked', boiler.steam.room, 'Boiler Room');
  t.ok('steam event bursts pooled particles', boiler.steam.ran && boiler.steam.parts > 0, JSON.stringify(boiler.steam));
  t.ok('sparks event bursts pooled particles', boiler.sparks.ran && boiler.sparks.parts > 0, JSON.stringify(boiler.sparks));

  // objectShift: move the player near a movable prop, then force the event
  const stagedShift = await page.evaluate(() => {
    const g = window.__game, w = g.world;
    const movable = w.props.filter(p => ['crate', 'barrel', 'gurney'].includes(p.type));
    let spot = null;
    for (const p of movable) {
      for (let k = 0; k < 90 && !spot; k++) {
        const a = (k / 90) * Math.PI * 2, d = 6.2;
        const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        if (w.isWallAt(x, z) || w.circleHits(x, z, 0.85)) continue;
        if (w.roomAt(x, z) === 'Chapel Storage') continue;
        spot = { x, z };
      }
      if (spot) break;
    }
    if (spot) { g.setPos(spot.x, spot.z); g.look(0, 0); }
    g.__propsBefore = w.props.map(p => ({ x: p.x, z: p.z }));
    return { found: !!spot, movable: movable.length, spot };
  });
  t.ok('found a free vantage point near movable props', stagedShift.found && stagedShift.movable > 5, JSON.stringify(stagedShift));
  await simWait(page, 0.2);
  const shift = await page.evaluate(async () => {
    const g = window.__game, w = g.world;
    g.director.lastEvent = '';
    g.forceEvent('objectShift');
    for (let i = 0; i < 60 && !['objectShift', 'whisper', 'lights', 'shadowPass', 'distantSteps', 'metalImpact', 'falseSteps', 'silence'].includes(g.director.lastEvent); i++) {
      await new Promise(r => requestAnimationFrame(r));
    }
    let moved = 0, maxMove = 0, lockerMoved = false, minPlayerDist = 99;
    w.props.forEach((p, i) => {
      const b = g.__propsBefore[i]; const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d > 0.05) { moved++; maxMove = Math.max(maxMove, d); if (p.type === 'locker') lockerMoved = true; minPlayerDist = Math.min(minPlayerDist, Math.hypot(p.x - g.player.x, p.z - g.player.z)); }
    });
    return { last: g.director.lastEvent, moved, maxMove, lockerMoved, minPlayerDist };
  });
  t.eq('objectShift runs from the staged vantage point', shift.last, 'objectShift');
  t.eq('exactly one prop moves', shift.moved, 1, JSON.stringify(shift));
  t.ok('moved prop is not a locker', shift.lockerMoved === false);
  t.ok('prop shifts only a small distance and stays away from player', shift.maxMove > 0.2 && shift.maxMove < 1.0 && shift.minPlayerDist >= 1.7, JSON.stringify(shift));

  // hidden → lockerRattle
  await page.evaluate(() => { const g = window.__game; const s = g.hideSpots[0]; g.setPos(s.ax, s.az); g.look(s.baseYaw, 0); });
  await waitPrompt(page, 'HIDE IN LOCKER');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().hidden === true, null, { timeout: 10000, polling: 60 }).catch(() => {});
  t.ok('player hidden for lockerRattle', (await snap(page)).hidden === true);
  const rattle = await page.evaluate(async () => {
    const g = window.__game;
    g.director.lastEvent = '';
    g.director.quietT = 0;
    g.forceEvent('lockerRattle');
    for (let i = 0; i < 40 && g.director.lastEvent !== 'lockerRattle'; i++) await new Promise(r => requestAnimationFrame(r));
    return { last: g.director.lastEvent, state: g.state, sub: document.getElementById('subtitle').textContent };
  });
  t.ok('lockerRattle event runs while hidden', rattle.last === 'lockerRattle' && rattle.state === 'playing', JSON.stringify(rattle));
  t.ok('locker rattle subtitle references the locker', /locker|bedframe/i.test(rattle.sub), rattle.sub);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().hidden === false, null, { timeout: 10000, polling: 60 }).catch(() => {});

  // ---------- apparition gating + major quiet window ----------
  await restartRun(page);
  const gated = await page.evaluate(async () => {
    const g = window.__game;
    g.director.lastEvent = '';
    g.forceEvent('apparition');
    for (let i = 0; i < 12; i++) await new Promise(r => requestAnimationFrame(r));
    return { last: g.director.lastEvent, entityState: g.entity.state };
  });
  t.ok('apparition cannot be forced while the creature is dormant', gated.last !== 'apparition' && gated.entityState === 'dormant', JSON.stringify(gated));
  await page.evaluate(() => { const g = window.__game; g.collectFuse(1); g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.02); g.entity.x = 40.5; g.entity.z = 22.5; g.entity.teleCooldown = 99; });
  await simWait(page, 0.2);
  const appar = await page.evaluate(async () => {
    const g = window.__game;
    g.director.lastEvent = '';
    g.forceEvent('apparition');
    for (let i = 0; i < 45 && g.director.lastEvent !== 'apparition'; i++) await new Promise(r => requestAnimationFrame(r));
    return { last: g.director.lastEvent, state: g.entity.state, quietT: g.director.quietT, lastMajor: g.director.lastMajor, hist: g.director.history.slice() };
  });
  t.ok('apparition event stages the creature in view once active', appar.last === 'apparition' && appar.state === 'apparition', JSON.stringify(appar));
  t.ok('major event opens a quiet window (>= 7.5 s remaining)', appar.quietT > 7.5 && appar.lastMajor >= 0, `quietT=${appar.quietT}`);
  t.ok('major event recorded in history', appar.hist.includes('apparition'));

  // ---------- automatic scheduling fires and avoids repeats ----------
  const auto = await page.evaluate(async () => {
    const g = window.__game;
    g.director.tension = 2.2; g.director.quietT = 0; g.director.eventT = 0.05; g.director.suppressT = 0;
    const fire = async () => {
      const before = g.director.lastEventAt;
      for (let i = 0; i < 300; i++) {
        if (g.director.quietT <= 0.02) g.director.quietT = 0;
        if (g.director.eventT > 0.02) g.director.eventT = 0.02;
        if (g.director.suppressT > 0) g.director.suppressT = 0;
        g.director.tension = Math.max(g.director.tension, 2.0);
        await new Promise(r => requestAnimationFrame(r));
        if (g.director.lastEventAt !== before) return g.director.lastEvent;
      }
      return null;
    };
    const first = await fire();
    const h1 = g.director.history.slice();
    const second = await fire();
    const h2 = g.director.history.slice();
    return { first, second, h1: h1.slice(-2), h2: h2.slice(-3), state: g.state };
  });
  t.ok('scheduler picks and runs an event automatically', !!auto.first && !!auto.second, JSON.stringify(auto));
  t.ok('automatic scheduler does not repeat the same event back to back', auto.first && auto.second && auto.first !== auto.second, `${auto.first} → ${auto.second}`);
  t.ok('scheduler history keeps no immediate duplicate', auto.h2.length < 2 || auto.h2[auto.h2.length - 1] !== auto.h2[auto.h2.length - 2], JSON.stringify(auto.h2));

  // ---------- entity AI: beam cancels a normal attack windup ----------
  await restartRun(page);
  await page.evaluate(() => {
    const g = window.__game; g.collectFuse(1);
    g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.02);
    const e = g.entity;
    e.x = 16.5; e.z = 22.5; e.yaw = Math.atan2(g.player.x - e.x, g.player.z - e.z);
    e.state = 'hunting'; e.active = true; e.enraged = false; e.teleCooldown = 99; e.path = []; e.pathT = 0; e.seenPlayer = true; e.lastKnown = { x: g.player.x, z: g.player.z }; e.memoryT = 10;
    g.player.lightOn = false;
  });
  await page.waitForFunction(() => { const g = window.__game; return g.state !== 'playing' || g.entity.state === 'attacking'; }, null, { timeout: 20000, polling: 30 });
  const attacking = await snap(page);
  t.eq('unlit creature at close range starts an attack', attacking.entity.state, 'attacking');
  await page.evaluate(() => { const g = window.__game; g.player.lightOn = true; g.look(-Math.PI / 2, 0.02); });
  await page.waitForFunction(() => { const g = window.__game; return g.state !== 'playing' || g.entity.state !== 'attacking'; }, null, { timeout: 6000, polling: 30 });
  const cancelled = await snap(page);
  t.ok('beam on the creature cancels the normal attack windup', cancelled.state === 'playing' && cancelled.entity.state === 'hunting', `state=${cancelled.state} entity=${cancelled.entity.state}`);
  t.ok('cancelled creature is frozen by the light', cancelled.entity.frozen === true);
  t.ok('snapshot finite during attack cancel', finiteSnapshot(cancelled).length === 0, finiteSnapshot(cancelled).join(','));

  // ---------- entity AI: enraged ignores freeze, reduced speed in beam ----------
  await restartRun(page);
  const speeds = await page.evaluate(() => {
    const g = window.__game; g.collectFuse(1); const e = g.entity;
    g.setPos(13.5, 22.5);
    e.x = 21.5; e.z = 22.5; e.yaw = Math.atan2(g.player.x - e.x, g.player.z - e.z);
    g.player.lightOn = true; g.look(-Math.PI / 2, 0.02);
    const normal = e.speedFor(1);
    e.startEnraged(0.5);
    return { normal, enraged: e.speedFor(1), state: e.state };
  });
  t.approx('normal creature speed at 1 fuse is 1.5 m/s', speeds.normal, 1.5, 0.001);
  t.approx('enraged creature speed is 3.0 m/s', speeds.enraged, 3.0, 0.001);
  await simWait(page, 1.0);
  const enr = await snap(page);
  t.ok('enraged state persists after the stagger ends', enr.entity.enraged === true && enr.entity.state === 'enraged', JSON.stringify(enr.entity));
  t.ok('enraged creature is not frozen by the beam', enr.entity.frozen === false);
  t.ok('lit enraged creature closes slowly (reduced speed) and player survives 1 s', enr.state === 'playing' && enr.entity.dist < 8 && enr.entity.dist > 5.5, `dist=${enr.entity.dist.toFixed(2)}`);

  // ---------- entity AI: teleports only when unobserved ----------
  await restartRun(page);
  await page.evaluate(() => {
    const g = window.__game; g.collectFuse(1);
    g.setPos(13.5, 10.5); g.look(0, 0);
    const e = g.entity;
    e.active = true; e.enraged = false; e.x = 40.5; e.z = 22.5; e.state = 'stalking';
    e.teleCooldown = 0; e.lastTeleport = -999; e.noiseT = 0; e.memoryT = 0; e.lastKnown = null; e.target = null; e.path = []; e.seenPlayer = false;
    g.player.lightOn = false;
  });
  await page.waitForFunction(() => { const g = window.__game; return g.state !== 'playing' || g.snap().entity.dist < 20; }, null, { timeout: 20000, polling: 60 });
  const tp = await snap(page);
  const away = await page.evaluate(() => {
    const g = window.__game, e = g.entity;
    const dx = e.x - g.player.x, dz = e.z - g.player.z, d = Math.hypot(dx, dz) || 1;
    const fx = -Math.sin(g.player.yaw), fz = -Math.cos(g.player.yaw);
    return { dot: (dx * fx + dz * fz) / d, dist: d };
  });
  t.ok('unobserved far creature blinks to a 9–13 m band', tp.entity.dist >= 7.5 && tp.entity.dist <= 14.5, `dist=${tp.entity.dist.toFixed(2)}`);
  t.ok('blink destination is not in the player\'s view cone', away.dot < 0.5, `dot=${away.dot.toFixed(2)}`);

  await restartRun(page);
  await page.evaluate(() => {
    const g = window.__game; g.collectFuse(1);
    g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.02);
    const e = g.entity;
    e.active = true; e.enraged = false; e.x = 24.5; e.z = 22.5; e.z = 22.5; e.yaw = Math.atan2(g.player.x - e.x, g.player.z - e.z);
    e.state = 'stalking'; e.teleCooldown = 0; e.lastTeleport = -999; e.noiseT = 0; e.memoryT = 0; e.lastKnown = null; e.path = []; e.pathT = 0;
    g.player.lightOn = true;
  });
  await simWait(page, 1.0);
  const held = await snap(page);
  t.ok('lit creature in the beam does not blink or move', Math.abs(held.entity.x - 24.5) < 0.03 && held.entity.dist > 10.5, JSON.stringify({ x: held.entity.x, dist: held.entity.dist }));
  t.ok('creature held in beam stays frozen', held.entity.frozen === true);

  // ---------- entity opens a closed door while pathing ----------
  await restartRun(page);
  await page.evaluate(() => {
    const g = window.__game; g.collectFuse(1);
    g.setPos(10.5, 34.5); g.look(Math.PI / 2, 0);
    g.player.lightOn = false;
    const e = g.entity;
    e.x = 13.5; e.z = 16.5; e.state = 'hunting'; e.active = true; e.enraged = false; e.teleCooldown = 99;
    e.lastKnown = { x: 10.5, z: 34.5 }; e.memoryT = 20; e.seenPlayer = false; e.path = []; e.pathT = 0; e.target = { x: 10.5, z: 34.5 };
  });
  const doorClosedBefore = await page.evaluate(() => window.__game.world.doorAtCell(4, 6).open);
  t.eq('door (4,6) is closed before the pathing test', doorClosedBefore, false);
  await page.waitForFunction(() => window.__game.state !== 'playing' || window.__game.world.doorAtCell(4, 6).open === true, null, { timeout: 20000, polling: 60 });
  t.ok('creature opens the closed door on its path', await page.evaluate(() => window.__game.world.doorAtCell(4, 6).open === true));

  // ---------- audio engine ----------
  await restartRun(page);
  await page.waitForFunction(() => {
    const d = window.__game.audio.debug();
    return d.ready && d.busAmb > 0 && d.busSfx > 0 && d.busEnt > 0;
  }, null, { timeout: 15000, polling: 80 }).catch(() => {});
  const a0 = await page.evaluate(() => window.__game.audio.debug());
  t.ok('audio context ready, buses live and working', a0.ready && a0.busAmb > 0 && a0.busSfx > 0 && a0.busEnt > 0, JSON.stringify(a0));
  const mix = await page.evaluate(async () => {
    const g = window.__game, a = g.audio;
    a.setVolumes({ master: 0.6, ambience: 0.4, sfx: 0.5, creature: 0.7 });
    await new Promise(r => setTimeout(r, 350));
    const d = a.debug();
    a.setVolumes({ master: g.settings.master, ambience: g.settings.ambience, sfx: g.settings.sfx, creature: g.settings.creature });
    return d;
  });
  t.approx('master gain follows volume setting', mix.master, 0.6, 0.08);
  t.approx('ambience bus follows volume setting', mix.busAmb, 0.4, 0.08);
  t.approx('sfx bus follows volume setting', mix.busSfx, 0.5, 0.08);
  t.approx('creature bus follows volume setting', mix.busEnt, 0.7, 0.08);

  const spatial = await page.evaluate(() => {
    const a = window.__game.audio;
    a.setListener(0, 0, 0);
    return { right: a._sp({ x: 5, z: 0 }), left: a._sp({ x: -5, z: 0 }), near: a._sp({ x: 0, z: -2 }), far: a._sp({ x: 0, z: -20 }) };
  });
  t.ok('sound to the right pans right', spatial.right.pan > 0.6, `pan=${spatial.right.pan.toFixed(2)}`);
  t.ok('sound to the left pans left', spatial.left.pan < -0.6, `pan=${spatial.left.pan.toFixed(2)}`);
  t.ok('distant sounds attenuate more than near sounds', spatial.far.att < spatial.near.att * 0.4, `${spatial.near.att.toFixed(2)} vs ${spatial.far.att.toFixed(2)}`);

  const budget = await page.evaluate(() => {
    const a = window.__game.audio, g = window.__game;
    for (let i = 0; i < 150; i++) a.whisper(0, { x: g.player.x + 2, z: g.player.z });
    return { voices: a.debug().voices, ok: true };
  });
  t.ok('voice budget caps simultaneous voices (<= 48 tracked)', budget.voices <= 48 && budget.voices <= 36, `voices=${budget.voices}`);

  // pause simulation so the main loop does not overwrite manual entity-loop updates
  await page.evaluate(() => window.__game.pause());
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: 5000 });
  const duck = await page.evaluate(async () => {
    const a = window.__game.audio;
    a.setVolumes({ sfx: 1, ambience: 1, master: 1, creature: 1 });
    await new Promise(r => setTimeout(r, 500));
    const before = a.debug().busSfx;
    a.silence(2.5);
    await new Promise(r => setTimeout(r, 500));
    const ducked = a.debug().busSfx;
    a.cancelSilence();
    await new Promise(r => setTimeout(r, 900));
    const restored = a.debug().busSfx;
    return { before, ducked, restored };
  });
  t.ok('silence event ducks the sfx bus hard', duck.before > 0.7 && duck.ducked < 0.15, JSON.stringify(duck));
  t.ok('cancelSilence restores the sfx bus', duck.restored > 0.6, `restored=${duck.restored.toFixed(2)}`);

  const loop = await page.evaluate(async () => {
    const a = window.__game.audio;
    a.updateEntity({ distance: 1.5, pan: -0.5, lit: true, active: true, enraged: true, strain: 0.5 });
    await new Promise(r => setTimeout(r, 550));
    const hot = a.debug().entityVol;
    a.stopEntity();
    await new Promise(r => setTimeout(r, 900));
    const stopped = a.debug().entityVol;
    return { hot, stopped };
  });
  t.ok('creature loop swells when near/lit/enraged', loop.hot > 0.6, `vol=${loop.hot.toFixed(2)}`);
  t.ok('creature loop fades out when stopped', loop.stopped < 0.08, `vol=${loop.stopped.toFixed(2)}`);
  await page.evaluate(() => window.__game.resume());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 5000 });
  await page.waitForFunction(() => {
    const g = window.__game, l = g.audio.listener, p = g.player;
    return !!l && Math.hypot(l.x - p.x, l.z - p.z) < 0.01;
  }, null, { timeout: 15000, polling: 60 }).catch(() => {});
  const listener = await page.evaluate(() => ({ l: window.__game.audio.listener, p: { x: window.__game.player.x, z: window.__game.player.z } }));
  t.ok('audio listener follows the player each frame', Math.hypot(listener.l.x - listener.p.x, listener.l.z - listener.p.z) < 0.01);

  // ---------- timer hygiene ----------
  await page.evaluate(() => window.__game.msg ? null : null);
  await page.evaluate(() => window.__game.forceEvent('whisper'));
  await settle(page, 300);
  const beforeQuit = await page.evaluate(() => window.__timers.size);
  t.ok('timers are active while caption/toast timers run', beforeQuit > 0, `pending=${beforeQuit}`);
  await page.evaluate(() => window.__game.quitToTitle());
  await settle(page, 150);
  const afterQuit = await page.evaluate(() => ({ pending: window.__timers.size, state: window.__game.state }));
  t.ok('quitToTitle clears every pending UI timer', afterQuit.pending === 0 && afterQuit.state === 'title', JSON.stringify(afterQuit));
  await settle(page, 900);
  const quietAudio = await page.evaluate(() => window.__game.audio.debug());
  t.ok('audio entity loop is silent on title screen', quietAudio.entityVol < 0.06, `entityVol=${quietAudio.entityVol}`);

  t.eq('no console/page errors during director/AI/audio suite', errors.length, 0);
  if (errors.length) t.note(errors.join(' | '));
  await context.close();
}
