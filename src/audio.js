// Procedural Web Audio engine for SUBLEVEL B. No sample files: everything is synthesised.
// Signal flow: sources -> bus (ambience | sfx | creature | ui) -> master -> compressor -> destination.
// Positions are attenuated and panned relative to the player's ears (setListener).
const MAX_VOICES = 34;
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.vols = { master: 0.85, ambience: 0.8, sfx: 1.0, creature: 1.0 };
    this.listener = { x: 0, z: 0, yaw: 0 };
    this._hbNext = 0;
    this._entity = null;
    this._voiceEnds = [];
    this._duckT = 0;
    this._lastZap = -9;
  }

  async init() {
    if (this.ready) { if (this.ctx.state === 'suspended') await this.ctx.resume(); this._applyVolumes(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.0001;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.22;
    this.master.connect(comp); comp.connect(ctx.destination);
    const bus = (v) => { const g = ctx.createGain(); g.gain.value = v; g.connect(this.master); return g; };
    this.busAmb = bus(this.vols.ambience);
    this.busSfx = bus(this.vols.sfx);
    this.busEnt = bus(this.vols.creature);
    this.busUi = bus(0.6);

    // 2s white noise buffer (shared by every noise voice)
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;

    const shaperCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; shaperCurve[i] = Math.tanh(x * 4); }
    this.shaperCurve = shaperCurve;

    this._buildAmbience();
    this._buildEntityLoop();
    this.ready = true;
    this._applyVolumes(0.25);
    if (ctx.state === 'suspended') await ctx.resume();
  }

  get t() { return this.ctx.currentTime; }

  // ---------- mixer ----------
  _applyVolumes(smooth = 0.05) {
    if (!this.ready) return;
    const t = this.t, v = this.vols, master = this.muted ? 0.0001 : Math.max(0.0001, v.master);
    this.master.gain.setTargetAtTime(master, t, smooth);
    this.busAmb.gain.setTargetAtTime(Math.max(0.0001, v.ambience), t, smooth);
    this.busSfx.gain.setTargetAtTime(Math.max(0.0001, v.sfx), t, smooth);
    this.busEnt.gain.setTargetAtTime(Math.max(0.0001, v.creature), t, smooth);
    // A volume change during a hard-silence event must not un-duck the buses early.
    if (this._silenceUntil && t < this._silenceUntil) {
      this.busSfx.gain.cancelScheduledValues(t);
      this.busAmb.gain.cancelScheduledValues(t);
      this.busSfx.gain.setTargetAtTime(0.0001, t, 0.1);
      this.busAmb.gain.setTargetAtTime(0.0001, t, 0.1);
      this.busSfx.gain.setTargetAtTime(Math.max(0.0001, v.sfx), this._silenceUntil, 0.35);
      this.busAmb.gain.setTargetAtTime(Math.max(0.0001, v.ambience), this._silenceUntil, 0.5);
    }
  }
  setVolumes(vols = {}) {
    for (const k of ['master', 'ambience', 'sfx', 'creature']) {
      if (typeof vols[k] === 'number' && isFinite(vols[k])) this.vols[k] = Math.max(0, Math.min(1.5, vols[k]));
    }
    this._applyVolumes();
  }
  setMuted(m) { this.muted = !!m; this._applyVolumes(0.02); }
  setListener(x, z, yaw) { this.listener.x = x; this.listener.z = z; this.listener.yaw = yaw; }

  // Spatialisation: returns pan (-1..1) and distance attenuation for a world point.
  _sp(pos) {
    if (!pos || !isFinite(pos.x) || !isFinite(pos.z)) return { pan: 0, att: 1 };
    const L = this.listener;
    if (!isFinite(L.x) || !isFinite(L.z) || !isFinite(L.yaw)) return { pan: 0, att: 1 };
    const dx = pos.x - L.x, dz = pos.z - L.z;
    const d = Math.hypot(dx, dz);
    const fx = -Math.sin(L.yaw), fz = -Math.cos(L.yaw);
    const rx = -fz, rz = fx;
    const pan = d > 0.05 ? Math.max(-1, Math.min(1, (dx * rx + dz * rz) / Math.max(1.2, d) * 1.25)) : 0;
    const att = 1 / (1 + Math.pow(d / 8.5, 1.65));
    return { pan, att };
  }

  // Voice budget: prevents runaway node creation if many events overlap.
  // Finished voices are pruned on every call — pruning only above the cap would
  // wedge the budget shut permanently once 34 voices had ever been started.
  _voice(dur) {
    const now = this.t;
    if (this._voiceEnds.length) this._voiceEnds = this._voiceEnds.filter(e => e > now);
    if (this._voiceEnds.length >= MAX_VOICES) return false;
    this._voiceEnds.push(now + dur + 0.1);
    return true;
  }

  _buildAmbience() {
    const ctx = this.ctx, t = ctx.currentTime;
    this.ambGain = ctx.createGain(); this.ambGain.gain.value = 0; this.ambGain.connect(this.busAmb);
    this.ambSfxGain = ctx.createGain(); this.ambSfxGain.gain.value = 1; this.ambSfxGain.connect(this.busSfx);

    // deep drone cluster
    const droneFilter = ctx.createBiquadFilter(); droneFilter.type = 'lowpass'; droneFilter.frequency.value = 150; droneFilter.Q.value = 3;
    droneFilter.connect(this.ambGain);
    for (const [f, type, g] of [[36.7, 'sine', 0.5], [55.1, 'triangle', 0.22], [73.6, 'sine', 0.16], [110.4, 'sawtooth', 0.05]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = g;
      o.connect(og); og.connect(droneFilter); o.start(t);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
    const lfoG = ctx.createGain(); lfoG.gain.value = 55;
    lfo.connect(lfoG); lfoG.connect(droneFilter.frequency); lfo.start(t);

    // airy wind bed
    const wind = ctx.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.8;
    const wg = ctx.createGain(); wg.gain.value = 0.05;
    wind.connect(wf); wf.connect(wg); wg.connect(this.ambGain); wind.start(t);
    const wlfo = ctx.createOscillator(); wlfo.frequency.value = 0.11;
    const wlfoG = ctx.createGain(); wlfoG.gain.value = 0.025;
    wlfo.connect(wlfoG); wlfoG.connect(wg.gain); wlfo.start(t);

    // room tone: low ventilation hum (always on, ducks during silence events)
    const vent = ctx.createBufferSource(); vent.buffer = this.noise; vent.loop = true;
    const vf = ctx.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 220; vf.Q.value = 1.2;
    const vg = ctx.createGain(); vg.gain.value = 0.09;
    vent.connect(vf); vf.connect(vg); vg.connect(this.ambSfxGain); vent.start(t);

    this.ambGain.gain.setTargetAtTime(0.8, t, 1.5);
  }

  _buildEntityLoop() {
    const ctx = this.ctx, t = ctx.currentTime;
    const out = ctx.createGain(); out.gain.value = 0;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) { out.connect(pan); pan.connect(this.busEnt); } else out.connect(this.busEnt);

    // low growl: saw cluster -> lowpass -> waveshaper
    const growlGain = ctx.createGain(); growlGain.gain.value = 0.55;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240; lp.Q.value = 4;
    const ws = ctx.createWaveShaper(); ws.curve = this.shaperCurve;
    lp.connect(ws); ws.connect(growlGain); growlGain.connect(out);
    this.entOsc = [];
    for (const f of [41, 43.7, 62]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = f === 62 ? 0.3 : 0.5;
      o.connect(g); g.connect(lp); o.start(t); this.entOsc.push({ o, f });
    }
    const trem = ctx.createOscillator(); trem.frequency.value = 5.3;
    const tremG = ctx.createGain(); tremG.gain.value = 0.18;
    trem.connect(tremG); tremG.connect(growlGain.gain); trem.start(t);

    // wet breathing layer with slow swells
    const br = ctx.createBufferSource(); br.buffer = this.noise; br.loop = true;
    const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 560; bf.Q.value = 1.6;
    const bg = ctx.createGain(); bg.gain.value = 0.22;
    br.connect(bf); bf.connect(bg); bg.connect(out); br.start(t);
    const blfo = ctx.createOscillator(); blfo.frequency.value = 0.62;
    const blfoG = ctx.createGain(); blfoG.gain.value = 0.17;
    blfo.connect(blfoG); blfoG.connect(bg.gain); blfo.start(t);

    this._entity = { out, pan, lp };
  }

  // Called every frame by main with proximity info.
  updateEntity({ distance = 99, pan = 0, lit = false, active = false, enraged = false, strain = 0 } = {}) {
    if (!this.ready || !this._entity) return;
    const t = this.t;
    let vol = 0;
    if (active) {
      const proximity = Math.max(0, 1 - distance / 26);
      vol = 0.08 + proximity * proximity * 0.85 + (lit ? 0.26 : 0) + (enraged ? 0.28 : 0) + strain * 0.15;
      vol = Math.min(vol, 1.2);
    }
    this._entity.out.gain.setTargetAtTime(vol, t, 0.12);
    if (this._entity.pan) this._entity.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.08);
    const pitch = 1 + (enraged ? 0.28 : 0) + (lit ? 0.12 : 0) + strain * 0.06;
    for (const { o, f } of this.entOsc) o.frequency.setTargetAtTime(f * pitch, t, 0.15);
  }
  stopEntity() { this.updateEntity({}); }
  get entityVolume() { return this._entity ? this._entity.out.gain.value : 0; }

  // ---------- low level voices ----------
  _noiseBurst({ dur = 0.15, vol = 0.3, type = 'bandpass', f0 = 800, f1 = f0, q = 1, pan = 0, delay = 0, attack = 0.004, curve = 'exp', dest = null, pos = null }) {
    if (!this.ready || !this._voice(dur + delay)) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    let p = pan, v = vol;
    if (pos) { const s = this._sp(pos); p = s.pan; v = vol * s.att; }
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(Math.max(20, f0), t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, v), t + attack);
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    else g.gain.linearRampToValueAtTime(0.0001, t + dur);
    let node = g;
    if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, p)); g.connect(pn); node = pn; }
    src.connect(flt); flt.connect(g); node.connect(dest || this.busSfx);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.06);
  }

  _tone({ f0 = 440, f1 = f0, dur = 0.2, vol = 0.3, type = 'sine', pan = 0, delay = 0, attack = 0.005, curve = 'exp', dest = null, pos = null }) {
    if (!this.ready || !this._voice(dur + delay)) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    let p = pan, v = vol;
    if (pos) { const s = this._sp(pos); p = s.pan; v = vol * s.att; }
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(Math.max(10, f0), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, v), t + attack);
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    else g.gain.linearRampToValueAtTime(0.0001, t + dur);
    let node = g;
    if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, p)); g.connect(pn); node = pn; }
    o.connect(g); node.connect(dest || this.busSfx);
    o.start(t); o.stop(t + dur + 0.06);
  }

  // ---------- gameplay sounds ----------
  uiClick() { this._tone({ f0: 620, f1: 300, dur: 0.07, vol: 0.22, type: 'square', dest: this.busUi }); }
  footstep(sprint = false, surface = 0) {
    const v = sprint ? 0.3 : 0.2;
    this._noiseBurst({ dur: 0.09, vol: v, type: 'lowpass', f0: 420 + Math.random() * 160 + surface * 120, f1: 140, q: 0.7 });
    this._tone({ f0: 85 + Math.random() * 20, f1: 45, dur: 0.09, vol: v * 0.7 });
    if (Math.random() < 0.25) this._noiseBurst({ dur: 0.05, vol: 0.05, type: 'highpass', f0: 2400, f1: 2000, delay: 0.02 });
  }
  playerGasp() {
    this._noiseBurst({ dur: 0.5, vol: 0.32, type: 'bandpass', f0: 900, f1: 1500, q: 1.4, attack: 0.08, curve: 'lin' });
    this._tone({ f0: 170, f1: 240, dur: 0.35, vol: 0.1, type: 'triangle' });
  }
  breathHold(on) {
    this._tone({ f0: on ? 260 : 190, f1: on ? 210 : 250, dur: 0.22, vol: 0.08, type: 'sine', attack: 0.05, curve: 'lin' });
  }
  entityStep(prox = 0.5, pan = 0) {
    const v = 0.08 + 0.36 * prox;
    this._tone({ f0: 62 + Math.random() * 10, f1: 36, dur: 0.16, vol: v, pan });
    this._noiseBurst({ dur: 0.1, vol: v * 0.6, type: 'lowpass', f0: 520, f1: 180, q: 0.8, pan });
  }
  pickup() { this._tone({ f0: 520, f1: 780, dur: 0.14, vol: 0.25, type: 'triangle' }); this._tone({ f0: 1040, f1: 1560, dur: 0.22, vol: 0.12, type: 'sine', delay: 0.08 }); }
  paper() { this._noiseBurst({ dur: 0.22, vol: 0.2, type: 'highpass', f0: 1800, f1: 3600, q: 0.7, attack: 0.03, curve: 'lin' }); }
  sigil() {
    this._tone({ f0: 196, f1: 392, dur: 0.9, vol: 0.22, type: 'sine', attack: 0.15, curve: 'lin' });
    this._tone({ f0: 294, f1: 588, dur: 1.1, vol: 0.14, type: 'triangle', attack: 0.2, delay: 0.1, curve: 'lin' });
  }
  battery() { this._tone({ f0: 240, f1: 480, dur: 0.12, vol: 0.22, type: 'square' }); this._noiseBurst({ dur: 0.08, vol: 0.12, type: 'highpass', f0: 3000, f1: 2000, delay: 0.1 }); }
  flashlightClick() { this._noiseBurst({ dur: 0.03, vol: 0.25, type: 'highpass', f0: 2600, f1: 1800 }); this._tone({ f0: 180, f1: 120, dur: 0.04, vol: 0.12, type: 'square' }); }
  breakerInsert() {
    this._noiseBurst({ dur: 0.12, vol: 0.4, type: 'lowpass', f0: 900, f1: 200 });
    this._tone({ f0: 140, f1: 70, dur: 0.16, vol: 0.35, type: 'square' });
    this._tone({ f0: 900, f1: 500, dur: 0.08, vol: 0.08, type: 'square', delay: 0.03 });
  }
  powerOn() {
    this._tone({ f0: 50, f1: 110, dur: 1.6, vol: 0.35, type: 'sawtooth', attack: 0.2 });
    this._tone({ f0: 100, f1: 100, dur: 2.2, vol: 0.16, type: 'sine', attack: 0.4, curve: 'lin' });
    this._noiseBurst({ dur: 0.5, vol: 0.35, type: 'bandpass', f0: 2600, f1: 400, q: 2 });
    this._tone({ f0: 60, f1: 42, dur: 0.6, vol: 0.4 });
  }
  doorUnlock() {
    this._tone({ f0: 180, f1: 90, dur: 0.5, vol: 0.3, type: 'sawtooth' });
    this._noiseBurst({ dur: 0.4, vol: 0.22, type: 'bandpass', f0: 700, f1: 300, q: 3 });
    this._tone({ f0: 440, f1: 660, dur: 0.3, vol: 0.14, type: 'sine', delay: 0.35 });
  }
  elevatorRumble() {
    this._tone({ f0: 44, f1: 52, dur: 4.2, vol: 0.28, type: 'sawtooth', attack: 0.6, curve: 'lin' });
    this._noiseBurst({ dur: 3.8, vol: 0.18, type: 'lowpass', f0: 180, f1: 90, q: 0.7, attack: 0.8, curve: 'lin' });
  }
  heartbeat(strength) {
    if (!this.ready || strength <= 0.02) { this._hbNext = 0; return; }
    const ctx = this.ctx, t = ctx.currentTime;
    if (t < this._hbNext) return;
    const bpm = 52 + strength * 92;
    const period = 60 / bpm;
    const v = 0.22 + strength * 0.5;
    this._tone({ f0: 62, f1: 34, dur: 0.16, vol: v, curve: 'exp' });
    this._tone({ f0: 74, f1: 40, dur: 0.13, vol: v * 0.7, delay: 0.17 });
    this._noiseBurst({ dur: 0.08, vol: v * 0.25, type: 'lowpass', f0: 180, f1: 80 });
    this._hbNext = t + Math.max(0.34, period);
  }
  whisper(pan = 0, pos = null) {
    if (!this.ready) return;
    const ctx = this.ctx, start = ctx.currentTime;
    if (pos) { const s = this._sp(pos); pan = s.pan + pan * 0.4; }
    const dur = 1.0 + Math.random() * 1.2;
    if (!this._voice(dur)) return;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 6;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1100 + Math.random() * 900; f2.Q.value = 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, start);
    const syllables = 4 + Math.floor(Math.random() * 5);
    for (let i = 0; i < syllables; i++) {
      const st = start + (i / syllables) * dur;
      const fq = 1200 + Math.random() * 2200;
      f1.frequency.setValueAtTime(fq, st);
      f1.frequency.exponentialRampToValueAtTime(fq * (0.6 + Math.random() * 0.7), st + dur / syllables);
      g.gain.linearRampToValueAtTime(0.11 + Math.random() * 0.1, st + 0.03);
      g.gain.linearRampToValueAtTime(0.008, st + dur / syllables * 0.85);
    }
    g.gain.linearRampToValueAtTime(0.0001, start + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(f1); f1.connect(f2); f2.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(this.busSfx); } else g.connect(this.busSfx);
    src.start(start, Math.random()); src.stop(start + dur + 0.1);
  }
  creak(pan = 0, pos = null) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = 0.7 + Math.random() * 0.8;
    if (!this._voice(dur)) return;
    if (pos) pan = this._sp(pos).pan;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const base = 90 + Math.random() * 90;
    o.frequency.setValueAtTime(base, t);
    o.frequency.linearRampToValueAtTime(base * (0.7 + Math.random() * 0.7), t + dur);
    for (let i = 1; i < 6; i++) o.frequency.linearRampToValueAtTime(base * (0.6 + Math.random() * 0.8), t + dur * i / 6);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 550 + Math.random() * 500; bp.Q.value = 7;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.1); g.gain.linearRampToValueAtTime(0.05, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.connect(bp); bp.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(this.busSfx); } else g.connect(this.busSfx);
    o.start(t); o.stop(t + dur + 0.05);
  }
  slam(pan = 0, pos = null) {
    let p = pan; if (pos) p = this._sp(pos).pan;
    this._noiseBurst({ dur: 0.5, vol: 0.55, type: 'lowpass', f0: 260, f1: 60, pan: p, pos });
    this._tone({ f0: 75, f1: 32, dur: 0.45, vol: 0.5, pan: p, pos });
    this._noiseBurst({ dur: 0.12, vol: 0.28, type: 'highpass', f0: 1800, f1: 900, pan: p, pos });
  }
  whoosh(pan = 0, vol = 0.35, pos = null) {
    let p = pan; if (pos) p = this._sp(pos).pan + pan * 0.3;
    this._noiseBurst({ dur: 0.55, vol, type: 'bandpass', f0: 240, f1: 1700, q: 2.5, pan: p, attack: 0.14, curve: 'lin', pos });
    this._tone({ f0: 180, f1: 60, dur: 0.5, vol: vol * 0.5, type: 'sawtooth', pan: p, pos });
  }
  stinger() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this._tone({ f0: 150, f1: 34, dur: 1.3, vol: 0.55, type: 'sine' });
    this._noiseBurst({ dur: 0.8, vol: 0.35, type: 'highpass', f0: 1200, f1: 6000, q: 0.8 });
    const ws = ctx.createWaveShaper(); ws.curve = this.shaperCurve;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    ws.connect(g); g.connect(this.busSfx);
    for (const [f, d] of [[740, 0], [784, 3], [1108, -4], [1175, 2]]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.9);
      o.detune.value = d; o.connect(ws); o.start(t); o.stop(t + 1.6);
    }
  }
  jumpscare() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this._tone({ f0: 160, f1: 26, dur: 1.8, vol: 0.9, type: 'sine' });
    this._tone({ f0: 90, f1: 30, dur: 1.4, vol: 0.5, type: 'sawtooth', delay: 0.02 });
    this._noiseBurst({ dur: 0.9, vol: 0.6, type: 'lowpass', f0: 3200, f1: 120, q: 0.5 });
    this._noiseBurst({ dur: 1.2, vol: 0.35, type: 'highpass', f0: 2400, f1: 5200, q: 0.6, delay: 0.01 });
    const ws = ctx.createWaveShaper(); ws.curve = this.shaperCurve;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.55, t + 0.01); g.gain.setValueAtTime(0.5, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.0);
    ws.connect(g); g.connect(this.busSfx);
    for (const [f, d] of [[980, 0], [1040, 6], [1390, -7], [1660, 3], [2330, -5]]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.42, t + 1.4);
      o.detune.value = d;
      const vib = ctx.createOscillator(); vib.frequency.value = 11 + Math.random() * 6;
      const vg = ctx.createGain(); vg.gain.value = 40; vib.connect(vg); vg.connect(o.frequency); vib.start(t); vib.stop(t + 2.1);
      o.connect(ws); o.start(t); o.stop(t + 2.1);
    }
  }
  win() {
    if (!this.ready) return;
    for (const [f, d] of [[110, 0], [164.8, 0.15], [220, 0.3], [329.6, 0.45]]) this._tone({ f0: f, f1: f, dur: 3.0, vol: 0.14, type: 'sine', attack: 0.8, curve: 'lin', delay: d });
    this._noiseBurst({ dur: 2.5, vol: 0.12, type: 'highpass', f0: 300, f1: 1600, attack: 1.2, curve: 'lin' });
  }
  lose() {
    if (!this.ready) return;
    this._tone({ f0: 55, f1: 24, dur: 4.0, vol: 0.5, type: 'sawtooth', attack: 0.05, curve: 'lin' });
  }
  setAmbience(level) { this._ambLevel = level; if (this.ready) this.ambGain.gain.setTargetAtTime(level, this.t, 0.6); }

  // ---------- Director / environmental one-shots (all spatialised) ----------
  distantSteps(pos) {
    (pos ? pos : { x: this.listener.x, z: this.listener.z });
    for (let i = 0; i < 5; i++) {
      this._tone({ f0: 66 + Math.random() * 8, f1: 38, dur: 0.18, vol: 0.5, delay: i * 0.42, pos });
      this._noiseBurst({ dur: 0.12, vol: 0.3, type: 'lowpass', f0: 480, f1: 150, q: 0.8, delay: i * 0.42, pos });
    }
  }
  metalImpact(pos) {
    const base = 190 + Math.random() * 120;
    this._noiseBurst({ dur: 0.22, vol: 0.5, type: 'bandpass', f0: 2400, f1: 500, q: 2.2, pos });
    for (const m of [1, 1.73, 2.41, 3.17]) this._tone({ f0: base * m, f1: base * m * 0.82, dur: 0.9 + Math.random() * 0.5, vol: 0.12, type: 'triangle', pos });
    this._tone({ f0: 82, f1: 40, dur: 0.4, vol: 0.32, pos });
  }
  breathClose(pan = 0, pos = null) {
    const p = pos ? this._sp(pos).pan : pan;
    for (let i = 0; i < 2; i++) {
      this._noiseBurst({ dur: 0.55, vol: 0.22, type: 'bandpass', f0: 720, f1: 480, q: 1.8, pan: p, delay: i * 0.92, attack: 0.2, curve: 'lin' });
      this._noiseBurst({ dur: 0.45, vol: 0.16, type: 'bandpass', f0: 420, f1: 640, q: 1.6, pan: p, delay: i * 0.92 + 0.48, attack: 0.15, curve: 'lin' });
    }
  }
  electricZap(pos) {
    if (!this.ready || this.t - this._lastZap < 0.12) return;
    this._lastZap = this.t;
    this._noiseBurst({ dur: 0.16, vol: 0.34, type: 'highpass', f0: 2600, f1: 4200, q: 0.6, pos });
    for (let i = 0; i < 4; i++) this._tone({ f0: 1500 + Math.random() * 1800, f1: 300, dur: 0.05, vol: 0.14, type: 'square', delay: i * 0.05, pos });
    this._tone({ f0: 110, f1: 55, dur: 0.2, vol: 0.18, type: 'sawtooth', pos });
  }
  doorCreak(pos) {
    this.creak(0, pos);
    this._tone({ f0: 120, f1: 62, dur: 0.5, vol: 0.22, type: 'sawtooth', pos, delay: 0.15 });
  }
  metalDrag(pos) {
    this._noiseBurst({ dur: 0.95, vol: 0.34, type: 'bandpass', f0: 380, f1: 150, q: 3.5, pos, attack: 0.12, curve: 'lin' });
    for (const f of [164, 221, 311]) this._tone({ f0: f, f1: f * 0.72, dur: 0.85, vol: 0.07, type: 'triangle', pos, attack: 0.08, curve: 'lin' });
  }
  footstepsBehind(vol = 0.6) {
    for (let i = 0; i < 3; i++) {
      const pan = i % 2 === 0 ? -0.35 : 0.35;
      this._tone({ f0: 68, f1: 40, dur: 0.14, vol: 0.42 * vol, delay: i * 0.36 + 0.1, pan });
      this._noiseBurst({ dur: 0.09, vol: 0.36 * vol, type: 'lowpass', f0: 560, f1: 180, q: 0.8, delay: i * 0.36 + 0.1, pan });
    }
  }
  distantScream(pos) {
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this.ready || !this._voice(1.8)) return;
    const s = this._sp(pos);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * s.att + 0.02, t + 0.16); g.gain.linearRampToValueAtTime(0.1 * s.att, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 2.2;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = s.pan; g.connect(p); p.connect(this.busSfx); } else g.connect(this.busSfx);
    bp.connect(g);
    for (const f of [620, 655, 1310]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.35, t + 0.45); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 1.6);
      const vib = ctx.createOscillator(); vib.frequency.value = 6.2; const vg = ctx.createGain(); vg.gain.value = 26; vib.connect(vg); vg.connect(o.frequency);
      o.connect(bp); o.start(t); o.stop(t + 1.75); vib.start(t); vib.stop(t + 1.75);
    }
  }
  steam(pos) {
    this._noiseBurst({ dur: 1.25, vol: 0.42, type: 'highpass', f0: 3600, f1: 1200, q: 0.6, pos, attack: 0.05, curve: 'lin' });
    this._noiseBurst({ dur: 0.5, vol: 0.18, type: 'bandpass', f0: 900, f1: 500, q: 1.2, pos, attack: 0.03, curve: 'lin' });
  }
  gurneyWheel(pos) {
    for (let i = 0; i < 5; i++) this._tone({ f0: 420 + i * 24, f1: 300, dur: 0.14, vol: 0.09, type: 'triangle', delay: i * 0.17, pos });
    this._noiseBurst({ dur: 0.85, vol: 0.14, type: 'bandpass', f0: 700, f1: 420, q: 3, pos, attack: 0.1, curve: 'lin' });
  }
  lockerRattle(pos) {
    const s = this._sp(pos);
    for (let i = 0; i < 3; i++) {
      const d = i * 0.23 + Math.random() * 0.05;
      this._noiseBurst({ dur: 0.09, vol: 0.5, type: 'bandpass', f0: 900 + i * 140, f1: 380, q: 2.4, delay: d, pan: s.pan, dest: this.busSfx });
      this._tone({ f0: 150 + i * 22, f1: 78, dur: 0.16, vol: 0.34, type: 'triangle', delay: d, pan: s.pan });
    }
  }
  // Hard silence event: ducks SFX + ambience on the audio clock (no JS timers).
  silence(dur = 4) {
    if (!this.ready) return;
    const t = this.t;
    this.busSfx.gain.cancelScheduledValues(t);
    this.busAmb.gain.cancelScheduledValues(t);
    this.busSfx.gain.setTargetAtTime(0.0001, t, 0.12);
    this.busAmb.gain.setTargetAtTime(0.0001, t, 0.12);
    this.busSfx.gain.setTargetAtTime(Math.max(0.0001, this.vols.sfx), t + dur, 0.35);
    this.busAmb.gain.setTargetAtTime(Math.max(0.0001, this.vols.ambience), t + dur, 0.5);
    this._silenceUntil = t + dur;
  }
  cancelSilence() {
    if (!this.ready) return;
    const t = this.t;
    this.busSfx.gain.cancelScheduledValues(t);
    this.busAmb.gain.cancelScheduledValues(t);
    this.busSfx.gain.setTargetAtTime(Math.max(0.0001, this.vols.sfx), t, 0.15);
    this.busAmb.gain.setTargetAtTime(Math.max(0.0001, this.vols.ambience), t, 0.2);
    this._silenceUntil = 0;
  }
  debug() {
    return {
      ready: this.ready, muted: this.muted, vols: { ...this.vols },
      master: this.master ? this.master.gain.value : null,
      busAmb: this.busAmb ? this.busAmb.gain.value : null,
      busSfx: this.busSfx ? this.busSfx.gain.value : null,
      busEnt: this.busEnt ? this.busEnt.gain.value : null,
      entityVol: this.entityVolume,
      voices: this.ready ? this._voiceEnds.filter(e => e > this.t).length : 0,
      maxVoices: MAX_VOICES,
      silenceRemaining: this._silenceUntil && this._silenceUntil > this.t ? this._silenceUntil - this.t : 0,
    };
  }
}
