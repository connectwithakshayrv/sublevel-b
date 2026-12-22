# WAVE 11 — Release Readiness Changelog

**Date:** 2026-12-21
**Baseline:** ten-wave SUBLEVEL B, `npm test` → 262 passed / 0 failed; 16-shot visual QA; SwiftShader only (see `WAVE_11_BASELINE_AUDIT.md`).
**Release candidate:** `sublevel-b@1.1.0` — `dist/bundle.js` (production, minified, no debug hooks) + `sublevel-b-1.1.0.zip`.

Wave 11 was executed in the mandated order 11.0 → 11.9 on the existing build, in place. No ten-wave feature, control, room, creature rule, Director event, audio bus or test was removed. Every change is additive or a correction listed below.

---

## 11.0 — Baseline audit

- `docs/WAVE_11_BASELINE_AUDIT.md`: reproduced the pre-Wave-11 state (`npm run build && npm test && node tests/visual_qa.mjs` → 262/0, 16 captures, 0 console errors), inspected architecture, visuals, AI, lighting, post-FX, audio, SwiftShader performance, security/debug exposure, packaging readiness, and listed 12 concrete gaps.
- No code changes in 11.0.

## 11.1 — Visual & creature polish

**Creature (`src/entity.js`)**
- Articulated legs: hip → knee → ankle chain with real stride, knee lift, and an ankle counter-rotation that keeps the foot planted; foot mesh per leg.
- Articulated arms: shoulder → elbow → wrist chain (long arms reaching the knees), elbow bend targets per state (walk / run / frozen raised arm / attack reach), fingers kept.
- Refined anatomy: clavicles, shoulder blades, sternum/spine knobs down the back, rib bumps, neck, jaw with teeth; larger over-sized head retained; eyes/eye-glow retained.
- **Identity preserved:** tall, thin, pale ribbed humanoid, black sockets, freeze-in-beam weakness, red enraged eyes (`0xff3b2a` vs `0xcfe6ff`), attack jaw/lean, apparition pose, all state-machine transitions untouched (all behaviour tests stay green).
- **Eye-glow texture fix:** the eye-glow canvas texture is created with `SRGBColorSpace` (was rendering over-bright/washed in some states); glow opacity still follows `dormant 0.08 / frozen 0.95 / default 0.55`.

**Nine room identities (`src/world.js`, `src/textures.js`)**
- Room-specific set dressing expanded and merged into per-room static meshes (solid / glow / clear):
  - **Reception** — long reception desk, **teal desk lamp (PointLight 0x8fe0d4)**, wall shelf with binders, waiting bench, floor mat, hazard strip by the elevator.
  - **Ward 3** — curtain rail + privacy curtain panels, IV stands, oxygen ports, fuse-1 pedestal lamp.
  - **Records** — tall file shelving with coloured binders, scattered paper sheets, floor warning paint, red stencilled "DO NOT SCREAM", ceiling tube, fuse-4 lamp.
  - **Morgue** — stainless drawer bank with drawer fronts, dissection table, overhead surgical lamp, sink, drain, wall cabinets, red stencilled "SILENCE IS A LUXURY".
  - **Generator Room** — generator block with hazard stripes and louvres, exhaust stack, yellow conduit line, cable tray, breaker panel focal point.
  - **Chapel Storage** — altar with white cloth, candles and cross, red aisle runner, stored pews, warm candle-like light pool.
  - **Pump Room** — pump housing + red-capped motor, manifold pipe run, pressure gauge dial, wet-floor sheen, red warning stencil.
  - **Boiler Room** — riveted boiler tank with gauge dial and orange band, overhead pipe runs, two red valve wheels, coal pile.
  - **Cold Storage** — hanging translucent plastic strip curtain, red wall stencil behind it, frost drawer banks, hook rail, chilled crates.

**Post-FX, lighting, hiding (`src/postfx.js`, `src/main.js`, `index.html`)**
- Film grain is now subtle at rest and clearly fear-scaled: `grainAmt = (0.016 + fear·0.055 + glitch·0.11) · (1 − 0.7·calm)` (baseline was heavily weighted at rest and less fear-driven). Chromatic aberration and red pulse likewise follow fear; reduced-flashing (`uCalm`) still calms grain/aberration/red pulse and strobe, verified by the same A/B screenshot and test.
- **Hidden eye-adaptation ramp (`hiddenAdapt`):** while hidden in a locker (flashlight forced off) ambient light, camera fill distance/intensity, fill decay, and tone-mapping exposure ease over ~0.6 s so the slat view is legible; fully released on exit. Visual-only, no statistic changed. `#hideOverlay` slits reshaped to three bands with a wide centre slit; `redPulse` × 0.3 while hidden.
- Result card RECORD stat shortened from `n escapes / m runs` to `n / m runs` so it no longer wraps to two lines on the death card.

## 11.2 — Performance

- **Entity draw-call reduction (`src/entity.js`, `mergedPart` via `mergeGeometries`):** static anatomy per material (ribs/spine/clavicles/shoulders/teeth/toes/fingers/brows) merged into single meshes; only silhouette-bearing parts cast shadows. Gameplay draw calls dropped from the 478–483 range to **≈360** (e.g. Chrome HIGH scenes 360–361 calls, 19.8k tris; title 78 calls), creature-in-view geometries from 156 to 117 (137 by the end of the scenario sweep once generator/report meshes exist), and shader programs step 9 → 10 → 13 → 14 on first use then stay flat at 14 through the endurance loop (measured values in `WAVE_11_PERFORMANCE_REPORT.md`).
- **Room dressing merge (`src/world.js`):** static room props merged into ≤3 meshes per room (solid / glow / clear), removing hundreds of per-prop draw calls.
- **`NavGrid` rebuild on prop movement (`src/world.js`, `src/entity.js`, `src/main.js`):** `world.onPropsChanged = () => entity.rebuildNav()` is now wired; `shiftPropNear()` and prop reset call `onPropsChanged()`; `entity.rebuildNav()` reconstructs the prop-aware grid from home positions. New tests assert repeated prop shifts rebuild the grid and keep creature paths valid (`wave11-release`).
- **Real-GPU measurement harness (`tests/perf_real_gpu.mjs`):** 10 scenarios × 3 sampling windows after warm-up, per preset; records browser/host/WebGL renderer/viewport/DPR/preset/fps/mean/median/p95/max/frame budgets/draw calls/tris/heap/voices/hygiene. Supports installed Chrome and Brave with `--use-angle=metal` (plus optional `--uncapped`), and a separate SwiftShader profile. Refuses to report hardware if the renderer string is software; dev-bundle routing; memory growth and voice-count sampling across an endurance loop.
- Results, exact commands and hardware-vs-SwiftShader comparison: `docs/WAVE_11_PERFORMANCE_REPORT.md`.

## 11.3 — Audio

- **`_voice()` budget wedge fixed (`src/audio.js`):** expired voice entries are pruned on every call; the cap (`MAX_VOICES = 34`) applies to *active* voices, so once the budget filled it no longer stays wedged shut for the rest of a run. Verified: 60 rapid whispers cap at ≤ 34 active, decay afterwards, and a new voice starts after > 34 cumulative voices.
- **`_applyVolumes()` hard-silence preservation:** a live volume change during the Director `silence` event re-applies the duck and schedules the restore for `_silenceUntil` instead of un-ducking early. `cancelSilence()` restores to the new volume.
- `audio.debug()` adds `maxVoices` (cap 34) and `silenceRemaining` (audio-clock seconds left on a duck).
- 4-bus procedural engine kept unchanged (ambience / SFX / creature / UI → master → compressor → destination). No sample files, no external assets.
- Automated evidence and the honest separation from **human headphone testing (PENDING — not performed)**: `docs/WAVE_11_AUDIO_VALIDATION.md`.

## 11.4 — Human playtest

- `docs/WAVE_11_PLAYTEST_PROTOCOL.md`: full protocol (sessions, tasks, timings, questionnaire, moderating rules, accessibility/consent, data handling).
- `docs/WAVE_11_HUMAN_PLAYTEST_REPORT.md`: **PENDING — 0 participants.** No human playtest was run for this release candidate; no results were fabricated.

## 11.5 — Social sharing, survival report, challenge links

- **New `src/share.js`** (pure, client-side, no network): `buildRunReport`, `buildShareText`, `computeReportBadges`, `outcomeNarrative`, `challengeDescription`, `buildChallengeUrl`, `parseChallengeParams`, `isPublicUrl`, `normalizePublicUrl`, `copyTextRobust`, `shareRunReport`, `renderShareCard` (1200×630 PNG canvas), `shareCardFilename`, `downloadCanvasPng`.
- **Run statistics made real (`src/main.js`):** `stats` now tracks `time, fuses, notes, sigils, hides, batteries, encounters, powerAt`; encounter counting uses a close-range latch with hysteresis (5 m in / 7.5 m re-arm); battery pickups, note reads and locker entries increment their counters; reset on every run.
- **Result cards:** 9 stats on both cards, real counts, badges (difficulty/daily/no-batteries/speedrun/UNDER 2:30/ARCHIVIST/TWO ECHOES/GHOST/STEADY NERVE/NEW RECORD), narrative line, daily challenge line + link (only with a configured public URL), SHARE RESULT / COPY REPORT / SAVE CARD (PNG), status line and manual-copy fallback textarea. Escape twist refreshes the report, visible card and share text ("It followed you out.").
- **Runtime `deploy-config.json`** (`{ "publicUrl": "" }`) loaded with `fetch(..., { cache: 'no-store' })`; loopback/LAN/`.local`/non-http(s) values rejected; no domain is hard-coded anywhere; challenge links work only from an operator-supplied public URL.
- **Web Share / clipboard fallback chain** (native → clipboard → execCommand → visible selected textarea) and **PNG card download** (toBlob → data URL → explicit error). Details and tests: `docs/WAVE_11_SOCIAL_SHARING.md`.
- `index.html`: result-card/share markup and CSS, quality labels, hidden-slit overlay; `tests/suites/wave11.mjs` covers report accuracy, badges, sharing, clipboard fallbacks, PNG card, challenge links/seed recreation, twist refresh.

## 11.6 — Production hardening, server, packaging

- **Compile-time debug gating (`src/main.js`):** `window.__game`, `window.renderer/scene/camera`, `window.__benchEmit`, `window.__DEV_HOOKS__` are defined only inside `if (__DEV_HOOKS__) { … }`.
  - `npm run build` → `--define:__DEV_HOOKS__=false --minify` → `dist/bundle.js` contains **0** occurrences of `__game`, `__benchEmit`, `__DEV_HOOKS__`, `window.renderer/scene/camera`, `sourceMappingURL`, `eval(`; no source map is emitted.
  - `npm run build:dev` → `--define:__DEV_HOOKS__=true` → `dist/dev/bundle.js` (+ map) for tests and visual QA. Tests and `tests/visual_qa.mjs` intercept `/dist/bundle.js` and serve the dev bundle (`routeDevBundle`); the server itself only serves the production bundle.
  - `package.json` scripts: `build`, `build:dev`, `build:all`, `start`, `dev`, `test` (builds both, then `node tests/run.mjs`), `test:legacy-smoke`, `package`.
- **Hardened `server.mjs`:** GET/HEAD only (405 + Allow otherwise); raw request-target inspection before URL parsing; rejects NUL/backslash/`//`/percent-encoded/non-canonical paths (400) and dotfiles/trailing-slash paths (404); strict allowlist (`/`, `/index.html`, `/deploy-config.json`, `/dist/bundle.js`, `/assets/<safe-name>` with raster/icon/font extensions only) — source, tests, docs, node_modules, `.map`, dev bundle and dotfiles return clean plain-text 404; no directory listing; CSP (`default-src 'self'; script-src 'self'; …; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy`; per-file `Cache-Control`, weak ETag + 304, `Last-Modified`, `HEAD`, content types with charset; graceful SIGINT/SIGTERM and bind errors.
- **Packaging (`scripts/package.mjs`, `LICENSE`, `npm run package`):** deterministic STORED zip `dist/sublevel-b-1.1.0.zip` containing runtime (`index.html`, `deploy-config.json`, `dist/bundle.js`, `server.mjs`, `package.json`, `package-lock.json`), `src/`, `tests/` code, `scripts/`, `docs/`, `README.md`, `LICENSE`. Excludes `node_modules`, `dist/dev`, source maps, `tests/shots`, `tests/perf-*.json`, `.DS_Store`, `__MACOSX`, caches/temp. Prints zip/bundle sizes and SHA-256; fixed DOS timestamp gives byte-identical output for identical inputs. MIT `LICENSE` added (version bumped to `1.1.0`).
- **Investigation fixes:**
  - `ROOM_BONUS` dead keys (`coldBreath`, `paper`, `hum`, `elevator`) removed and real room-event weights completed; exported for tests; `director-unit` asserts every key is a catalogue event with positive weight and all nine rooms have an entry.
  - `notify('scare')` wired to the jumpscare in `die()`; `notify('death')` wired in `die()` and `win()`; asserted end-to-end in `wave11-release` (and in `director-unit`).
  - `fx.shadowPass()` documented accurately (screen-space glitch/flicker + whoosh; **not** a shadow map) in code comment and `HORROR_DIRECTOR_DESIGN.md`.
  - `world.onPropsChanged`/`entity.rebuildNav()` verified (above).
  - Misleading docs corrected: `HORROR_DIRECTOR_DESIGN.md`, `AUDIO_SYSTEM_DESIGN.md`, `GAMEPLAY_ARCHITECTURE.md`, `MASTER_TECHNICAL_AUDIT.md`; historical banners added to `PERFORMANCE_REPORT.md`, `QA_TEST_REPORT.md`, `IMPLEMENTATION_CHANGELOG.md`.

## 11.7 — Browser & device compatibility

- Audited behaviour and tested on the browsers available on this machine: installed **Google Chrome 159** (real GPU, ANGLE Metal) and **Brave 159** (real GPU, ANGLE Metal) against both the production and dev bundles — headed compatibility probes passed **15/15 (prod)** and **18/18 (dev)** checks on each (WebGL2 + ANGLE Metal renderer, title → HUD → battery drain, flashlight toggle, pause, settings persistence across reload, challenge-link recreation, quit-to-title, no debug hooks in prod, zero console errors; dev-only: dev hooks, 9-stat death card, clipboard-copy feedback and a stubbed native `navigator.share` payload). Playwright bundled Chromium (SwiftShader) ran the automated suites. Attempted Safari via `safaridriver`: the driver started (`ready: true`) but `POST /session` returned HTTP 500 — *"Could not create a session: You must enable 'Allow remote automation' in the Developer section of Safari Settings to control Safari via WebDriver."* — a user setting that was not enabled, so **Safari remains untested** (exact transcript in `WAVE_11_RELEASE_READINESS.md` §3). **Firefox, Edge and Windows/Linux are not installed and were not tested.**
- Safe fallbacks covered by tests: Web Share absence → clipboard → execCommand → manual copy; `deploy-config.json` missing/invalid; pointer-lock failure (drag-look / Esc pause paths remain functional); WebGL context loss pauses and restores automatically (synthetic + real `WEBGL_lose_context`); reduced flashing; resize; localStorage unavailable/corrupt (settings persistence tests); challenge-link parsing malformed input; audio context resume on gesture.
- No claim is made for browsers or devices that were not actually exercised.

## 11.8 — Tests & visual QA

- **New tests:** `tests/suites/wave11.mjs` (112 checks) and `tests/suites/production.mjs` (32 checks) registered in `tests/run.mjs`; `director-unit` grew 34 → 38 checks. Coverage added: production debug-interface restrictions, production asset loading/serving, server allowlist/traversal/headers, result-card accuracy, sharing (native/cancel/failure/unsupported), clipboard fallbacks, PNG card, daily challenge seed/URL recreation, repeated restarts (no geometry/texture leak), audio voice lifecycle/budget/silence, repeated prop movement + nav consistency, resize, context loss/restore, settings persistence, reduced flashing, full gameplay flow, Director death/win suppression, hidden eye-adaptation, report accuracy.
- **Visual QA rewritten (`tests/visual_qa.mjs`):** 36 screenshots covering title, settings, run start/HUD, all nine rooms, room banner, note reader, flashlight on/off, locker hiding, creature stalking / frozen / searching / locker-search / attacking, jumpscare, death card, five Director events (silhouette, shadowPass, apparition, gurney, steam), generator activation, escape card, twist, pause, high-fear normal vs reduced-flashing (same frozen pose), low quality. **41/41 assertions passed, 0 console errors**; all 36 inspected (contact sheets + full-resolution spot checks). Report: `docs/WAVE_11_VISUAL_QA_REPORT.md`; manifest: `tests/shots/wave11_manifest.json`.

## 11.9 — Release candidate

- Final verification run (`npm test` → 410/410), real-GPU + SwiftShader benchmarks, packaging, SHA-256 checksums, clean-extraction smoke check, compatibility/browser audit, and the issue-classification table: `docs/WAVE_11_RELEASE_READINESS.md`.
- Compatibility probes added to the repo (and to the release zip): `tests/compat_check.mjs` (headed installed Chrome/Brave, prod + dev bundles, JSON evidence) and `tests/safari_probe.mjs` (Safari WebDriver attempt with exact transcript). Both reproduce the release-candidate results: Chrome/Brave 15/15 (prod) and 18/18 (dev), Safari session refused (Remote Automation off).
- Final package: `dist/sublevel-b-1.1.0.zip`, 53 entries, ~1.54 MB; bundle unchanged (`bd64a5b1…`, 721,218 bytes). The zip's SHA-256/size are printed by the final `npm run package` invocation and quoted in the delivery report (a zip cannot contain its own hash). `unzip -t` OK; forbidden-path grep 0 matches; clean-extraction smoke test (extract → `node server.mjs` → 200/404/400 probes, CSP headers, served bundle hash) recorded in `WAVE_11_RELEASE_READINESS.md` §6.1.
- `README.md` updated: quick start (production vs dev build), controls, Wave 11 feature summary (sharing, challenge links, accessibility), testing, package command, `deploy-config.json`, browser support and pending human tests.

## 11.10 — Public portfolio publication preparation (2026-12-22)

- **Runtime public URL:** `effectivePublicUrl(configured, origin)` added to `src/share.js` and wired into `src/main.js`: configured canonical public URL wins, otherwise the actual deployed public origin is used; loopback/LAN/`.local` origins are rejected so local development never advertises localhost. Challenge links preserve seed/difficulty/modifiers.
- **Static hosting:** `scripts/build-vercel.mjs` + `npm run build:vercel` recreate and validate `vercel-output/` (only `index.html`, `deploy-config.json`, `dist/bundle.js`; rejects debug hooks, inline scripts, missing refs, forbidden files). Root `vercel.json` sets `npm ci`, `npm run build:vercel`, `vercel-output`, `framework: null` (Other) and CSP/security headers matching `server.mjs`.
- **CI:** `.github/workflows/ci.yml` runs on push/PR/dispatch on Ubuntu with Node 22, npm cache, Playwright Chromium with system deps, production build, full 8-suite tests and Vercel export validation; failure logs uploaded; no deploy from CI.
- **Tests:** `wave11-release` 112 → 116 checks (effective public URL / origin-derived challenge link), `production` 32 → 33 checks (no hardcoded localhost URL in production bundle). Harness no longer hardcodes a macOS browser path and uses `127.0.0.1` for server readiness. Publication-candidate `npm test`: **415 passed, 0 failed in 188.8 s** (Playwright Chromium 161.0.8219.4 headless, SwiftShader); the final public source later reached 418/418 after the settings-keyboard checks (§11.11).
- **Publication-candidate bundle:** 721,313 bytes (704.4 KiB), SHA-256 `77de22aeb0ebd584d6d5206f67009d864a8cbb98dff176bc258d9d38c65f0148`; release ZIP rebuilt by `npm run package` (58 entries, ~1.6 MB). This candidate was superseded by the final `47a8d81c…` bundle in §11.11. Performance/visual-QA/browser measurements remain attributed to the 2026-12-21 RC build (`bd64a5b1…`); see `WAVE_11_RELEASE_READINESS.md` §10.
- **Portfolio content & docs:** curated `screenshots/` (7 optimised PNGs from inspected visual-QA captures), portfolio `README.md` (no fabricated links or human-validation claims), `.gitignore` for GitHub publication, and deployment docs: `GITHUB_VERCEL_DEPLOYMENT_AUDIT.md`, `GITHUB_PUBLISHING_REPORT.md`, `VERCEL_DEPLOYMENT_REPORT.md`, `PRODUCTION_HOSTING_GUIDE.md`.
- **Status:** local preparation verified; GitHub publication and Vercel production deployment await explicit owner approval gates (G1/G3).

## 11.11 — Public publication and deployment execution (2026-12-22)

- **Approval:** owner approval was granted for GitHub publication (G1) and the Vercel Hobby production deployment (G3). No secrets were added and the plan was not changed.
- **GitHub:** the empty public repository was renamed to `connectwithakshayrv/sublevel-b` and published on default branch `main`. Initial public commit: `565b87e8fd53699072ed2361573e6b2f06f6dcf68309936b58fe0614bc54a138`. Repository URL: https://github.com/connectwithakshayrv/sublevel-b.
- **Vercel:** project `sublevel-b` (`prj_6HX6duIKDiDvC63ks0QYU1ZFxYlW`) is connected to the public repository and deploys `main` to **https://sublevel-b.vercel.app**. Initial verified runtime deployment: `dpl_FQyuHSKY6ZfTadmnpcamLQZiwcQu`; latest test-only deployment: `dpl_2KuDdsFgM1jmQHtnmg2Nv5cGWzVT`. The live 3-file export matches the local `vercel-output/` hashes.
- **Live verification:** **72 / 72 checks passed** against the production URL on 2026-12-22 — TLS/security headers, no forbidden source/dev exposure, desktop title/start/WebGL2/audio/pointer-lock/battery/flashlight/mouse/pause/restart/settings, challenge seed 424242, real navigation to fuse 1, entity hunt/death, live-URL sharing and challenge-link round-trip, plus 390×844 mobile layout only. Mobile gameplay compatibility is still not claimed.
- **Runtime fix found by live verification:** commit `2ecb741bc091ada223e6262c3b87745bd21cc0c0b8d627904c9af34453675e44` allows keyboard operation of settings controls while the settings panel is open (previously global game input prevented Tab/Space/arrow operation). Three settings-accessibility checks were added (44 → 47).
- **CI stabilisation:** Linux GitHub runners render through SwiftShader at roughly 1.7–5.2 fps. Fixed wall-clock test waits were replaced with observable-state/frame waits for prompts, movement, room discovery, encounter latches, resize, locker camera height, audio listener and restart leaks. First green CI run: `50986535234` on `3e103c74…` (9m44s). These are test-only changes; no rendering, physics, AI, Director or audio behaviour changed.
- **Final production bundle:** 721,345 bytes, SHA-256 `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89`; index/config hashes unchanged. The delta from RC `bd64a5b1…` remains public-URL resolution, the keyboard settings guard and test harness; performance/visual-QA/browser measurements remain attributed to the RC build.
- **Final test gate:** 418 / 418 checks across 8 suites locally (director-unit 38, core 40, settings-accessibility 47, hide-lore 49, director-entity-audio 69, performance 26, wave11-release 116, production 33). Exact final timing is recorded in `GITHUB_PUBLISHING_REPORT.md`.
- **Release:** the `v1.1.0` annotated tag and GitHub Release **were published** from commit `8680db2400c017456840cffadb72631e4a71bfb0244cd0a7b2b614949b1fbfbb` with the rebuilt verified ZIP (1,706,616 bytes, SHA-256 `971cb3a2…`); execution and downloaded-asset verification are recorded in `GITHUB_PUBLISHING_REPORT.md` §6.
- **Still open:** human playtest **PENDING — 0 participants**; human headphone listening **NOT PERFORMED**; Safari/Firefox/Edge/Windows/Linux/mobile gameplay untested.

---

## Baseline issue status (from `WAVE_11_BASELINE_AUDIT.md` §8)

| # | Baseline issue | Wave 11 status |
| ---: | --- | --- |
| 1 | Debug API exposed in production | **Resolved** — compile-time `__DEV_HOOKS__` gating; prod bundle scan + `production` suite verify none exposed |
| 2 | `server.mjs` minimal | **Resolved** — hardened allowlist/CSP/ETag/method/path checks; 32-check production suite |
| 3 | No packaging / `.DS_Store` / no license | **Resolved** — MIT `LICENSE`, deterministic `scripts/package.mjs`, clean zip verified |
| 4 | `ROOM_BONUS` dead keys; `notify('scare')` unused | **Resolved** — table cleaned/exported/tested; `scare`/`death` wired and asserted |
| 5 | `shadowPass` misleading name/docs | **Resolved (docs/comment)** — behaviour unchanged (tests depend on it), described accurately |
| 6 | Nav rebuild after prop shifts untested | **Resolved** — wired, `rebuildNav()` added, repeated-shift consistency test |
| 7 | No sharing / challenge links / result export | **Resolved** — `src/share.js`, report cards, PNG, Web Share/clipboard fallbacks, challenge links |
| 8 | No human playtest / headphone data | **Open — PENDING** (protocol written; 0 participants; human headphone listening not performed) |
| 9 | Chromium-only automation; other browsers untested | **Partially resolved** — Chrome + Brave real-GPU tested; Safari attempt documented; Firefox/Edge/mobile untested |
| 10 | Heavy grain, weakly fear-scaled | **Resolved** — grain retuned and fear-scaled; A/B reduced-flashing screenshots |
| 11 | Result cards lacked narrative/modifier summary | **Resolved** — 9-stat report cards with narrative, badges, challenge line, share actions |
| 12 | No production/debug build separation | **Resolved** — `build` vs `build:dev`; tests run on dev bundle; production bundle verified separately |
