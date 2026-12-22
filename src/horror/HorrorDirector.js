// ASHGROVE HORROR DIRECTOR
// Central pacing layer. It watches how the player moves, what they can see,
// how scared they are and what the creature is doing, then picks a suitable
// environmental / psychological event. It never creates unavoidable danger:
// every event is audio, a distant visual, a door, or a non-lethal apparition.
import { CELL, cellCenter } from '../map.js';

export const TENSION_NAMES = ['CALM', 'SUSPICION', 'UNEASE', 'DANGER', 'EXTREME FEAR', 'SURVIVAL CRISIS'];

const ROOM_LINES = {
  'Reception': 'The elevator is dead. The building is not.',
  'Ward 3': 'Someone is still breathing in here.',
  'Records': 'The files have been rearranged.',
  'Morgue': 'The drawers are empty. All of them.',
  'Generator Room': 'Five circuits. Five fuses. One door.',
  'Chapel Storage': 'The hymns have stopped.',
  'Pump Room': 'The water is warm.',
  'Boiler Room': 'Something moves inside the pipes.',
  'Cold Storage': 'It is colder in here than it should be.',
};

// Every key must match an event id in the catalogue below (verified by the
// director-unit test suite).
export const ROOM_BONUS = {
  'Morgue': { metalImpact: 1.6, gurney: 1.7, breathClose: 1.4 },
  'Chapel Storage': { whisper: 1.8, silence: 1.5, scream: 1.5, apparition: 1.3 },
  'Boiler Room': { steam: 2.0, metalImpact: 1.4, sparks: 1.2 },
  'Records': { objectShift: 1.7, whisper: 1.3, door: 1.2 },
  'Ward 3': { gurney: 1.3, distantSteps: 1.3, breathClose: 1.2 },
  'Generator Room': { sparks: 1.8, lights: 1.4, objectShift: 1.2 },
  'Cold Storage': { breathClose: 1.8, silence: 1.4 },
  'Reception': { silence: 1.4, lights: 1.2, distantSteps: 1.2 },
  'Pump Room': { steam: 1.3, metalImpact: 1.2, silence: 1.1 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const normAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export class HorrorDirector {
  constructor({ world, entity, audio, fx, rng = Math.random, difficultyScale = 1 }) {
    this.world = world;
    this.entity = entity;
    this.audio = audio;
    this.fx = fx || {};
    this.rng = rng;
    this.difficultyScale = difficultyScale;

    this.tension = 0.1;
    this.level = 0;
    this.quietT = 8;
    this.eventT = 7;
    this.suppressT = 0;
    this.enabled = true;

    this.lastMajor = -999;
    this.lastEvent = '';
    this.history = [];
    this.cooldowns = new Map();

    this.room = '';
    this.roomT = 0;
    this.roomsSeen = new Set();
    this.roomIntroPending = null;

    this.hesitation = 0;
    this.lookAround = 0;
    this.lastYaw = 0;
    this.turnAccum = 0;
    this.turnWindow = 0;
    this.hidden = false;
    this.playerSpeed = 0;
    this.forced = null;
    this.lastEventAt = -999;

    this.events = this._buildEvents();
  }

  setFX(fx) { this.fx = fx || {}; }
  setRng(rng) { this.rng = rng; }
  setDifficulty(scale) { this.difficultyScale = scale; }
  setEnabled(v) { this.enabled = !!v; }

  reset() {
    this.tension = 0.1; this.level = 0; this.quietT = 6; this.eventT = 9; this.suppressT = 0; this.enabled = true;
    this.lastMajor = -999; this.lastEvent = ''; this.history = []; this.cooldowns.clear();
    this.room = ''; this.prevRoom = null; this.roomT = 0; this.roomsSeen = new Set(); this.roomIntroPending = null;
    this.hesitation = 0; this.lookAround = 0; this.turnAccum = 0; this.turnWindow = 0; this.lastYaw = 0;
    this.forced = null; this.lastEventAt = -999; this._time = 0; this.hidden = false; this.hideSpot = null;
  }

  _sub(text, pos, ms = 2600) {
    if (this.fx.subtitle) this.fx.subtitle(text, ms);
  }

  _dirLabel(pos) {
    if (!pos || !this._player) return '';
    const p = this._player;
    const dx = pos.x - p.x, dz = pos.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const rx = -fz, rz = fx;
    const f = (dx * fx + dz * fz) / len;
    const r = (dx * rx + dz * rz) / len;
    if (Math.abs(f) > Math.abs(r)) return f > 0.35 ? 'ahead' : f < -0.35 ? 'behind you' : 'beside you';
    return r > 0 ? 'to your right' : 'to your left';
  }

  _randomPos(minD = 5, maxD = 12) {
    const p = this._player;
    if (!p) return null;
    for (let i = 0; i < 24; i++) {
      const a = this.rng() * Math.PI * 2;
      const d = minD + this.rng() * (maxD - minD);
      const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
      if (!this.world.isWallAt(x, z)) return { x, z };
    }
    return null;
  }

  _behindPos(minD = 4, maxD = 9) {
    const p = this._player;
    if (!p) return null;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (let i = 0; i < 12; i++) {
      const d = minD + this.rng() * (maxD - minD);
      const x = p.x - fx * d + (this.rng() - 0.5) * 1.6;
      const z = p.z - fz * d + (this.rng() - 0.5) * 1.6;
      if (!this.world.isWallAt(x, z)) return { x, z };
    }
    return null;
  }

  _aheadPos(minD = 6, maxD = 11) {
    const p = this._player;
    if (!p) return null;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (let d = maxD; d >= minD; d -= 0.7) {
      const x = p.x + fx * d, z = p.z + fz * d;
      if (!this.world.isWallAt(x, z) && this.world.hasLOS(p.x, p.z, x, z)) return { x, z };
    }
    return null;
  }

  _audioPos(pos, text, ms) {
    this._sub(`${text} — ${this._dirLabel(pos)}`, pos, ms);
  }

  _buildEvents() {
    return [
      {
        id: 'whisper', min: 1, max: 5, cd: 15, weight: 1.15, major: false,
        run: () => {
          const pos = this._randomPos(3, 10);
          this.audio.whisper(0, pos);
          this._audioPos(pos, 'Whispering', 2600);
        },
      },
      {
        id: 'distantSteps', min: 1, max: 4, cd: 17, weight: 1.1, major: false,
        run: () => {
          const pos = this.rng() < 0.55 ? this._behindPos(5, 10) : this._randomPos(5, 11);
          this.audio.distantSteps(pos);
          this._audioPos(pos, 'Slow footsteps', 3000);
        },
      },
      {
        id: 'metalImpact', min: 1, max: 4, cd: 19, weight: 0.9, major: false,
        run: () => {
          const pos = this._randomPos(4, 11);
          this.audio.metalImpact(pos);
          this._audioPos(pos, 'Metal clangs', 2500);
        },
      },
      {
        id: 'breathClose', min: 2, max: 5, cd: 30, weight: 0.7, major: false,
        run: () => {
          const pos = this._behindPos(0.8, 1.8);
          this.audio.breathClose(this.rng() < 0.5 ? -0.7 : 0.7, pos);
          this._sub('Breathing — right behind you', 3000);
        },
      },
      {
        id: 'silhouette', min: 2, max: 4, cd: 34, weight: 0.8, major: false,
        run: () => {
          const pos = this._aheadPos(7, 12);
          if (!pos) return false;
          if (this.fx.silhouette) this.fx.silhouette(pos, 1.5);
          this.audio.whoosh(0, 0.18, pos);
          this._sub('A figure at the end of the corridor', 3000);
        },
      },
      {
        id: 'shadowPass', min: 2, max: 4, cd: 32, weight: 0.75, major: false,
        run: () => {
          if (this.fx.shadowPass) this.fx.shadowPass();
          this.audio.whisper(-0.8, this._randomPos(2, 6));
          this._sub('Something crosses the wall', 2800);
        },
      },
      {
        id: 'lights', min: 1, max: 4, cd: 22, weight: 0.9, major: false,
        run: () => {
          this.world.flickerSome();
          this.audio.electricZap(this._randomPos(2, 7));
          this._sub('The lights stutter', 2200);
        },
      },
      {
        id: 'door', min: 1, max: 4, cd: 26, weight: 0.8, major: false,
        run: () => {
          const door = this.world.randomDoorAwayFrom(this._player.x, this._player.z, 5);
          if (!door) return false;
          this.world.toggleDoor(door);
          this.audio.doorCreak({ x: door.x, z: door.z });
          this._sub('A door moves — somewhere close', 2800);
        },
      },
      {
        id: 'objectShift', min: 1, max: 3, cd: 38, weight: 0.65, major: false,
        run: () => {
          const moved = this.world.shiftPropNear(this._player.x, this._player.z, 4, 10);
          if (!moved) return false;
          this.audio.metalDrag({ x: moved.x, z: moved.z });
          this._sub('Something drags across the floor', 2800);
        },
      },
      {
        id: 'falseSteps', min: 2, max: 5, cd: 28, weight: 0.8, major: false,
        run: () => {
          this.audio.footstepsBehind(0.65);
          this._sub('Footsteps behind you', 2800);
        },
      },
      {
        id: 'scream', min: 2, max: 5, cd: 46, weight: 0.5, major: false,
        run: () => {
          const pos = this._randomPos(10, 20);
          this.audio.distantScream(pos);
          this._audioPos(pos, 'A scream', 3200);
        },
      },
      {
        id: 'steam', min: 1, max: 3, cd: 25, weight: 0.8, major: false,
        requires: () => ['Boiler Room', 'Generator Room', 'Pump Room'].includes(this.room),
        run: () => {
          const pos = this._randomPos(3, 8);
          this.world.steamBurst(pos.x, pos.z);
          this.audio.steam(pos);
          this._sub('Steam bursts from a pipe', 2600);
        },
      },
      {
        id: 'sparks', min: 1, max: 4, cd: 28, weight: 0.7, major: false,
        requires: () => ['Generator Room', 'Records', 'Boiler Room'].includes(this.room),
        run: () => {
          const pos = this._randomPos(2, 6);
          this.world.sparkBurst(pos.x, pos.z);
          this.world.blackout(0.35);
          this.audio.electricZap(pos);
          this._sub('Sparks jump from the wiring', 2400);
        },
      },
      {
        id: 'gurney', min: 1, max: 3, cd: 30, weight: 0.7, major: false,
        requires: () => ['Morgue', 'Ward 3', 'Cold Storage'].includes(this.room),
        run: () => {
          const moved = this.world.shiftPropNear(this._player.x, this._player.z, 3, 9);
          const pos = moved || this._randomPos(3, 8);
          this.audio.gurneyWheel(pos);
          this._audioPos(pos, 'A gurney rolls', 2800);
        },
      },
      {
        id: 'silence', min: 0, max: 3, cd: 34, weight: 0.6, major: false,
        run: () => {
          this.audio.silence(4.2);
          this._sub('The building goes quiet', 2400);
          this.quietT = Math.max(this.quietT, 4.5);
        },
      },
      {
        id: 'apparition', min: 3, max: 4, cd: 65, weight: 0.55, major: true,
        requires: () => this.entity.active && !this.entity.enraged && this.entity.info.dist > 13 && !this.hidden,
        run: () => {
          const p = this._player;
          const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
          const ok = this.entity.apparitionInView(p.x, p.z, { x: fx, z: fz }, 10);
          if (!ok) return false;
          this.audio.stinger();
          this._sub('It is standing in the corridor', 3000);
        },
      },
      {
        id: 'lockerRattle', min: 1, max: 5, cd: 20, weight: 1.4, major: false,
        requires: () => this.hidden,
        run: () => {
          const spot = this.hideSpot;
          if (!spot) return false;
          this.audio.lockerRattle({ x: spot.x, z: spot.z });
          this._sub(spot.kind === 'bed' ? 'Something brushes the bedframe' : 'Something taps the locker', 2800);
        },
      },
    ];
  }

  _eventWeight(ev) {
    let w = ev.weight;
    const bonus = ROOM_BONUS[this.room];
    if (bonus && bonus[ev.id]) w *= bonus[ev.id];
    if (ev.id === 'breathClose' && this.lookAround > 0.6) w *= 1.4;
    if (ev.id === 'falseSteps' && this.lookAround > 0.6) w *= 1.6;
    if (ev.id === 'silhouette' && this.hesitation > 1) w *= 1.4;
    if (ev.id === 'silence' && this.level >= 3) w *= 1.3;
    return w;
  }

  _canRun(ev) {
    if (!this.enabled || this.suppressT > 0) return false;
    if (this.level < ev.min || this.level > ev.max) return false;
    if (ev.requires && !ev.requires()) return false;
    if ((this.cooldowns.get(ev.id) || 0) > 0) return false;
    if (this.history.slice(-3).includes(ev.id)) return false;
    if (ev.major && (this._time - this.lastMajor) < 28 * this.difficultyScale) return false;
    return true;
  }

  update(dt, time, ctx) {
    this._time = time;
    this._player = ctx.player;
    this.hidden = !!ctx.hidden;
    this.hideSpot = ctx.hideSpot || null;
    this.playerSpeed = ctx.speed || 0;
    this.suppressT = Math.max(0, this.suppressT - dt);
    this.quietT = Math.max(0, this.quietT - dt);
    for (const [k, v] of this.cooldowns) {
      if (v > 0) this.cooldowns.set(k, Math.max(0, v - dt));
    }

    // ---- room tracking / intro ----
    const room = this.world.roomAt(ctx.player.x, ctx.player.z);
    if (room !== this.room) {
      this.prevRoom = this.room;
      this.room = room;
      this.roomT = 0;
      if (!this.roomsSeen.has(room) && ROOM_LINES[room]) {
        this.roomsSeen.add(room);
        this.roomIntroPending = { room, t: 0.8 };
      }
    } else {
      this.roomT += dt;
    }
    if (this.roomIntroPending) {
      this.roomIntroPending.t -= dt;
      if (this.roomIntroPending.t <= 0) {
        const line = ROOM_LINES[this.roomIntroPending.room];
        if (this.fx.roomIntro) this.fx.roomIntro(this.roomIntroPending.room, line);
        this.roomIntroPending = null;
      }
    }

    // ---- behaviour observation ----
    const yawDelta = normAngle(ctx.player.yaw - this.lastYaw);
    this.lastYaw = ctx.player.yaw;
    this.turnAccum += Math.abs(yawDelta);
    this.turnWindow += dt;
    if (this.turnWindow >= 1.5) {
      this.lookAround = clamp(this.turnAccum / 2.4, 0, 1);
      this.turnAccum = 0;
      this.turnWindow = 0;
    }
    if (this.playerSpeed < 0.35 && !this.hidden && !ctx.reading) this.hesitation += dt;
    else this.hesitation = Math.max(0, this.hesitation - dt * 0.7);
    this.hesitation = clamp(this.hesitation, 0, 4);

    // ---- tension ----
    const info = ctx.entityInfo || {};
    const danger = info.active ? clamp(1 - info.dist / 22, 0, 1) : 0;
    const seeEntity = info.visible ? clamp(1 - info.dist / 26, 0, 1) : 0;
    // Full 0–5 scale: calm exploration sits near 0–1, a visible stalker pushes
    // 2, sustained dread / a locker search reaches 3–4, and the enraged endgame
    // chase reaches 5.
    let target = 0.12
      + (ctx.fear || 0) * 1.5
      + danger * 1.5
      + seeEntity * 0.4
      + (info.enraged ? 1.6 : 0)
      + (info.hideSearch ? 1.0 : 0)
      + (ctx.fuses || 0) * 0.11
      + (ctx.power ? 0.5 : 0)
      + (ctx.battery < 25 ? 0.3 : 0)
      + (this.hidden ? 0.2 : 0);
    // Deliberate recovery windows: never park the player at max intensity
    // unless an enraged creature is actively closing in.
    if (this.quietT > 0) {
      target *= 0.92;
      if (!(info.enraged && danger > 0.4)) target = Math.min(target, 3.2);
    }
    let cap = 3;
    if (danger > 0.55) cap = 4;
    if (info.enraged && info.dist < 11) cap = 5;
    target = clamp(Math.min(target, cap), 0, 5);
    this.tension += (target - this.tension) * Math.min(1, dt * 0.45);
    this.level = clamp(Math.round(this.tension), 0, 5);

    // ---- forced event (debug/tests) ----
    if (this.forced) {
      const id = this.forced;
      this.forced = null;
      const ev = this.events.find(e => e.id === id);
      if (ev) {
        const allowed = !ev.requires || ev.requires();
        const ran = allowed && ev.run() !== false;
        if (ran) {
          this.lastEvent = id;
          this.lastEventAt = time;
          this.history.push(id);
          if (this.history.length > 8) this.history.shift();
          this.cooldowns.set(id, ev.cd);
          if (ev.major) { this.lastMajor = time; this.quietT = Math.max(this.quietT, 8); }
        }
        return this.lastEvent;
      }
    }

    // ---- event scheduling ----
    if (!this.enabled || ctx.reading || this.suppressT > 0) return this.lastEvent;
    this.eventT -= dt;
    if (this.quietT > 0 || this.eventT > 0) return this.lastEvent;
    if (this.tension < 1) {
      this.eventT = 8 + this.rng() * 8;
      return this.lastEvent;
    }
    const pool = this.events.filter(ev => this._canRun(ev));
    if (!pool.length) {
      this.eventT = 2 + this.rng() * 3;
      return this.lastEvent;
    }
    let total = 0;
    for (const ev of pool) total += this._eventWeight(ev);
    let pick = this.rng() * total;
    let chosen = pool[pool.length - 1];
    for (const ev of pool) {
      pick -= this._eventWeight(ev);
      if (pick <= 0) { chosen = ev; break; }
    }
    const ran = chosen.run() !== false;
    if (ran) {
      this.lastEvent = chosen.id;
      this.lastEventAt = time;
      this.history.push(chosen.id);
      if (this.history.length > 8) this.history.shift();
      this.cooldowns.set(chosen.id, chosen.cd * (1 / Math.max(0.8, this.difficultyScale)));
      if (chosen.major) {
        this.lastMajor = time;
        this.quietT = Math.max(this.quietT, 12 + this.rng() * 7);
        this.eventT = 8 + this.rng() * 5;
      } else {
        this.quietT = Math.max(this.quietT, 2.5 + this.rng() * 3.5);
        this.eventT = Math.max(2.2, 5.5 + this.rng() * 4.5 - this.tension * 0.4);
      }
    } else {
      this.eventT = 1.5;
    }
    return this.lastEvent;
  }

  notify(kind) {
    if (kind === 'fuse') { this.suppressT = Math.max(this.suppressT, 5); this.quietT = Math.max(this.quietT, 3.5); }
    else if (kind === 'power') { this.suppressT = Math.max(this.suppressT, 10); this.quietT = Math.max(this.quietT, 6); }
    else if (kind === 'scare') { this.suppressT = Math.max(this.suppressT, 4); this.quietT = Math.max(this.quietT, 5); }
    else if (kind === 'hide') { this.quietT = Math.max(this.quietT, 2.5); }
    else if (kind === 'death') { this.enabled = false; }
    else if (kind === 'reading') { this.quietT = Math.max(this.quietT, 2); }
  }

  forceEvent(id) {
    this.forced = id;
    return id;
  }

  debug() {
    return {
      tension: this.tension, level: this.level, name: TENSION_NAMES[this.level],
      room: this.room, lastEvent: this.lastEvent, quietT: this.quietT,
      eventT: this.eventT, suppressT: this.suppressT,
      cooldowns: Object.fromEntries(this.cooldowns),
    };
  }
}
