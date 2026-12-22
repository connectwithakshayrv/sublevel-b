# SUBLEVEL B — Implementation Changelog

Upgrade of the existing SUBLEVEL B browser horror game in place (no rewrite, no removed features, no new runtime dependencies). This changelog records what changed by wave, the verification fixes made along the way, and what was deliberately left out.

**Final verification snapshot (2026-12-19):** `npm run build` clean; `npm test` → **262 passed, 0 failed in 138.2 s** (6 suites); `node tests/visual_qa.mjs` → 16 screenshots, **0 console errors**; performance figures recorded in `tests/perf-results.json` and `docs/PERFORMANCE_REPORT.md`.

> **Wave 11 addendum (2026-12-21).** Waves 1–10 below are the historical upgrade log and are left as written. Wave 11 (release readiness) changed several items that this changelog described in its then-current form: the entity draw-call optimisation; creature/room visual polish and hidden eye-adaptation; the audio `_voice()` budget wedge; social sharing/report cards (`src/share.js`); compile-time `__DEV_HOOKS__` gating of the debug API; `ROOM_BONUS` cleanup, `notify('scare')`/`notify('death')` wiring and the `shadowPass` description; test-suite expansion (8 suites); hardened `server.mjs`; packaging; real-GPU performance measurement; and the 36-shot visual QA. See [`WAVE_11_CHANGELOG.md`](WAVE_11_CHANGELOG.md) for the authoritative list of Wave 11 changes and the release-build verification numbers. Where this historical log and Wave 11 differ, Wave 11 is current. In particular, the "Known incomplete features" list below is superseded by the status column in `WAVE_11_CHANGELOG.md` §4: items 5–8 and 12 are resolved or re-scoped in Wave 11, item 9 is excluded from the release package, and items 1–3 remain open only where noted (real-GPU measurement is now done on Chrome/Brave; human playtest and headphone listening are still pending).

---

## Wave 01 — Stability fixes & foundations

**Goal:** make the frame loop, timers, state transitions and test harness trustworthy before layering horror systems on top.

- **Tracked timers everywhere (`src/main.js`):** `later(fn, ms)` / `cancelLater(id)` / `clearTimers()` with a `timers` Set replacing ad-hoc `setTimeout` handles for toasts, subtitles, room banners, face flashes and note auto-close. `resetTransient()`, `quitToTitle()`, `die()`, `win()` cancel pending timers so nothing fires into the wrong game state. No `setInterval` remains in `src/`.
- **Frame-loop guard:** `renderer.setAnimationLoop` clamps `dt` to ≤ 0.066 s and wraps `update(dt)` in `try/catch` (errors still surface via `console.error` so tests catch them).
- **Run configuration snapshot:** `resetTransient()` copies difficulty/daily/no-batteries/speedrun from settings into the `run` object once per run so mid-run settings edits cannot corrupt an active run.
- **Robust restart / quit / pause paths:** `startGame`, `startFresh`, `quitToTitle`, `pauseGame`, `resumeGame` (resumes suspended `AudioContext`, closes settings over pause); pointer-lock loss pauses; `Escape`/`P` toggle.
- **NaN & bounds hygiene:** `AudioEngine._sp()` neutralises non-finite positions/listeners; `AudioEngine` voice creators clamp pan/frequency/gain; entity and player movement are clamped and validated.
- **Test harness replacement:** `tests/harness.mjs` (static server, browser launcher incl. cached Chromium fallback/`CHROMIUM_PATH`, `Checker`, `openApp({w,h,storage,trackTimers})` patching `setTimeout`/`clearTimeout` into `window.__timers`, `startPlaying`, `snap`, `simWait`, `settle`, `restartRun`, `finiteSnapshot`) and `tests/run.mjs` (single server + single browser, sequential suites, per-suite + total counts, non-zero exit on failure).
- **`package.json` scripts:** `"test": "node tests/run.mjs"`; legacy `tests/smoke.mjs` kept as `"test:legacy-smoke"`.
- **Tests:** `core` suite rewritten (40 checks) covering boot, movement, fuse pickup, beam freeze, death/retry, breaker, win + 5.5 s twist, records, finite snapshots, zero console errors.

## Wave 02 — Horror Director

**New file:** `src/horror/HorrorDirector.js` (491 lines).

- Tension model 0–5 (`CALM → SURVIVAL CRISIS`) driven by fear, entity danger, visibility, enraged, hide-search, fuses, power, low battery and hiding; smooth approach; state caps (3 default, 4 when danger > 0.55, 5 when enraged within 11 m) plus quiet-window reduction (×0.92, cap 3.2 except enraged with danger > 0.4).
- **17 non-lethal events** with level windows, cooldowns (15–65 s), weights, room-specific `requires` gates (`steam`, `sparks`, `gurney`, `lockerRattle`, `apparition`) and room-bonus weighting: `whisper`, `distantSteps`, `metalImpact`, `breathClose`, `silhouette`, `shadowPass`, `lights`, `door`, `objectShift`, `falseSteps`, `scream`, `steam`, `sparks`, `gurney`, `silence`, `apparition` (major), `lockerRattle`.
- Scheduling: initial quiet window, `tension < 1` low-pressure gate, candidate pool via `_canRun`, roulette selection, no repeats within last 3 history entries, major events ≥ 28 s × difficulty scale apart with 12–19 s quiet window, per-event cooldowns scaled by difficulty, failed staging retries in 1.5 s.
- Behaviour observation: `lookAround` (turn accumulation), `hesitation` (standing still), room tracking.
- Room intros with flavour lines for all 9 rooms, fired once per room per run (0.8 s delay → 3.8 s banner).
- Directional subtitles (`_dirLabel`: ahead / behind you / beside you / left / right) and `_sub` respecting the subtitles setting.
- `notify(kind)` suppression hooks (`fuse`, `power`, `scare`, `hide`, `reading`, `death`), `forceEvent(id)` with the same `requires` gate as the scheduler, `reset()`, `debug()`.
- Wired into `main.js` with `fx.subtitle`, `fx.roomIntro`, `fx.silhouette`, `fx.shadowPass`; per-run RNG (`mulberry32` on daily runs); difficulty scale from `DIFFICULTIES`.
- **Tests:** `director-unit` (34 checks, pure Node) + Director integration section in `director-entity-audio`.

## Wave 03 — Entity AI

**Rewritten/extended:** `src/entity.js`, new `src/ai/navigation.js`.

- Explicit 11-state FSM with transition table: `dormant, observing, stalking, investigating, hunting, searching, retreating, attacking, stunned, enraged, apparition`.
- Perception: sight cone/range (18 m, 26 m enraged), LOS, 12 s memory (6 s on beam only), beam detection cone `dirDot > 0.885` within 21 m, visible cone `dirDot > 0.62`.
- Freeze rule preserved (beam freezes non-enraged) + beam-lock strain (0–8 s, drives battery drain penalty, tremble, eye glow, torch flicker, warning subtitle).
- Sound investigation via `hearNoise(x, z, strength, source)` with range `5 + 16·strength` (60 % through walls); gasp handling reveals a hidden target.
- Attacks with fair wind-up (0.52 s normal / 0.26 s enraged), lunge (0.24 / 0.32 s) and recover (0.55 s); normal wind-up cancelled by beam or distance; kill radii 1.05 m (lunge) / 0.95 m (close) and 1.3 m / 1.15 m enraged.
- Teleport/blink: only when unobserved, beyond 15 m, 9–13 m band outside the forward cone, 8 s gap + 7–12 s cooldown; teleport forced on fuse 2/4 and fallback for fuse 3.
- `apparitionInView(px, pz, dir, dist, lethal=false)` non-lethal 2.6 s staging that retreats to player facing.
- Enrage: `startEnraged(stun = 3.5)` forces permanent `enraged`, red eyes, 3.0 m/s base, 0.3× speed in beam, never frozen, teleports disabled.
- Locker hide search integrated above the FSM (4.2 s pin, rattle, gasp → attack, timeout → retreat; see Wave 04).
- Prop-aware `NavGrid` (BFS with reusable buffers, `nearestFree`, `randomNear`, `searchPoints`) + `lineWalkable` smoothing; closed doors block smoothing and are opened by the creature (`< 2.8 m`, 0.55 s wait, plus standing-in-door recovery); stuck recovery sidestep.
- Grounded pose animation with state-readability (drooped frozen pose + brighter eyes, red eyes + wide mouth when enraged, arm reach for wind-up, head/pupil tracking, finger curl, tremble).
- Hooks (`onKill`, `onStep`, `onTeleport`, `onVocal`, `onStateChange`) wired in `main.js` to audio/FX/death.
- **Tests:** AI section in `director-entity-audio` (attack staging/cancel, freeze, speeds, enraged behavior, blink rules, door opening).

## Wave 04 — Hiding & breath

**Files:** `src/world.js` (hide spots from the 13 locker props, excluded from prop shifting), `src/main.js` (`enterHide`, `exitHide`, `findNearbyLocker`, breath model), `src/entity.js` (`noticeHide`, hide-search block), `index.html` (`#breathWrap`, `#breathBar`/`#breathFill`, `#hideHint`, `#hideOverlay` slats).

- 13 locker hiding spots with approach point, facing and occupied flag; prompt `[E] HIDE IN LOCKER` within 1.38 m on the approach side.
- Entering: flashlight off (remembered), camera to locker eye height, slats overlay at z-index 15 (under HUD), breath + hint bars shown, `stats.hides++`, creak + breathHold audio, hint toast "HOLD [CTRL] TO HOLD BREATH. Do not gasp."; viewed yaw clamped to ±0.6 rad.
- Breath hold on `ControlLeft`/`ControlRight`/`Space`: drains in 5.5 s, recovers 4.2 s hidden / 3 s outside; hitting 0 locks breath, gasps (`audio.playerGasp`, subtitle, `hearNoise(..., 1.0, 'gasp')`), relocks until breath > 0.3.
- Seen-entry rule: `entity.noticeHide(spot, true)` only if the creature was seeing the player enter; unseen entry leaves the player undetected.
- Hide search: entity reaches locker (< 1.45 m), pins for 4.2 s, rattles (`onVocal('rattle')` → `lockerRattle`), faces locker; gasp/`hideFound` → `_startAttack` (death); timeout → `retreating` + `onVocal('leave')`.
- Exit blocked while the creature is rattling within 2.3 m; on exit light restored, hide state cleared, small noise if the creature is within 5.5 m.
- **Tests:** `hide-lore` suite (49 checks) covering inventory, entry/exit, breath drain/recover, seen-entry search + survival, gasp → death, unseen entry safety, overlay/HUD visibility.

## Wave 05 — Environmental horror

**Files:** `src/world.js`, `src/main.js`, `src/horror/HorrorDirector.js`, `index.html` CSS.

- **Doors:** 11 door cells in the vertical connectors; `(4,6)` starts closed, others ~32 % open (seeded); sliding metal panels with frames/bands/handles; dynamic thin colliders; `doorAtCell`, `randomDoorAwayFrom`, `openDoor`, `toggleDoor`; `E` toggles within 2.2 m; closing blocked within 1.35 m; entity opens doors on its path; Director `door` event toggles a distant door.
- **Movable props:** `shiftPropNear(x, z, rMin, rMax)` shifts crates/barrels/gurneys a small validated distance (walls, other props, player clearance), never lockers; used by Director `objectShift` and `gurney`.
- **Pooled particles:** shared 60-mesh pool for steam bursts (rising, expanding, fading) and spark bursts (gravity arcs, additive flashes), lazily created, reset on run restart; used by Director `steam`/`sparks` and the Boiler Room set dressing.
- **Lighting events:** `flickerSome()`, `blackout(t)`, `setPower()`, `setFusesInserted(n)`, `unlockExit()`; 11 ceiling lights with fixture/cages and flicker.
- **Visual horror FX:** Director silhouette (pitch-black humanoid, 1.5 s lifetime, faces player), screen-space `shadowPass`, post-FX glitch/red pulses hooked to events, fuse-pickup staged blackouts/flickers, steam/sparks subtitles.
- **Collision hardening:** `tryMove` sub-steps ≤ 0.2 m so thin closed-door colliders cannot be tunnelled.
- **Tests:** Director integration in `director-entity-audio` (doors, silhouette, steam/sparks, prop shift, locker rattle, apparition), door collider tests in `hide-lore`.

## Wave 06 — Audio

**File:** `src/audio.js` (483 lines, extended in place; still fully procedural).

- Mixer: master + compressor; buses `busAmb`, `busSfx`, `busEnt`, `busUi`; live volume setters from settings; mute support; smooth gain targeting.
- Spatialisation `_sp(pos)` with pan + distance attenuation and non-finite guards; listener updated every frame from the player.
- Voice budget: tracked voices with soft cap 34 (list cap 48) and pruning; `_voice` guards on noise/tone voices.
- Ambience layers: 4-oscillator low-passed drone cluster with 0.06 Hz filter LFO, band-passed wind bed with 0.11 Hz gain LFO, low-passed ventilation hum on the SFX bus; `setAmbience(level)`.
- Entity loop: 3-oscillator detuned saw growl through lowpass + tanh waveshaper + 5.3 Hz tremolo, band-passed breathing layer with 0.62 Hz swell; `updateEntity` maps distance, lit, enraged and strain to volume/pan/pitch; `stopEntity`; `entityVolume` getter.
- Heartbeat: strength-driven 52–144 BPM lub-dub with `ctx.currentTime` scheduling.
- New one-shots: `playerGasp`, `breathHold`, `doorCreak`, `metalDrag`, `footstepsBehind`, `distantScream`, `steam`, `gurneyWheel`, `lockerRattle`, `electricZap` (rate-limited), plus `distantSteps`, `metalImpact`, `breathClose`, `whoosh`, `slam`, `stinger`, `jumpscare`, `win`, `lose`, `powerOn`, `doorUnlock`, `elevatorRumble`, `breakerInsert`, `sigil`, `paper`, `battery`, `pickup`.
- `silence(dur)` / `cancelSilence()` hard-duck SFX + ambience on the audio clock (no JS timers) and restore.
- `debug()` snapshot for tests; entity loop stays on `busEnt` so the silence event heightens its contrast.
- **Tests:** audio section of `director-entity-audio` (buses/volumes, panning, attenuation, voice budget, silence/cancel, entity loop swell/fade, listener tracking, title silence) + voice bound in `performance`.

## Wave 07 — Animation

**Files:** `src/entity.js` (`_animate`), `src/main.js` (win/death cinematic, silhouette, pulses), `src/postfx.js`, `index.html` (CSS transitions/animations).

- Entity animation rewrite: run/stalk/walk bob + lean, arm swing/reach (wind-up −1.3 rad, lunge −1.75 rad), frozen droop tilt with beam-lock acceleration, head lead + tracking toward stimuli and the player, pupil tracking while frozen, eye glow/colour (dormant 0.35 → normal 2.4 → frozen 3.8; red when enraged), mouth opening per state, finger curl, beam tremble.
- New `apparition` and `enraged` pose states reflected in lean/speed/arms/mouth/eyes.
- Win cinematic: camera fly-out interpolation, white-out ramp, face card at 0.75 s, **ending twist at 5.5 s** ("It followed you out.", glitch/red pulse, whisper + stinger; reduced-flashing path skips the face flash).
- Death sequence: face canvas, optional canvas shake (disabled in reduced-flashing), glitch/red pulse, delayed result card (1.25 s / 0.95 s reduced).
- Post-FX: calm uniform (`uCalm`) damps grain/CA/glitch under reduced flashing; pass order RenderPass → GradeShader → OutputPass; live enable toggle.
- DOM motion: room banner, subtitle, prompt, hide overlay slats, note panel, breath/stamina/battery bar transitions, reduced-flash CSS overrides.

## Wave 08 — Narrative & secrets

**Files:** `src/world.js` (notes + sigils), `src/main.js` (`openNote`, `openSigil`, `closeNote`, lore archive), `index.html` (note reader, notes HUD counter, title archive line).

- **8 readable notes** placed across Reception, Ward 3, Morgue, Records, Generator Room, Chapel Storage, Boiler Room and Cold Storage, each with original Ashgrove Sanatorium lore tying Patient 41, the flashlight trials, the five fuses and the sealed elevator together.
- **2 hidden sigils ("Echoes")** in the Pump Room and Records; require the flashlight on and battery remaining; yield additional Patient 41 / Room 41 lore.
- Note reader pauses simulation, clears held keys, shows title + body, closes on `E`/`Esc`/`Space`/`Enter` or 16 s tracked timeout; sigil reward surges glitch pulse and uses the same reader.
- Persistent archive `sublevelb.lore.v1` (`notes[]`, `sigils[]`) survives reloads and new runs while collectibles reset; title screen displays `ARCHIVE n/8 NOTES · n/2 ECHOES`.
- HUD counter `NOTES n / 8 · ECHOES n / 2`; result cards include notes/echoes; badges `ARCHIVIST` (≥ 6 notes) and `TWO ECHOES`.
- **Tests:** notes/sigils/archive section of `hide-lore`.

## Wave 09 — Ending, replayability & records

**Files:** `src/main.js`, `src/settings.js`, `index.html`.

- Persistent records `sublevelb.records.v1`: `runs, escapes, deaths, fastest, fastestByDiff, bestDeathFuses`; title meta line and result cards; `NEW RECORD` badge logic.
- Result cards on death and win: time, fuses, difficulty, notes, echoes, record/fastest; badges for difficulty, daily seed (`DAILY #<seed>`), No Batteries, Speedrun, `UNDER 2:30`, `ARCHIVIST`, `TWO ECHOES`, `NEW RECORD`.
- Difficulties (`src/settings.js`): Normal, Nightmare (1.15× speed, 1.15× drain, 1.25× fear, 72 start battery, +40 battery, 1.2× director scale), Hardcore (1.25× / 1.3× / 1.4×, 62, +30, 1.45×).
- Challenge modifiers: Daily seed (`mulberry32(dailySeed())` for director + derived seed for entity, deterministic per day), No Batteries (pickups removed), Speedrun (badge + fastest tracking).
- Run flow: Walk Back In / Play Again / Restart Run / Quit to Title all cancel timers, reset transient state, audio and world.
- **Tests:** `settings-accessibility` (difficulty snapshot, Nightmare battery/speed, daily determinism, no-batteries removal, badges, records) and `core` (records, twist timing).

## Wave 10 — Performance, accessibility & QA

**Files:** `src/settings.js`, `src/main.js` (`applyGraphics`, `applySettings`), `index.html` (settings screen, reduced-flash CSS), `src/postfx.js`, `tests/suites/perf.mjs`, `tests/visual_qa.mjs`, `docs/*`.

- **Settings & accessibility panel** (from title and pause): Master / Ambience / SFX / Creature volumes; Mouse sensitivity (20–250 %); Reduced flashing mode; Subtitles for audio cues; Quality (low = pixel ratio 0.75, medium = 1.0, high = native up to 1.5); Shadows (off / low 512 / high 1024); Post-processing toggle; Difficulty select; Daily seed / No batteries / Speedrun toggles. Every control applies live and persists to `sublevelb.settings.v2`.
- **Reduced-flashing mode:** caps glitch/red/white, disables canvas shake, shows a calmer shorter face flash, disables title/death CSS pulse animations, sets post-FX `uCalm` to damp grain/CA/grass, replaces fear flash with a whisper + subtitle.
- **Graphics controls:** `applyGraphics` sets pixel ratio, renderer/postfx sizes, shadow map enabled + `needsUpdate`, shadow map size 512/1024; leak-free repeated toggling verified.
- **Performance suite (`perf.mjs`, 26 checks):** accumulates two full frames with `renderer.info.autoReset = false` for true per-frame draw calls/triangles; measures title, high, medium, low, 1280×720; toggles; particle pool; extended sim; resize; heap/voice bounds; writes `tests/perf-results.json`.
- **Visual QA script (`visual_qa.mjs`):** 16 labeled screenshots at 1280×720; finished with 0 console errors.
- **Docs:** all 8 required documents written (see below).
- **Final executed test result:** 262 passed / 0 failed (see `QA_TEST_REPORT.md`).

---

## Verification fixes made during waves 02–10

These defects were found and fixed while implementing and testing; details and guards are in `MASTER_TECHNICAL_AUDIT.md` §2.

1. `HorrorDirector` `door` event passed `{x: door.cx, z: door.cz}` (undefined `cz` → `NaN` → audio automation `TypeError` aborting the frame). Fixed to `{x: door.x, z: door.z}`.
2. `AudioEngine._sp()` now rejects non-finite positions/listener and returns neutral pan/attenuation.
3. Entity door check used `cellCenter(door.x, door.y)`; replaced with direct world-space distance `< 2.8 m` + in-door-cell fallback; entity now reliably opens doors on its path.
4. `NavGrid.lineWalkable` ignored closed doors so smoothing skipped door cells; now blocked so door cells stay on the route.
5. `world.tryMove` sub-steps ≤ 0.2 m; players and lunging creatures no longer tunnel through thin closed-door colliders.
6. `HorrorDirector.forceEvent` now honours `ev.requires`, matching the scheduler.
7. Director initial room/intro handling and tension formula retuned so all levels 0–5 are reachable and quiet-window caps hold.
8. Entity empty-path freeze: walks straight at the target when the path is empty and the target is > 0.05 m away.
9. `_cancelAttack` immediately updates `frozen`/`info.frozen` when a beam breaks the wind-up mid-frame.
10. `exitHide` clears entity `hideTarget`/`hideSearchT`/`hideFound`; tests restaged the enraged approach from the correct player position.
11. `#hideOverlay` z-index 24 → 15 so the breath bar and hide hint remain readable above the slats.
12. Perf harness `renderer.info` measurement corrected for `autoReset` with a multi-pass composer (previous 1 call / 1 triangle readings were an artefact).
13. Core suite waits fixed for prompt clearing (`#prompt` loses `.show`) and death-screen visibility.
14. `hide-lore` test alignment for the locker search and note reader timings; `director-entity-audio` test staging corrected for attack/beam checks.

---

## Tests and tooling added or updated

| File | Status | Count / role |
| --- | --- | --- |
| `tests/harness.mjs` | updated | shared server/browser/checker, `openApp` timer tracking, `restartRun`, `snap`, `simWait`, `settle`, `finiteSnapshot` |
| `tests/run.mjs` | new | suite runner (`npm test`), JSON summary, exit code |
| `tests/suites/director_unit.mjs` | new | 34 checks (pure Node) |
| `tests/suites/core.mjs` | rewritten | 40 checks |
| `tests/suites/settings.mjs` | updated | 44 checks |
| `tests/suites/hide_lore.mjs` | new | 49 checks |
| `tests/suites/director_ai.mjs` | new | 69 checks |
| `tests/suites/perf.mjs` | new | 26 checks + `tests/perf-results.json` |
| `tests/visual_qa.mjs` | new | screenshot script → `tests/shots/qa-*.png` (16 captures, 0 errors) |
| `tests/smoke.mjs` | kept | legacy, `npm run test:legacy-smoke`, not part of `npm test` |
| `tests/kill.mjs`, `tests/live-check.mjs` | untouched | legacy probes |

**Total executed in final `npm test`: 262 passed, 0 failed.**

---

## Documentation delivered

| File | Contents |
| --- | --- |
| `docs/MASTER_TECHNICAL_AUDIT.md` | File inventory, verified defects table, architecture & persistence review, invariants, residual risks, verification commands |
| `docs/GAMEPLAY_ARCHITECTURE.md` | Core loop, state machine, player model, hiding/breath, world/doors/interactables, narrative, difficulty/modes, HUD/screens, input, debug API, frame data flow |
| `docs/ENTITY_AI_DESIGN.md` | FSM table, speed, perception/freeze rules, beam strain, navigation/doors, attack phases and fairness, noise table, hide-search, animation, hooks, tuning, test coverage |
| `docs/HORROR_DIRECTOR_DESIGN.md` | Tension formula, observation signals, 17-event catalogue, room bonuses, scheduling algorithm, guarantees, room intros, subtitles, `notify`, integration, verification |
| `docs/AUDIO_SYSTEM_DESIGN.md` | Signal graph, buses/volumes, spatialisation, voice budget, ambience/entity loop/heartbeat, full SFX catalogue, silence event, wiring, tests, limitations |
| `docs/PERFORMANCE_REPORT.md` | Environment caveat, exact frame timings, renderer stats, toggle verification, resource hygiene, interpretation, limitations |
| `docs/QA_TEST_REPORT.md` | Final executed counts per suite, what each covers, executed vs legacy, defects caught, screenshots, QA gaps |
| `docs/IMPLEMENTATION_CHANGELOG.md` | This document |

`README.md` was also refreshed to match the upgraded build: new controls (hold breath, interaction targets, pause settings), hiding/breath and creature rules, the Director, narrative archive, settings/accessibility, updated project layout, the six-suite `npm test` runner, tuning pointers and links to all eight documents.

---

## Known incomplete features / deferred work

Honest list of things that are **not** done, or only partially covered:

1. **No real-GPU performance measurement.** All timings are SwiftShader CPU-rendered baselines; hardware GPU numbers and mobile testing are outstanding.
2. **No human playtest pass.** Difficulty economy, pacing feel and scare effectiveness are tuned by design and verified functionally, not by playtest data.
3. **No audible audio QA.** Automated runs are muted; perceptual mix/timbre checks need headphones.
4. **No pointer-lock/real-input automation.** Drag-look and pointer-lock flows are verified by code review and manual use only.
5. **`ROOM_BONUS` dead keys.** `coldBreath`, `paper`, `hum`, `elevator` exist in the room-bonus table with no matching events (inert; no new events were added for them).
6. **`notify('scare')` hook unused.** Supported by the Director but no current caller; `reading` suppression works via the direct `ctx.reading` gate as well as `notify`.
7. **Static nav grid vs moved props.** `NavGrid` marks prop cells at build/reset; the Director only shifts props a small validated distance, and the creature has stuck-recovery, but the grid is not rebuilt after prop shifts. No test exercises pathing after repeated shifts.
8. **`shadowPass` is a lightweight 2D overlay sweep**, not a true 3D shadow entity; it is verified only for error-free execution and screenshot review.
9. **Legacy `tests/smoke.mjs`** is not maintained and may not pass against the current build; `npm test` uses the new runner.
10. **No auto quality detection, no key rebinding, no colour-blind palettes, no gamepad support** (none were requested; settings cover the required volume/sensitivity/graphics/post-processing/reduced-flashing/subtitles list).
11. **No in-progress run save** by design; persistence covers settings, records and lore archive only.
12. **Original pre-existing `tests/kill.mjs` and `tests/live-check.mjs`** developer probes were left untouched and are not part of `npm test`.
