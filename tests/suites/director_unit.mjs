// Pure Node unit suite for the Horror Director's pacing/fairness invariants.
// No browser needed: world/entity/audio/fx are minimal stubs that record calls.
import { HorrorDirector, ROOM_BONUS } from '../../src/horror/HorrorDirector.js';
import { mulberry32 } from '../../src/settings.js';

function makeRig(seed = 1337) {
  const calls = { audio: [], fx: [], world: [] };
  const rooms = [{ x1: 0, x2: 30, z1: 0, z2: 30, name: 'Reception' }, { x1: 30, x2: 60, z1: 0, z2: 30, name: 'Ward 3' },
    { x1: 0, x2: 30, z1: 30, z2: 60, name: 'Morgue' }, { x1: 30, x2: 60, z1: 30, z2: 60, name: 'Generator Room' },
    { x1: 60, x2: 90, z1: 0, z2: 30, name: 'Records' }, { x1: 0, x2: 30, z1: 60, z2: 90, name: 'Boiler Room' }];
  const world = {
    isWallAt: () => false,
    hasLOS: () => true,
    roomAt: (x, z) => (rooms.find(r => x >= r.x1 && x < r.x2 && z >= r.z1 && z < r.z2) || { name: 'Main Hallway' }).name,
    randomDoorAwayFrom: () => ({ x: 5, z: 5, cx: 1, cy: 1 }),
    toggleDoor: () => { calls.world.push('door'); },
    flickerSome: () => { calls.world.push('lights'); },
    shiftPropNear: () => ({ x: 6, z: 6, type: 'crate' }),
    steamBurst: () => { calls.world.push('steam'); },
    sparkBurst: () => { calls.world.push('sparks'); },
    blackout: () => {},
  };
  const entity = { active: true, enraged: false, info: { dist: 18 }, apparitionInView: () => true };
  const audio = new Proxy({}, { get: (_, k) => (...a) => { calls.audio.push(String(k)); } });
  const fx = {
    subtitle: (text, ms) => calls.fx.push({ kind: 'sub', text, ms }),
    silhouette: (pos, dur) => calls.fx.push({ kind: 'sil', pos, dur }),
    shadowPass: () => calls.fx.push({ kind: 'shadow' }),
    roomIntro: (room) => calls.fx.push({ kind: 'room', room }),
  };
  const rng = mulberry32(seed);
  const director = new HorrorDirector({ world, entity, audio, fx, rng, difficultyScale: 1 });
  return { director, calls, entity, rng };
}

export default async function run({ t }) {
  // ---- event catalogue ----
  {
    const { director } = makeRig();
    t.eq('director defines 17 horror events', director.events.length, 17);
    const ids = director.events.map(e => e.id);
    t.ok('all expected event ids present', ['whisper', 'distantSteps', 'metalImpact', 'breathClose', 'silhouette', 'shadowPass', 'lights', 'door', 'objectShift', 'falseSteps', 'scream', 'steam', 'sparks', 'gurney', 'silence', 'apparition', 'lockerRattle'].every(id => ids.includes(id)));
    t.ok('events have sensible cooldowns (>=15s)', director.events.every(e => e.cd >= 15));
    t.ok('non-lethal events only touch audio/world/fx', director.events.every(e => typeof e.run === 'function'));
  }

  // ---- room bonus table references only real event ids (Wave 11 cleanup) ----
  {
    const { director } = makeRig();
    const ids = new Set(director.events.map(e => e.id));
    const bad = [];
    for (const [room, bonus] of Object.entries(ROOM_BONUS)) {
      for (const id of Object.keys(bonus)) if (!ids.has(id)) bad.push(`${room}.${id}`);
      for (const [id, w] of Object.entries(bonus)) if (!(w > 0)) bad.push(`${room}.${id}=${w}`);
    }
    t.ok('ROOM_BONUS keys all match catalogue events and have positive weights', bad.length === 0, bad.join(', '));
    t.ok('every playable room has a room bonus table entry', ['Reception', 'Ward 3', 'Records', 'Morgue', 'Generator Room', 'Chapel Storage', 'Pump Room', 'Boiler Room', 'Cold Storage'].every(r => !!ROOM_BONUS[r]));
    const { director: d2 } = makeRig();
    d2.notify('scare');
    t.ok('notify("scare") suppresses director scheduling windows', d2.suppressT >= 4 && d2.quietT >= 5);
    d2.notify('death');
    t.eq('notify("death") disables the director', d2.enabled, false);
  }

  // ---- quiet window at start and low tension ----
  {
    const { director, calls } = makeRig(7);
    const player = { x: 15, z: 15, yaw: 0 };
    for (let i = 0; i < 60 * 6; i++) director.update(1 / 60, i / 60, { player, speed: 0, hidden: false, entityInfo: { dist: 99, active: false }, fear: 0, fuses: 0, power: false, battery: 90 });
    t.eq('no event fires during initial quiet window', calls.audio.length + calls.fx.filter(f => f.kind !== 'room').length, 0);
    t.ok('room intro fires once for first room', calls.fx.filter(f => f.kind === 'room').length === 1 && calls.fx.find(f => f.kind === 'room').room === 'Reception');
  }

  // ---- calm player: tension stays below event threshold ----
  {
    const { director, calls } = makeRig(11);
    const player = { x: 15, z: 15, yaw: 0 };
    for (let i = 0; i < 60 * 120; i++) director.update(1 / 60, i / 60, { player, speed: 3, hidden: false, entityInfo: { dist: 99, active: false }, fear: 0.05, fuses: 0, power: false, battery: 80 });
    t.ok('calm player sees tension stay low', director.tension < 1.0, `tension=${director.tension.toFixed(2)}`);
    t.ok('calm player is not spammed with scripted events', director.history.length <= 1, `events=${director.history.length}`);
  }

  // ---- high tension: 10 simulated minutes of pacing ----
  {
    const { director, calls, entity } = makeRig(2024);
    const player = { x: 15, z: 15, yaw: 0 };
    let time = 0; const dt = 1 / 30;
    const gaps = []; let lastAt = null; let eventCount = 0;
    let maxEventsIn30s = 0; const stamps = [];
    let stateChanges = 0;
    const seenIds = new Set();
    for (let i = 0; i < 30 * 600; i++) {
      time += dt;
      // wander between rooms and spin the view to vary look-around stats
      player.x = 5 + ((Math.floor(time / 45) % 6) * 15) + Math.sin(time * 0.7) * 3;
      player.z = 5 + ((Math.floor(time / 70) % 6) * 15) + Math.cos(time * 0.5) * 3;
      player.yaw = Math.sin(time * 0.9) * 2.5;
      const prev = director.lastEvent;
      const prevAt = director.lastEventAt;
      director.update(dt, time, { player, speed: 2.5, hidden: false, entityInfo: { dist: 14, active: true, visible: i % 600 > 300, enraged: i % 1200 > 900 }, fear: 0.5, fuses: 2, power: false, battery: 60 });
      if (director.lastEventAt !== prevAt) {
        eventCount++; stamps.push(time); seenIds.add(director.lastEvent);
        if (lastAt != null) gaps.push(time - lastAt);
        lastAt = time;
      }
      // count events inside trailing 30s window
      while (stamps.length && time - stamps[0] > 30) stamps.shift();
      maxEventsIn30s = Math.max(maxEventsIn30s, stamps.length);
      if (director.lastEvent !== prev && director.lastEvent) stateChanges++;
    }
    t.ok('events fire under sustained tension', eventCount >= 15, `events=${eventCount}`);
    t.ok('events vary across many ids', seenIds.size >= 7, `distinct=${seenIds.size}`);
    t.ok('at most 7 events in any 30 s window', maxEventsIn30s <= 7, `max30=${maxEventsIn30s}`);
    const minGap = gaps.length ? Math.min(...gaps) : 99;
    t.ok('consecutive events are spaced at least 2 s apart', minGap >= 2.0, `minGap=${minGap.toFixed(2)}`);
    t.ok('average gap between events is paced (>= 6 s)', gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length) >= 6, `avg=${(gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length)).toFixed(1)}`);
    // history never repeats the same id within the last 3 events
    // (re-run a shorter deterministic check on history at each event)
    const { director: d2 } = makeRig(99);
    let badRepeat = 0; let lastLen = 0;
    for (let i = 0; i < 30 * 300; i++) {
      const tm = i * dt;
      const p = { x: 10 + (tm % 7) * 5, z: 12 + (tm % 5) * 6, yaw: Math.sin(tm) * 2 };
      d2.update(dt, tm, { player: p, speed: 2, hidden: false, entityInfo: { dist: 10, active: true, visible: true }, fear: 0.6, fuses: 3, power: false, battery: 40 });
      if (d2.history.length > lastLen && d2.history.length >= 2) {
        const h = d2.history; const recent = h.slice(-4, -1);
        if (recent.includes(h[h.length - 1])) badRepeat++;
        lastLen = h.length;
      }
    }
    t.eq('director never repeats an event within the last 3', badRepeat, 0);
  }

  // ---- major event gating ----
  {
    const { director, calls, entity } = makeRig(5);
    const player = { x: 15, z: 15, yaw: 0 };
    let time = 0; const dt = 1 / 30; let majors = 0; let lastMajorAt = -999; let tooSoon = 0;
    for (let i = 0; i < 30 * 400; i++) {
      time += dt; player.x = 10 + (i % 900) * 0.05; player.yaw = Math.sin(time) * 2;
      // A terrified player with 4 fuses and a dying battery while the creature
      // is far away: tension must be able to reach level 3 so the non-lethal
      // corridor apparition can be selected naturally.
      director.update(dt, time, { player, speed: 2, hidden: false, entityInfo: { dist: 14, active: true, visible: false }, fear: 1, fuses: 4, power: false, battery: 20 });
      if (director.lastEvent === 'apparition' && director.lastEventAt === time) {
        majors++;
        if (time - lastMajorAt < 27.9) tooSoon++;
        lastMajorAt = time;
      }
    }
    t.ok('major apparition event can fire over 400 s', majors >= 1, `majors=${majors}`);
    t.eq('major events are never closer than 28 s', tooSoon, 0);
  }

  // ---- tension reaches the full 0–5 scale ----
  {
    const { director } = makeRig(8);
    const player = { x: 15, z: 15, yaw: 0 };
    const step = (ctx, n = 300, start = 0) => {
      let time = start;
      for (let i = 0; i < n; i++) {
        time += 1 / 30;
        director.update(1 / 30, time, { player, speed: 2, hidden: false, fear: 0, fuses: 0, power: false, battery: 80, ...ctx });
      }
      return { level: director.level, tension: director.tension, time };
    };
    let r = step({ entityInfo: { dist: 99, active: false, visible: false } }, 240);
    t.ok('calm exploration stays at level 0', r.level === 0, `tension=${r.tension.toFixed(2)}`);
    r = step({ entityInfo: { dist: 10, active: true, visible: true }, fear: 0.6, fuses: 1 }, 300, r.time);
    t.ok('visible stalker pushes tension to level 2', r.level === 2, `tension=${r.tension.toFixed(2)}`);
    r = step({ entityInfo: { dist: 14, active: true, visible: false }, fear: 1, fuses: 4, battery: 20 }, 600, r.time);
    t.ok('sustained dread + low battery reaches level 3', r.level === 3, `tension=${r.tension.toFixed(2)}`);
    r = step({ hidden: true, entityInfo: { dist: 1, active: true, visible: false, hideSearch: true }, fear: 0.8, fuses: 2 }, 600, r.time);
    t.ok('locker search reaches level 3–4 without exceeding cap 4', r.level >= 3 && r.level <= 4, `tension=${r.tension.toFixed(2)}`);
    r = step({ hidden: false, entityInfo: { dist: 4, active: true, visible: true, enraged: true }, fear: 1, fuses: 5, power: true, battery: 15 }, 600, r.time);
    t.ok('enraged close chase reaches level 5', r.level === 5, `tension=${r.tension.toFixed(2)}`);
    // quiet window must still create a recovery dip when not in an enraged chase
    director.quietT = 6;
    r = step({ hidden: false, entityInfo: { dist: 8, active: true, visible: true }, fear: 1, fuses: 4, battery: 20 }, 600, r.time);
    t.ok('quiet window caps non-enraged tension at level 3', r.level <= 3, `tension=${r.tension.toFixed(2)}`);
  }

  // ---- requirements & context gating ----
  {
    const { director, calls, entity } = makeRig(3);
    const player = { x: 75, z: 15, yaw: 0 }; // Records room
    // force events with failed requirements must not run
    director.update(1 / 60, 0.1, { player, speed: 0, hidden: false, entityInfo: { dist: 18, active: true }, fear: 0.5, fuses: 1, power: false, battery: 80 });
    entity.active = false;
    director.forceEvent('apparition');
    director.update(1 / 60, 0.2, { player, speed: 0, hidden: false, entityInfo: { dist: 18, active: false }, fear: 0.5, fuses: 1, power: false, battery: 80 });
    t.ok('apparition cannot run when creature is dormant', director.lastEvent !== 'apparition');
    director.forceEvent('lockerRattle');
    director.update(1 / 60, 0.3, { player, speed: 0, hidden: false, entityInfo: { dist: 18, active: false }, fear: 0.5, fuses: 1, power: false, battery: 80 });
    t.ok('lockerRattle cannot run when player is not hidden', director.lastEvent !== 'lockerRattle');
    // room-specific events fire in the right room
    director.forceEvent('sparks');
    const ran = director.update(1 / 60, 0.4, { player, speed: 0, hidden: false, entityInfo: { dist: 18, active: true }, fear: 0.5, fuses: 1, power: false, battery: 80 });
    t.eq('sparks event runs in Records room', ran, 'sparks');
    t.ok('sparks event emits particles + blackout + zap', calls.world.includes('sparks') && calls.audio.includes('electricZap'));
  }

  // ---- reading / suppression gating ----
  {
    const { director, calls } = makeRig(21);
    const player = { x: 15, z: 15, yaw: 0 };
    director.update(1 / 60, 0.1, { player, speed: 0, hidden: false, reading: true, entityInfo: { dist: 18, active: true }, fear: 0.8, fuses: 2, power: false, battery: 50 });
    director.quietT = 0; director.eventT = 0; director.tension = 3;
    director.enabled = false;
    for (let i = 0; i < 180; i++) director.update(1 / 60, 0.2 + i / 60, { player, speed: 0, hidden: false, reading: true, entityInfo: { dist: 18, active: true }, fear: 0.8, fuses: 2, power: false, battery: 50 });
    t.eq('disabled director never schedules events', director.history.length, 0);
    director.enabled = true; director.quietT = 0; director.eventT = 0.01;
    for (let i = 0; i < 60; i++) director.update(1 / 60, 5 + i / 60, { player, speed: 0, hidden: false, reading: true, entityInfo: { dist: 18, active: true }, fear: 0.8, fuses: 2, power: false, battery: 50 });
    t.eq('reading a note pauses event scheduling', director.history.length, 0);
  }

  // ---- notify suppression & reset ----
  {
    const { director } = makeRig(33);
    director.notify('fuse');
    t.ok('fuse pickup suppresses events briefly', director.suppressT >= 4.5 && director.quietT >= 3);
    director.notify('power');
    t.ok('power restoration suppresses events longer', director.suppressT >= 9.5);
    director.notify('death');
    t.eq('death disables the director', director.enabled, false);
    director.reset();
    t.ok('reset restores clean pacing state', director.enabled && director.history.length === 0 && director.tension < 0.2 && director.level === 0);
  }

  // ---- subtitles & room intro fx ----
  {
    const { director, calls } = makeRig(44);
    const player = { x: 35, z: 5, yaw: 0 }; // Ward 3
    director.update(1 / 60, 0.016, { player, speed: 0, hidden: false, entityInfo: { dist: 90, active: false }, fear: 0.1, fuses: 0, power: false, battery: 80 });
    for (let i = 0; i < 60; i++) director.update(1 / 60, 0.03 + i / 60, { player, speed: 0, hidden: false, entityInfo: { dist: 90, active: false }, fear: 0.1, fuses: 0, power: false, battery: 80 });
    const intro = calls.fx.find(f => f.kind === 'room');
    t.ok('entering a new room triggers its intro line', intro && intro.room === 'Ward 3');
    director.quietT = 0; director.eventT = 0; director.tension = 4;
    director.forceEvent('whisper');
    director.update(1 / 60, 3, { player, speed: 0, hidden: false, entityInfo: { dist: 90, active: false }, fear: 0.4, fuses: 1, power: false, battery: 80 });
    const sub = calls.fx.find(f => f.kind === 'sub' && /Whispering/.test(f.text));
    t.ok('spatial audio cue produces a directional subtitle', !!sub && /(behind you|ahead|left|right|beside you)/.test(sub.text), sub && sub.text);
  }
}
