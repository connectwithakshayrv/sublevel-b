// Persistent player settings: audio buses, accessibility, graphics and difficulty.
// The panel is a thin DOM wrapper; main.js applies the values to live systems.

const KEY = 'sublevelb.settings.v2';

export const DEFAULT_SETTINGS = {
  master: 0.85,
  ambience: 0.8,
  sfx: 1.0,
  creature: 1.0,
  sensitivity: 1.0,
  quality: 'high',       // low | medium | high
  shadows: 'high',       // off | low | high
  postfx: true,
  reducedFlashing: false,
  subtitles: true,
  difficulty: 'normal',  // normal | nightmare | hardcore
  dailySeed: false,
  noBatteries: false,
  speedrun: false,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

export const DIFFICULTIES = {
  normal: { label: 'NORMAL', speed: 1.0, drain: 1.0, fear: 1.0, startBattery: 82, batteryGain: 50, director: 1.0 },
  nightmare: { label: 'NIGHTMARE', speed: 1.15, drain: 1.15, fear: 1.25, startBattery: 72, batteryGain: 40, director: 1.2 },
  hardcore: { label: 'HARDCORE', speed: 1.25, drain: 1.3, fear: 1.4, startBattery: 62, batteryGain: 30, director: 1.45 },
};

export function difficultyMods(settings) {
  return DIFFICULTIES[settings.difficulty] || DIFFICULTIES.normal;
}

// Deterministic RNG for the daily challenge. The map is fixed; this seeds the
// director, creature choices and any cosmetic randomness.
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailySeed() {
  const d = new Date();
  return (d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()) >>> 0;
}

const $ = (id) => document.getElementById(id);
const val = (id, v) => { const el = $(id); if (el) el.textContent = v; };

export class SettingsPanel {
  constructor({ getSettings, onChange, onClose }) {
    this.get = getSettings;
    this.onChange = onChange;
    this.onClose = onClose;
    this.screen = $('screen-settings');
    this._bind();
  }

  _bind() {
    const bindRange = (id, key, fmt = (v) => `${Math.round(v * 100)}%`) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const s = this.get();
        s[key] = Number(el.value) / 100;
        val(`val-${id.replace('set-', '')}`, fmt(s[key]));
        this.onChange(s, key);
      });
    };
    bindRange('set-master', 'master');
    bindRange('set-ambience', 'ambience');
    bindRange('set-sfx', 'sfx');
    bindRange('set-creature', 'creature');
    bindRange('set-sensitivity', 'sensitivity', (v) => `${(v * 100).toFixed(0)}%`);

    const bindCheck = (id, key) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('change', () => {
        const s = this.get();
        s[key] = el.checked;
        this.onChange(s, key);
      });
    };
    bindCheck('set-postfx', 'postfx');
    bindCheck('set-reduced', 'reducedFlashing');
    bindCheck('set-subtitles', 'subtitles');
    bindCheck('set-daily', 'dailySeed');
    bindCheck('set-nobatteries', 'noBatteries');
    bindCheck('set-speedrun', 'speedrun');

    const bindSelect = (id, key) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('change', () => {
        const s = this.get();
        s[key] = el.value;
        this.onChange(s, key);
      });
    };
    bindSelect('set-quality', 'quality');
    bindSelect('set-shadows', 'shadows');
    bindSelect('set-difficulty', 'difficulty');

    $('btn-settings-close')?.addEventListener('click', () => this.close());
  }

  sync() {
    const s = this.get();
    const setRange = (id, v) => { const el = $(id); if (el) el.value = String(Math.round(v * 100)); };
    setRange('set-master', s.master);
    setRange('set-ambience', s.ambience);
    setRange('set-sfx', s.sfx);
    setRange('set-creature', s.creature);
    setRange('set-sensitivity', s.sensitivity);
    val('val-master', `${Math.round(s.master * 100)}%`);
    val('val-ambience', `${Math.round(s.ambience * 100)}%`);
    val('val-sfx', `${Math.round(s.sfx * 100)}%`);
    val('val-creature', `${Math.round(s.creature * 100)}%`);
    val('val-sensitivity', `${Math.round(s.sensitivity * 100)}%`);
    const setCheck = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
    setCheck('set-postfx', s.postfx);
    setCheck('set-reduced', s.reducedFlashing);
    setCheck('set-subtitles', s.subtitles);
    setCheck('set-daily', s.dailySeed);
    setCheck('set-nobatteries', s.noBatteries);
    setCheck('set-speedrun', s.speedrun);
    const setSelect = (id, v) => { const el = $(id); if (el) el.value = v; };
    setSelect('set-quality', s.quality);
    setSelect('set-shadows', s.shadows);
    setSelect('set-difficulty', s.difficulty);
  }

  open() {
    this.sync();
    this.screen?.classList.remove('hidden');
  }

  close() {
    this.screen?.classList.add('hidden');
    if (this.onClose) this.onClose();
  }

  get isOpen() {
    return !!this.screen && !this.screen.classList.contains('hidden');
  }
}
