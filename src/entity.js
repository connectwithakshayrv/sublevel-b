import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL, cellCenter, isFree } from './map.js';
import { NavGrid } from './ai/navigation.js';

const SKIN = 0xb8bbae;

// Wave 11.2: build one merged mesh from several primitives in the local space
// of the parent group. Static anatomy (ribs, spine knobs, teeth, toes, browse)
// collapses from one draw call per piece to one per material; only the big
// silhouette parts cast shadows.
function mergedPart(material, parts, { castShadow = false } = {}) {
  const geos = [];
  for (const [geo, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]] of parts) {
    const g = geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])),
      new THREE.Vector3(scale[0], scale[1], scale[2])
    ));
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = castShadow;
  return mesh;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const normAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

// Explicit state machine. The creature keeps its original identity (it freezes
// in the flashlight beam) but now observes, investigates sound, searches,
// retreats and attacks with a short, escapable wind-up.
const TRANSITIONS = {
  dormant: ['observing', 'stunned'],
  observing: ['stalking', 'investigating', 'hunting', 'stunned', 'apparition', 'enraged'],
  stalking: ['observing', 'investigating', 'hunting', 'searching', 'retreating', 'attacking', 'stunned', 'apparition', 'enraged'],
  investigating: ['stalking', 'hunting', 'searching', 'retreating', 'attacking', 'stunned', 'apparition', 'enraged'],
  hunting: ['stalking', 'investigating', 'searching', 'retreating', 'attacking', 'stunned', 'apparition', 'enraged'],
  searching: ['stalking', 'investigating', 'hunting', 'retreating', 'attacking', 'stunned', 'enraged'],
  retreating: ['stalking', 'searching', 'investigating', 'stunned', 'enraged'],
  attacking: ['hunting', 'searching', 'stunned', 'enraged'],
  stunned: ['stalking', 'hunting', 'enraged'],
  enraged: ['attacking', 'stunned'],
  apparition: ['stalking', 'hunting'],
};

export class Entity {
  constructor(scene, world, options = {}) {
    this.world = world;
    this.scene = scene;
    this.nav = new NavGrid(world);
    this.rng = options.rng || Math.random;
    this.speedScale = options.speedScale || 1;

    // ---- build the creature (identity preserved, detail added) ----
    const skinMat = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.72, metalness: 0.0, emissive: 0x10141a, emissiveIntensity: 0.55 });
    const darkSkin = new THREE.MeshStandardMaterial({ color: 0x5c6058, roughness: 0.85, metalness: 0.0, emissive: 0x05070a, emissiveIntensity: 0.5 });
    const cloth = new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 1.0 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdff0ff, emissiveIntensity: 1.0 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });

    const root = this.root = new THREE.Group();
    const body = this.body = new THREE.Group(); root.add(body);

    // legs: hip -> knee -> ankle so the walk has a real stride and foot plant
    this.legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 0.105, 0.94, 0); body.add(hip);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.46, 7), darkSkin);
      thigh.position.y = -0.23; thigh.castShadow = true; hip.add(thigh);
      const knee = new THREE.Group(); knee.position.y = -0.46; hip.add(knee);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.028, 0.46, 7), darkSkin);
      shin.position.y = -0.23; shin.castShadow = true; knee.add(shin);
      const ankle = new THREE.Group(); ankle.position.y = -0.46; knee.add(ankle);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.05, 0.23), darkSkin);
      foot.position.set(0, -0.025, 0.065); foot.castShadow = true; ankle.add(foot);
      ankle.add(mergedPart(skinMat, [0, 1, 2].map((t) => [
        new THREE.BoxGeometry(0.02, 0.024, 0.075),
        [(t - 1) * 0.028, -0.038, 0.19], [0, (t - 1) * 0.12, 0],
      ])));
      this.legs.push({ hip, knee, ankle, side: sx });
    }
    // pelvis rag with torn strips that sway with the stride
    const rag = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 0.34, 9, 1, true), cloth);
    rag.position.y = 0.96; body.add(rag);
    this.rags = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34 + (i % 3) * 0.09, 0.012), cloth);
      strip.position.set(Math.cos(a) * 0.22, 0.83, Math.sin(a) * 0.22);
      strip.rotation.y = -a; strip.rotation.z = (i % 2 ? 0.08 : -0.1);
      body.add(strip); this.rags.push({ mesh: strip, phase: a, baseZ: strip.rotation.z });
    }
    // torso (hunched, narrow)
    const torso = this.chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.15, 1.02, 9), skinMat);
    torso.position.set(0, 1.55, 0.04); torso.rotation.x = 0.12; torso.castShadow = true; body.add(torso);
    // sternum + spine knobs down the back (darkSkin) merged into one mesh
    {
      const parts = [[new THREE.BoxGeometry(0.035, 0.5, 0.03), [0, 1.68, 0.19], [0.12, 0, 0]]];
      for (let i = 0; i < 6; i++) parts.push([new THREE.SphereGeometry(0.028 - i * 0.001, 6, 5), [0, 1.96 - i * 0.13, -0.16]]);
      body.add(mergedPart(darkSkin, parts));
    }
    // clavicles, shoulder blades, rib bumps, shoulder bar, caps and neck
    // (skinMat) merged into one mesh that still casts a silhouette shadow
    {
      const parts = [];
      for (const sx of [-1, 1]) {
        parts.push([new THREE.CylinderGeometry(0.018, 0.014, 0.34, 5), [sx * 0.12, 1.98, 0.13], [0.2, 0, Math.PI / 2 + sx * 0.22]]);
        parts.push([new THREE.SphereGeometry(0.1, 7, 5), [sx * 0.13, 1.82, -0.11], [0, 0, 0], [1.2, 1.5, 0.45]]);
        parts.push([new THREE.SphereGeometry(0.1, 8, 6), [sx * 0.32, 2.02, 0.02], [0, 0, 0], [1, 0.9, 0.9]]);
      }
      for (let i = 0; i < 5; i++) {
        parts.push([new THREE.TorusGeometry(0.185 - i * 0.01, 0.018, 5, 10, Math.PI), [0, 1.86 - i * 0.13, 0.06], [Math.PI / 2 + 0.12, 0, 0]]);
      }
      parts.push([new THREE.CylinderGeometry(0.09, 0.09, 0.62, 8), [0, 2.02, 0.02], [0, 0, Math.PI / 2]]);
      parts.push([new THREE.CylinderGeometry(0.055, 0.07, 0.26, 7), [0, 2.14, 0.07], [0.22, 0, 0]]);
      body.add(mergedPart(skinMat, parts, { castShadow: true }));
    }

    // arms (very long, reach the knees) with articulated elbows, wrists and fingers
    this.arms = [];
    this.hands = [];
    this.elbows = [];
    for (const sx of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(sx * 0.36, 2.0, 0.02); body.add(arm);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.62, 7), skinMat);
      upper.position.y = -0.31; upper.castShadow = true; arm.add(upper);
      const elbow = new THREE.Group(); elbow.position.y = -0.62; arm.add(elbow);
      elbow.rotation.x = -0.28;
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.78, 7), skinMat);
      fore.position.y = -0.39; fore.castShadow = true; elbow.add(fore);
      const wrist = new THREE.Group(); wrist.position.y = -0.8; elbow.add(wrist);
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.045), skinMat);
      palm.position.y = -0.04; wrist.add(palm);
      const fingers = [];
      for (let f = 0; f < 4; f++) {
        const base = new THREE.Group();
        base.position.set((f - 1.5) * 0.028, -0.085, 0);
        base.rotation.x = 0.18 + f * 0.03; base.rotation.z = (f - 1.5) * -0.06;
        wrist.add(base);
        const prox = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.008, 0.17, 5), skinMat);
        prox.position.y = -0.085; base.add(prox);
        const mid = new THREE.Group(); mid.position.y = -0.17; base.add(mid);
        mid.rotation.x = 0.22;
        const dist = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.005, 0.15, 5), skinMat);
        dist.position.y = -0.075; mid.add(dist);
        fingers.push({ base, mid });
      }
      const thumbBase = new THREE.Group(); thumbBase.position.set(sx * -0.05, -0.02, 0.01);
      thumbBase.rotation.z = sx * 0.7; thumbBase.rotation.x = 0.4; wrist.add(thumbBase);
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.007, 0.16, 5), skinMat);
      thumb.position.y = -0.08; thumbBase.add(thumb);
      arm.rotation.z = sx * 0.08;
      arm.userData.side = sx;
      this.arms.push(arm);
      this.hands.push({ wrist, fingers, thumbBase });
      this.elbows.push(elbow);
    }
    // head group
    const head = this.head = new THREE.Group(); head.position.set(0, 2.42, 0.11); body.add(head);
    // skull + brow ridge (skinMat) and sunken cheeks + ear hollows (darkSkin)
    {
      const skinParts = [[new THREE.SphereGeometry(0.18, 14, 12), [0, 0, 0], [0, 0, 0], [0.86, 1.32, 0.95]]];
      const darkParts = [];
      for (const sx of [-1, 1]) {
        skinParts.push([new THREE.BoxGeometry(0.11, 0.028, 0.04), [sx * 0.07, 0.1, 0.14], [0, 0, sx * -0.18]]);
        darkParts.push([new THREE.SphereGeometry(0.09, 8, 6), [sx * 0.1, -0.06, 0.1], [0, 0, 0], [0.7, 1.2, 0.5]]);
        darkParts.push([new THREE.SphereGeometry(0.035, 6, 5), [sx * 0.155, 0.01, -0.01], [0, 0, 0], [0.4, 1.4, 0.8]]);
      }
      head.add(mergedPart(skinMat, skinParts, { castShadow: true }));
      head.add(mergedPart(darkSkin, darkParts));
    }
    // eye sockets (one mesh) + glowing pupils that keep tracking the player while frozen
    head.add(mergedPart(new THREE.MeshBasicMaterial({ color: 0x000000 }), [-1, 1].map((sx) => [
      new THREE.SphereGeometry(0.05, 8, 6), [sx * 0.068, 0.035, 0.142], [0, 0, 0], [1.0, 1.25, 0.55],
    ])));
    this.eyes = [];
    this.pupils = [];
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), eyeMat);
      eye.position.set(sx * 0.068, 0.035, 0.168); head.add(eye); this.eyes.push(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 6, 6), pupilMat);
      pupil.position.set(sx * 0.068, 0.035, 0.179); pupil.userData.baseX = pupil.position.x; pupil.userData.baseY = pupil.position.y;
      head.add(pupil); this.pupils.push(pupil);
    }
    // hinged jaw with teeth; the black cavity stretches when it opens
    const jaw = this.jaw = new THREE.Group(); jaw.position.set(0, -0.075, 0.02); head.add(jaw);
    jaw.add(mergedPart(skinMat, [
      [new THREE.BoxGeometry(0.12, 0.05, 0.1), [0, -0.035, 0.08], [0.12, 0, 0]],
      [new THREE.SphereGeometry(0.04, 6, 5), [0, -0.05, 0.13], [0, 0, 0], [1.2, 0.7, 0.8]],
    ]));
    const mouth = this.mouth = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), mouthMat);
    mouth.position.set(0, -0.115, 0.152); mouth.scale.set(0.72, 1.5, 1); head.add(mouth);
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xd8d2bd, roughness: 0.55, emissive: 0x1a1710, emissiveIntensity: 0.4 });
    {
      const topTeeth = [], botTeeth = [];
      for (let i = 0; i < 6; i++) {
        const tx = (i - 2.5) * 0.021;
        topTeeth.push([new THREE.BoxGeometry(0.014, 0.026, 0.012), [tx, -0.06, 0.158]]);
        botTeeth.push([new THREE.BoxGeometry(0.014, 0.024, 0.012), [tx, -0.04, 0.13]]);
      }
      head.add(mergedPart(toothMat, topTeeth));
      jaw.add(mergedPart(toothMat, botTeeth));
    }
    this.eyeMat = eyeMat;
    // eye glow sprite (radial texture so it reads as a soft halo, never a square)
    const glowCanvas = document.createElement('canvas'); glowCanvas.width = glowCanvas.height = 64;
    const gctx = glowCanvas.getContext('2d');
    const ggrad = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    ggrad.addColorStop(0, 'rgba(255,255,255,1)'); ggrad.addColorStop(0.32, 'rgba(255,255,255,0.5)'); ggrad.addColorStop(1, 'rgba(255,255,255,0)');
    gctx.fillStyle = ggrad; gctx.fillRect(0, 0, 64, 64);
    const eyeGlowTex = new THREE.CanvasTexture(glowCanvas); eyeGlowTex.colorSpace = THREE.SRGBColorSpace;
    this.eyeGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: eyeGlowTex, color: 0xcfe6ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.eyeGlow.position.set(0, 0.035, 0.185); this.eyeGlow.scale.setScalar(0.26); head.add(this.eyeGlow);

    // Only the big silhouette parts set castShadow above; tiny merged details
    // (teeth, fingers, toes, ribs) stay out of the shadow pass.
    scene.add(root);

    // state
    this.x = 0; this.z = 0; this.yaw = 0;
    this.state = 'dormant';
    this.stateTime = 0;
    this.active = false;
    this.enraged = false;
    this.frozen = false;
    this.stunT = 0;
    this.apparitionT = 0;
    this.apparitionLethal = false;
    this.path = [];
    this.pathT = 0;
    this.target = null;
    this.targetT = 0;
    this.teleCooldown = 6;
    this.lastTeleport = -999;
    this.stepT = 0;
    this.tilt = 0;
    this.tremble = 0;
    this.stuckT = 0;
    this.doorWait = 0;
    this.attackT = 0;
    this.attackPhase = '';
    this.attackDone = false;
    this.beamLockT = 0;
    this.lastSeenT = 99;
    this.lastKnown = null;
    this.memoryT = 0;
    this.seenPlayer = false;
    this.beamOnMe = false;
    this.alert = 0;
    this.noise = null;
    this.noiseT = 0;
    this.searchList = [];
    this.searchT = 0;
    this.searchPause = 0;
    this.hideTarget = null;
    this.hideFound = false;
    this.hideSearchT = 0;
    this.headYaw = 0;
    this.headPitch = 0;
    this.lookAt = null;
    this.lookT = 0;
    this.vocalT = 0;
    this.info = {
      dist: 99, distance: 99, pan: 0, lit: false, visible: false, active: false,
      enraged: false, state: 'dormant', frozen: true, attack: false, hidden: false,
      alert: 0, strain: 0,
    };
    this.onKill = null;
    this.onStep = null;
    this.onTeleport = null;
    this.onVocal = null;
    this.onStateChange = null;
    this._v = new THREE.Vector3();
    this._d = new THREE.Vector3();
  }

  setRng(rng) { this.rng = rng; }
  setSpeedScale(scale) { this.speedScale = scale; }
  rebuildNav() { this.nav = new NavGrid(this.world); }

  reset(cellX, cellY) {
    this.rebuildNav();
    const c = cellCenter(cellX, cellY);
    this.x = c.x; this.z = c.z; this.yaw = 0;
    this.setState('dormant', true);
    this.active = false; this.enraged = false; this.frozen = false;
    this.stunT = 0; this.apparitionT = 0; this.path = []; this.pathT = 0;
    this.target = null; this.teleCooldown = 8; this.lastTeleport = -999;
    this.tilt = 0; this.stuckT = 0; this.attackT = 0; this.attackPhase = '';
    this.beamLockT = 0; this.lastSeenT = 99; this.lastKnown = null; this.memoryT = 0;
    this.seenPlayer = false; this.alert = 0; this.noise = null; this.noiseT = 0;
    this.searchList = []; this.searchT = 0; this.searchPause = 0;
    this.hideTarget = null; this.hideFound = false; this.hideSearchT = 0;
    this.root.visible = true;
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.yaw;
    this.mouth.scale.set(0.72, 1.5, 1);
    this.info.state = 'dormant';
    this.info.dist = 99; this.info.distance = 99; this.info.active = false; this.info.enraged = false;
    this.info.attack = false; this.info.hidden = false; this.info.hideSearch = false; this.info.strain = 0;
    this.info.lit = false; this.info.visible = false; this.info.frozen = true;
  }

  setState(next, force = false) {
    if (this.state === next) return false;
    const allowed = TRANSITIONS[this.state];
    if (!force && allowed && !allowed.includes(next)) return false;
    this.state = next;
    this.stateTime = 0;
    if (this.onStateChange) this.onStateChange(next);
    return true;
  }

  setActive() {
    if (this.active) return;
    this.active = true;
    this.setState('observing', true);
    this.stateTime = 0;
    this.teleCooldown = 6;
  }

  speedFor(collected) {
    const base = this.enraged ? 3.0 : (collected <= 0 ? 0 : 1.5 + 0.3 * (collected - 1));
    return base * this.speedScale;
  }

  get canSee() { return this.seenPlayer; }

  hearNoise(x, z, strength = 0.5, source = 'noise') {
    if (!this.active || this.enraged) return false;
    const d = Math.hypot(x - this.x, z - this.z);
    const range = 5 + strength * 16;
    if (d > range) return false;
    if (!this.world.hasLOS(this.x, this.z, x, z)) {
      if (d > range * 0.6) return false;
    }
    this.noise = { x, z, strength, source };
    this.noiseT = 2.6;
    this.lookAt = { x, z }; this.lookT = 1.4;
    if (this.state === 'stalking' || this.state === 'observing' || this.state === 'searching') {
      this.setState('investigating');
      this.target = { x, z };
      this.path = []; this.pathT = 0;
    }
    if (source === 'gasp' && this.hideTarget) {
      this.hideFound = true;
      this.target = { x: this.hideTarget.x, z: this.hideTarget.z };
      this.path = []; this.pathT = 0;
      if (this.state !== 'attacking') this.setState('investigating');
    }
    return true;
  }

  noticeHide(spot, seen) {
    if (!spot) return;
    if (seen) {
      this.hideTarget = spot;
      this.hideFound = false;
      this.hideSearchT = 0;
      this.target = { x: spot.x, z: spot.z };
      this.path = []; this.pathT = 0;
      if (this.state !== 'enraged' && this.state !== 'attacking') this.setState('investigating');
    }
  }

  teleportNear(px, pz, camDir, minD = 8, maxD = 12, preferAway = true) {
    const w = this.world;
    const cands = [];
    for (let y = 0; y < w.H; y++) for (let x = 0; x < w.W; x++) {
      if (!isFree(w.grid, x, y)) continue;
      if (this.nav.isBlocked(x, y)) continue;
      const c = cellCenter(x, y);
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < minD || d > maxD) continue;
      if (w.circleHits(c.x, c.z, 0.4)) continue;
      const vx = c.x - px, vz = c.z - pz;
      const dot = camDir ? (vx / d) * camDir.x + (vz / d) * camDir.z : 0;
      if (preferAway && dot > 0.45) continue;
      if (!w.hasLOS(c.x, c.z, px, pz)) continue;
      cands.push(c);
    }
    if (!cands.length) return false;
    const pick = cands[Math.floor(this.rng() * cands.length)];
    this.x = pick.x; this.z = pick.z; this.path = []; this.pathT = 0;
    this.lastTeleport = this._time || 0;
    return true;
  }

  apparitionInView(px, pz, camDir, dist = 9, lethal = false) {
    const w = this.world;
    let best = null;
    for (let d = dist + 3; d >= 6; d -= 0.5) {
      const tx = px + camDir.x * d, tz = pz + camDir.z * d;
      const cx = Math.floor(tx / CELL), cy = Math.floor(tz / CELL);
      if (!isFree(w.grid, cx, cy)) break;
      if (this.nav.isBlocked(cx, cy)) continue;
      if (w.hasLOS(px, pz, tx, tz)) best = { x: tx, z: tz, d };
    }
    if (!best) return false;
    this.x = best.x; this.z = best.z;
    this.setState('apparition', true);
    this.apparitionT = 2.6;
    this.apparitionLethal = lethal;
    this.path = []; this.target = null;
    this.yaw = Math.atan2(px - this.x, pz - this.z);
    return true;
  }

  vanish() {
    this.apparitionT = 0;
    this.setState('stalking', true);
    this.teleCooldown = 0.2;
    this.apparitionLethal = false;
  }

  startEnraged(stun = 3.5) {
    this.enraged = true;
    this.active = true;
    this.setState('enraged', true);
    this.stunT = stun;
    this.teleCooldown = 999;
    this.lastTeleport = 9999;
    this.attackT = 0;
    this.attackPhase = '';
    this.hideTarget = null;
  }

  _vocal(kind) {
    this.vocalT = 0.6;
    if (this.onVocal) this.onVocal(kind);
  }

  _setTarget(x, z) {
    this.target = { x, z };
  }

  _repath(ctx) {
    const [ecx, ecy] = this.world.cellOf(this.x, this.z);
    let tx = this.target ? this.target.x : ctx.px;
    let tz = this.target ? this.target.z : ctx.pz;
    const [tcx, tcy] = this.world.cellOf(tx, tz);
    let p = this.nav.path(ecx, ecy, tcx, tcy);
    p = this.nav.smooth(p, this.x, this.z, 0.34);
    this.path = p;
    this.pathT = 0;
    if (!p.length && (Math.hypot(tx - this.x, tz - this.z) > 1.2)) {
      // target unreachable: pick a nearby free cell
      const alt = this.nav.nearestFree(tcx, tcy, 3);
      if (alt) {
        this.target = { x: cellCenter(alt[0], alt[1]).x, z: cellCenter(alt[0], alt[1]).z };
        this.path = this.nav.smooth(this.nav.path(ecx, ecy, alt[0], alt[1]), this.x, this.z, 0.34);
      }
    }
  }

  _moveAlongPath(dt, speed, ctx) {
    if (this.doorWait > 0) { this.doorWait -= dt; return false; }
    if (!this.path.length) this._repath(ctx);
    let tx = this.target ? this.target.x : ctx.px;
    let tz = this.target ? this.target.z : ctx.pz;
    // Empty path while the target is still ahead (same nav cell, or the goal
    // cell itself): walk straight at the target instead of freezing in place.
    if (!this.path.length && Math.hypot(tx - this.x, tz - this.z) < 0.05) return false;
    if (this.path.length) {
      while (this.path.length > 1) {
        const c0 = cellCenter(this.path[0][0], this.path[0][1]);
        const c1 = cellCenter(this.path[1][0], this.path[1][1]);
        if (Math.hypot(c1.x - this.x, c1.z - this.z) < Math.hypot(c0.x - this.x, c0.z - this.z)) this.path.shift();
        else break;
      }
      const c = cellCenter(this.path[0][0], this.path[0][1]);
      tx = c.x; tz = c.z;
      // Doors: open any closed door on the next cell before colliding with it.
      // Also free itself if a door was slid shut while it was standing in it.
      const door = this.world.doorAtCell && this.world.doorAtCell(this.path[0][0], this.path[0][1]);
      if (door && !door.open) {
        if (Math.hypot(door.x - this.x, door.z - this.z) < 2.8) {
          this.world.openDoor(door);
          this.doorWait = 0.55;
          return false;
        }
      }
      if (this.world.doorAtCell) {
        const [scx, scy] = this.world.cellOf(this.x, this.z);
        const here = this.world.doorAtCell(scx, scy);
        if (here && !here.open) {
          this.world.openDoor(here);
          this.doorWait = 0.55;
          return false;
        }
      }
      if (Math.hypot(tx - this.x, tz - this.z) < Math.max(0.4, speed * dt * 1.6)) {
        this.x = tx; this.z = tz; this.path.shift();
        if (this.path.length) {
          const n = cellCenter(this.path[0][0], this.path[0][1]);
          tx = n.x; tz = n.z;
        }
      }
    }
    const vx = tx - this.x, vz = tz - this.z;
    const vl = Math.hypot(vx, vz) || 1;
    const step = Math.min(vl, speed * dt);
    const moved = this.world.tryMove(this.x, this.z, (vx / vl) * step, (vz / vl) * step, 0.34);
    const md = Math.hypot(moved.x - this.x, moved.z - this.z);
    this.x = moved.x; this.z = moved.z;
    const targetYaw = Math.atan2(vx, vz);
    const dyaw = normAngle(targetYaw - this.yaw);
    this.yaw += dyaw * Math.min(1, dt * (this.enraged ? 9 : 5.5));
    if (md < 0.004) {
      this.stuckT += dt;
      if (this.stuckT > 0.55) {
        this.stuckT = 0;
        this.path = []; this.pathT = 1;
        // small sidestep to unstick on door frames / corners
        const side = this.rng() < 0.5 ? 1 : -1;
        const sx = Math.cos(this.yaw) * side, sz = -Math.sin(this.yaw) * side;
        const sm = this.world.tryMove(this.x, this.z, sx * 0.45, sz * 0.45, 0.34);
        this.x = sm.x; this.z = sm.z;
      }
    } else {
      this.stuckT = Math.max(0, this.stuckT - dt);
    }
    if (md > 0.01) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = this.enraged ? 0.32 : this.state === 'stalking' ? 0.7 : 0.48;
        if (this.onStep) this.onStep(Math.hypot(ctx.px - this.x, ctx.pz - this.z));
      }
    }
    return md > 0.001;
  }

  _startAttack(ctx) {
    if (this.state === 'attacking') return;
    if (this.hideTarget && ctx.hidden) this.hideFound = true;
    this.setState('attacking', true);
    this.attackT = this.enraged ? 0.26 : 0.52;
    this.attackPhase = 'windup';
    this.attackDone = false;
    this.path = [];
    this.yaw = Math.atan2(ctx.px - this.x, ctx.pz - this.z);
    this._vocal('shriek');
  }

  _cancelAttack() {
    this.attackT = 0;
    this.attackPhase = '';
    // The freeze flag is normally decided at the top of update(); when a beam
    // breaks the windup mid-frame, reflect the beam immediately so the same
    // frame already reports the creature as frozen.
    this.frozen = !this.enraged && this.beamOnMe;
    this.setState(this.enraged ? 'enraged' : 'hunting', true);
    this.info.frozen = this.frozen;
  }

  update(dt, time, ctx) {
    this._time = time;
    const { px, pz, camPos, camDir, lightOn, collected, onKill } = ctx;
    const hidden = !!ctx.hidden;
    const hideSpot = ctx.hideSpot || null;
    const w = this.world;

    const dx = this.x - camPos.x, dz = this.z - camPos.z;
    const dist = Math.hypot(dx, dz);
    const eyeY = 1.5;
    const dy = eyeY - camPos.y;
    const len3 = Math.hypot(dx, dy, dz) || 1;
    const dirDot = (dx / len3) * camDir.x + (dy / len3) * camDir.y + (dz / len3) * camDir.z;
    const los = w.hasLOS(camPos.x, camPos.z, this.x, this.z);
    const lit = lightOn && los && dist < 21 && dirDot > 0.885;
    const visible = los && dist < 26 && dirDot > 0.62;
    const pan = clamp((dx * -camDir.z + dz * camDir.x) / Math.max(0.8, dist), -1, 1);

    this.stateTime += dt;
    this.lastSeenT += dt;
    this.memoryT = Math.max(0, this.memoryT - dt);
    this.noiseT = Math.max(0, this.noiseT - dt);
    this.vocalT = Math.max(0, this.vocalT - dt);
    this.alert = Math.max(0, this.alert - dt * 0.16);

    // ---- perception ----
    const seeLOS = !hidden && w.hasLOS(this.x, this.z, px, pz);
    const toPlayerYaw = Math.atan2(px - this.x, pz - this.z);
    const fovDot = Math.cos(normAngle(toPlayerYaw - this.yaw));
    const sightRange = this.enraged ? 26 : 18;
    const wasSeen = this.seenPlayer;
    this.seenPlayer = !hidden && seeLOS && dist < sightRange && fovDot > 0.05;
    this.beamOnMe = lit;
    if (this.seenPlayer) {
      this.lastKnown = { x: px, z: pz };
      this.lastSeenT = 0;
      this.memoryT = 12;
      this.alert = 1;
      this.lookAt = { x: px, z: pz }; this.lookT = 0.5;
    } else if (this.beamOnMe) {
      // the beam itself is a stimulus even if the player is behind it
      this.lastKnown = { x: px, z: pz };
      this.lastSeenT = Math.min(this.lastSeenT, 0.6);
      this.memoryT = Math.max(this.memoryT, 6);
      this.alert = Math.max(this.alert, 0.75);
      this.lookAt = { x: px, z: pz }; this.lookT = 0.8;
    }

    // Beam lock builds strain. It is the fair counter to infinite backpedalling:
    // the light starts to fail and the battery drains faster (main.js).
    if (lit) this.beamLockT = Math.min(8, this.beamLockT + dt);
    else this.beamLockT = Math.max(0, this.beamLockT - dt * 1.6);

    // ---- freeze rules ----
    if (this.state === 'apparition') {
      this.frozen = true;
      this.apparitionT -= dt;
      if (this.apparitionT <= 0) { this.vanish(); if (this.onTeleport) this.onTeleport('vanish'); }
    } else if (this.state === 'dormant') {
      this.frozen = true;
    } else if (this.stunT > 0) {
      this.stunT -= dt; this.frozen = true;
      if (this.stunT <= 0 && this.enraged) this.setState('enraged', true);
    } else if (this.state === 'attacking') {
      this.frozen = false;
    } else if (this.enraged) {
      this.frozen = false;
    } else {
      this.frozen = lit;
    }

    // ---- locker hide search ----
    // If the player is hidden in a locker the creature saw them enter, it walks
    // to the locker, rattles it for 4.2 s and listens for a gasp. While it is at
    // the locker it stays pinned there instead of drifting through its patrol.
    let hidePinned = false;
    if (this.hideTarget && ctx.hidden) {
      const hd = Math.hypot(this.hideTarget.x - this.x, this.hideTarget.z - this.z);
      if (hd < 1.45) {
        hidePinned = true;
        if (!this.hideSearchT) {
          this.hideSearchT = 4.2;
          this.setState('searching', true);
          this.path = [];
          this._vocal('rattle');
          if (this.onTeleport) this.onTeleport('rattle');
        }
        if (this.state !== 'attacking') {
          if (this.state !== 'searching') this.setState('searching', true);
          this.hideSearchT -= dt;
          this.yaw += normAngle(Math.atan2(this.hideTarget.x - this.x, this.hideTarget.z - this.z) - this.yaw) * Math.min(1, dt * 4);
          if (this.hideFound || ctx.gasp) {
            this.hideFound = true;
            hidePinned = false;
            this._startAttack(ctx);
          } else if (this.hideSearchT <= 0) {
            this.hideTarget = null;
            this.hideSearchT = 0;
            this.setState('retreating');
            this._vocal('leave');
            hidePinned = false;
          }
        }
      }
    }

    // ---- state machine ----
    if (!hidePinned && this.active && this.state !== 'dormant' && this.state !== 'apparition' && this.state !== 'stunned') {
      const st = this.state;
      if (this.enraged && st !== 'enraged' && st !== 'attacking') this.setState('enraged', true);

      if (this.state === 'observing') {
        this.yaw += normAngle(toPlayerYaw - this.yaw) * Math.min(1, dt * 2.5);
        if (this.stateTime > 2.4) this.setState('stalking');
      } else if (this.state === 'stalking') {
        if (this.noiseT > 0 && this.noise && this.noise.strength > 0.25) {
          this.target = { x: this.noise.x, z: this.noise.z };
          this.path = []; this.pathT = 0;
          this.setState('investigating');
        } else if (this.seenPlayer && dist < 8.5) {
          this.setState('hunting');
        } else if (dist < 1.55 && !this.frozen) {
          this._startAttack(ctx);
        } else {
          if (this.seenPlayer) this._setTarget(px, pz);
          else if (this.memoryT > 0 && this.lastKnown) this._setTarget(this.lastKnown.x, this.lastKnown.z);
          else {
            // wander toward the player's area without knowing the exact position
            if (!this.target || this.stateTime % 2.5 < dt || Math.hypot(this.target.x - this.x, this.target.z - this.z) < 1.5) {
              const p = this.nav.randomNear(px, pz, 8, 15, this.rng);
              if (p) this._setTarget(p.x, p.z);
            }
          }
          // Blink closer only while genuinely unobserved.
          this.teleCooldown -= dt;
          if (!this.enraged && !lit && !visible && dist > 15 && this.teleCooldown <= 0 && (time - this.lastTeleport) > 8) {
            if (this.teleportNear(px, pz, camDir, 9, 13, true)) {
              this.teleCooldown = 7 + this.rng() * 5;
              if (this.onTeleport) this.onTeleport('blink');
            } else this.teleCooldown = 2;
          }
        }
      } else if (this.state === 'investigating') {
        const nx = this.noise ? this.noise.x : (this.target ? this.target.x : px);
        const nz = this.noise ? this.noise.z : (this.target ? this.target.z : pz);
        this._setTarget(nx, nz);
        if (this.seenPlayer) this.setState('hunting');
        else if (Math.hypot(nx - this.x, nz - this.z) < 1.5 || this.stateTime > 8) {
          this._beginSearch(nx, nz);
        }
      } else if (this.state === 'hunting') {
        if (this.seenPlayer) {
          this._setTarget(px, pz);
          this.lastKnown = { x: px, z: pz };
        } else if (this.lastKnown && this.memoryT > 0) {
          this._setTarget(this.lastKnown.x, this.lastKnown.z);
          if (Math.hypot(this.lastKnown.x - this.x, this.lastKnown.z - this.z) < 1.4) this._beginSearch(this.lastKnown.x, this.lastKnown.z);
        } else {
          this._beginSearch(this.x, this.z);
        }
        if (dist < 1.05 && !this.frozen) this._startAttack(ctx);
        else if (dist > 20 && !this.seenPlayer && this.stateTime > 4) this.setState('stalking');
      } else if (this.state === 'searching') {
        this._updateSearch(dt, ctx);
      } else if (this.state === 'retreating') {
        if (this.seenPlayer) this.setState('hunting');
        else if (this.stateTime > 5) this.setState('stalking');
      } else if (this.state === 'enraged') {
        if (this.seenPlayer) this._setTarget(px, pz);
        else if (this.lastKnown) this._setTarget(this.lastKnown.x, this.lastKnown.z);
        if (dist < 1.2 && !this.frozen) this._startAttack(ctx);
      }

    }

    // attacks (normal or after a hide search)
    if (this.active && this.state === 'attacking') {
      this._updateAttack(dt, ctx, onKill);
    }

    // ---- movement ----
    let moving = false;
    let speed = 0;
    if (!hidePinned && this.active && this.state !== 'dormant' && this.state !== 'apparition' && this.state !== 'stunned' && this.state !== 'attacking') {
      speed = this.speedFor(collected);
      if (this.enraged && lit) speed *= 0.3;
      else if (this.frozen) speed = 0;
      if (this.state === 'observing' || this.state === 'retreating' && this.stateTime < 0.2) speed = 0;
      if (this.state === 'stalking' && !this.seenPlayer && dist < 3.4 && !this.enraged) speed = 0;
      if (speed > 0) {
        this.pathT -= dt;
        if (this.pathT <= 0) { this._repath(ctx); this.pathT = this.enraged ? 0.22 : 0.4; }
        moving = this._moveAlongPath(dt, speed, ctx);
      }
    }
    if (this.state === 'attacking') moving = false;

    // ---- pose / animation ----
    this._animate(dt, time, { moving, lit, dist, hidden, px, pz, camPos });

    // ---- kill checks ----
    if (onKill) {
      const hiddenProtected = hidden && !(this.hideFound && this.hideTarget);
      if (!hiddenProtected && this.state !== 'apparition' && this.state !== 'attacking' && !this.frozen && this.active) {
        const kr = this.enraged ? 1.15 : 0.95;
        if (dist < kr) this._startAttack(ctx);
      }
      if (this.state === 'apparition' && this.apparitionLethal && dist < 0.6) onKill();
    }

    this.info.dist = dist; this.info.distance = dist; this.info.pan = pan; this.info.lit = lit;
    this.info.visible = visible; this.info.active = this.active; this.info.enraged = this.enraged;
    this.info.state = this.state; this.info.frozen = this.frozen; this.info.attack = this.state === 'attacking';
    this.info.hidden = hidden; this.info.alert = this.alert;
    this.info.strain = clamp(this.beamLockT / 6, 0, 1);
    this.info.hideSearch = this.hideSearchT > 0;
  }

  _beginSearch(x, z) {
    const [cx, cy] = this.world.cellOf(x, z);
    this.searchList = this.nav.searchPoints(cx, cy, this.rng);
    this.searchT = 0;
    this.searchPause = 0;
    this.setState('searching');
    if (this.searchList.length) this._setTarget(this.searchList[0].x, this.searchList[0].z);
  }

  _updateSearch(dt, ctx) {
    if (this.seenPlayer) { this.setState('hunting'); return; }
    this.searchT += dt;
    this.searchPause = Math.max(0, this.searchPause - dt);
    if (this.searchPause > 0) return;
    if (!this.searchList.length) { this.setState('retreating'); return; }
    const p = this.searchList[0];
    if (Math.hypot(p.x - this.x, p.z - this.z) < 1.1) {
      this.searchList.shift();
      this.searchPause = 1.1;
      if (this.searchList.length) this._setTarget(this.searchList[0].x, this.searchList[0].z);
      else this.setState('retreating');
    } else {
      this._setTarget(p.x, p.z);
    }
    if (this.searchT > 11) this.setState('retreating');
  }

  _updateAttack(dt, ctx, onKill) {
    const { px, pz, camPos, lightOn } = ctx;
    const dist = Math.hypot(px - this.x, pz - this.z);
    this.yaw += normAngle(Math.atan2(px - this.x, pz - this.z) - this.yaw) * Math.min(1, dt * 8);
    if (this.attackPhase === 'windup') {
      this.attackT -= dt;
      // Fairness: in the normal phase, a beam on it cancels the strike.
      const litNow = lightOn && this.world.hasLOS(camPos.x, camPos.z, this.x, this.z) && dist < 21 &&
        (() => {
          const dx = this.x - camPos.x, dy = 1.5 - camPos.y, dz = this.z - camPos.z;
          const l = Math.hypot(dx, dy, dz) || 1;
          return (dx / l) * ctx.camDir.x + (dy / l) * ctx.camDir.y + (dz / l) * ctx.camDir.z > 0.885;
        })();
      if (!this.enraged && litNow) { this._cancelAttack(); return; }
      if (dist > (this.enraged ? 2.2 : 1.9)) { this._cancelAttack(); return; }
      if (this.attackT <= 0) {
        this.attackPhase = 'lunge';
        this.attackT = this.enraged ? 0.32 : 0.24;
        this.lungeX = Math.sin(this.yaw) * (this.enraged ? 1.1 : 0.85);
        this.lungeZ = Math.cos(this.yaw) * (this.enraged ? 1.1 : 0.85);
      }
    } else if (this.attackPhase === 'lunge') {
      this.attackT -= dt;
      const moved = this.world.tryMove(this.x, this.z, this.lungeX * dt * 5.5, this.lungeZ * dt * 5.5, 0.32);
      this.x = moved.x; this.z = moved.z;
      if (this.attackT <= 0) {
        const d = Math.hypot(ctx.px - this.x, ctx.pz - this.z);
        const kr = this.enraged ? 1.3 : 1.05;
        if (d < kr && onKill) onKill();
        this.attackPhase = 'recover';
        this.attackT = 0.55;
      }
    } else if (this.attackPhase === 'recover') {
      this.attackT -= dt;
      if (this.attackT <= 0) {
        this.attackPhase = '';
        this.setState(this.enraged ? 'enraged' : 'hunting', true);
      }
    }
  }

  _animate(dt, time, { moving, lit, dist, hidden, px, pz, camPos }) {
    const r = this.root;
    r.position.set(this.x, 0, this.z);
    r.rotation.y = this.yaw;

    const stalking = this.state === 'stalking' || this.state === 'observing' || this.state === 'investigating';
    const run = this.state === 'hunting' || this.state === 'enraged';
    const attack = this.state === 'attacking';
    const bobAmp = moving ? (run ? 0.075 : stalking ? 0.035 : 0.05) : 0;
    const bob = moving ? Math.abs(Math.sin(time * (this.enraged ? 11 : run ? 8.5 : 5.2))) * bobAmp : 0;
    this.body.position.y = bob + (this.state === 'dormant' ? Math.sin(time * 0.8) * 0.01 : 0);
    const lean = attack ? 0.38 : run ? (this.enraged ? 0.34 : 0.2) : moving ? 0.12 : this.frozen ? 0.05 : 0.08;
    this.body.rotation.x += (lean - this.body.rotation.x) * Math.min(1, dt * 6);

    const swingSpeed = this.enraged ? 11 : run ? 8.5 : 5.2;
    const phase = time * swingSpeed;
    const swingAmp = this.enraged ? 0.8 : run ? 0.55 : stalking ? 0.3 : 0.4;
    const swing = moving ? Math.sin(phase) * swingAmp : 0;

    // legs: opposing stride, knee lift and a foot that stays planted
    const stride = moving ? (run ? 0.62 : stalking ? 0.24 : 0.4) : 0;
    for (const leg of this.legs) {
      const p = phase + (leg.side > 0 ? Math.PI : 0);
      let hipTarget = Math.sin(p) * stride;
      if (attack) hipTarget = leg.side > 0 ? -0.28 : 0.2;
      if (this.frozen) hipTarget = leg.side > 0 ? -0.06 : 0.06;
      leg.hip.rotation.x += (hipTarget - leg.hip.rotation.x) * Math.min(1, dt * 10);
      const lift = moving ? Math.max(0, Math.sin(p)) * (run ? 0.7 : 0.36) : 0;
      const kneeTarget = this.frozen ? 0.16 : attack ? 0.3 : 0.05 + lift;
      leg.knee.rotation.x += (kneeTarget - leg.knee.rotation.x) * Math.min(1, dt * 10);
      leg.ankle.rotation.x += ((-leg.hip.rotation.x - leg.knee.rotation.x) * 0.72 - leg.ankle.rotation.x) * Math.min(1, dt * 12);
    }

    // breathing chest + rag sway
    const breathe = 1 + Math.sin(time * (run ? 2.4 : 1.15)) * (run ? 0.022 : 0.012);
    this.chest.scale.set(1, breathe, 1);
    for (const rag of this.rags) {
      rag.mesh.rotation.x = Math.sin(time * (run ? 7 : 3.2) + rag.phase) * (moving ? 0.16 : 0.045);
      rag.mesh.rotation.z = rag.baseZ + Math.sin(time * 1.7 + rag.phase) * 0.05;
    }

    if (!moving && !this.frozen) this.tilt = Math.max(0, this.tilt - dt * 1.1);
    if (this.frozen) this.tilt = Math.min(1, this.tilt + dt * (this.beamLockT > 2.5 ? 0.75 : 0.45));

    for (let i = 0; i < this.arms.length; i++) {
      const arm = this.arms[i];
      const side = arm.userData.side;
      if (attack) {
        const reach = this.attackPhase === 'windup' ? -1.3 : -1.75;
        arm.rotation.x += (reach - arm.rotation.x) * Math.min(1, dt * 10);
        arm.rotation.z += (side * 0.22 - arm.rotation.z) * Math.min(1, dt * 8);
      } else if (moving) {
        arm.rotation.x = swing * side * 0.85 + (stalking ? 0.28 : 0.15);
        arm.rotation.z += (side * (stalking ? 0.28 : 0.1) - arm.rotation.z) * Math.min(1, dt * 4);
      } else if (this.frozen) {
        arm.rotation.x = -this.tilt * 0.65;
        arm.rotation.z = side * (0.08 + this.tilt * 0.9);
      } else {
        arm.rotation.x += (Math.sin(time * 1.3 + side) * 0.08 - arm.rotation.x) * dt * 3;
        arm.rotation.z += (side * 0.08 - arm.rotation.z) * dt * 4;
      }
      const elbowTarget = attack ? -0.06 : this.frozen ? -0.62 : run ? -0.5 : -0.3;
      this.elbows[i].rotation.x += (elbowTarget - this.elbows[i].rotation.x) * Math.min(1, dt * 7);
    }

    // Head leads the body; while frozen, the head stays mostly still but the
    // eyes keep following the player.
    let wantHeadYaw = 0;
    let wantHeadPitch = 0;
    if (this.lookAt && this.lookT > 0) {
      this.lookT -= dt;
      const want = Math.atan2(this.lookAt.x - this.x, this.lookAt.z - this.z);
      wantHeadYaw = clamp(normAngle(want - this.yaw), -1.0, 1.0);
    } else if (this.frozen || this.state === 'observing' || this.state === 'apparition') {
      const want = Math.atan2(px - this.x, pz - this.z);
      wantHeadYaw = clamp(normAngle(want - this.yaw), -0.95, 0.95);
      wantHeadPitch = clamp((camPos.y - 1.5) * 0.7, -0.35, 0.35);
    } else if (moving) {
      wantHeadYaw = Math.sin(time * 1.7) * 0.12;
      wantHeadPitch = -0.08 + Math.sin(time * 2.3) * 0.06;
    }
    this.head.rotation.y += (wantHeadYaw - this.head.rotation.y) * Math.min(1, dt * 4);
    this.head.rotation.x += (wantHeadPitch - this.head.rotation.x) * Math.min(1, dt * 4);
    const jitter = (Math.sin(time * 31.7) * 0.5 + Math.sin(time * 17.3) * 0.5) * (this.frozen ? 0.03 : 0.012);
    this.head.rotation.z = this.tilt * 0.8 + jitter + (this.state === 'dormant' ? Math.sin(time * 0.4) * 0.22 : 0);

    // eyes + pupils track even while the body is frozen
    const pdx = px - this.x, pdz = pz - this.z;
    const pYaw = Math.atan2(pdx, pdz);
    const localYaw = normAngle(pYaw - this.yaw - this.head.rotation.y);
    const pupilX = clamp(localYaw * 0.05, -0.012, 0.012);
    const pupilY = clamp((camPos.y - 1.5) * 0.025, -0.009, 0.009);
    for (const pupil of this.pupils) {
      pupil.position.x += (pupil.userData.baseX + pupilX - pupil.position.x) * Math.min(1, dt * 10);
      pupil.position.y += (pupil.userData.baseY + pupilY - pupil.position.y) * Math.min(1, dt * 10);
    }
    const glow = this.state === 'dormant' ? 0.35 : this.frozen ? 3.8 : 2.4;
    this.eyeMat.emissiveIntensity += (glow + Math.sin(time * 9) * 0.5 - this.eyeMat.emissiveIntensity) * Math.min(1, dt * 5);
    this.eyeGlow.material.opacity = this.state === 'dormant' ? 0.08 : this.frozen ? 0.95 : 0.55;
    this.eyeGlow.material.color.setHex(this.enraged ? 0xff3b2a : 0xcfe6ff);
    this.eyeMat.emissive.setHex(this.enraged ? 0xff2a1a : 0xdff0ff);

    // mouth opens when enraged / attacking / vocalising; the jaw hinges and the
    // black cavity stretches with it.
    const mouthOpen = attack ? (this.attackPhase === 'windup' ? 1.8 : 2.4) : this.enraged ? 1.8 : this.vocalT > 0 ? 1.6 : 1.0;
    const jawOpen = (mouthOpen - 1) * 0.3;
    this.jaw.rotation.x += (jawOpen - this.jaw.rotation.x) * Math.min(1, dt * 10);
    this.mouth.scale.y += (1.5 * (1 + (mouthOpen - 1) * 0.8) - this.mouth.scale.y) * Math.min(1, dt * 10);
    this.mouth.position.y = -0.115 - (mouthOpen - 1) * 0.02;

    // fingers curl while hunting, relax when idle
    const curl = run || attack ? 1 : this.frozen ? 0.55 : 0.15;
    for (const hand of this.hands) {
      hand.wrist.rotation.x += ((run || attack ? -0.42 : -0.08) - hand.wrist.rotation.x) * Math.min(1, dt * 5);
      for (const f of hand.fingers) {
        f.base.rotation.x += ((0.2 + curl * 0.45) - f.base.rotation.x) * Math.min(1, dt * 6);
        f.mid.rotation.x += ((0.22 + curl * 0.6) - f.mid.rotation.x) * Math.min(1, dt * 6);
      }
      hand.thumbBase.rotation.x += ((0.35 + curl * 0.3) - hand.thumbBase.rotation.x) * Math.min(1, dt * 6);
    }

    // root tremble when the beam holds it
    this.tremble = this.frozen && this.state !== 'dormant' && lit ? 1 : 0;
    if (this.tremble) {
      r.position.x += (this.rng() - 0.5) * (0.008 + this.beamLockT * 0.002);
      r.position.z += (this.rng() - 0.5) * (0.008 + this.beamLockT * 0.002);
    }
  }
}
