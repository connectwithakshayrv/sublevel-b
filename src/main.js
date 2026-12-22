import * as THREE from 'three';
import { CELL, cellCenter } from './map.js';
import { buildWorld } from './world.js';
import { Entity } from './entity.js';
import { AudioEngine } from './audio.js';
import { createPostFX } from './postfx.js';
import { drawJumpscareFace } from './face.js';
import { HorrorDirector } from './horror/HorrorDirector.js';
import { loadSettings, saveSettings, SettingsPanel, mulberry32, dailySeed, DIFFICULTIES } from './settings.js';
import {
  buildRunReport, computeReportBadges, shareRunReport, copyTextRobust, renderShareCard,
  downloadCanvasPng, shareCardFilename, parseChallengeParams, isPublicUrl, normalizePublicUrl, effectivePublicUrl,
} from './share.js';

// Compile-time dev/test switch. Production builds are compiled with
// __DEV_HOOKS__=false so the test surface below is folded away and removed
// from the bundle entirely; dev/test builds use __DEV_HOOKS__=true.
/* global __DEV_HOOKS__ */

const $ = (id) => document.getElementById(id);
const canvas = $('c'), faceCanvas = $('face'), staticEl = $('static'), hideOverlay = $('hideOverlay');
const ui = {
  hud: $('hud'), title: $('screen-title'), pause: $('screen-pause'), dead: $('screen-dead'), win: $('screen-win'),
  loading: $('loading'), fuseCount: $('fuseCount'), pips: [...document.querySelectorAll('#fusePips i')],
  objective: $('objectiveText'), batteryFill: $('batteryFill'), staminaFill: $('staminaFill'),
  breathWrap: $('breathWrap'), breathFill: $('breathFill'), hideHint: $('hideHint'),
  prompt: $('prompt'), message: $('message'), subtitle: $('subtitle'),
  roomBanner: $('roomBanner'), roomLabel: $('roomLabel'), notesLabel: $('notesLabel'),
  deadSub: $('deadSub'), winSub: $('winSub'), deadStats: $('deadStats'), winStats: $('winStats'),
  deadBadges: $('deadBadges'), winBadges: $('winBadges'), winCardName: $('winCardName'),
  shareStatus: { dead: $('shareStatus-dead'), win: $('shareStatus-win') },
  challengeLine: { dead: $('challengeLine-dead'), win: $('challengeLine-win') },
  shareFallback: { dead: $('shareFallback-dead'), win: $('shareFallback-win') },
  notePanel: $('notePanel'), noteTitle: $('noteTitle'), noteBody: $('noteBody'),
  titleRecords: $('titleRecords'), titleRunOpts: $('titleRunOpts'),
};

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 70);
camera.rotation.order = 'YXZ';
scene.add(camera);

const world = buildWorld(scene);
const entity = new Entity(scene, world);
const audio = new AudioEngine();
const postfx = createPostFX(renderer, scene, camera);
if (__DEV_HOOKS__) { window.renderer = renderer; window.scene = scene; window.camera = camera; }

// ---------- lights ----------
const flashlight = new THREE.SpotLight(0xfff0d0, 0, 27, 0.56, 0.68, 1.5);
flashlight.castShadow = true;
flashlight.shadow.mapSize.set(1024, 1024);
flashlight.shadow.camera.near = 0.25; flashlight.shadow.camera.far = 26;
flashlight.shadow.bias = -0.0006; flashlight.shadow.normalBias = 0.035;
flashlight.position.set(0.16, -0.14, 0);
const flashTarget = new THREE.Object3D(); flashTarget.position.set(0.16, -0.14, -6);
camera.add(flashlight); camera.add(flashTarget); flashlight.target = flashTarget;
const fill = new THREE.PointLight(0xffd8b0, 0.5, 3.4, 2); fill.position.set(0, 0.12, 0.12); camera.add(fill);
const ambientLight = new THREE.AmbientLight(0x1a2634, 0.26);
scene.add(ambientLight);

const HELP_SENS = 0.0022;
const DIFFICULTY_KEYS = Object.keys(DIFFICULTIES);

// ---------- persistent records & lore ----------
const loadJSON = (k, fb) => { try { const r = localStorage.getItem(k); return r ? { ...fb, ...JSON.parse(r) } : { ...fb }; } catch { return { ...fb }; } };
const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const REC_KEY = 'sublevelb.records.v1', LORE_KEY = 'sublevelb.lore.v1';
let records = loadJSON(REC_KEY, { runs: 0, escapes: 0, deaths: 0, fastest: null, fastestByDiff: {}, bestDeathFuses: 0 });
let lore = loadJSON(LORE_KEY, { notes: [], sigils: [] });
if (!Array.isArray(lore.notes)) lore.notes = [];
if (!Array.isArray(lore.sigils)) lore.sigils = [];
if (!records.fastestByDiff) records.fastestByDiff = {};

// ---------- markers ----------
function findCell(ch) {
  for (let y = 0; y < world.H; y++) for (let x = 0; x < world.W; x++) if (world.grid[y][x] === ch) return [x, y];
  return [1, 1];
}
const startCell = findCell('S'), entityCell = findCell('A');
const startPos = cellCenter(startCell[0], startCell[1]);

// ---------- state ----------
let state = 'title'; // title | playing | paused | dead | win
let fusesCollected = 0, power = false;
let time = 0, runT = 0, fear = 0, glitchPulse = 0, redPulse = 0, flickerT = 0, flashT = 26, ambT = 8;
let hiddenAdapt = 0;
let winTimer = -1, winTwisted = false, winTwistShown = false, winCardShown = false, winWhite = 0;
let winStart = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
let silhouetteT = 0, strainWarnT = 0, encounterLatched = false;
let reading = false, readingNote = null;
let msgTimer = null, subTimer = null, bannerTimer = null, faceTimer = null, readingTimer = null;
const timers = new Set();
const player = {
  x: startPos.x, z: startPos.z, yaw: 0, pitch: 0, radius: 0.42, eye: 1.66,
  stamina: 100, battery: 82, lightOn: true, bobPhase: 0, stepDist: 0,
  breath: 1, breathLocked: false, holdingBreath: false,
  hidden: false, hideSpot: null, hideYaw: 0, hiddenSavedLight: false,
};
const keys = new Set();
let dragging = false;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth01 = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
const fmtTime = (t) => {
  if (t == null || !isFinite(t)) return '—';
  const m = Math.floor(t / 60), sec = Math.floor(t % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

// ---------- settings ----------
// A challenge link (?challenge=1&seed=…&difficulty=…&nb=1&sr=1) recreates the
// exact run configuration; it is parsed once and applied to settings + runs.
const urlChallenge = parseChallengeParams(typeof location !== 'undefined' ? location.search : '');
const settings = loadSettings();
if (urlChallenge) {
  settings.difficulty = urlChallenge.difficulty;
  settings.dailySeed = true;
  settings.noBatteries = urlChallenge.noBatteries;
  settings.speedrun = urlChallenge.speedrun;
}
let mods = DIFFICULTIES[urlChallenge ? urlChallenge.difficulty : settings.difficulty] || DIFFICULTIES.normal;
const run = { difficulty: 'normal', dailySeed: false, noBatteries: false, speedrun: false, seed: 0, notes: 0, sigils: 0, stats: null, challenge: !!urlChallenge };
const newStats = () => ({ time: 0, fuses: 0, notes: 0, sigils: 0, hides: 0, batteries: 0, encounters: 0, powerAt: -1 });
let stats = newStats();
const appliedGfx = { quality: null, shadows: null };

// ---------- survival report sharing (client-side only) ----------
const result = { won: false, report: null };
// Public base: configured canonical URL when available, else the real deployed
// origin. Loopback/LAN/.local origins are rejected, so local dev keeps sharing
// working without ever presenting localhost as a public game URL.
const pageOrigin = typeof location !== 'undefined' && location.origin ? location.origin : '';
let deployPublicUrl = effectivePublicUrl('', pageOrigin);
(async function loadDeployConfig() {
  // Runtime deployment config next to index.html. Empty/invalid/local URLs fall
  // back to the page origin when that origin is itself public.
  try {
    const res = await fetch('./deploy-config.json', { cache: 'no-store' });
    if (res.ok) {
      const cfg = await res.json();
      deployPublicUrl = effectivePublicUrl(cfg && cfg.publicUrl, pageOrigin);
    }
  } catch { /* optional config: keep configured/fallback public URL */ }
  if (result.report) refreshReport(result.won, { clearStatus: false });
})();

function applyGraphics(s, force = false) {
  const cap = s.quality === 'low' ? 0.75 : s.quality === 'medium' ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  if (force || appliedGfx.quality !== s.quality) {
    appliedGfx.quality = s.quality;
    renderer.setPixelRatio(cap);
    renderer.setSize(window.innerWidth, window.innerHeight);
    postfx.setSize(window.innerWidth, window.innerHeight);
  }
  if (force || appliedGfx.shadows !== s.shadows) {
    appliedGfx.shadows = s.shadows;
    const on = s.shadows !== 'off';
    renderer.shadowMap.enabled = on;
    renderer.shadowMap.needsUpdate = true;
    flashlight.castShadow = on;
    const size = s.shadows === 'low' ? 512 : 1024;
    if (flashlight.shadow.mapSize.x !== size) {
      flashlight.shadow.mapSize.set(size, size);
      if (flashlight.shadow.map) { flashlight.shadow.map.dispose(); flashlight.shadow.map = null; }
    }
    scene.traverse(o => {
      if (o.isMesh && o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) if (m) m.needsUpdate = true;
      }
    });
  }
}

// ---------- UI helpers ----------
function later(fn, ms) {
  const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
  timers.add(id);
  return id;
}
function cancelLater(id) {
  if (id == null) return;
  clearTimeout(id); timers.delete(id);
}
function clearTimers() {
  for (const id of timers) clearTimeout(id);
  timers.clear();
  msgTimer = subTimer = bannerTimer = faceTimer = readingTimer = null;
}
function msg(text, dur = 3600, cls = '') {
  ui.message.textContent = text;
  ui.message.className = 'show ' + cls;
  cancelLater(msgTimer);
  msgTimer = later(() => { ui.message.className = cls; msgTimer = null; }, dur);
}
function subtitle(text, ms = 2600) {
  if (!settings.subtitles) return;
  ui.subtitle.textContent = text;
  ui.subtitle.classList.add('show');
  cancelLater(subTimer);
  subTimer = later(() => { ui.subtitle.classList.remove('show'); subTimer = null; }, ms);
}
function roomIntro(name, line) {
  ui.roomBanner.querySelector('.rn').textContent = name.toUpperCase();
  ui.roomBanner.querySelector('.rl').textContent = line || '';
  ui.roomBanner.classList.add('show');
  cancelLater(bannerTimer);
  bannerTimer = later(() => { ui.roomBanner.classList.remove('show'); bannerTimer = null; }, 3800);
}
function updateHud() {
  ui.fuseCount.textContent = `FUSES ${fusesCollected} / 5`;
  ui.pips.forEach((p, i) => p.classList.toggle('on', i < fusesCollected));
  ui.notesLabel.textContent = `NOTES ${stats.notes} / 8` + (stats.sigils ? ` · ECHOES ${stats.sigils} / 2` : '');
  if (power) ui.objective.textContent = 'RUN. The elevator is live. Return to the reception elevator.';
  else if (fusesCollected >= 5) ui.objective.textContent = 'Insert the fuses at the breaker — Generator Room, centre of the facility.';
  else if (fusesCollected > 0) ui.objective.textContent = 'Find the remaining fuses. It only moves in the dark — keep your beam on it.';
  else ui.objective.textContent = 'The elevator is dead. Find 5 fuses, restore the breaker in the generator room, and come back.';
}
function showScreen(name) {
  for (const k of ['title', 'pause', 'dead', 'win']) ui[k].classList.toggle('hidden', k !== name);
  ui.hud.classList.toggle('hidden', name !== null);
}
function updateTitleMeta() {
  const active = urlChallenge || settings;
  const d = DIFFICULTIES[active.difficulty] || DIFFICULTIES.normal;
  const opts = [d.label];
  if (urlChallenge) opts.push(`DAILY #${urlChallenge.seed}`);
  else if (settings.dailySeed) opts.push('DAILY SEED');
  if (active.noBatteries) opts.push('NO BATTERIES');
  if (active.speedrun) opts.push('SPEEDRUN');
  if (urlChallenge) opts.push('CHALLENGE LINK');
  if (settings.reducedFlashing) opts.push('REDUCED FLASHING');
  ui.titleRunOpts.textContent = 'NEXT RUN: ' + opts.join(' · ');
  ui.titleRecords.textContent = `ESCAPES ${records.escapes} / RUNS ${records.runs} · FASTEST ${fmtTime(records.fastest)} · ARCHIVE ${lore.notes.length}/8 NOTES · ${lore.sigils.length}/2 ECHOES`;
}

function applySettings(s, key = '') {
  saveSettings(s);
  audio.setVolumes({ master: s.master, ambience: s.ambience, sfx: s.sfx, creature: s.creature });
  postfx.enabled = !!s.postfx;
  postfx.setCalm(!!s.reducedFlashing);
  document.body.classList.toggle('reduced-flash', !!s.reducedFlashing);
  if (!s.subtitles) { cancelLater(subTimer); subTimer = null; ui.subtitle.classList.remove('show'); }
  if (key === 'quality' || key === 'shadows' || key === 'init') applyGraphics(s, key === 'init');
  updateTitleMeta();
}

const settingsPanel = new SettingsPanel({
  getSettings: () => settings,
  onChange: (s, key) => applySettings(s, key),
  onClose: () => { audio.uiClick(); },
});

// ---------- jumpscare / face flashes ----------
function faceFlash(ms = 110, loud = false) {
  const reduced = !!settings.reducedFlashing;
  drawJumpscareFace(faceCanvas, reduced ? 0.85 : loud ? 1.5 : 1.0);
  faceCanvas.classList.add('active');
  glitchPulse = Math.max(glitchPulse, reduced ? 0.15 : loud ? 1 : 0.7);
  if (loud) audio.jumpscare(); else audio.stinger();
  cancelLater(faceTimer);
  faceTimer = later(() => { faceCanvas.classList.remove('active'); faceTimer = null; }, reduced ? ms * 1.6 : ms);
}

// ---------- apparition silhouette (Director visual) ----------
const silhouette = (() => {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x020203 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.15, 7), mat); torso.position.y = 1.45; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), mat); head.position.y = 2.2; g.add(head);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 1.3, 5), mat); arm.position.set(sx * 0.34, 1.35, 0); arm.rotation.z = sx * 0.1; g.add(arm);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 1.0, 5), mat); leg.position.set(sx * 0.1, 0.5, 0); g.add(leg);
  }
  g.visible = false; scene.add(g);
  return g;
})();

const fx = {
  subtitle,
  roomIntro,
  silhouette(pos, dur = 1.5) {
    silhouette.position.set(pos.x, 0, pos.z);
    silhouette.rotation.y = Math.atan2(player.x - pos.x, player.z - pos.z);
    silhouette.visible = true; silhouetteT = dur;
  },
  // Director event id "shadowPass": a screen-space wall-flicker scare (post-FX
  // glitch pulse + light flicker + whoosh). It does not render a shadow map.
  shadowPass() {
    glitchPulse = Math.max(glitchPulse, settings.reducedFlashing ? 0.12 : 0.55);
    world.flickerSome();
    audio.whoosh(0, 0.2);
  },
};

const director = new HorrorDirector({ world, entity, audio, fx, rng: Math.random, difficultyScale: 1 });
world.onPropsChanged = () => entity.rebuildNav();

// ---------- hiding spots (lockers) ----------
const hideSpots = world.props.filter(p => p.type === 'locker').map(p => {
  const fx = Math.sin(p.rotY), fz = Math.cos(p.rotY);
  return { prop: p, x: p.x, z: p.z, fx, fz, ax: p.x + fx * 0.72, az: p.z + fz * 0.72, baseYaw: Math.atan2(-fx, -fz), occupied: false };
});
function findNearbyLocker() {
  let best = null, bd = 1.38;
  for (const s of hideSpots) {
    if (s.occupied) continue;
    const dx = player.x - s.x, dz = player.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d > bd) continue;
    if ((dx * s.fx + dz * s.fz) / Math.max(0.01, d) < 0.2) continue;
    best = s; bd = d;
  }
  return best;
}

// ---------- pointer lock ----------
function lockPointer() {
  try {
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    }
  } catch { /* pointer lock unavailable: drag-look fallback still works */ }
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && state === 'playing' && !reading) pauseGame();
});
document.addEventListener('mousemove', (e) => {
  if (state !== 'playing' || reading || settingsPanel.isOpen) return;
  const locked = document.pointerLockElement === canvas;
  if (!(locked || dragging)) return;
  const sens = HELP_SENS * (Number(settings.sensitivity) || 1);
  if (player.hidden && player.hideSpot) {
    const b = player.hideSpot.baseYaw;
    player.hideYaw = clamp(player.hideYaw - e.movementX * sens, b - 0.6, b + 0.6);
    player.yaw = player.hideYaw;
    player.pitch = clamp(player.pitch - e.movementY * sens, -0.55, 0.55);
  } else {
    player.yaw -= e.movementX * sens;
    player.pitch = clamp(player.pitch - e.movementY * sens, -1.32, 1.32);
  }
});
canvas.addEventListener('mousedown', () => {
  if (state !== 'playing' || reading) return;
  dragging = true;
  if (document.pointerLockElement !== canvas) lockPointer();
});
window.addEventListener('mouseup', () => { dragging = false; });
canvas.addEventListener('click', () => { if (state === 'playing' && !reading && document.pointerLockElement !== canvas) lockPointer(); });

// ---------- input ----------
const PREVENT = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'ShiftLeft', 'ControlLeft'];
window.addEventListener('keydown', (e) => {
  if (settingsPanel.isOpen) {
    // Leave Tab/Space/arrow keys to the focused form control; only Escape is
    // handled by the game while the panel is open.
    if (e.code === 'Escape' && !e.repeat) { e.preventDefault(); settingsPanel.close(); }
    return;
  }
  if (PREVENT.includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (state === 'playing' && reading) {
    if (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') closeNote();
    return;
  }
  keys.add(e.code);
  if (state === 'playing') {
    if (e.code === 'KeyF') toggleFlashlight();
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyP') pauseGame();
    if (e.code === 'Escape' && document.pointerLockElement !== canvas) pauseGame();
  } else if (state === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
    resumeGame();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ---------- gameplay actions ----------
function toggleFlashlight() {
  if (state !== 'playing' || reading) return;
  if (player.hidden) { msg('Not while you are hiding.', 1400); return; }
  if (player.battery <= 0) { audio.flashlightClick(); msg('The battery is dead.', 1800); return; }
  player.lightOn = !player.lightOn;
  audio.flashlightClick();
}
function camDirH() { return { x: -Math.sin(player.yaw), z: -Math.cos(player.yaw) }; }
function panTo(x, z) {
  const dx = x - player.x, dz = z - player.z;
  const d = Math.hypot(dx, dz) || 1;
  return clamp((dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / Math.max(1.2, d), -1, 1);
}

function enterHide(spot) {
  if (!spot || spot.occupied || state !== 'playing') return;
  player.hidden = true; player.hideSpot = spot; spot.occupied = true;
  player.hiddenSavedLight = player.lightOn; player.lightOn = false;
  player.hideYaw = spot.baseYaw; player.yaw = spot.baseYaw; player.pitch = 0;
  player.x = spot.x + spot.fx * 0.05; player.z = spot.z + spot.fz * 0.05;
  player.breath = 1; player.breathLocked = false; player.holdingBreath = false; player.stepDist = 0;
  stats.hides++;
  hideOverlay.classList.add('active');
  ui.breathWrap.classList.add('show'); ui.hideHint.classList.add('show');
  ui.prompt.classList.remove('show');
  audio.doorCreak({ x: spot.x, z: spot.z }); audio.breathHold(true);
  // If it watched you climb in, it will come for the locker.
  if (entity.active && !entity.enraged && entity.seenPlayer) entity.noticeHide(spot, true);
  director.notify('hide');
  msg('HOLD [CTRL] TO HOLD BREATH. Do not gasp.', 3200);
}
function exitHide() {
  const spot = player.hideSpot;
  if (!spot) return;
  // Do not let the player step out mid-rattle.
  const rattling = entity.state === 'searching' && entity.hideTarget && Math.hypot(entity.x - spot.x, entity.z - spot.z) < 2.3;
  if (rattling) { msg('Not yet. It is still out there.', 1500); return; }
  player.hidden = false; spot.occupied = false; player.hideSpot = null;
  player.lightOn = player.hiddenSavedLight && player.battery > 0;
  player.x = spot.ax; player.z = spot.az; player.holdingBreath = false;
  hideOverlay.classList.remove('active');
  ui.breathWrap.classList.remove('show'); ui.hideHint.classList.remove('show');
  audio.breathHold(false);
  if (player.lightOn) audio.flashlightClick();
  entity.hideTarget = null; entity.hideSearchT = 0; entity.hideFound = false;
  if (entity.active && Math.hypot(entity.x - player.x, entity.z - player.z) < 5.5) entity.hearNoise(player.x, player.z, 0.8, 'exit');
  msg('You slip back out.', 1400);
}

function openNote(note) {
  if (!note || note.taken || state !== 'playing') return;
  note.taken = true; note.grp.visible = false;
  reading = true; readingNote = note; keys.clear();
  ui.noteTitle.textContent = note.title; ui.noteBody.textContent = note.body;
  ui.notePanel.classList.remove('hidden');
  audio.paper(); audio.heartbeat(0); director.notify('reading');
  stats.notes++;
  if (!lore.notes.includes(note.id)) { lore.notes.push(note.id); saveJSON(LORE_KEY, lore); }
  cancelLater(readingTimer);
  readingTimer = later(() => { if (reading) closeNote(); }, 16000);
  updateHud();
}
function openSigil(s) {
  if (!s || s.taken || state !== 'playing') return;
  s.taken = true; s.grp.visible = false;
  stats.sigils++;
  if (!lore.sigils.includes(s.id)) { lore.sigils.push(s.id); saveJSON(LORE_KEY, lore); }
  glitchPulse = Math.max(glitchPulse, settings.reducedFlashing ? 0.15 : 0.5);
  audio.sigil();
  reading = true; readingNote = s; keys.clear();
  ui.noteTitle.textContent = s.name;
  ui.noteBody.textContent = s.lore + `\n\n— Hidden memory recovered (${stats.sigils} / 2 this run).`;
  ui.notePanel.classList.remove('hidden');
  audio.heartbeat(0); director.notify('reading');
  cancelLater(readingTimer);
  readingTimer = later(() => { if (reading) closeNote(); }, 16000);
  updateHud();
}
function closeNote() {
  if (!reading) return;
  reading = false; readingNote = null;
  ui.notePanel.classList.add('hidden');
  cancelLater(readingTimer); readingTimer = null;
  audio.uiClick();
}

function getInteraction() {
  const near = (o, r) => Math.hypot(o.x - player.x, o.z - player.z) < r;
  for (const n of world.interactables.notes) if (!n.taken && near(n, 1.5)) return { type: 'note', obj: n, html: '<b>[E]</b> READ NOTE' };
  for (const s of world.interactables.sigils) {
    if (!s.taken && near(s, 1.5)) return { type: 'sigil', obj: s, html: (player.lightOn && player.battery > 0) ? '<b>[E]</b> RECOVER ECHO' : 'SOMETHING IS CARVED HERE' };
  }
  for (const f of world.interactables.fuses) if (!f.taken && near(f, 1.8)) return { type: 'fuse', obj: f, html: '<b>[E]</b> TAKE FUSE' };
  const br = world.interactables.breaker;
  if (near(br, 2.0)) return { type: 'breaker', obj: br, html: power ? 'THE BREAKER HUMS' : fusesCollected >= 5 ? '<b>[E]</b> INSERT 5 FUSES' : `BREAKER — ${fusesCollected} / 5 FUSES` };
  const ex = world.interactables.exit;
  if (near(ex, 2.4)) return { type: 'exit', obj: ex, html: ex.locked ? 'ELEVATOR OFFLINE' : 'THE ELEVATOR IS OPEN' };
  let nd = null, ndd = 2.2;
  for (const d of world.doors) { const dd = Math.hypot(d.x - player.x, d.z - player.z); if (dd < ndd) { nd = d; ndd = dd; } }
  if (nd) return { type: 'door', obj: nd, html: nd.open ? '<b>[E]</b> CLOSE DOOR' : '<b>[E]</b> OPEN DOOR' };
  const spot = findNearbyLocker();
  if (spot) return { type: 'locker', obj: spot, html: '<b>[E]</b> HIDE IN LOCKER' };
  return null;
}

function interact() {
  if (state !== 'playing' || reading) return;
  if (player.hidden) { exitHide(); return; }
  const it = getInteraction();
  if (!it) return;
  if (it.type === 'note') { openNote(it.obj); return; }
  if (it.type === 'sigil') {
    if (player.lightOn && player.battery > 0) openSigil(it.obj);
    else { audio.uiClick(); msg('Something is carved into the floor. Shine your light on it.', 2400); }
    return;
  }
  if (it.type === 'fuse') { pickFuse(it.obj); return; }
  if (it.type === 'breaker') {
    if (power) { msg('The breaker hums. It is awake now. RUN.', 2200); return; }
    if (fusesCollected >= 5) { activatePower(); return; }
    audio.uiClick();
    msg(`The breaker is missing ${5 - fusesCollected} fuse${5 - fusesCollected === 1 ? '' : 's'}.`, 2600);
    return;
  }
  if (it.type === 'exit') {
    if (it.obj.locked) { audio.uiClick(); msg('The elevator is dead. Restore the breaker first.', 3000); }
    return;
  }
  if (it.type === 'door') {
    const d = it.obj;
    if (d.open && Math.hypot(d.x - player.x, d.z - player.z) < 1.35) { audio.uiClick(); msg('Stand clear of the door.', 1600); return; }
    world.toggleDoor(d);
    audio.doorCreak({ x: d.x, z: d.z });
    if (entity.active) entity.hearNoise(d.x, d.z, 0.45, 'door');
    return;
  }
  if (it.type === 'locker') { enterHide(it.obj); return; }
}

function pickFuse(f) {
  if (!f || f.taken || state !== 'playing') return;
  f.taken = true; f.grp.visible = false;
  fusesCollected++;
  stats.fuses = fusesCollected;
  audio.pickup();
  if (!entity.active) entity.setActive();
  const cd = camDirH();
  const pan = rand(-0.5, 0.5);
  director.notify('fuse');
  entity.hearNoise(player.x, player.z, 0.65, 'fuse');
  if (fusesCollected === 1) {
    world.flickerSome(); world.blackout(1.0); audio.whisper(pan);
    msg('The lights gutter. Something wakes in the dark.', 4400, 'red');
  } else if (fusesCollected === 2) {
    audio.slam(rand(-0.4, 0.4)); audio.whisper(pan);
    entity.teleCooldown = 0; entity.teleportNear(player.x, player.z, cd, 9, 13, true);
    msg('A door slams. It is closer than it was.', 4400, 'red');
  } else if (fusesCollected === 3) {
    if (entity.apparitionInView(player.x, player.z, cd, 9)) {
      audio.stinger(); faceFlash(130, true);
      msg("Don't blink. Keep the light on it.", 4600, 'red');
    } else {
      entity.teleCooldown = 0; entity.teleportNear(player.x, player.z, cd, 8, 11, true);
      audio.stinger(); msg('It is right there with you.', 4400, 'red');
    }
  } else if (fusesCollected === 4) {
    audio.stinger(); faceFlash(160, true); world.flickerSome(); world.blackout(1.4);
    entity.teleCooldown = 0; entity.teleportNear(player.x, player.z, cd, 7, 10, true);
    msg('It is almost here. Keep the beam on it.', 4600, 'red');
  } else if (fusesCollected === 5) {
    audio.stinger(); world.blackout(1.0); entity.teleCooldown = 0;
    msg('The breaker is in the GENERATOR ROOM — centre of the facility.', 5600, 'red');
  }
  updateHud();
}

function activatePower() {
  if (power || state !== 'playing') return;
  power = true; stats.powerAt = runT;
  for (let i = 1; i <= 5; i++) {
    later(() => { if (state === 'playing' || state === 'paused' || state === 'win') { audio.breakerInsert(); world.setFusesInserted(i); } }, i * 150);
  }
  audio.powerOn();
  later(() => { if (state === 'playing' || state === 'paused' || state === 'win') audio.doorUnlock(); }, 950);
  world.setPower(true); world.unlockExit(); world.flickerSome();
  entity.setActive();
  entity.startEnraged(4.2);
  glitchPulse = 1; redPulse = 1;
  director.notify('power');
  msg('POWER RESTORED. IT IS COMING. RUN TO THE ELEVATOR.', 6000, 'red');
  updateHud();
}

// ---------- result cards, records, badges, survival report ----------
function computeBadges(won) {
  return computeReportBadges({
    won, stats, run, records,
    difficulty: run.difficulty, isRecord: !!stats.isRecord,
  });
}
function currentRunReport(won) {
  return buildRunReport({
    won, stats, run, records,
    publicUrl: deployPublicUrl, todaySeed: dailySeed(),
    twisted: won && winTwisted,
  });
}
function setShareStatus(won, text, isErr = false) {
  const el = ui.shareStatus[won ? 'win' : 'dead'];
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('err', !!isErr);
}
function refreshReport(won, { clearStatus = true } = {}) {
  result.won = !!won;
  result.report = currentRunReport(!!won);
  const key = won ? 'win' : 'dead';
  const line = ui.challengeLine[key];
  if (line) {
    line.innerHTML = '';
    line.appendChild(document.createTextNode(`DAILY CHALLENGE — ${result.report.challengeDescription}`));
    if (result.report.challengeUrl) {
      line.appendChild(document.createElement('br'));
      const a = document.createElement('a');
      a.href = result.report.challengeUrl;
      a.textContent = result.report.challengeUrl;
      a.rel = 'noopener noreferrer';
      line.appendChild(a);
    }
  }
  const fb = ui.shareFallback[key];
  if (fb) { fb.classList.add('hidden'); fb.value = ''; }
  if (clearStatus) setShareStatus(won, '');
}
function showShareFallback(won, text) {
  const key = won ? 'win' : 'dead';
  setShareStatus(won, text, true);
  const fb = ui.shareFallback[key];
  if (fb) {
    fb.value = result.report ? result.report.shareText : '';
    fb.classList.remove('hidden');
    try { fb.focus(); fb.select(); } catch { /* ignore */ }
  }
}
async function handleShareClick(won) {
  if (!result.report || result.won !== won) refreshReport(won);
  let res;
  try { res = await shareRunReport(result.report); }
  catch (err) { showShareFallback(won, 'Sharing failed in this browser. The report is selected below — copy it manually.'); return; }
  if (res.cancelled) { setShareStatus(won, 'Share cancelled'); return; }
  if (res.ok && res.method === 'native') { setShareStatus(won, 'Shared'); return; }
  if (res.ok) {
    setShareStatus(won, res.fallback ? 'Sharing is not available here — report copied to clipboard' : 'Report copied to clipboard');
    return;
  }
  showShareFallback(won, 'Sharing is not available in this browser. The report is selected below — copy it manually.');
}
async function handleCopyClick(won) {
  if (!result.report || result.won !== won) refreshReport(won);
  const res = await copyTextRobust(result.report.shareText);
  if (res.ok) setShareStatus(won, 'Report copied to clipboard');
  else showShareFallback(won, 'Clipboard blocked by the browser. The report is selected below — copy it manually.');
}
async function handleCardClick(won) {
  if (!result.report || result.won !== won) refreshReport(won);
  try {
    const canvas = renderShareCard(result.report);
    const filename = shareCardFilename(result.report);
    const res = await downloadCanvasPng(canvas, filename);
    if (res.ok) setShareStatus(won, `Survival card saved as PNG · ${filename}`);
    else setShareStatus(won, 'This browser could not save the PNG card', true);
  } catch (err) {
    setShareStatus(won, 'This browser could not draw the PNG card', true);
  }
}
function renderResultCards(won) {
  const card = (label, value, cls = '') => `<div class="stat">${label}<b class="${cls}">${value}</b></div>`;
  const common = (el) => {
    el.innerHTML = card('TIME', fmtTime(stats.time)) + card('FUSES', `${stats.fuses} / 5`, stats.fuses >= 5 ? 'good' : '') +
      card('DIFFICULTY', (DIFFICULTIES[run.difficulty] || DIFFICULTIES.normal).label) +
      card('ENCOUNTERS', String(stats.encounters)) + card('BATTERIES', String(stats.batteries)) + card('HIDES', String(stats.hides)) +
      card('NOTES', `${stats.notes} / 8`) + card('ECHOES', `${stats.sigils} / 2`, stats.sigils >= 2 ? 'good' : '') +
      card(won ? 'FASTEST ESCAPE' : 'RECORD', won ? fmtTime(records.fastest) : `${records.escapes} / ${records.runs} runs`);
  };
  common(ui.deadStats); common(ui.winStats);
  const badges = computeBadges(won);
  const html = badges.map(b => `<span class="badge">${b}</span>`).join('');
  ui.deadBadges.innerHTML = html; ui.winBadges.innerHTML = html;
  ui.deadBadges.style.display = html ? 'flex' : 'none'; ui.winBadges.style.display = html ? 'flex' : 'none';
  refreshReport(won);
}

function die() {
  if (state !== 'playing') return;
  state = 'dead';
  if (reading) { reading = false; ui.notePanel.classList.add('hidden'); }
  stats.time = runT; stats.fuses = fusesCollected;
  cancelLater(faceTimer); cancelLater(msgTimer); cancelLater(subTimer); cancelLater(bannerTimer); cancelLater(readingTimer);
  faceTimer = msgTimer = subTimer = bannerTimer = readingTimer = null;
  records.deaths++; records.bestDeathFuses = Math.max(records.bestDeathFuses || 0, fusesCollected); saveJSON(REC_KEY, records);
  director.notify('scare'); director.notify('death');
  audio.jumpscare(); audio.stopEntity(); audio.setAmbience(0.12); audio.heartbeat(0);
  drawJumpscareFace(faceCanvas, 1.6);
  faceCanvas.classList.add('active');
  if (!settings.reducedFlashing) canvas.classList.add('shake');
  glitchPulse = settings.reducedFlashing ? 0.25 : 1; redPulse = 1;
  try { document.exitPointerLock(); } catch {}
  const reduce = !!settings.reducedFlashing;
  faceTimer = later(() => {
    faceCanvas.classList.remove('active'); canvas.classList.remove('shake'); faceTimer = null;
    const mm = Math.floor(stats.time / 60), ss = Math.floor(stats.time % 60).toString().padStart(2, '0');
    ui.deadSub.innerHTML = `You survived ${mm}:${ss} and found ${stats.fuses} of 5 fuses.<br><span>The dark keeps what it catches.</span>`;
    renderResultCards(false);
    showScreen('dead');
    audio.lose();
  }, reduce ? 950 : 1250);
}

function win() {
  if (state !== 'playing') return;
  state = 'win';
  director.notify('death');
  if (reading) { reading = false; ui.notePanel.classList.add('hidden'); }
  stats.time = runT; stats.fuses = fusesCollected;
  cancelLater(faceTimer); cancelLater(msgTimer); cancelLater(subTimer); cancelLater(bannerTimer); cancelLater(readingTimer);
  faceTimer = msgTimer = subTimer = bannerTimer = readingTimer = null;
  // records
  records.escapes++;
  const prevFastest = records.fastest;
  const isRecord = prevFastest == null || stats.time < prevFastest;
  records.fastest = isRecord ? stats.time : prevFastest;
  const prevDiff = records.fastestByDiff[run.difficulty];
  if (prevDiff == null || stats.time < prevDiff) records.fastestByDiff[run.difficulty] = stats.time;
  stats.isRecord = isRecord;
  saveJSON(REC_KEY, records);
  // snapshot for the cinematic
  winStart = { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: player.yaw, pitch: player.pitch };
  winTimer = 0; winTwisted = false; winTwistShown = false; winCardShown = false; winWhite = 0;
  audio.stopEntity(); audio.setAmbience(0.25); audio.heartbeat(0); audio.elevatorRumble(); audio.win();
  try { document.exitPointerLock(); } catch {}
  glitchPulse = settings.reducedFlashing ? 0.1 : 0.6;
  hideOverlay.classList.remove('active'); ui.breathWrap.classList.remove('show'); ui.hideHint.classList.remove('show');
  const t = stats.time;
  const mm = Math.floor(t / 60), ss = Math.floor(t % 60).toString().padStart(2, '0');
  ui.winSub.innerHTML = `Escaped in ${mm}:${ss} &nbsp;·&nbsp; Fuses restored: 5 / 5<br>The elevator doors close behind you.`;
  ui.winCardName.textContent = `${(DIFFICULTIES[run.difficulty] || DIFFICULTIES.normal).label} RUN${run.dailySeed ? ` · DAILY SEED #${run.seed}` : ''}`;
  renderResultCards(true);
}

// ---------- start / pause / resume / restart ----------
async function startGame() {
  await audio.init();
  audio.uiClick();
  resetTransient();
  state = 'playing';
  showScreen(null);
  lockPointer();
  msg('Find the 5 fuses. Restore the breaker. Get back to this elevator.', 5200);
  ambT = 6;
}
async function startFresh() {
  await audio.init();
  if (audio.ctx && audio.ctx.state === 'suspended') { try { await audio.ctx.resume(); } catch {} }
  resetTransient();
  state = 'playing';
  showScreen(null);
  audio.setAmbience(0.8);
  audio.uiClick();
  lockPointer();
  msg('Find the 5 fuses. Restore the breaker. Get back to this elevator.', 4400);
  ambT = 6;
}
function quitToTitle() {
  clearTimers();
  reading = false; readingNote = null; ui.notePanel.classList.add('hidden');
  state = 'title'; keys.clear();
  faceCanvas.classList.remove('active'); canvas.classList.remove('shake'); hideOverlay.classList.remove('active');
  ui.breathWrap.classList.remove('show'); ui.hideHint.classList.remove('show'); ui.subtitle.classList.remove('show');
  ui.roomBanner.classList.remove('show'); silhouette.visible = false; silhouetteT = 0;
  audio.stopEntity(); audio.heartbeat(0); audio.setAmbience(0.5);
  try { document.exitPointerLock(); } catch {}
  updateTitleMeta();
  showScreen('title');
}
function resetTransient() {
  clearTimers();
  reading = false; readingNote = null; ui.notePanel.classList.add('hidden');
  faceCanvas.classList.remove('active'); canvas.classList.remove('shake'); hideOverlay.classList.remove('active');
  ui.breathWrap.classList.remove('show'); ui.hideHint.classList.remove('show'); ui.subtitle.classList.remove('show');
  ui.roomBanner.classList.remove('show'); ui.message.className = '';
  // run options are snapshotted from settings (or the URL challenge) at the start of each run
  run.challenge = !!urlChallenge;
  run.difficulty = urlChallenge ? urlChallenge.difficulty : (DIFFICULTY_KEYS.includes(settings.difficulty) ? settings.difficulty : 'normal');
  run.dailySeed = urlChallenge ? true : !!settings.dailySeed;
  run.noBatteries = urlChallenge ? urlChallenge.noBatteries : !!settings.noBatteries;
  run.speedrun = urlChallenge ? urlChallenge.speedrun : !!settings.speedrun;
  mods = DIFFICULTIES[run.difficulty] || DIFFICULTIES.normal;
  run.seed = urlChallenge ? urlChallenge.seed : (run.dailySeed ? dailySeed() : 0);
  director.reset();
  director.setRng(run.dailySeed ? mulberry32(run.seed) : Math.random);
  director.setDifficulty(mods.director);
  entity.setRng(run.dailySeed ? mulberry32((run.seed ^ 0x9e3779b9) >>> 0) : Math.random);
  entity.setSpeedScale(mods.speed);
  stats = newStats();
  result.won = false; result.report = null;
  for (const k of ['dead', 'win']) {
    if (ui.shareStatus[k]) { ui.shareStatus[k].textContent = ''; ui.shareStatus[k].classList.remove('err'); }
    if (ui.shareFallback[k]) { ui.shareFallback[k].classList.add('hidden'); ui.shareFallback[k].value = ''; }
  }
  runT = 0; fear = 0.05; glitchPulse = 0; redPulse = 0; flickerT = 0; flashT = 26; winTimer = -1;
  winTwisted = false; winTwistShown = false; winCardShown = false; winWhite = 0; silhouetteT = 0; strainWarnT = 0;
  encounterLatched = false;
  fusesCollected = 0; power = false;
  Object.assign(player, {
    x: startPos.x, z: startPos.z, yaw: 0, pitch: 0, stamina: 100, battery: mods.startBattery, lightOn: true,
    bobPhase: 0, stepDist: 0, breath: 1, breathLocked: false, holdingBreath: false, hidden: false, hideSpot: null, hideYaw: 0, hiddenSavedLight: false,
  });
  for (const s of hideSpots) s.occupied = false;
  world.resetWorld();
  if (run.noBatteries) for (const b of world.interactables.batteries) { b.taken = true; b.grp.visible = false; }
  entity.reset(entityCell[0], entityCell[1]);
  silhouette.visible = false;
  glitchPulse = 0; redPulse = 0;
  audio.cancelSilence(); audio.setAmbience(0.8); audio.stopEntity(); audio.heartbeat(0);
  audio.setListener(startPos.x, startPos.z, 0);
  records.runs++; saveJSON(REC_KEY, records);
  updateHud(); updateTitleMeta();
}

function pauseGame() {
  if (state !== 'playing') return;
  if (reading) { closeNote(); return; }
  state = 'paused';
  keys.clear();
  showScreen('pause');
  audio.setAmbience(0.25); audio.stopEntity(); audio.heartbeat(0);
  try { document.exitPointerLock(); } catch {}
}
async function resumeGame() {
  if (state !== 'paused') return;
  if (settingsPanel.isOpen) settingsPanel.close();
  if (audio.ctx && audio.ctx.state === 'suspended') { try { await audio.ctx.resume(); } catch {} }
  state = 'playing';
  showScreen(null);
  audio.setAmbience(0.8);
  audio.uiClick();
  lockPointer();
}

$('btn-start').addEventListener('click', startGame);
$('btn-resume').addEventListener('click', resumeGame);
$('btn-retry').addEventListener('click', startFresh);
$('btn-again').addEventListener('click', startFresh);
$('btn-restart-pause').addEventListener('click', startFresh);
$('btn-title-pause').addEventListener('click', quitToTitle);
$('btn-title-dead').addEventListener('click', quitToTitle);
$('btn-title-win').addEventListener('click', quitToTitle);
$('btn-settings-title').addEventListener('click', () => { audio.init().catch(() => {}); settingsPanel.open(); });
$('btn-settings-pause').addEventListener('click', () => settingsPanel.open());
for (const won of [false, true]) {
  const key = won ? 'win' : 'dead';
  const shareBtn = $('btn-share-' + key), copyBtn = $('btn-copy-' + key), cardBtn = $('btn-card-' + key);
  if (shareBtn) shareBtn.addEventListener('click', () => { handleShareClick(won); });
  if (copyBtn) copyBtn.addEventListener('click', () => { handleCopyClick(won); });
  if (cardBtn) cardBtn.addEventListener('click', () => { handleCardClick(won); });
}

// ---------- callbacks from entity ----------
entity.onKill = () => die();
entity.onStep = (dist) => { if (dist < 18) audio.entityStep(Math.max(0, 1 - dist / 18), panTo(entity.x, entity.z)); };
entity.onTeleport = (kind) => {
  const pan = panTo(entity.x, entity.z);
  if (kind === 'vanish') audio.whoosh(pan, 0.22, { x: entity.x, z: entity.z });
  else if (kind === 'blink') audio.whoosh(pan, 0.28, { x: entity.x, z: entity.z });
  else if (kind === 'rattle') { /* lockerRattle is triggered by onVocal */ }
};
entity.onVocal = (kind) => {
  if (kind === 'shriek') {
    audio.stinger();
    glitchPulse = Math.max(glitchPulse, settings.reducedFlashing ? 0.18 : 0.5);
  } else if (kind === 'rattle') {
    if (player.hideSpot) audio.lockerRattle({ x: player.hideSpot.x, z: player.hideSpot.z });
  } else if (kind === 'leave') {
    audio.breathClose(0.5, null);
  }
};

// ---------- ambient bed (Director owns the main event schedule) ----------
function ambient(dt) {
  ambT -= dt;
  if (ambT <= 0) {
    ambT = rand(9, 18);
    if (director.quietT > 0 && director.tension < 2.2) audio.creak(rand(-1.3, 1.3));
  }
  if (fear > 0.88) {
    flashT -= dt;
    if (flashT <= 0) {
      flashT = rand(30, 45);
      if (settings.reducedFlashing) {
        glitchPulse = Math.max(glitchPulse, 0.16); audio.whisper(rand(-0.5, 0.5));
        subtitle('A shape flickers at the edge of the light', 2200);
      } else {
        faceFlash(85, false);
      }
    }
  } else flashT = Math.min(flashT, 24);
}

// ---------- render ----------
function renderFrame({ fear: f = fear, glitch = glitchPulse, red = redPulse, fade = 0, white = 0 } = {}) {
  if (contextLost) return;
  const reduced = !!settings.reducedFlashing;
  staticEl.style.opacity = reduced ? '0' : String(Math.min(0.85, glitchPulse * 0.7));
  postfx.render(time, {
    fear: f,
    glitch: reduced ? Math.min(glitch, 0.22) : glitch,
    red: reduced ? red * 0.45 : red,
    fade, white: reduced ? white * 0.4 : white,
  });
}

// ---------- main update ----------
const fwd = new THREE.Vector3();
function update(dt) {
  time += dt;

  // ---- title screen idle camera ----
  if (state === 'title') {
    camera.position.set(startPos.x, player.eye, startPos.z);
    camera.rotation.set(0.02, Math.sin(time * 0.11) * 0.16, 0.01);
    flashlight.intensity = 0; fill.intensity = 0.06;
    world.update(dt, time);
    glitchPulse = Math.max(0, glitchPulse - dt * 1.7);
    renderFrame({ fear: 0.35 + 0.06 * Math.sin(time * 0.4), glitch: 0, red: 0.08, fade: 0 });
    return;
  }

  // ---- reading a note: world holds still ----
  if (state === 'playing' && reading) {
    world.update(0, time);
    glitchPulse = Math.max(0, glitchPulse - dt * 1.7);
    renderFrame({ fear, glitch: glitchPulse, red: 0, fade: 0.18 });
    return;
  }

  // ---- gameplay sim ----
  if (state === 'playing') {
    runT += dt; stats.time = runT;

    // movement input
    const mf = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const ms = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const moving = (mf !== 0 || ms !== 0) && !player.hidden;
    const wantSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && !player.hidden;
    const sprinting = moving && wantSprint && player.stamina > 1;
    if (sprinting) player.stamina = Math.max(0, player.stamina - dt * 21);
    else player.stamina = Math.min(100, player.stamina + dt * 13);
    let speed = 0;
    if (moving) {
      speed = sprinting ? 5.15 : 3.05;
      let dx = mf * -Math.sin(player.yaw) + ms * Math.cos(player.yaw);
      let dz = mf * -Math.cos(player.yaw) + ms * -Math.sin(player.yaw);
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const res = world.tryMove(player.x, player.z, dx * speed * dt, dz * speed * dt, player.radius);
      player.x = res.x; player.z = res.z;
      player.bobPhase += dt * (sprinting ? 13.0 : 9.2);
      player.stepDist += speed * dt;
      if (player.stepDist > (sprinting ? 2.65 : 1.95)) {
        player.stepDist = 0; audio.footstep(sprinting);
        if (entity.active) entity.hearNoise(player.x, player.z, sprinting ? 0.8 : 0.34, sprinting ? 'sprint' : 'walk');
      }
    }

    // breath while hiding
    let gaspEvent = false;
    if (player.hidden) {
      const holding = keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Space');
      if (player.breathLocked && player.breath > 0.3) player.breathLocked = false;
      if (holding && !player.breathLocked) {
        player.breath = Math.max(0, player.breath - dt / 5.5);
        player.holdingBreath = true;
        if (player.breath <= 0) {
          player.breathLocked = true; player.holdingBreath = false; gaspEvent = true;
          audio.playerGasp();
          subtitle('You gasp for air.', 2200);
          if (entity.active) entity.hearNoise(player.x, player.z, 1.0, 'gasp');
        }
      } else {
        player.holdingBreath = false;
        player.breath = Math.min(1, player.breath + dt / 4.2);
      }
    } else {
      player.holdingBreath = false;
      player.breath = Math.min(1, player.breath + dt / 3);
    }

    // battery drain, with beam-strain penalty when the creature refuses to break eye contact
    audio.setListener(player.x, player.z, player.yaw);
    const strain = entity.info.strain || 0;
    if (player.lightOn && player.battery > 0) {
      let drain = 1.02 * mods.drain;
      if (strain > 0.35) drain *= 1 + (strain - 0.35) * 1.9;
      player.battery = Math.max(0, player.battery - dt * drain);
      if (player.battery <= 0) {
        player.lightOn = false;
        audio.flashlightClick();
        msg('The light dies. Something shifts in the dark.', 3200, 'red');
        entity.teleCooldown = Math.min(entity.teleCooldown, 0.5);
      }
    }

    // camera transform
    if (player.hidden) {
      camera.position.set(player.x, 1.42 + Math.sin(time * 2.1) * 0.006, player.z);
      camera.rotation.set(player.pitch, player.yaw, 0);
    } else {
      const bobY = moving ? Math.sin(player.bobPhase) * (sprinting ? 0.052 : 0.033) : 0;
      const bobX = moving ? Math.cos(player.bobPhase * 0.5) * (sprinting ? 0.035 : 0.02) : 0;
      camera.position.set(player.x + bobX * -Math.cos(player.yaw), player.eye + bobY, player.z + bobX * Math.sin(player.yaw));
      camera.rotation.set(player.pitch, player.yaw, moving ? Math.sin(player.bobPhase * 0.5) * 0.008 : 0);
    }
    camera.getWorldDirection(fwd);

    // entity
    const enemyNear = entity.active && entity.info.dist < 6;
    const batteryOk = player.battery > 0;
    if (player.lightOn && batteryOk && !player.hidden) {
      if (player.battery < 22 && Math.random() < dt * (1.0 + (22 - player.battery) * 0.16)) flickerT = rand(0.04, 0.14);
      if (enemyNear && Math.random() < dt * 2.6) flickerT = rand(0.05, 0.14);
      if (strain > 0.55 && Math.random() < dt * (strain - 0.45) * 7) flickerT = rand(0.05, 0.18);
    }
    let lightFactor = 0;
    if (player.lightOn && batteryOk && !player.hidden) {
      lightFactor = 1;
      if (flickerT > 0) { flickerT -= dt; lightFactor = 0.05; }
      lightFactor *= 0.92 + 0.08 * Math.sin(time * 37);
    }
    const lightOnForEntity = lightFactor > 0.3;
    // Hiding in a locker forces the flashlight off; let the eyes adapt (a soft
    // widening fill + ambient lift) so the room stays readable through the
    // slats instead of collapsing to near-black.
    hiddenAdapt += ((player.hidden ? 1 : 0) - hiddenAdapt) * Math.min(1, dt * 5);
    ambientLight.intensity = 0.26 + hiddenAdapt * 2.9;
    fill.distance = 3.4 + hiddenAdapt * 24;
    fill.decay = 2 - hiddenAdapt * 1.2;
    renderer.toneMappingExposure = 1.12 + hiddenAdapt * 0.3;
    world.update(dt, time);
    entity.update(dt, time, {
      px: player.x, pz: player.z, camPos: camera.position, camDir: fwd,
      lightOn: lightOnForEntity, collected: fusesCollected, onKill: () => die(),
      hidden: player.hidden, hideSpot: player.hideSpot, gasp: gaspEvent,
    });
    if (state !== 'playing') return; // died this frame

    const info = entity.info;
    // Close-range encounters: count one per approach (hysteresis avoids double counting).
    if (info.active && info.dist < 5) {
      if (!encounterLatched) { encounterLatched = true; stats.encounters++; }
    } else if (!info.active || info.dist > 7.5) encounterLatched = false;
    audio.updateEntity({ distance: info.dist, pan: info.pan, lit: info.lit, active: info.active, enraged: info.enraged, strain: info.strain });

    // beam strain feedback
    if (info.strain > 0.6) {
      strainWarnT -= dt;
      if (strainWarnT <= 0) { strainWarnT = 9; subtitle('The light is straining — battery draining faster', 2400); }
    } else if (strainWarnT > 2) strainWarnT = 2;
    if (info.strain >= 0.98 && player.lightOn) flickerT = Math.max(flickerT, 0.2);

    // flashlight intensity
    const targetI = lightFactor * 82;
    flashlight.intensity += (targetI - flashlight.intensity) * Math.min(1, dt * 28);
    // Hidden: the adapter raises the fill so the slat view stays readable.
    fill.intensity = (lightFactor > 0.3 ? 0.62 : 0.1) + hiddenAdapt * 4.2;

    // auto pickups: batteries & unlocked exit
    if (!run.noBatteries) {
      for (const b of world.interactables.batteries) {
        if (!b.taken && Math.hypot(b.x - player.x, b.z - player.z) < 1.15) {
          b.taken = true; b.grp.visible = false;
          stats.batteries++;
          player.battery = Math.min(100, player.battery + mods.batteryGain);
          audio.battery();
          msg(`Battery +${mods.batteryGain}%`, 1600);
        }
      }
    }
    const ex = world.interactables.exit;
    if (!ex.locked && Math.hypot(ex.x - player.x, ex.z - player.z) < 1.5) { win(); return; }

    // fear model
    if (info.visible && !player.hidden) fear += dt * (0.2 + 0.62 * (1 - Math.min(1, info.dist / 18)));
    if (info.lit) fear += dt * 0.1;
    if (!(player.lightOn && batteryOk) && !player.hidden) fear += dt * 0.045;
    if (player.hidden) fear += dt * 0.02;
    fear = clamp(fear - dt * (player.hidden ? 0.05 : 0.028), 0, 1);

    // heartbeat
    let hb = fear * 0.38 + (player.lightOn ? 0 : 0.08);
    if (info.active) {
      const prox = Math.max(0, 1 - info.dist / 16);
      hb = Math.max(hb, prox * 0.85 + (info.lit ? 0.12 : 0) + (info.enraged ? 0.15 : 0) + (info.hideSearch ? 0.2 : 0));
    }
    if (player.hidden) hb *= 0.8;
    hb = clamp(hb, 0, 1);
    audio.heartbeat(hb);

    // Horror Director pacing
    director.update(dt, time, {
      player, hidden: player.hidden, hideSpot: player.hideSpot, speed, reading,
      entityInfo: info, fear, fuses: fusesCollected, power, battery: player.battery,
    });
    ui.roomLabel.textContent = (director.room || 'RECEPTION').toUpperCase();

    // silhouette apparition lifetime
    if (silhouetteT > 0) {
      silhouetteT -= dt;
      if (silhouetteT <= 0) silhouette.visible = false;
    }

    // scripted red pulse
    // While hidden inside a locker the red proximity wash is damped so the
    // slat view stays readable instead of turning into a crimson wall.
    const enemyClose = info.active ? Math.max(0, 1 - info.dist / 8) * (player.hidden ? 0.3 : 1) : 0;
    const redTarget = Math.max(enemyClose * 0.75, (info.lit && info.dist < 12) ? 0.25 : 0, fear > 0.85 ? (fear - 0.85) * 3 : 0);
    redPulse += (redTarget - redPulse) * Math.min(1, dt * 4);

    ambient(dt);

    // HUD
    ui.batteryFill.style.width = `${player.battery}%`;
    ui.batteryFill.classList.toggle('low', player.battery < 22);
    ui.staminaFill.style.width = `${player.stamina}%`;
    if (player.hidden) {
      ui.breathFill.style.width = `${player.breath * 100}%`;
      ui.breathFill.classList.toggle('low', player.breath < 0.3);
    }

    // contextual prompt
    if (player.hidden) {
      ui.prompt.classList.remove('show');
    } else {
      const it = getInteraction();
      if (it) { ui.prompt.innerHTML = it.html; ui.prompt.classList.add('show'); }
      else ui.prompt.classList.remove('show');
    }
  }

  // ---- non-playing overlays ----
  if (state === 'paused') {
    world.update(0, time);
  }
  if (state === 'win') {
    if (winTimer >= 0) {
      winTimer += dt;
      world.update(dt, time);
      const ex = world.interactables.exit;
      const k = smooth01(Math.min(1, winTimer / 2.4));
      const tx = ex.x, ty = 1.55, tz = ex.z - 0.7;
      camera.position.set(
        THREE.MathUtils.lerp(winStart.x, tx, k),
        THREE.MathUtils.lerp(winStart.y, ty, k),
        THREE.MathUtils.lerp(winStart.z, tz, k)
      );
      camera.rotation.set(
        THREE.MathUtils.lerp(winStart.pitch, 0, k),
        lerpAngle(winStart.yaw, 0, k),
        0
      );
      if (winTimer >= 0.75 && !winCardShown) {
        winCardShown = true;
        faceCanvas.classList.remove('active');
        showScreen('win');
      }
      // after 5.5 s the ending twists
      if (winTimer > 5.5 && !winTwisted) {
        winTwisted = true;
        const reduced = !!settings.reducedFlashing;
        if (!reduced) { drawJumpscareFace(faceCanvas, 0.9); faceCanvas.classList.add('active'); }
        glitchPulse = Math.max(glitchPulse, reduced ? 0.16 : 0.8); redPulse = 1;
        audio.whisper(0.4); audio.stinger();
        cancelLater(faceTimer);
        faceTimer = later(() => { faceCanvas.classList.remove('active'); faceTimer = null; }, reduced ? 200 : 120);
        if (!winTwistShown) {
          winTwistShown = true;
          ui.winSub.innerHTML += '<br><span style="color:#b33">It followed you out.</span>';
          if (result.report) refreshReport(true, { clearStatus: false });
        }
      }
      winWhite = smooth01(Math.max(0, Math.min(1, (winTimer - 1.6) / 2.6)));
    }
  }
  if (state === 'dead') {
    world.update(0, time);
  }

  // decay glitch
  glitchPulse = Math.max(0, glitchPulse - dt * 1.7);
  if (state === 'win') {
    renderFrame({ fear: 0.2, glitch: glitchPulse, red: redPulse, fade: 0, white: winWhite * 0.5 });
  } else if (state === 'paused') {
    renderFrame({ fear, glitch: glitchPulse, red: redPulse, fade: 0.35 });
  } else {
    renderFrame({ fear, glitch: glitchPulse, red: redPulse, fade: 0 });
  }
}

// ---------- WebGL context loss ----------
// Three.js re-initialises GPU resources on restore; we pause gameplay while
// the context is gone and resume it afterwards so a driver reset / GPU switch
// cannot drop the player into a running simulation with a black canvas.
let contextLost = false, resumeAfterContextLoss = false;
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
  if (state === 'playing') {
    resumeAfterContextLoss = true;
    pauseGame();
    msg('Graphics context lost. Waiting for the GPU to restore…', 3200);
  }
  audio.stopEntity();
}, false);
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  if (resumeAfterContextLoss) {
    resumeAfterContextLoss = false;
    if (state === 'paused') { resumeGame(); msg('Graphics restored.', 1600); }
  }
}, false);

// ---------- resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  postfx.setSize(window.innerWidth, window.innerHeight);
});

// ---------- debug / test hooks (dev/test builds only; stripped from production) ----------
if (__DEV_HOOKS__) {
window.__game = {
  get state() { return state; },
  get report() { return result.report; },
  get publicUrl() { return deployPublicUrl; },
  get challenge() { return urlChallenge; },
  get fear() { return fear; },
  get fuses() { return fusesCollected; },
  get power() { return power; },
  get settings() { return settings; },
  get run() { return run; },
  get stats() { return { ...stats }; },
  get records() { return { ...records }; },
  get lore() { return { notes: [...lore.notes], sigils: [...lore.sigils] }; },
  get hidden() { return player.hidden; },
  get reading() { return reading; },
  player, world, entity, audio, director, hideSpots, settingsPanel, camera, postfx, flashlight, fx, faceFlash, silhouette,
  start: startGame, restart: startFresh, quitToTitle, pause: pauseGame, resume: resumeGame,
  setPos(x, z) { player.x = x; player.z = z; },
  look(yaw, pitch = 0) {
    if (player.hidden && player.hideSpot) {
      const b = player.hideSpot.baseYaw;
      player.hideYaw = clamp(yaw, b - 0.6, b + 0.6); player.yaw = player.hideYaw;
    } else player.yaw = yaw;
    player.pitch = pitch;
  },
  fusePos(id) { const f = world.interactables.fuses.find(f => f.id === id); return { x: f.x, z: f.z }; },
  collectFuse(id) { const f = world.interactables.fuses.find(f => f.id === id); if (f) pickFuse(f); },
  notePos(id) { const n = world.interactables.notes.find(n => n.id === id); return n ? { x: n.x, z: n.z } : null; },
  collectNote(id) { const n = world.interactables.notes.find(n => n.id === id); if (n && !n.taken && !reading) openNote(n); },
  sigilPos(id) { const s = world.interactables.sigils.find(s => s.id === id); return s ? { x: s.x, z: s.z } : null; },
  collectSigil(id) { const s = world.interactables.sigils.find(s => s.id === id); if (s && !s.taken && !reading) openSigil(s); },
  closeNote,
  nearestHideSpot() {
    if (player.hidden) return { x: player.hideSpot.x, z: player.hideSpot.z, occupied: true };
    const s = findNearbyLocker(); return s ? { x: s.x, z: s.z, ax: s.ax, az: s.az } : null;
  },
  enterHideNearest() { const s = findNearbyLocker(); if (s) enterHide(s); return !!s; },
  exitHide,
  forceEvent(id) { director.forceEvent(id); },
  setSetting(k, v) { settings[k] = v; applySettings(settings, k); },
  setPublicUrl(url) {
    deployPublicUrl = isPublicUrl(url) ? normalizePublicUrl(url) : '';
    if (result.report) refreshReport(result.won, { clearStatus: false });
    return deployPublicUrl;
  },
  activatePower, die, win,
  snap() {
    return {
      state, fear, fuses: fusesCollected, power, t: runT,
      battery: player.battery, lightOn: player.lightOn, stamina: player.stamina,
      px: player.x, pz: player.z, yaw: player.yaw,
      hidden: player.hidden, breath: player.breath, holdingBreath: player.holdingBreath,
      reading, notes: stats.notes, sigils: stats.sigils, difficulty: run.difficulty, seed: run.seed,
      hides: stats.hides, batteries: stats.batteries, encounters: stats.encounters,
      challenge: !!urlChallenge, publicUrl: deployPublicUrl, report: result.report,
      room: director.room, tension: director.tension, tensionLevel: director.level, lastEvent: director.lastEvent,
      mode: { dailySeed: run.dailySeed, noBatteries: run.noBatteries, speedrun: run.speedrun },
      entity: {
        x: entity.x, z: entity.z, state: entity.state, frozen: entity.frozen, active: entity.active,
        enraged: entity.enraged, dist: entity.info.dist, seenPlayer: entity.seenPlayer,
        hideTarget: !!entity.hideTarget, hideFound: entity.hideFound, strain: entity.info.strain,
      },
      audio: audio.debug(),
      postfx: { enabled: postfx.enabled, calm: postfx.calm, order: postfx.passOrder() },
      winTimer, winTwisted, reducedFlash: !!settings.reducedFlashing, subtitles: !!settings.subtitles,
    };
  },
};
}

// ---------- boot ----------
applySettings(settings, 'init');
updateTitleMeta();
showScreen('title');
const timer = new THREE.Timer();
timer.connect(document);
renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(Math.max(timer.getDelta(), 0), 0.066);
  try { update(dt); } catch (err) { console.error(err); }
});
ui.loading.classList.add('hidden');
