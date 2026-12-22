# WAVE 11 — Audio Validation

**Date:** 2026-12-21
**Engine under test:** `src/audio.js` — 100 % procedural Web Audio (no audio files, no external assets), 4 buses: `busAmb` (ambience), `busSfx` (SFX + Director one-shots + vent hum), `busEnt` (creature loop), `busUi` (fixed 0.6) → `master` gain → `DynamicsCompressor` → destination.

> **Bottom line:** The automated Web Audio checks all pass (bus graph, volume mapping, constant-power spatialisation, voice-budget lifecycle, hard-silence ducking, entity loop, listener tracking, title silence, no console errors). **Human headphone listening has NOT been performed for this release candidate** — all automated runs are muted (`--mute-audio`) and inspect graph state and numeric automation, not what a person hears. Perceived mix, loudness, masking, jump-scare headroom and stereo imaging on real headphones are **PENDING** and must not be reported as validated.

---

## 1. What was validated automatically

All automated tests run in Playwright Chromium (`--mute-audio`) against the **dev bundle** (same `src/audio.js` code compiled into the production bundle). They call into the Web Audio graph and read back `audio.debug()` / `_sp()` / `AudioContext` values. No automated check listens to audio output.

### 1.1 Suite coverage (audio assertions)

| Suite | Audio checks | What is asserted |
| --- | ---: | --- |
| `director-entity-audio` (`tests/suites/director_ai.mjs`, audio section) | 15 | Context ready + buses live; master/ambience/SFX/creature gains follow `setVolumes`; `_sp()` pans right `> +0.6`, left `< −0.6`; far attenuation `< 0.4 ×` near attenuation; 150 rapid `whisper()` calls stay bounded (≤ 36 tracked, cap 34); `silence(2.5)` ducks `busSfx` from `> 0.7` to `< 0.15`; `cancelSilence()` restores `> 0.6`; entity loop swells `> 0.6` when near/lit/enraged/strain and fades `< 0.08` on `stopEntity()`; listener follows the player (`< 0.01` world units); entity loop silent on title (`< 0.06`); plus Director audio hooks: directional subtitle text (`whisper`/`breathClose`/`gurney`), and no console/page errors across the suite. |
| `wave11-release` (`tests/suites/wave11.mjs`, §3 Audio lifecycle) | 7 | `audio.debug()` exposes `maxVoices === 34`; 60 rapid `whisper()` calls cap active voices at ≤ 34; after the burst finishes, active voices decay to ≤ 4 (the pre-Wave-11 budget wedge is gone); a new `whisper()` still starts afterwards (more than 34 cumulative voices); `silence(3.0)` hard-ducks `busSfx` (`< 0.15`); a live `setVolumes()` during the silence leaves `busSfx < 0.15` with `silenceRemaining > 0.3` (no early un-duck); `cancelSilence()` restores to the *new* volume (`> 0.3`). |
| `wave11-release` (repeated restarts) | 1 | Four consecutive `restart()` runs after queued `whisper`/`lights` Director events each start clean with bounded voices (`≤ 34`) and no stuck timers. |
| `performance` (`tests/suites/perf.mjs`) | 1 | `audio.debug().voices ≤ 48` (observed ≤ 34 under the 5 s gameplay endurance run) — voice count is bounded during play. |

### 1.2 Wave 11.3 defect fixed — voice-budget wedge

**Baseline defect (found in `WAVE_11_BASELINE_AUDIT.md` / audio investigation):** `_voice(expectedDuration)` only pruned expired entries from `_voiceEnds` when the list exceeded 48 entries, and refused new voices once the list reached 34. After a busy stretch (several overlapping Director events, whispers, distant steps), the list could stay ≥ 34 with stale entries; pruning never ran because the list was under 48, so **every subsequent `_voice()` call returned false for the rest of the run** — no further whispers, creaks, distant screams or entity vocal one-shots, even though earlier voices had long finished. Gameplay audio would progressively thin out.

**Fix (`src/audio.js`):**

```js
const MAX_VOICES = 34;
_voice(dur) {
  const now = this.t;
  if (this._voiceEnds.length) this._voiceEnds = this._voiceEnds.filter(e => e > now);
  if (this._voiceEnds.length >= MAX_VOICES) return false;
  this._voiceEnds.push(now + dur + 0.1);
  return true;
}
```

- Expired entries are now filtered out on **every** `_voice()` call; the cap applies only to genuinely active tracked voices.
- `audio.debug()` adds `maxVoices: MAX_VOICES` (the cap constant, **not** a measured peak) and `silenceRemaining` (audio-clock seconds left on an active hard-silence duck).
- **Related fix — `_applyVolumes()` vs hard silence:** previously any `setVolumes()` call (for example from the settings panel or `applySettings()`) re-targeted `busSfx`/`busAmb` to their user volumes, cancelling an in-progress `silence()` duck. Now, if `_silenceUntil` is still in the future, `_applyVolumes()` keeps both buses at 0.0001 and re-schedules the restore at `_silenceUntil` with the new user volumes. `cancelSilence()` clears `_silenceUntil` and restores immediately.
- Multi-layer builders (`stinger`, `jumpscare`, `whisper`, `creak`, `distantScream`) still create their layers directly rather than calling `_voice()` per layer; the cap bounds the tracked single-voice pool and the Director's cooldowns/quiet windows bound multi-layer bursts. This is documented in `AUDIO_SYSTEM_DESIGN.md` §8 rather than silently claimed as a hard total-node cap.

### 1.3 Executed test output

Filled from the final `npm test` run on the release candidate (see `WAVE_11_RELEASE_READINESS.md` for the full transcript):

```
director-entity-audio: 69 passed, 0 failed
wave11-release:        112 passed, 0 failed
performance:           26 passed, 0 failed
```

Audio-specific check names that passed (verbatim from the suites):

- `audio context ready, buses live and working`
- `master gain follows volume setting` · `ambience bus follows volume setting` · `sfx bus follows volume setting` · `creature bus follows volume setting`
- `sound to the right pans right` · `sound to the left pans left` · `distant sounds attenuate more than near sounds`
- `voice budget caps simultaneous voices (<= 48 tracked)`
- `silence event ducks the sfx bus hard` · `cancelSilence restores the sfx bus`
- `creature loop swells when near/lit/enraged` · `creature loop fades out when stopped`
- `audio listener follows the player each frame` · `audio entity loop is silent on title screen`
- `audio debug exposes maxVoices = 34` · `voice burst is capped at 34 active voices` · `active voice count decays once whisper bursts finish (budget not wedged)` · `a new voice still starts after >34 cumulative voices`
- `silence event hard-ducks the SFX bus` · `hard silence survives a live volume change` · `cancelSilence restores the SFX bus to the new volume`
- `audio voice list stays bounded during play`

### 1.4 Runtime observations from the real-GPU benchmark

During the 10-scenario Chrome HIGH/MEDIUM/LOW and Brave runs (`tests/perf_real_gpu.mjs`, `--mute-audio`), the scenario snapshots and the endurance loop sampled `audio.debug().voices`:

- Gameplay scenario snapshots: 0–5 active tracked voices (title, reception, generator, death and win 0; hunting 0–3; enraged 1–5 across the Chrome capped/uncapped, Brave capped/uncapped and SwiftShader runs).
- Endurance hygiene samples (8 samples after the scenario sweep): Chrome HIGH capped `[2,3,4,5,6,6,6,5]`, uncapped `[3,4,5,6,7,7,8,7]`, final 4; voices never approached the 34 cap and never grew monotonically. Brave and SwiftShader values are recorded in `tests/perf-gpu-*.json` and summarised in `WAVE_11_PERFORMANCE_REPORT.md`.
- No console/page errors in any benchmark run (`errors: []` for every preset), so no Web Audio exceptions surfaced in repeated scenario resets.

### 1.5 Engine inventory (unchanged architecture, retained from waves 1–10)

- **Ambience:** 4-oscillator deep drone (36.7 / 55.1 / 73.6 / 110.4 Hz) through a 150 Hz lowpass swept by a 0.06 Hz LFO, looping noise wind (bandpass 380 Hz, 0.11 Hz LFO), looping noise vent hum (lowpass 220 Hz) routed through the SFX bus so `silence` ducks it; `setAmbience(0.12 on death / 0.8 in play)`.
- **Entity loop:** growl/breathing oscillator + noise loop through its own gain and `StereoPannerNode`; level follows distance, beam (`lit`), enrage and torch strain; panned from the creature's relative position; silent on title.
- **Heartbeat:** proximity/fear-driven, scheduled on the audio clock.
- **One-shots:** full synthesised catalogue (footsteps, pickup, paper, sigil, battery, breaker insert, power-on, door creak/unlock, elevator rumble, win, jumpscare, lose, stinger, whisper, slam, whoosh, breath-hold, entity step, etc.) plus all 17 Director event sounds (`whisper`, `distantSteps`, `metalImpact`, `breathClose`, `whoosh`, `electricZap` rate-limited to 0.12 s, `doorCreak`, `metalDrag`, `footstepsBehind`, `distantScream`, `steam`, `gurneyWheel`, `lockerRattle`, `silence`, `stinger`).
- **Graph:** `sources → bus → master → compressor (threshold −14 dB, knee 18, ratio 6, attack 4 ms, release 220 ms) → destination`; no JS timers in the engine (`silence()` uses `AudioContext` clock automation).

---

## 2. What was NOT validated — human headphone listening (PENDING)

**Status: PENDING — not performed.** No person listened to this release candidate on headphones or speakers during Wave 11. The following remain unverified and are release notes, not passed checks:

| Aspect | Why automation cannot confirm it | Status |
| --- | --- | --- |
| Overall mix / loudness balance between ambience, SFX, creature and master buses | `--mute-audio` runs never produce audible output; `debug()` returns gain values, not loudness (LUFS) or perceived balance | **PENDING** |
| Heartbeat / drone / creature loop masking of Director cues | Requires listening at realistic volumes on headphones | **PENDING** |
| Jumpscare and stinger peak level / clipping / startle vs. hearing-safety comfort | Compressor is configured but no measured output was captured; no loudness meter was run | **PENDING** |
| Stereo imaging / direction plausibility on headphones | `_sp()` math is asserted (`pan` sign, attenuation ratio) but panner output was not heard | **PENDING** |
| Subtitles synced with what is heard | Subtitle text is asserted to exist and match event type, not judged for readability/timing by a player | **PENDING** |
| Reduced-flashing/calm mode audio behaviour | Visual calm is screenshot-verified; the calm-mode audio mix was not auditioned | **PENDING** |
| Browser audio differences (Safari `webkitAudioContext`, autoplay policy, Bluetooth latency) | Only Chromium/Chrome/Brave ran; all muted | **PENDING / UNTESTED** |

### Recommended human listening procedure (not yet executed)

Run on real headphones at a moderate fixed system volume, using the dev build (or the production build with a keyboard-only session), and record pass/fail per row:

1. **Title → start:** ambience fades in (drone + wind + vent, no click/pop at AudioContext resume on first click).
2. **Volumes in Settings:** move each slider to 0, 50 %, 100 % and confirm the matching layer changes independently (master → all; ambience → drone/wind/vent; SFX → footsteps, pickups, Director sounds; creature → entity growl/breathing). Mute silences everything.
3. **Spatialisation:** trigger a Director whisper/metal impact to the left and right via a short scripted session (`forceEvent('whisper')` in the dev build with the player turned 90° between calls) and confirm the side matches; walk away from a lit entity loop and confirm distance attenuation.
4. **Entity loop:** approach the creature (growl rises), freeze it in the beam (tone change / strain), enrage it after the breaker (harsher/louder), break line of sight (fades), hide in a locker (muffled slats + breathing), quit to title (loop silent).
5. **Director `silence` event:** confirm SFX + ambience cut to near-silence for ~4.2 s and return; change a volume slider during the silence and confirm it stays silent until the timer ends, then returns at the new volume.
6. **Jumpscare / death:** confirm the jumpscare is clearly louder than ambient play but not painfully clipping; check for popping; verify the death ambience duck.
7. **Long session (≥ 10 min):** confirm no sound "runs out" (the Wave 11.3 wedge regression check by ear), no stuck loops after restart/retry/escape, no distortion build-up, and that battery-low/breath/gasp cues remain audible under the entity loop.
8. **Reduced flashing + subtitles:** enable both, confirm the jumpscare/glitch sound is softened as designed (if applicable) and every audio cue has a legible subtitle.

Do not mark the audio validation "complete" until a human has completed at least steps 1–7 and the results are appended to `WAVE_11_HUMAN_PLAYTEST_REPORT.md` (or a dedicated listening log).

---

## 3. Findings & classification

| Severity | Finding | Status |
| --- | --- | --- |
| HIGH | Voice-budget wedge: `_voice()` stopped creating voices for the rest of a run once 34 entries accumulated stale (`_voiceEnds` pruned only > 48) | **Resolved (Wave 11.3)** — prune every call, 34-active cap; asserted by 4 new checks |
| MEDIUM | Live volume change during `silence` event un-ducked `busSfx`/`busAmb` early | **Resolved (Wave 11.3)** — `_applyVolumes()` preserves the duck until `_silenceUntil`; asserted by 2 checks |
| LOW | `audio.debug()` could not report the cap or silence remaining, making the wedge hard to diagnose | **Resolved** — `maxVoices`, `silenceRemaining` added and documented as cap/remaining, not peak |
| LOW | Multi-layer builders bypass the per-layer `_voice()` check; documented as a bounded but not hard-capped path | **Accepted / documented** — `AUDIO_SYSTEM_DESIGN.md` §3/§8; Director cooldowns bound bursts |
| HIGH (verification gap) | **Human headphone listening not performed** — perceived mix, peaks, masking and spatial imaging unvalidated | **PENDING** — procedure in §2; not fabricated, not counted as passed |
| VERIFIED COMPLETE | 4-bus procedural graph, volume mapping, constant-power pan + attenuation math, entity loop response, listener tracking, title silence, muted runtime stability | Verified by automated suites + real-GPU runs |
