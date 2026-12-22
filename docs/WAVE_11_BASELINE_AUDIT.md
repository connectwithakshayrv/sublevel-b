# WAVE 11 — Baseline Audit

**Date:** 2026-12-19
**Build under audit:** ten-wave SUBLEVEL B, `sublevel-b@1.0.0`
**Host:** MacBook Air (Apple M2, 8-core GPU, 16 GB RAM), macOS 27.2.1 (Darwin 27.2.0 arm64), built-in 2560×1664 Retina display
**Scope:** establish the exact pre-Wave-11 state before any release-readiness change.

---

## 0. Baseline reproduction

Executed from the repository root, in one run:

```bash
npm run build && npm test && node tests/visual_qa.mjs
```

### Build

```
> sublevel-b@1.0.0 build
> esbuild src/main.js --bundle --format=esm --outfile=dist/bundle.js --sourcemap --loader:.png=file --loader:.jpg=file --asset-names=assets/[name]

  dist/bundle.js      1.4mb ⚠️
  dist/bundle.js.map  3.2mb

⚡ Done in 55ms
```

### Tests

```
▶ director-unit
  director-unit: 34 passed, 0 failed (0.1s)
▶ core
  core: 40 passed, 0 failed (31.9s)
▶ settings-accessibility
  settings-accessibility: 44 passed, 0 failed (13.1s)
▶ hide-lore
  hide-lore: 49 passed, 0 failed (30.5s)
▶ director-entity-audio
  director-entity-audio: 69 passed, 0 failed (25.6s)
▶ performance
  performance: 26 passed, 0 failed (~31s)
  TOTAL 262 passed, 0 failed in 131.8s
```

`tests/run.mjs` exit code 0. The performance suite ran against the built bundle in headless Chromium with the **SwiftShader** software rasteriser (reported GL string below), which is a CPU baseline, **not** hardware GPU performance.

### Visual QA

```
saved qa-01-title.png … qa-16-pause.png
visual QA complete; state = paused | console errors = 0
```

16/16 screenshots written to `tests/shots/`, zero console errors, process exit 0.

**Baseline verdict: green.** No test, build, or capture failure to fix before Wave 11 work begins. All issues below are quality/release-readiness gaps, not regressions.

---

## 1. Architecture

- **Runtime:** three.js r187, ES modules, bundled by esbuild into a single `dist/bundle.js` (+ source map). No runtime framework, no external asset files: geometry, textures, and audio are generated procedurally at boot.
- **Entry point:** `src/main.js` owns renderer/scene/camera setup, input, player movement, interaction, HUD/UI wiring, run state (title → playing → dead/win → retry), and the game loop.
- **World:** `src/map.js` defines a 25×23 grid (CELL 3.0 m, WALL_H 3.3 m) with **9 rooms**: Reception, Ward 3, Records, Morgue, Generator Room, Chapel Storage, Boiler Room, Pump Room, Cold Storage, joined by corridors, 11 doors, 13 lockers, 8 notes, 2 Echo sigils, 5 fuses, 2 batteries, 1 breaker. `src/world.js` builds geometry, props, doors, lights, interactables, and particles; `shiftPropNear()` supports Director prop movement and notifies via `world.onPropsChanged`.
- **Creature:** `src/entity.js` — primitive-built humanoid, 11-state machine (`dormant`, `observing`, `stalking`, `investigating`, `hunting`, `searching`, `retreating`, `enraged`, `attacking`, `apparition`, plus frozen overlay), flashlight-freeze and strain/battery burn behaviour.
- **AI/navigation:** `src/ai/navigation.js` — prop-aware grid BFS (`NavGrid`). `main.js:266` wires `world.onPropsChanged = () => entity.rebuildNav()`; `NavGrid` builds its blocked set once per instance, so correctness after repeated prop shifts depends entirely on that rebuild call.
- **Director:** `src/horror/HorrorDirector.js` — fear model, 17 event definitions, cooldowns/weights, room-bonus table, difficulty scaling.
- **Audio:** `src/audio.js` — fully procedural Web Audio engine, 4 buses (ambience, SFX, creature, UI) → master → compressor → destination, positional attenuation/pan relative to player, heartbeat/breath/entity loop systems.
- **Settings:** `src/settings.js` — persisted under `sublevelb.settings.v2` (quality, shadows, postfx, reduced flashing, subtitles, difficulty, daily seed, no batteries, speedrun).
- **UI:** `index.html` holds all screens (title, pause/settings, dead, win) and HUD markup; `main.js` toggles classes and fills result cards.
- **Server:** `server.mjs`, 26 lines, binds `127.0.0.1:8731` (PORT override), serves static files from the repo root.
- **Tests:** `tests/run.mjs` + `tests/harness.mjs` (Playwright Chromium, local server, assertion checker, sim-time waits); six suites in `tests/suites/`; `tests/visual_qa.mjs` for screenshots. Legacy probes (`smoke.mjs`, `kill.mjs`, `live-check.mjs`) exist outside `npm test`.

---

## 2. Visual state

- Fully procedural textures (`src/textures.js`): stained concrete, tile, metal, rust, wood, fabric, paper, doors, with per-room tinting. Deterministic PRNG so the facility is stable between runs.
- 9 rooms currently share a strong common palette; differentiation is mostly tint + prop mix. Room identity is readable but not yet distinct enough at a glance (a Wave 11 target).
- Creature is built from primitives (cylinder limbs/torso, sphere skull/cheeks/eyes, torus ribs, disc mouth, cylinder fingers, glow sprite). Silhouette is readable in darkness; anatomy and articulation are functional but stiff at joints (a Wave 11 target).
- HUD is legible, with fuse counter, battery, stamina, subtitles, interaction prompts, and a room banner. Title, settings, death and win screens are complete; result cards are grid-based with challenge badges.
- Existing QA screenshots (`tests/shots/qa-01…16`) confirm: title, settings, HUD, room banner, note reader, locker hide, beam freeze, enraged creature, steam, silhouette, apparition, gurney event, death, win card, twist, pause. No layout breakage seen at 1280×720.
- No sharing/result-card image generation exists yet.

## 3. Creature state

- Identity is intact and distinctive: tall, thin, pale, ribbed torso, long arms, over-sized head with black eyes, mouth that opens on attack, freeze-in-beam weakness, battery strain, enrage after breaker.
- Animation: walk swing, body lean, frozen tilt with raised arm, head tracking of player, pupil dilation, eye-glow intensity, mouth opening, idle tremble, attack lunge. All procedural in `_animate()`.
- Weak points to address in 11.1: joint articulation (elbows/knees are rigid segments), silhouette from side angles, foot planting, and the transition between frozen and unfrozen poses can pop.
- AI states and their telegraphing are covered by 69 director/entity/audio tests and are not to be altered in behaviour during polish.

## 4. Lighting & shadows

- 16 lights in scene (mix of room ceiling lights, flashlight spot, ambient/hemisphere, creature glow). Shadow map enabled at high preset; 239 shadow casters in the title scene.
- Flashlight is a SpotLight with battery-driven intensity; creature freeze is driven by beam intersection.
- `fx.shadowPass()` is **misnamed**: it is a screen-space glitch pulse (`glitchPulse = 0.55`, `0.12` reduced) plus `world.flickerSome()` and a whoosh — there is no shadow rendering involved. This is a documentation/naming defect to correct in 11.1/11.7 docs (do not silently rename public behaviour without checking tests).
- Quality presets: LOW (no shadows, reduced buffer), MEDIUM (shadows low), HIGH (shadows high). Default HIGH.

## 5. Post-processing

- Pass order: `RenderPass → GradeShader → OutputPass` (3 passes), toggleable.
- Grade shader currently includes: film grain, scanlines (`0.965 + 0.035·sin`), random darkening (`1 − 0.05·hash`), chromatic aberration, subtle warp, red fear pulse, vignette, glitch band displacement, calm attenuation (`uCalm` for reduced flashing), white/fade.
- Grain formula: `col += g * (0.05 + fear·0.09 + glitch·0.16) * (1.0 − 0.6·calm)` — baseline grain is visibly heavy at default fear and should be reduced and tied more strongly to fear (11.1 target).
- Reduced flashing is implemented via `uCalm` attenuation; must remain intact and verified.
- No shader recompiles observed during toggles in prior runs; programs stay at 9–10.

## 6. Audio

- 4-bus procedural graph confirmed: `busAmb`, `busSfx`, `busEnt`, `busUi` → `master` → compressor → destination; volumes smoothed via `setTargetAtTime`.
- Ambience bed (drone, hum, wind), entity loop (growl/breath/tremolo, distance/pan/lit/enraged/strain driven), heartbeat, footsteps with surface variants, and a large SFX vocabulary (pickup, paper, sigil, battery, breaker, power, door, elevator, win, jumpscare, lose, stinger, whisper, slam, whoosh, breath, locker, creak, scream).
- Voice soft cap 34 tracked; prior audits note some multi-layer builders bypass per-layer `_voice()` checks, so the live graph can briefly exceed the tracked cap. Cooldowns keep this rare. Worth re-measuring in 11.3.
- All automated tests run muted (`--mute-audio`). **No human headphone listening test has been performed.** Spatialisation quality, mix balance, and fatigue are unverified by ear and must be reported honestly as pending until actually done.

## 7. Performance (baseline, SwiftShader — not hardware)

Measured at 960×540, DPR 1, headless Chromium 156, `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)), SwiftShader driver)`:

| Scenario | FPS | Mean frame | p95 | Draw calls | Triangles | Notes |
|---|---|---|---|---|---|---|
| Title | 19.5 | 51.25 ms | 66.7 ms | 52 | 4,482 | heap 9 MB |
| Gameplay HIGH | 13.9 | 71.82 ms | 83.4 ms | 204 | 7,592 | heap 10 MB |
| Gameplay LOW | 23.1 | 43.33 ms | 50.1 ms | 178 | 6,678 | buffer 720×405 |
| Gameplay MEDIUM (shadows low) | 14.5 | 68.94 ms | — | — | — | — |
| 1280×720 HIGH | 8.4 | 118.74 ms | — | 211 | 7,780 | — |

- Scene: 425 meshes, 239 shadow casters, 16 lights, 3 postfx passes, 68 geometries / 19 textures / 10 programs in gameplay.
- Prior Wave 10 runs recorded toggles leaking 0 geometries/textures/programs, particle pool bounded at 60 (49 active peak), voices ≤34 tracked, heap 8–14 MB, 0 console errors.
- **These are CPU-rendered software numbers.** They say nothing about real M2 GPU frame rate. Wave 11 must measure hardware-accelerated Chrome (and Safari where possible) and label SwiftShader separately.

## 8. Known limitations / defects to address

1. `window.renderer`, `window.scene`, `window.camera` and the full `window.__game` debug API (teleport, look, collect, forceEvent, setSetting, die, win, snap, …) are exposed unconditionally in production.
2. `server.mjs` is minimal: weak MIME coverage, no security headers, no cache policy, no directory-listing guard beyond path prefix, no graceful 404 handling beyond basic response.
3. No distribution packaging; `.DS_Store` files present; no license file.
4. `ROOM_BONUS` contains keys that match no event id (`coldBreath`, `paper`, `hum`, `elevator`); `notify('scare')` branch has no caller. Dead code/misleading docs.
5. `fx.shadowPass()` name implies shadow rendering but is a glitch/flicker pulse. Docs should describe actual behaviour.
6. Navigation rebuild after repeated prop shifts is wired but untested for consistency.
7. No social sharing, challenge links, or result-card export.
8. No human playtest data, no headphone listening results.
9. Browser coverage is Chromium-only in automation; Safari/Brave/Chrome installed locally but untested for this build. No Firefox or Edge installed.
10. Grain/scanline intensity is heavy at default and not strongly fear-scaled.
11. Result cards lack run narrative/modifier summary suitable for sharing.
12. No production/debug build separation; tests rely on debug hooks, so gating must preserve test builds.

## 9. Security & debug interfaces

- `src/main.js:45` assigns `window.renderer/scene/camera`; `src/main.js:1054–1111` defines `window.__game` with unrestricted state manipulation (position, look, collect resources, force Director events, change settings, activate power, kill, win, screenshot).
- Any visitor can open DevTools and skip the game, force the win, or alter settings. For a client-side single-player horror game this is not a data-security issue, but it is a release-quality and anti-cheat/immersion issue, and it contradicts "production must not expose unrestricted state manipulation".
- No backend, no accounts, no network calls at runtime beyond static assets — small attack surface.
- `server.mjs` path check is `startsWith(root)` after resolution; needs explicit traversal/encoding tests and hardened headers before distribution.

## 10. Distribution readiness

- Build output is self-contained (`index.html`, `dist/bundle.js`, `dist/bundle.js.map`, `assets/`), but there is no clean zip, no versioned release artifact, no license, and dev artifacts (`.DS_Store`, test screenshots, `node_modules`) would leak into a naive zip.
- `README.md` documents the ten-wave build and controls; needs Wave 11 sections (sharing, production mode, compatibility, known limitations).
- Source map ships in `dist/`; decision needed whether to include it in the public package (source is already distributed, so keeping it is acceptable if documented).
- No public deployment URL exists or is configured; sharing must not invent one. A deployment-config placeholder must be explicit and empty by default.

---

## Baseline gate decision

The ten-wave build is functionally complete and green (262/262, 16/16 captures, 0 console errors). Wave 11 proceeds in the mandated order:

1. **11.1** creature anatomy/articulation, room identity, lighting, postfx grain/fear scaling (reduced-flashing preserved).
2. **11.2** real-GPU performance measurement + optimisation.
3. **11.3** audio evaluation/tuning, automated vs human results separated.
4. **11.4** playtest protocol + honest pending report (no fabricated participants).
5. **11.5** shareable result card, native share/clipboard/PNG, challenge links/daily seed.
6. **11.6** debug-hook gating, server hardening, clean distribution zip.
7. **11.7** browser/device compatibility with honest coverage.
8. **11.8** regression + new tests, expanded visual QA.
9. **11.9** release candidate + final report.
