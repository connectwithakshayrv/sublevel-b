# SUBLEVEL B — QA Test Report

> **Historical baseline (pre-Wave 11, 2026-12-19).** This report records the QA run of the ten-wave build: 6 suites, 262 checks, and the original 16-shot `tests/visual_qa.mjs`. Wave 11 adds two suites (`wave11-release`, `production`), expands `director-unit` to 38 checks, rewrites `tests/visual_qa.mjs` to 36 screenshots / 41 assertions, and re-runs everything on the release build. The release-build results are in [`WAVE_11_RELEASE_READINESS.md`](WAVE_11_RELEASE_READINESS.md) and [`WAVE_11_VISUAL_QA_REPORT.md`](WAVE_11_VISUAL_QA_REPORT.md); this file is kept as the pre-Wave-11 baseline.

**Final verification run (historical):** 2026-12-19, executed locally in this repository after `npm run build`.
**Command:** `npm test` → `node tests/run.mjs` (starts one static server on port 5210 and one headless Chromium instance; runs the six suites sequentially; exits non-zero on any failure).
**Result:** **262 passed, 0 failed — exit code 0 — 138.2 s total.**

All counts below are from the **executed** final run (stdout saved in the run log; machine-readable summary printed as JSON at the end of `npm test`). No test was weakened, skipped or marked pending to reach this result.

---

## 1. Executed suite results

| # | Suite | File | Checks passed | Failed | Time | Type |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 1 | `director-unit` | `tests/suites/director_unit.mjs` | 34 | 0 | 0.1 s | Pure Node (no browser) — imports `HorrorDirector` with fake world/audio/fx/entity |
| 2 | `core` | `tests/suites/core.mjs` | 40 | 0 | 32.5 s | Browser (1280×720) |
| 3 | `settings-accessibility` | `tests/suites/settings.mjs` | 44 | 0 | 13.5 s | Browser |
| 4 | `hide-lore` | `tests/suites/hide_lore.mjs` | 49 | 0 | 33.1 s | Browser |
| 5 | `director-entity-audio` | `tests/suites/director_ai.mjs` | 69 | 0 | 26.9 s | Browser (800×450, timer tracking on) |
| 6 | `performance` | `tests/suites/perf.mjs` | 26 | 0 | 31.9 s | Browser (960×540, perf-results.json written) |
| | **TOTAL** | | **262** | **0** | **138.2 s** | |

Headless Chromium: `/Users/akshayrv/Library/Caches/ms-playwright/chromium-1248/.../Google Chrome for Testing` (or `CHROMIUM_PATH`), flags `--enable-unsafe-swiftshader --use-angle=swiftshader --enable-webgl --ignore-gpu-blocklist --autoplay-policy=no-user-gesture-required --mute-audio`.

### Additional executed verification (not assertion counts)

| Script | Command | Result |
| --- | --- | --- |
| Visual QA capture | `node tests/visual_qa.mjs` | Executed against the built bundle; **16/16 screenshots** saved to `tests/shots/qa-01-title.png` … `qa-16-pause.png`; finished in `paused` state with **0 console errors** |

Captured screens: title, settings panel, gameplay HUD at start, room intro banner, note reader, locker hide with breath hold, creature frozen in beam, enraged creature, boiler-room steam, corridor silhouette, corridor apparition, Director `gurney` event, death screen, win card, win twist, pause screen.

---

## 2. What each suite covers (all executed)

### `director-unit` — 34 checks
17 events present with cooldowns ≥ 15 s; non-lethal events never call kill/damage; no event in the opening quiet window; first-room intro fires once; calm player stays at tension level 0 and is not spammed; sustained tension fires varied events; 10-minute simulated pacing (no repeat within last 3, consecutive events ≥ 2 s apart, average gap ≥ 6 s, ≤ 7 events per 30 s); major event gating (never closer than 28 s, fires over a 400 s span); tension reaches levels 0–5 (calm 0, visible stalker 2, dread + low battery 3, locker search 3–4, enraged chase 5); quiet-window cap at level 3; `requires` gating for `apparition` (dormant refused), `lockerRattle` (not hidden refused), `sparks` (Runs in Records, emits particles + blackout + zap); disabled director silent; reading a note pauses scheduling; `notify('fuse')` and `notify('power')` suppression windows; death disables; `reset()` restores clean state; new-room intro; directional subtitle formatting.

### `core` — 40 checks
Boot → title screen, title draw calls, loading overlay dismissed, records and run-options meta; start → playing, HUD visible, zero fuses, difficulty snapshot, entity dormant, finite snapshot; movement (`W` moves forward), battery drains; fuse prompt → `E` collects fuse 1, entity wakes, HUD counter updates, prompt clears; lit entity held frozen in the beam, beam-lock strain builds, apparition non-lethal, entity moves again when beam is off; death jumpscare face, dead state, death screen visibility, result card stats, record persisted; retry restarts a clean run and closes death screen; breaker activation sets power and enrages; reaching the unlocked elevator wins; `#screen-win` becomes visible after the transition; win card lists 5/5 fuses; ending twist does not fire before 5.5 s and fires after 5.5 s of cinematic ("followed you out"); escape recorded with fastest time; finite snapshot in win state; no console/page errors.

### `settings-accessibility` — 44 checks
Opens from title (`#btn-settings-title`) with the settings screen visible and all required controls present (master, ambience, SFX, creature, sensitivity, post-processing, reduced flashing, subtitles, quality, shadows, difficulty, daily seed, no batteries, speedrun, close); volume/sensitivity sliders update settings, labels and the matching live audio bus gains after audio starts; settings persisted to `localStorage` key `sublevelb.settings.v2` and survive reload (panel re-syncs on open); reduced-flashing sets `body.reduced-flash`, the post-FX calm uniform, disables title/death pulse animations, and the reduced-flash death still shows the face without canvas shake; post-processing toggle disables/re-enables the composer live and pass order is RenderPass → grade → OutputPass; subtitles toggle shows captions when enabled, hides the current caption and suppresses further captions when disabled; Whisper events execute to test subtitles; pause-screen settings entry opens over the pause screen and closing returns to it; render quality low/medium sets pixel ratio 0.75 / 1.0; shadow off disables shadow map and flashlight shadows, low = 512, high = 1024; restart snapshots difficulty; Nightmare starts with 72 % battery and applies the entity speed scale; daily seed snapshots a numeric deterministic seed for the same day; no-batteries mode removes all pickups; win badges show Nightmare + Daily + No Batteries + Speedrun; no console/page errors.

### `hide-lore` — 49 checks
World inventory: 13 locker hiding spots, 11 doors, door `(4,6)` starts closed, 8 notes, 2 sigils; locker prompt, `E` enters, light forced off, slat overlay + HUD hints shown, camera lowers, run hide counter increments, unseen entry does not alert the creature; holding `CTRL` drains breath, release recovers; `E` exits, flashlight returns, overlay/breath hidden; second hide with creature active: creature sees entry, is notified, reaches locker, enters `searching` with `hideTarget`, holding breath through the 4.2 s search keeps player alive, creature gives up and leaves (`retreating`), breath not fully drained by one search, snapshot finite; pre-draining breath then gasping sets `hideFound` and the resulting attack kills the player; note prompt → `E` opens reader, real title/body shown, run note count increments, archived to `lore` localStorage, simulation pauses while reading, `E` closes, note cannot be taken twice; sigil prompt hidden with light off, cannot be recovered without light, prompt appears when lit, light recovers echo, panel shows name/lore, archived in localStorage; title archive survives reload; new run resets collectibles but keeps archive; closed door blocks player collider; door prompt OPEN → `E` opens → prompt CLOSE → standing in doorway blocks closing → open door lets player pass → door can be closed when standing clear; no console/page errors.

### `director-entity-audio` — 69 checks
*Director integration:* room tracking (Ward 3), HUD room label, first-visit banner with name + line, `roomsSeen`; teleport to Morgue, door event toggles exactly one door, audio events emit directional subtitles; corridor `silhouette` event stages a distant figure ahead, disappears after lifetime; `shadowPass` runs harmlessly; Boiler Room `steam` and Generator/Records `sparks` emit pooled particles; `objectShift` moves exactly one prop (never a locker) a small distance away from the player; `lockerRattle` runs while hidden with locker subtitle; `apparition` refused while dormant and staged in view once active, opening a quiet window and recording history; automatic scheduler picks and runs an event and does not repeat back-to-back.

*Entity AI:* unlit creature at close range starts an attack; beam cancels the normal wind-up and the cancelled creature is frozen in the same frame; finite snapshot; normal speed 1.5 m/s at 1 fuse; enraged speed 3.0 m/s; enraged persists after the stagger ends; enraged not frozen by beam; lit enraged closes slowly and the player survives 1 s; unobserved far creature blinks to 9–13 m outside the view cone; lit creature in the beam does not blink or move; creature opens closed door `(4,6)` on its path.

*Audio:* context ready, buses live; master, ambience, SFX and creature gains follow volume settings; right/left panning; distance attenuation; voice budget cap (≤ 48 tracked, 34 active soft cap); `silence` ducks the SFX bus hard, `cancelSilence` restores; entity loop swells when near/lit/enraged and fades on `stopEntity`; listener follows the player; entity loop silent on title.

*Timer hygiene:* patched `setTimeout`/`clearTimeout` show active UI timers while captions/toasts run, and `quitToTitle` clears every pending UI timer (0 remaining) and returns to title; no console/page errors.

### `performance` — 26 checks
Title and gameplay render with WebGL; bounded draw calls (< 420), triangles (< 220 k), geometries (< 520), textures (< 70); high quality pixel ratio 1, shadow map on, postfx on with ≥ 3 passes; frame pacing recorded (mean < 200 ms under software rendering); low quality pixel ratio 0.75, buffer 720×405, shadows off, postfx off, triangles ≤ high, frame cost ≤ 1.06 × high; medium quality pixel ratio 1 + shadows on; toggling quality/shadows/postfx 4× leaks no geometries/textures/programs; particle pool ≤ 60 meshes; 5 s simulated stability with finite player/entity coordinates, stable geometry count, audio voices ≤ 48, heap < 400 MB; viewport resize to 1280×720 updates buffer; no console/page errors. Exact measurements: `docs/PERFORMANCE_REPORT.md`.

---

## 3. Executed vs added vs legacy

| Item | Status |
| --- | --- |
| All 6 suites above | **Added or rewritten during this upgrade and executed in the final run** (262 assertions). |
| `tests/harness.mjs`, `tests/run.mjs` | Shared harness + suite runner; executed by every `npm test`. |
| `tests/visual_qa.mjs` | Added and **executed** separately (screenshot capture, 0 errors). Not part of assertion totals. |
| `tests/suites/perf.mjs` → `tests/perf-results.json` | Executed; raw measurement file present. |
| `tests/smoke.mjs` (original smoke test) | **Legacy**, kept for reference under `npm run test:legacy-smoke`. Not counted in the 262 and not executed in the final run. Superseded by `core` + `director-entity-audio`. |
| `tests/kill.mjs`, `tests/live-check.mjs` | Pre-existing developer probe scripts; untouched, not part of `npm test`, not counted. |
| `docs/*` | Written from executed results; no test depends on docs. |

There are **no added-but-unexecuted tests** in the totals. Everything counted in 262 executed and passed in the final run.

---

## 4. Defects caught by these tests (and fixed)

Tests and probes run during this upgrade caught and verified fixes for the defects detailed in `MASTER_TECHNICAL_AUDIT.md` §2. The most test-visible:

1. Director `door` event crashing the frame on `undefined` z (`NaN` audio automation) → fixed, regression in `director-entity-audio` + `director-unit`.
2. Entity unable to open closed doors (`cellCenter(door.x, door.y)`) and nav smoothing skipping door cells → fixed, regression in `director-entity-audio`.
3. Player tunnelling through closed doors at low frame rates → sub-stepped `tryMove`, regression in `hide-lore`.
4. Forced events bypassing `requires` → fixed, regressions in `director-unit` + `director-entity-audio`.
5. Creature stopping ~1.15 m short in `hunting` (empty-path freeze) → fixed; previously caused the `director-entity-audio` attack-staging check to time out (36/1 at that revision).
6. Wind-up cancel leaving `frozen=false` for the frame → fixed in `_cancelAttack`; regression "cancelled creature is frozen by the light".
7. Perf suite `renderer.info` under-reporting (1 call / 1 triangle) → measurement fixed (`autoReset` handling); early `performance` run showed 25/1 ("low quality does not render more triangles than high — 6678 vs 1") before the harness fix; final 26/26.
8. Core suite prompt-cleared timing and death-screen visibility waits were made robust; final 40/40.
9. `#hideOverlay` z-index covered HUD breath/hint bars → lowered to 15; verified visually and in `hide-lore`.

Final-run status supersedes all intermediate failures: the last executed `npm test` has **0 failures**.

---

## 5. Screenshot / visual QA evidence

`tests/shots/qa-*.png` (1280×720, refreshed after the upgrade):

| File | State |
| --- | --- |
| `qa-01-title.png` | Title screen with new records/archive line, run options, settings button |
| `qa-02-settings.png` | Settings & accessibility panel (all controls) |
| `qa-03-hud-start.png` | First-person start in Reception with HUD |
| `qa-04-room-banner.png` | Ward 3 room-intro banner |
| `qa-05-note-reader.png` | Note reader open (paused sim) |
| `qa-06-hide-locker.png` | Inside locker, slats overlay, breath bar draining while holding `CTRL` |
| `qa-07-entity-beam.png` | Creature frozen in the flashlight beam |
| `qa-08-entity-enraged.png` | Enraged creature (red eyes, lunging pose) |
| `qa-09-steam.png` | Boiler Room pooled steam burst + subtitle |
| `qa-10-silhouette.png` | Director corridor silhouette event |
| `qa-11-apparition.png` | Non-lethal corridor apparition in view |
| `qa-12-event-gurney.png` | Morgue `gurney` event with directional subtitle |
| `qa-13-dead.png` | Death screen with result card and badges |
| `qa-14-win-card.png` | Win card |
| `qa-15-win-twist.png` | Ending twist after 5.5 s ("It followed you out.") |
| `qa-16-pause.png` | Pause screen with SETTINGS / RESTART RUN / QUIT TO TITLE |

(Older `01-…`–`13-…` PNGs from the pre-upgrade smoke script remain in `tests/shots/` for historical comparison; they are not part of the refreshed QA set.)

---

## 6. Known QA gaps / limitations

- **No human playtest.** Balance, fun and scare effectiveness are not machine-verifiable; the suites verify behaviour and invariants.
- **Audio is muted in headless Chromium.** Audio tests assert Web Audio graph state and numeric automation, not audible output. Manual headphone listening check is still required.
- **Pointer lock is not exercised headlessly.** `setPos`/`look` and DOM clicks drive tests; mouse-lock capture, drag-look feel and Esc/pointer-lock interplay are manually verified only.
- **Software rendering only.** Frame timings are SwiftShader baselines; no GPU hardware measurements exist in this report.
- **Timing-sensitive waits.** Browser suites use simulated-time waits and generous real-time timeouts; on a much slower machine, timeouts (e.g. 20–30 s waits for 5–8 s sim windows) may need raising. All six suites passed comfortably in this environment.
- **Long-session soak.** Extended simulation covered ≈ 5 s sim window in the perf suite plus full-suite runs; multi-hour soak testing and memory profiling over an entire real play session were not performed.
- **Legacy `tests/smoke.mjs`** is unmaintained and may not reflect the current build; use `npm test`.
- **`tests/visual_qa.mjs` does not assert pixels.** It saves screenshots and checks console errors; visual review of the PNGs was done manually (layout/readability), not by automated image diffing.
