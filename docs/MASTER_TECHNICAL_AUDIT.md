# SUBLEVEL B — Master Technical Audit

**Scope:** the upgraded SUBLEVEL B browser horror game in this repository (three.js r187, esbuild bundle, procedural canvas textures, procedural Web Audio, no external asset files).
**Audit date:** 2026-12-19.
**Method:** source review of every file in `src/` and `index.html`, combined with executed verification against the built bundle (`dist/bundle.js`) in headless Chromium via the Playwright suites in `tests/suites/`. Every defect listed under "Verified defects" was reproduced or caught by a failing test/probe before the fix and re-tested afterwards.

---

## 1. Delivered system at a glance

| File | Lines | Responsibility |
| --- | ---: | --- |
| `index.html` | 310 | Screens (title, pause, dead, win, settings), HUD, note reader, subtitle, room banner, CSS effects, settings controls |
| `src/main.js` | 1124 | Boot, renderer, camera, player state, input, interaction, hiding/breath, notes/sigils, FX wiring, director/entity/audio orchestration, win/death flow, records, debug API |
| `src/entity.js` | 841 | Creature mesh + articulated pose animation, FSM, perception, freeze, attacks, hide search, enrage, door handling, animation |
| `src/world.js` | 706 | Facility geometry, lights, props, lockers/hide spots, doors, notes (8), sigils (2), pooled FX particles, collision (`tryMove`), LOS, room lookup |
| `src/audio.js` | 483 | Procedural Web Audio engine: 4 buses + UI, voice budget, spatialisation, ambience, entity loop, heartbeat, silence events, ~40 SFX |
| `src/horror/HorrorDirector.js` | 491 | Tension model, pacing, 17-event catalogue, room intros, subtitles, event gating |
| `src/ai/navigation.js` | 155 | Prop-aware `NavGrid`, BFS, line-of-walk smoothing, closed-door blocking, search point selection |
| `src/settings.js` | 164 | Settings defaults/persistence, 3 difficulties, seeded RNG + daily seed, settings panel DOM binding |
| `src/postfx.js` | 102 | EffectComposer chain: RenderPass → GradeShader (grain, vignette, CA, desaturation, glitch, red pulse, fade/white, calm) → OutputPass |
| `src/map.js` | 108 | Fixed 25×23 grid, 9 rooms, 11 vertical connectors, corridor layout, markers, BFS helpers |
| `src/textures.js` | 330 | Procedural canvas textures |
| `src/face.js` | 173 | Procedural jumpscare face painter |
| `tests/harness.mjs` + `tests/run.mjs` + 6 suites | ~1,350 | Shared test harness, suite runner, 6 test suites |
| `tests/visual_qa.mjs` | 160 | Scripted visual QA capture (16 screenshots in `tests/shots/qa-*.png`) |

No new runtime dependencies were added; `package.json` still depends only on `three` (plus dev-time `esbuild` and `playwright`). Total production source ≈ 4,700 JS lines + 310 lines of HTML/CSS.

---

## 2. Verified defects found and corrected

These are defects with direct reproduction evidence gathered during this upgrade. Each row names the regression test or probe that now guards it.

| # | Area | Symptom | Root cause | Fix | Guard |
| --- | --- | --- | --- | --- | --- |
| 1 | Director → Audio (`door` event) | Every Director `door` event threw a `TypeError` inside the frame (non-finite `linearRampToValueAtTime`), aborting the rest of `update()` | Event passed `{x: door.cx, z: door.cz}`; doors have `x/z` (world) and `cx/cy` (cell), so `z` was `undefined` → `NaN` | Pass `{x: door.x, z: door.z}`; `AudioEngine._sp()` additionally rejects non-finite positions and returns `{pan:0, att:1}` | `director-unit` (door event shape), `director-entity-audio` (frame/console hygiene) |
| 2 | Audio spatialisation | Any non-finite world position could poison `StereoPannerNode.pan` | No validation in `_sp()` | Guard in `_sp()` checks `pos`, `listener` and returns neutral pan/attenuation | `director-unit` source assertion + `director-entity-audio` audio section |
| 3 | Entity door opening | Creature stopped dead at the first closed door on its path | `_moveAlongPath` checked the door using `cellCenter(door.x, door.y)` — `door.y` is undefined and `x` is already world space, so the proximity test was never true | Check `Math.hypot(door.x - this.x, door.z - this.z) < 2.8` for the next door cell, plus a "standing inside a closed door cell" fallback that re-opens it | `director-entity-audio` (entity opens door `(4,6)`), `hide-lore` (closed door collider) |
| 4 | Navigation with doors | Path smoothing walked straight through closed doors; creature collided and stalled | `NavGrid.lineWalkable` only checked walls/props/nav cells, not door state | `lineWalkable` rejects any cell containing a closed door so smoothing keeps door cells in the route (where `_moveAlongPath` opens them) | `director-entity-audio` (pathing through closed door `(4,6)`), `director-unit` |
| 5 | Collision tunnelling | Player could pass through a closed thin door collider in a single frame at low frame rates | One-shot `tryMove` with large `dx/dz` | `world.tryMove` sub-steps in ≤0.2 m increments and tests circles at each step | `hide-lore` (closed-door collider blocks player) |
| 6 | Forced Director events | `forceEvent(id)` could run events that violate their preconditions (e.g. `apparition` while hidden/dormant, `lockerRattle` while not hidden, `sparks` outside electrical rooms) | Forced path bypassed the scheduler's `requires` check | `forceEvent` now runs the same `ev.requires()` gate as the scheduler; returns `false` when refused | `director-unit` (forced-event requires gating) |
| 7 | Director room intro | First room intro could be skipped or mis-attributed | `this.room` initialised to `''` was inconsistent with room-change detection semantics during early revisions; final logic starts at `''` and explicitly queues intro on first observation | Initialise `room = ''` with `roomsSeen` set and `roomIntroPending` timer (0.8 s) | `director-unit` (first-room intro fires once) |
| 8 | Director tension scale | Documented 0–5 tension levels were unreachable in calm play and over-capped in quiet windows | Original additive formula topped out around level 3 | Retuned target formula (fear, danger, line of sight, enrage, hide-search, fuses, power, low battery, hidden) + caps by state + quiet-window cap 3.2 (suppressed for enraged + danger > 0.4) | `director-unit` (tension reaches levels 0–5; quiet-window cap) |
| 9 | Entity empty-path freeze | Creature could stand still at ~1.15 m from the player in `hunting` without attacking | After reaching the target cell, `_repath` returned an empty path and `_moveAlongPath` returned `false` before closing the final fraction | When the path is empty and target is farther than 0.05 m, move straight toward the target; only stop when within 0.05 m | `director-entity-audio` (attack staging, windup cancel, enraged approach) |
| 10 | Attack windup cancel | A beam breaking the wind-up left `frozen=false` for the remainder of that frame, breaking freeze invariants | `_cancelAttack` called `setState` but `frozen` was only recomputed at the top of `update()` | `_cancelAttack` sets `frozen = !enraged && beamOnMe` and updates `info.frozen` immediately | `director-entity-audio` ("cancelled creature is frozen by the light") |
| 11 | Leaving a locker | Stale entity hide-search state survived after the player left the locker | `exitHide` cleared player state but not `entity.hideTarget/hideSearchT/hideFound` | `exitHide` clears all three entity fields; exiting is also blocked while the creature is rattling the locker within 2.3 m | `hide-lore` (hide/exit + search survival) |
| 12 | Hiding overlay layering | Breath and hint bars were hidden behind the locker-slat overlay | `#hideOverlay` z-index 24 painted over HUD meters | z-index lowered to 15 so HUD breath bar/hint remain readable above the slats | Visual QA (`qa-06-hide-locker.png`), `hide-lore` HUD visibility checks |
| 13 | Enraged test/probe mismatch | Enraged movement probe reported distance 13.7 m (no approach) | Test did not place the player `(13.5, 22.5)` before staging the creature at `(21.5, 22.5)`, so the lit-enraged approach was measured from the spawn point and moved the wrong way | Test staging corrected; also verified entity closes at 0.3× speed while lit and enraged (not frozen) | `director-entity-audio` (lit enraged closes slowly; player survives 1 s) |
| 14 | Performance measurement accuracy | `renderer.info.render` reported 1 call / 1 triangle for the whole scene | `renderer.info.autoReset` resets after every `renderer.render()`; with the multi-pass composer the last pass (fullscreen OutputPass quad) overwrote scene totals | `readInfo` disables `autoReset`, resets once, accumulates two full frames, reports per-frame totals | `perf.mjs` (draw-call/triangle bounds, low ≤ high triangle count) |

Defects 1–5 were functional gameplay/audio breakages. Defects 6–10 were fairness/correctness bugs in the Director and creature. Defects 11–14 were integration, presentation and measurement defects. All are covered by executed tests (see `QA_TEST_REPORT.md` for exact pass counts).

---

## 3. Architecture review

### 3.1 State & update pipeline

- `src/main.js` owns a single `state` variable with values `loading`, `title`, `playing`, `paused`, `dead`, `win`. The render loop is a `THREE.Timer`-driven `renderer.setAnimationLoop`, clamped to `dt ≤ 0.066 s`.
- Only `playing` advances simulation. `paused`, `dead` and `win` continue rendering (different post-FX parameters) without advancing world time. Note/sigil reading sets `reading = true` which freezes gameplay simulation while the panel is open and auto-closes after 16 s via a tracked timer.
- Every delayed action in `main.js` goes through `later()` / `cancelLater()` with a `timers` Set. `die()`, `win()`, `startFresh()`, `quitToTitle()` and `resetTransient()` cancel pending timers. There are **no** `setInterval` calls and no untracked `setTimeout` calls anywhere in `src/`.
- `resetTransient()` snapshots the run configuration (`difficulty`, `dailySeed`, `noBatteries`, `speedrun`, `seed`) and resets player, director, entity, world doors/lore pickups, audio state, timers and HUD. Settings changes mid-run (graphics, audio, accessibility) apply live without restarting.

### 3.2 Trust boundaries / debug API

`window.__game` is a deliberate test/debug surface, not a security boundary (single-player local game, no server authority). It exposes read-only snapshots (`snap()`), state control (`restart`, `quitToTitle`, `pause`, `resume`, `setSetting`, `forceEvent`, `collectFuse`, `collectNote`, `win`, `die`, `setPos`, `look`, `silhouette`), and live references (`entity`, `director`, `audio`, `world`, `postfx`, `flashlight`, `fx`, `camera`, `hideSpots`, `settingsPanel`). Nothing in gameplay logic depends on external network I/O; the static server only serves `index.html`, `dist/` and assets on `127.0.0.1`.

> **Wave 11 update — production hardening.** This debug surface (plus `window.renderer`, `window.scene`, `window.camera`, `window.__benchEmit`, `window.__DEV_HOOKS__`) is now enclosed in a compile-time `if (__DEV_HOOKS__) { … }` block in `src/main.js`. `npm run build` defines `__DEV_HOOKS__=false` so esbuild dead-code-eliminates every branch and the production `dist/bundle.js` contains **zero** references to those globals; `npm run build:dev` defines `__DEV_HOOKS__=true` into `dist/dev/bundle.js`, which is what the test suites and QA scripts serve via request interception. `tests/suites/production.mjs` verifies the production bundle loads, plays and exposes none of these globals. The static server now also rejects non-canonical paths, serves no source maps, and sends CSP/security headers (see `WAVE_11_SECURITY_AND_RELEASE_AUDIT.md`).

### 3.3 Persistence

| Key | Contents | Written by | Notes |
| --- | --- | --- | --- |
| `sublevelb.settings.v2` | All settings, difficulty and challenge toggles | `saveSettings()` on every change | Merged over `DEFAULT_SETTINGS` on load; malformed JSON falls back to defaults |
| `sublevelb.records.v1` | `runs, escapes, deaths, fastest, fastestByDiff, bestDeathFuses` | `die()`, `win()` | Deaths do not count as runs; `runs` increments at run start |
| `sublevelb.lore.v1` | `notes[]`, `sigils[]` (IDs) | `openNote`, `openSigil` | Shown on title ("ARCHIVE n/8 NOTES · n/2 ECHOES"); persists across runs/sessions |

All storage access is wrapped in `try/catch` so private browsing / disabled storage degrades silently.

### 3.4 Determinism

- A `mulberry32` PRNG seeded by `dailySeed()` (or a run seed) is snapshotted per run. Daily mode is deterministic for director choices, creature choices and cosmetic randomness. The map layout, prop placement, notes, sigils, doors and fuse positions are fixed (door initial open/closed state is ~32% seeded-open except door `(4,6)` which always starts closed).
- Hiding spots are the 13 `locker` props only. They are excluded from `shiftPropNear` so the Director's `objectShift`/`gurney` events can never move a locker the player is hiding in or desynchronise a hide spot from its mesh.

---

## 4. Invariants that must hold

1. **Fairness:** no unavoidable damage. Every kill goes through `_startAttack` (wind-up 0.52 s normal / 0.26 s enraged; normal wind-up is cancelled by a valid beam or by moving out of reach > 1.9 m; lunge kill radius 1.05 m normal / 1.3 m enraged). Hidden players are immune unless the creature saw them enter (`hideFound`) or heard a gasp.
2. **Freeze rule:** non-enraged creature is frozen iff `lightOn && LOS && dist < 21 && dirDot > 0.885`, except while `dormant`, `stunned`, `apparition` (always frozen) and `attacking` (not frozen; beam can cancel the wind-up).
3. **NaN safety:** `world.tryMove` clamps; `AudioEngine._sp` sanitises non-finite input; `HorrorDirector` validates door/event objects; entity positions remain finite (asserted in performance + core suites).
4. **Timer hygiene:** zero leaked timers after restart/title transitions (asserted with patched `setTimeout`/`clearTimeout` in `director-entity-audio`).
5. **Audio voice budget:** at most 34 concurrent tracked voices (`_voiceEnds`), with periodic pruning; end-of-suite voice count stays bounded.
6. **Resource hygiene:** toggling quality/shadows/postfx repeatedly does not grow geometry/texture/program counts; particle pool capped at 60 meshes.

---

## 5. Residual risks and known limitations

These are honest limitations of the delivered build, not hidden defects:

- **No GPU performance numbers.** All automated runs use headless Chromium with SwiftShader (software rasteriser). Frame timings in `PERFORMANCE_REPORT.md` are CPU-rendered baselines; real GPU hardware will be much faster but was not measured in this environment. No claim is made about mobile GPUs or integrated GPUs.
- **No audible verification.** Headless Chromium runs with `--mute-audio`; audio tests verify the Web Audio graph state (bus gains, volumes, voice counts, entity loop values, non-finite safety, silence ducking), not perceived loudness or timbre. Manual headphone QA is still required.
- **Input/pointer-lock coverage.** Pointer Lock cannot be meaningfully exercised headlessly; tests use `setPos/look` and DOM clicks. Drag-look and pointer-lock capture are implemented but only manually verifiable.
- **Difficulty tuning.** Normal/Nightmare/Hardcore multipliers and challenge badges are functionally tested, but long-session balance (e.g. battery economy on Hardcore, No Batteries) is tuned by design reasoning and targeted probes rather than large-scale human playtesting.
- **No save/resume of an in-progress run.** Persistence covers settings, records and lore archive only. Quitting to title mid-run loses the run's progress by design.
- **Daily seed scope.** The map and pickups are fixed; the daily seed varies Director/creature randomness and cosmetic randomness, not layout. This matches the "fixed map" requirement.
- **`silence` event & heartbeat.** Ambience ducking is scheduled on the audio clock; the heartbeat is driven from the frame update (`audio.heartbeat(strength)`), so at sub-2 fps software rendering its cadence is frame-bound.
- **Legacy smoke test.** `tests/smoke.mjs` is kept under `npm run test:legacy-smoke` for historical reference; it is superseded by the suite runner and is not part of `npm test`.
- **Entity navigation grid is static.** `NavGrid` blocks prop cells at construction; doors are handled dynamically, but if a movable prop were shifted onto a nav cell the creature would still route through that cell (collision still prevents overlap). Lockers never move; other props only shift within rooms and the creature's stuck-recovery sidestep handles rare corner contact.
- **No mesh instancing.** Scene-level draw-call counts are bounded (~204 calls/frame high quality at 960×540 software), not minimal; see performance report for measured values.

---

## 6. How the audit was verified

```bash
npm run build      # esbuild bundle → dist/bundle.js
npm test           # node tests/run.mjs: 6 suites, one server + one browser
node tests/visual_qa.mjs   # 16 refreshed 1280×720 screenshots in tests/shots/
```

Executed results, per-suite counts and timings are recorded in `docs/QA_TEST_REPORT.md`. Performance measurements are in `tests/perf-results.json` and summarised in `docs/PERFORMANCE_REPORT.md`. Visual QA finished with **0 console/page errors** and all 16 `qa-*.png` captures written.
