# SUBLEVEL B — Audio System Design

Source of truth: `src/audio.js` (483 lines). 100 % procedural Web Audio — no sample files, no external audio assets. Every sound is synthesised from oscillators, a shared 2 s noise buffer, biquad filters, waveshaping and gain envelopes.

---

## 1. Signal graph

```
oscillators / noise voices ──► gain envelope ──► StereoPanner (optional)
                                                   │
        ┌───────────────┬───────────────┬──────────┴───────┐
   busAmb (amb)    busSfx (sfx)    busEnt (creature)   busUi (0.6)
        └───────────────┴───────────────┴──────────────────┘
                          │
                     master gain  ──►  DynamicsCompressor  ──►  destination
```

- **Persistent ambience layers** connect to `busAmb` (drone cluster + wind) or `ambSfxGain` → `busSfx` (ventilation hum).
- **Entity loop** connects to `busEnt` through its own `out` gain + stereo panner.
- **One-shots** default to `busSfx`, except `uiClick` → `busUi`. Spatial one-shots with `pos` compute `{pan, att}` via `_sp(pos)`.
- Initialisation is lazy (`init()` is called on the first user gesture: start button, settings button, resume). It creates the `AudioContext`, master gain (starts at 0.0001, ramps to saved volume), compressor (threshold −14 dB, knee 18, ratio 6, attack 0.004, release 0.22), buses, 2 s noise buffer, tanh waveshaper curve (1024 samples, `tanh(x·4)`), ambience layers and entity loop, then resumes if suspended.

### Mixer buses & user controls

| Bus | Default | Controlled by | Notes |
| --- | ---: | --- | --- |
| `master` | 0.85 | Master volume slider (0–1) + mute (`setMuted` → 0.0001) | Final gain before compressor |
| `busAmb` | 0.80 | Ambience volume slider | Drone + wind; ducked by `silence` |
| `busSfx` | 1.00 | SFX volume slider | Footsteps, pickups, doors, Director one-shots, vent hum; ducked by `silence` |
| `busEnt` | 1.00 | Creature volume slider | Entity loop only |
| `busUi` | 0.60 (fixed) | — | UI clicks |

`setVolumes({master, ambience, sfx, creature})` clamps each to 0–1.5, rejects non-finite values, and applies with a short `setTargetAtTime` smoothing (0.05 s). Volumes are pushed from `applySettings()` whenever settings change and saved under `sublevelb.settings.v2`.

---

## 2. Spatialisation

`audio.setListener(player.x, player.z, player.yaw)` is called every gameplay frame. `_sp(pos)`:

```
dx = pos.x - listener.x ; dz = pos.z - listener.z ; d = hypot(dx, dz)
fx = -sin(yaw) ; fz = -cos(yaw)                 // forward
rx = -fz ; rz = fx                              // right
pan = clamp((dx·rx + dz·rz) / max(1.2, d) × 1.25, -1, 1)
att = 1 / (1 + (d / 8.5)^1.65)
```

- Non-finite positions **or** non-finite listener state return neutral `{pan: 0, att: 1}` (regression guard for defect #1/#2; previously a `NaN` pan threw inside `StereoPannerNode`/`linearRampToValueAtTime` and aborted the frame).
- Voice creators (`_noiseBurst`, `_tone`) clamp `pan` to [−1, 1] and frequency/gain values to finite minima before scheduling automation. All envelopes start at 0.0001 and use exponential/linear ramps to avoid zero-crossing errors.
- When `StereoPannerNode` is unavailable, voices simply play centred.

`pan` is also computed for the entity loop in `entity.info.pan` so the growl/breathing follows the creature's horizontal position relative to the camera.

---

## 3. Voice budget & hygiene

- Every tracked voice calls `_voice(expectedDuration)` before creating nodes.
- `_voiceEnds` stores note-off timestamps. **Wave 11.3:** expired entries are pruned on *every* `_voice()` call, and new voices are refused only while **34** tracked voices are still active (`MAX_VOICES = 34`). Before Wave 11.3 pruning was lazy (only when the list exceeded 48), so after a busy stretch the list could stay full and `_voice()` would refuse every new voice for the rest of the run (the "voice-budget wedge"). This bounds runaway node creation when many overlapping events (stingers, screams, distant steps with delays) fire together without permanently closing the budget.
- `audio.debug()` reports `{ready, muted, vols, master, busAmb, busSfx, busEnt, entityVol, voices, maxVoices, silenceRemaining}` for tests (`maxVoices` is the 34-voice cap constant; `silenceRemaining` is audio-clock seconds left on an active hard-silence duck).
- Entity voices (`whisper`, `creak`, `distantScream`) check `_voice` internally; multi-layer sounds using `_tone`/`_noiseBurst` rely on the same budget per layer.
- `electricZap` is rate-limited to one per 0.12 s (`_lastZap`).
- **No JS timers are used in the audio engine.** `silence()` schedules gain automation on the `AudioContext` clock.
- Noise voices pick a random start offset into the shared 2 s loop buffer so repeated sounds do not phase-align.

---

## 4. Continuous layers

### 4.1 Ambience (`_buildAmbience`)

- `ambGain` (→ `busAmb`) fades in from 0 to 0.8 over ~1.5 s.
- **Deep drone:** saw/sine/triangle cluster at 36.7 Hz (0.5), 55.1 Hz (0.22), 73.6 Hz (0.16), 110.4 Hz (0.05) through a lowpass at 150 Hz (Q 3), with a 0.06 Hz LFO sweeping the filter cutoff ±55 Hz.
- **Wind bed:** looping noise → bandpass 380 Hz (Q 0.8) → gain 0.05, with a 0.11 Hz LFO of ±0.025 on the gain.
- **Ventilation hum:** looping noise → lowpass 220 Hz (Q 1.2) → gain 0.09 → `ambSfxGain` → `busSfx` (so it is ducked by `silence` too).
- `setAmbience(level)` (0.12 on death, 0.8 during play/resume) retargets `ambGain` with a 0.6 s time constant.

### 4.2 Entity loop (`_buildEntityLoop`, `updateEntity`)

- **Growl:** three saw oscillators at 41, 43.7, 62 Hz → lowpass 240 Hz (Q 4) → tanh waveshaper → gain 0.55, amplitude-modulated by a 5.3 Hz tremolo (±0.18).
- **Breathing layer:** looping noise → bandpass 560 Hz (Q 1.6) → gain 0.22, swelled by a 0.62 Hz LFO (±0.17).
- Output gain + panner → `busEnt`.

`updateEntity({distance, pan, lit, active, enraged, strain})` runs every frame from `main.js`:

```
vol = active ? min(1.2, 0.08 + (max(0, 1 - distance/26))² × 0.85 + (lit ? 0.26 : 0) + (enraged ? 0.28 : 0) + strain × 0.15) : 0
pitch = 1 + (enraged ? 0.28 : 0) + (lit ? 0.12 : 0) + strain × 0.06
out.gain → vol (τ 0.12 s) ; pan → pan (τ 0.08 s) ; each growl osc → base × pitch (τ 0.15 s)
```

`stopEntity()` calls `updateEntity({})` (volume 0). This is used on death, title return, and reset. It is verified in tests: volume swells with proximity/lit/enraged/strain, fades to ~0 when stopped, and returns to 0 on the title screen.

### 4.3 Heartbeat

`heartbeat(strength)` is called from `main.js` every frame with a 0–1 value derived from fear, darkness, proximity, beam-lit, enraged and hide-search flags (`hb = clamp(max(fear×0.38 + dark×0.08, prox×0.85 + lit×0.12 + enraged×0.15 + hideSearch×0.2), 0, 1)`, ×0.8 while hidden). Strength ≤ 0.02 resets the scheduler (`_hbNext = 0`). Otherwise:

- BPM = `52 + strength × 92` (52 → 144).
- Interval = max(0.34 s, 60/BPM), tracked against `ctx.currentTime`.
- Each beat is a lub (62→34 Hz sine, 0.16 s) + dub (74→40 Hz sine, 0.13 s, +0.17 s delay) + low noise thump; volume `0.22 + strength × 0.5`.

Because beats are gated by `ctx.currentTime`, cadence stays consistent regardless of frame rate, limited only by how often the frame loop calls `heartbeat()`.

---

## 5. One-shot sound catalogue

### Player / interaction

| Method | Synthesis sketch | Trigger |
| --- | --- | --- |
| `uiClick()` | Square 620→300 Hz, 70 ms, busUi | Menu buttons, failed interactions |
| `footstep(sprint, surface)` | Lowpass noise 420–580→140 Hz + 85–105→45 Hz thump, 25 % chance of high-pass scuff | Every 1.95 m / 2.65 m moved (with `entity.hearNoise`) |
| `playerGasp()` | Bandpass noise 900→1500 Hz, 0.5 s linear swell + triangle 170→240 Hz | Breath reaches 0 while hidden |
| `breathHold(on)` | Sine 260→210 Hz (on) / 190→250 Hz (off), 0.22 s | Entering/leaving a locker |
| `entityStep(prox, pan)` | 62–72→36 Hz sine + lowpass noise, volume 0.08 + 0.36 × prox | Entity `onStep` |
| `pickup()` | Triangle 520→780 Hz + sine 1040→1560 Hz | Fuse pickup |
| `paper()` | Highpass noise 1800→3600 Hz, 0.22 s | Opening a note |
| `sigil()` | Two rising sine/triangle tones 196→392 Hz, 294→588 Hz, 0.9–1.1 s | Recovering an Echo |
| `battery()` | Square 240→480 Hz + highpass click | Battery auto-pickup |
| `flashlightClick()` | Highpass click + square 180→120 Hz | Flashlight on/off, dead battery attempt |
| `breakerInsert()` | Lowpass thud + square 140→70 Hz + high click | Each inserted fuse (5 × 150 ms) and on power |
| `powerOn()` | Saw 50→110 Hz 1.6 s + sine 100 Hz 2.2 s + bandpass sweep + 60→42 Hz thump | Breaker activation |
| `doorUnlock()` | Saw 180→90 Hz 0.5 s + bandpass 700→300 Hz + rising sine chime | 0.95 s after power on |
| `elevatorRumble()` | Saw 44→52 Hz 4.2 s + lowpass noise 3.8 s | Win cinematic |
| `win()` | Four rising sines 110/164.8/220/329.6 Hz staggered 0.15 s, 3 s + highpass swell | Win |
| `lose()` | Saw 55→24 Hz, 4 s | Death (alongside jumpscare) |
| `jumpscare()` | 160→26 Hz sine 1.8 s, 90→30 Hz saw, lowpass and highpass noise bursts, 5 detuned saws 980–2330 Hz with vibrato through waveshaper, 2 s decay | `die()`; loud fuse face flashes |
| `stinger()` | 150→34 Hz sine 1.3 s + highpass noise sweep + 4 detuned saws 740–1175 Hz rising 1.9× through waveshaper | Entity shriek/vocal, fuse 3–5 events, apparition, ending twist |

### Director / environmental one-shots (all spatialised when a position is passed)

| Method | Synthesis sketch |
| --- | --- |
| `whisper(pan, pos)` | Looping noise through two bandpass filters (Q 6 and 3); 4–8 random syllable envelopes sweeping 1200–3400 Hz; 1.0–2.2 s |
| `creak(pan, pos)` | Sawtooth 90–180 Hz random-walk frequency through bandpass 550–1050 Hz (Q 7); 0.7–1.5 s |
| `distantSteps(pos)` | 5 staggered steps (0.42 s apart) of 66–74→38 Hz tone + lowpass noise |
| `metalImpact(pos)` | Bandpass noise 2400→500 Hz + 4 inharmonic triangle partials (×1, 1.73, 2.41, 3.17) + 82→40 Hz thud |
| `breathClose(pan, pos)` | 2 breath cycles of bandpass noise (in 720→480 Hz, out 420→640 Hz) |
| `electricZap(pos)` | Highpass 2600→4200 Hz + 4 random square clicks 1500–3300 Hz + saw 110→55 Hz; 0.12 s rate limit |
| `doorCreak(pos)` | `creak` + saw 120→62 Hz |
| `metalDrag(pos)` | 0.95 s bandpass noise 380→150 Hz (Q 3.5) + 3 inharmonic triangle tones (164, 221, 311 Hz) falling to 72 % |
| `footstepsBehind(vol)` | 3 steps alternating ±0.35 pan, 0.36 s apart, scaled by volume |
| `distantScream(pos)` | 3 vibrato saws (620, 655, 1310 Hz) rising then falling through bandpass 1100 Hz (Q 2.2); gain scaled by distance attenuation |
| `steam(pos)` | 1.25 s highpass noise 3600→1200 Hz + 0.5 s bandpass layer |
| `gurneyWheel(pos)` | 5 triangle squeaks 420–516→300 Hz with bandpass noise |
| `lockerRattle(pos)` | 3 staggered knocks of bandpass noise 900–1180→380 Hz + triangle 150–194→78 Hz |
| `whoosh(pan, vol, pos)` | Bandpass noise 240→1700 Hz + saw 180→60 Hz |
| `slam(pan, pos)` | Lowpass burst + 75→32 Hz tone + highpass transient |

### Hard silence event

`silence(dur = 4.2)`:

1. Cancels scheduled values on `busSfx` and `busAmb` gains at time `t`.
2. Retargets both to 0.0001 with τ 0.12 s.
3. Schedules restoration to the user's saved SFX/ambience volumes at `t + dur` (τ 0.35 / 0.5 s).
4. Stores `_silenceUntil = t + dur`.

**Wave 11.3:** `_applyVolumes()` checks `_silenceUntil`: if the silence is still active when a volume slider changes, the SFX/ambience gains stay ducked to 0.0001 and the restore is re-scheduled for `_silenceUntil` at the *new* user volumes, so a live volume change no longer un-ducks the `silence` event early.

`cancelSilence()` cancels and restores immediately (τ 0.15 / 0.2 s) and clears `_silenceUntil`. Because automation lives on the audio clock, there is no JS timer to leak, and it survives pause because ambience/SFX gains resume correctly when the context resumes. The entity loop (`busEnt`) is intentionally *not* silenced — the Director's silence makes the creature feel louder by contrast.

---

## 6. Wiring: who calls what

| Caller | Audio calls |
| --- | --- |
| `main.js` gameplay | `footstep`, `flashlightClick`, `pickup`, `paper`, `sigil`, `battery`, `breakerInsert`, `powerOn`, `doorUnlock`, `elevatorRumble`, `win`, `jumpscare`, `lose`, `stinger`, `whisper`, `slam`, `whoosh`, `breathHold`, `playerGasp`, `lockerRattle`, `breathClose`, `doorCreak`, `setAmbience`, `heartbeat`, `setListener`, `updateEntity`, `stopEntity`, `setVolumes`, `cancelSilence` |
| `entity.js` via hooks | `onStep` → `entityStep`; `onVocal('shriek')` → `stinger`; `onVocal('rattle')` → `lockerRattle`; `onVocal('leave')` → `breathClose`; `onTeleport('vanish'/'blink')` → `whoosh` |
| `HorrorDirector` | `whisper`, `distantSteps`, `metalImpact`, `breathClose`, `whoosh`, `electricZap`, `doorCreak`, `metalDrag`, `footstepsBehind`, `distantScream`, `steam`, `gurneyWheel`, `lockerRattle`, `silence`, `stinger` |
| `SettingsPanel` via `applySettings` | `setVolumes` and `uiClick` on close |

`ambient(dt)` in `main.js` adds occasional `creak` during low-tension quiet stretches (every 9–18 s when `director.quietT > 0 && tension < 2.2`) so the world never feels dead.

---

## 7. Tests (executed, `director-entity-audio` audio section, all passing)

- Audio context `ready`, buses live, `debug()` returns all fields.
- Master, ambience, SFX and creature gains follow their volume settings.
- Spatialisation: a sound to the player's right pans right, to the left pans left; distant sounds attenuate more than near ones.
- Voice budget caps concurrent tracked voices (≤ 48 list entries; cap 34 active).
- `silence` ducks the SFX bus hard; `cancelSilence` restores it.
- Entity loop swells when near/lit/enraged (and with strain) and fades out on `stopEntity`.
- Listener follows the player each frame.
- Entity loop is silent on the title screen.
- Snapshot `audio.voices` stays bounded during the 5 s performance run (observed 10 → 34 → bounded; see `tests/perf-results.json`).
- No console/page errors across the suite (a non-finite position bug previously surfaced here and is now guarded).

## 8. Limitations

- Tests run muted (`--mute-audio`): they assert Web Audio graph state and numerical automation, not perceived loudness, masking or headphone imaging. Human listening QA on real headphones is still required, as is the in-game warning.
- No convolution reverb or HRTF panning; spatialisation is constant-power stereo panning plus distance attenuation. Reverb-like depth comes only from distance attenuation and low-pass filtering inside individual voices.
- Mobile browsers that suspend `AudioContext` aggressively on backgrounding rely on `init()`/`resumeGame()` calling `ctx.resume()`; not explicitly tested on mobile hardware.
- **Voice-budget wedge (resolved in Wave 11.3).** Earlier revisions let `_voice()` stop creating voices for the rest of a run once its tracked voice list filled (expired entries were only pruned lazily), so the creature loop and later stingers could go silent. `_voice()` now prunes expired voices on every call, enforces the 34-voice cap against *active* voices, and `_applyVolumes()` preserves a hard silence duck instead of being overwritten by the next volume refresh. `audio.debug()` additionally reports `maxVoices` (the 34-voice cap) and `silenceRemaining` (audio-clock seconds left on an active hard-silence duck). The multi-layer builders (`stinger`, `jumpscare`, `whisper`, `creak`, `distantScream`) still create their layers directly rather than through `_voice()`, so a single multi-layer effect can momentarily add its layers on top of the tracked pool; the Director's cooldowns and the `MAX_VOICES=34` tracked cap keep this bounded in the automated endurance test (see `WAVE_11_AUDIO_VALIDATION.md`).
