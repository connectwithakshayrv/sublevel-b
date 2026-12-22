<div align="center">

# SUBLEVEL B

### Nine rooms. Five fuses. One thing down here with you.

A procedural 3D psychological survival-horror game built from scratch with **Three.js**, **WebGL** and the **Web Audio API**.

[![Three.js](https://img.shields.io/badge/Three.js-r187-000000?logo=three.js&logoColor=white)](https://threejs.org/)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-f7df1e?logo=javascript&logoColor=black)](#tech-stack)
[![License](https://img.shields.io/badge/license-MIT-8e0f0f)](LICENSE)

</div>

![SUBLEVEL B main menu](screenshots/main-menu.png)

> **Content & comfort notice:** contains flashing images, sudden loud sounds and jump scares. **Headphones recommended.** A **Reduced flashing** mode and **Subtitles** are available in Settings.

---

## Live demo & project status

| Item | Status |
| --- | --- |
| **Playable demo** | **Live — [https://sublevel-b.vercel.app](https://sublevel-b.vercel.app)** — production deployment verified on 2026-12-22: 72/72 live checks passed (HTTPS/security headers, desktop gameplay, challenge seed, creature/death/share flow and mobile layout). |
| **Source repository** | **Public — [github.com/connectwithakshayrv/sublevel-b](https://github.com/connectwithakshayrv/sublevel-b)** — owner `connectwithakshayrv`, default branch `main`, MIT licence. |
| **GitHub Release** | **Live — [v1.1.0 — First Public Release](https://github.com/connectwithakshayrv/sublevel-b/releases/tag/v1.1.0)** with the verified 1,706,616-byte ZIP (SHA-256 `971cb3a2…`). |
| **CI** | **GitHub Actions is live** — `.github/workflows/ci.yml` runs the build, full 8-suite test gate and Vercel export validation on every push to `main`; CI history and the first green run are recorded in [`docs/GITHUB_PUBLISHING_REPORT.md`](docs/GITHUB_PUBLISHING_REPORT.md). |
| **Automated tests** | **418 / 418** checks passing across 8 suites (`npm test`, final publication source — 2026-12-22). |

> Public URLs and CI status are shown only after live verification. See the [release notes](#release-v110), [publishing report](docs/GITHUB_PUBLISHING_REPORT.md), [deployment report](docs/VERCEL_DEPLOYMENT_REPORT.md) and [hosting guide](docs/PRODUCTION_HOSTING_GUIDE.md).

---

## The story

You wake in the sealed sublevel of Ashgrove Sanatorium. The elevator in Reception is dead. Somewhere in the dark are five fuses, a breaker panel in the Generator Room — and something tall, pale and patient that only moves when your flashlight beam is not on it.

Find the fuses. Restore the power. Get back to the elevator. It will not make any of that easy, and once the power comes on, it stops being patient.

---

## Screenshots

All images are real captures from the game's automated visual-QA run (not concept art or mock-ups).

| | |
| --- | --- |
| **Reception — the dead elevator and your first objective**<br>![Reception with HUD and objective](screenshots/reception.png) | **The entity — held in the flashlight beam**<br>![The pale entity frozen in the flashlight beam](screenshots/entity.png) |
| **Enraged — after the breaker is thrown**<br>![Enraged entity with red eyes under a red fear wash](screenshots/entity-enraged.png) | **Generator Room — the breaker panel**<br>![Generator Room with generator block and breaker](screenshots/generator-room.png) |
| **Escape — the ending card**<br>![Escape ending survival card](screenshots/escape-ending.png) | **Settings — audio, graphics and accessibility**<br>![Settings screen with difficulty and accessibility options](screenshots/settings.png) |

### Trailer

**Pending — no trailer has been produced yet.** A short gameplay trailer is planned; until then, the screenshots above and the playable demo are the primary references.

---

## Gameplay

### The loop

1. **Explore nine rooms** of a hand-built 25×23-cell facility — Reception, Ward 3, Records, Morgue, Generator Room, Chapel Storage, Pump Room, Boiler Room and Cold Storage — connected by corridors, doors, flickering emergency lights and wall writings.
2. **Find five fuses** hidden across the facility while scavenging spare batteries, reading notes and uncovering hidden Echo sigils.
3. **Restore power** at the breaker on the north wall of the Generator Room.
4. **Survive what follows.** The creature becomes permanently enraged; run for the Reception elevator and escape.
5. **Replay** with persistent records, three difficulties, daily seeds, No Batteries and Speedrun modifiers, and a shareable survival report.

### Flashlight survival

- The creature **freezes while your flashlight beam is on it** (unless enraged). The beam is your main defensive tool — and your battery is finite.
- Holding the beam on the creature builds **beam strain**: the torch trembles, the eyes flare, a warning appears — and battery drain roughly doubles. Aimed light can cancel a normal attack wind-up; an enraged creature is only slowed by 70%, not stopped.
- Batteries are scattered through the facility. Manage them, or the dark becomes a countdown.

### Hiding & breath control

- **13 lockers** across the facility act as hiding spots, with a first-person slat overlay whose eyes adapt to the dark.
- Hold **`Ctrl`** or **`Space`** to hold your breath while hidden; release to recover. If your breath hits zero you gasp — and a gasp can reveal you.
- If the creature **sees you enter** a locker, it searches the locker for **4.2 seconds**, rattling the door. Keep holding your breath until it retreats.

### The creature — an 11-state AI

The entity is not a scripted chase: it perceives through line-of-sight and a view cone, hears noise by strength, remembers your last known position for 12 seconds, opens doors on its path, and can blink closer only while unobserved and outside your view.

| State | Behaviour |
| --- | --- |
| `dormant` | Inactive before the first fuse. |
| `observing` | Awakens and turns toward the player. |
| `stalking` | Shadows the player's area; may blink closer when unseen. |
| `investigating` | Moves to the last heard noise. |
| `hunting` | Direct pursuit while you are visible, or toward your last known position. |
| `searching` | Checks up to 3 points around your last known position; also used to rattle a locker. |
| `retreating` | Disengages briefly after a failed search. |
| `attacking` | A telegraphed wind-up → lunge → recover sequence. No off-screen instant kills. |
| `stunned` | Scripted stagger after power is restored. |
| `enraged` | Permanent post-power pursuit: never freezes, faster, red eyes, only slowed by light. |
| `apparition` | A non-lethal scripted appearance that freezes briefly and vanishes. |

Every fuse collected makes the creature faster on Normal, Nightmare and Hardcore alike. See [`docs/ENTITY_AI_DESIGN.md`](docs/ENTITY_AI_DESIGN.md) for the full transition table, perception maths and tuning.

### Horror Director — 17 non-lethal events

A pacing system runs alongside the creature with a 0–5 tension model, room-specific weights, cooldowns, quiet windows and mandatory spacing between major events. It stages 17 non-lethal events:

`whisper` · `distantSteps` · `metalImpact` · `breathClose` · `silhouette` · `shadowPass` · `lights` · `door` · `objectShift` · `falseSteps` · `scream` · `steam` · `sparks` · `gurney` · `silence` · `apparition` · `lockerRattle`

Moved props rebuild the creature's navigation grid, so the Director never creates unreachable geometry. Details: [`docs/HORROR_DIRECTOR_DESIGN.md`](docs/HORROR_DIRECTOR_DESIGN.md).

### World, narrative & replayability

- **8 readable Ashgrove Sanatorium notes** and **2 flashlight-revealed Echo sigils**, with a persistent archive across runs.
- **Escape ending and twist**, death jumpscare, scripted fuse scares.
- **Persistent records:** escapes, deaths, fastest times per difficulty, best death fuse count.
- **Three difficulties:** Normal, Nightmare, Hardcore.
- **Modifiers:** Daily Seed, No Batteries, Speedrun.
- **Survival Report & sharing:** every run ends with a 9-stat report built from real run data, a locally rendered 1200×630 PNG card, native share/clipboard/manual fallbacks, and Daily Challenge links (`?challenge=1&seed=…&difficulty=…`) that recreate the exact run configuration — seed and all. Everything is client-side: no backend, no analytics, no third-party requests.

---

## Procedural graphics & spatial audio

**No external asset files.** The game ships as one minified JavaScript bundle, an HTML shell and a tiny runtime config. Everything else is generated at runtime.

- **Graphics:** canvas-generated concrete, metal, floor and blood-text textures; a fully procedural creature built from merged meshes with articulated animation; hand-dressed rooms with merged geometry; fear-scaled post-processing (film grain, vignette, chromatic aberration, desaturation/warp, glitch tears and a red proximity pulse). Reduced-flashing mode calms or slows the post-effects.
- **Audio:** a 100% procedural Web Audio engine with four buses (master, ambience, SFX, creature), constant-power panning and distance attenuation, layered drone/wind/vent ambience, a proximity/beam/enrage-driven entity loop, a fear-driven heartbeat, and a large catalogue of synthesised one-shots. Single-voice layers are bounded by a 34-voice budget.
- **No audio files, no image files, no fonts shipped, no network requests.**

---

## Architecture

```text
index.html                      UI shell: HUD, menus, settings, result cards, share panel, CSS effects
deploy-config.json              Runtime deployment config ({"publicUrl": ""} by default)
server.mjs                      Hardened local static server (allowlist, CSP, ETag, GET/HEAD only)
src/
  main.js                       Game loop, player, input, hiding, items, HUD, win/death, sharing wiring
  map.js                        Facility grid and markers (25×23 cells, 9 rooms)
  world.js                      Geometry, room dressing, props, lockers, doors, notes/sigils, particles
  entity.js                     Creature mesh, 11-state AI, perception, attacks, animation
  ai/navigation.js              Nav grid, BFS pathfinding, line-of-sight smoothing, search points
  horror/HorrorDirector.js      Tension model, 17 events, room weights, scheduling
  audio.js                      Procedural Web Audio engine (4 buses, ambience, loops, SFX, voice budget)
  postfx.js                     EffectComposer + fear-scaled grade shader
  textures.js                   Canvas textures and PRNG
  face.js                       Procedural jumpscare face painter
  settings.js                   Persistent settings, difficulties, daily-seed RNG, settings panel
  share.js                      Survival reports, badges, share fallbacks, PNG card, challenge URLs
scripts/
  package.mjs                   Deterministic release ZIP builder
  build-vercel.mjs              Validated static export builder for Vercel
tests/                          Playwright test runner, 8 suites, harnesses, visual QA, probes
docs/                           Design docs, audits, Wave 11 release reports and hosting guides
.github/workflows/ci.yml        CI: build, full test suite, Vercel export validation
vercel.json                     Vercel build settings and security headers
screenshots/                    Curated portfolio screenshots
```

**Production hygiene by construction:** the debug/test surface (`window.__game`, `renderer`, `scene`, `camera`, `__benchEmit`) is gated at compile time by `__DEV_HOOKS__`. Production builds compile it out entirely, emit no source map, and can be scanned for debug hooks or hardcoded localhost URLs. The server and the Vercel export only expose the runtime files; `src/`, `tests/`, `docs/` and `node_modules` are never shippable runtime content.

See [`docs/GAMEPLAY_ARCHITECTURE.md`](docs/GAMEPLAY_ARCHITECTURE.md) and [`docs/WAVE_11_SECURITY_AND_RELEASE_AUDIT.md`](docs/WAVE_11_SECURITY_AND_RELEASE_AUDIT.md).

---

## Tech stack

| Layer | Technology | Verified version / note |
| --- | --- | --- |
| Rendering | Three.js r187 + WebGL 2 | `three` 0.187.0; EffectComposer post-processing |
| Audio | Web Audio API | Fully procedural; no audio assets |
| Language | JavaScript (ES modules) | Native browser ES modules; no framework |
| Bundler | esbuild | 0.28.2 |
| Tests | Playwright + custom runner | `playwright` 1.66.1; 8 suites; headless Chromium (SwiftShader) |
| Runtime | Node.js + npm | Node 22.23.4 / npm 10.9.9 in the verified environment; Node 22 in CI |
| Hosting | Static files (local `server.mjs` or Vercel) | Vercel export contains 3 runtime files; security headers in `vercel.json` |
| CI | GitHub Actions | Ubuntu, Node 22, Playwright Chromium with system deps |
| Licence | MIT | See [`LICENSE`](LICENSE) |

---

## Run locally

Requires Node.js 22+ (developed and verified on Node 22.23.4) and npm.

```bash
npm ci            # install exact locked dependencies
npm run dev       # build dist/bundle.js and serve http://localhost:8731
```

Open **http://localhost:8731**, click **ENTER THE DARK**, and use a desktop browser with WebGL 2 and a mouse/keyboard.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Production build + local server on `http://localhost:8731` |
| `npm run build` | Minified production bundle `dist/bundle.js` (no hooks, no source map) |
| `npm run build:dev` | Development bundle `dist/dev/bundle.js` + source map (`__DEV_HOOKS__` enabled, used by tests) |
| `npm run build:all` | Both builds |
| `npm start` | Serve the existing production build on `127.0.0.1:8731` (`PORT` overrides) |
| `npm test` | Build both bundles, then run all 8 suites |
| `npm run package` | Write the clean release ZIP to `dist/sublevel-b-1.1.0.zip` and print checksums |
| `npm run build:vercel` | Production build + validated static export to `vercel-output/` |

**Local sharing in development:** with `deploy-config.json` left as `{"publicUrl": ""}`, local `localhost` / `127.0.0.1` origins are rejected for public share URLs, so local dev never advertises localhost. On a public HTTPS deployment the game automatically uses its real deployed origin for challenge links; a canonical URL can still be set in `deploy-config.json`.

---

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / arrow keys | Move |
| Mouse | Look (click to capture the pointer; drag-look works if pointer lock is unavailable) |
| `F` | Toggle flashlight |
| `Shift` | Sprint (drains stamina) |
| `E` | Interact — fuses, breaker, doors, lockers, notes, Echo sigils; close an open note |
| Hold `Ctrl` / `Space` | Hold breath while hidden in a locker |
| `Esc` / `P` | Pause (Settings is available from pause) |
| `Esc` / `Space` / `Enter` | Close an open note |

---

## Testing & verification

```bash
npm test                    # build:all + 8 suites
npm run build:vercel        # production build + static export validation
npm run package             # deterministic release ZIP + checksums
node tests/visual_qa.mjs    # 36 screenshots + 41 assertions (dev bundle, SwiftShader)
```

### Automated gate (final publication source — 2026-12-22)

```text
▶ director-unit            38 passed, 0 failed (0.1s)
▶ core                     40 passed, 0 failed (30.7s)
▶ settings-accessibility   47 passed, 0 failed (14.8s)
▶ hide-lore                49 passed, 0 failed (42.8s)
▶ director-entity-audio    69 passed, 0 failed (27.1s)
▶ performance              26 passed, 0 failed (30.7s)
▶ wave11-release          116 passed, 0 failed (49.9s)
▶ production               33 passed, 0 failed (8.7s)

TOTAL 418 passed, 0 failed in 205.0s   (exit code 0; Playwright Chromium 161.0.8219.4 headless, SwiftShader)
```

- `tests/run.mjs` starts one hardened static server and one headless Playwright Chromium instance, then runs all eight suites sequentially; it exits non-zero on any failure.
- Browser suites intercept `/dist/bundle.js` to exercise the dev bundle (which carries the test hooks); the `production` suite loads the real production bundle and asserts no debug interface exists, the server allowlist refuses source/tests/dev files, and CSP/security headers are present.
- Automated browser tests run on Playwright's bundled headless Chromium with SwiftShader (software rasteriser). Performance-suite thresholds are software regression bounds, not hardware frame-rate claims.

### Visual QA

- **36 / 36 screenshots captured, 41 / 41 assertions passed, 0 console errors** (Wave 11 visual QA; all 36 captures reviewed).
- The curated portfolio images in [`screenshots/`](screenshots/) are optimised copies of six inspected gameplay captures from that run.

### Real-GPU performance (Apple M2, Chrome 159 / Brave 159, ANGLE Metal)

Measured on 2026-12-21 during Wave 11 verification, with browser display-cadence limiting removed to expose headroom:

| Preset | Resolution | Result |
| --- | --- | --- |
| HIGH (Chrome 159, uncapped) | 2160×1350 canvas | **116.6–124.8 fps** gameplay; 360–363 draw calls; ~19.8k triangles |
| MEDIUM (Chrome 159, uncapped) | 1440×900 canvas | **137.6–147.5 fps** gameplay (result screens up to 152.9) |
| LOW (Chrome 159, uncapped) | 1080×675 canvas | **272.5–362.3 fps** |
| HIGH (Brave 159, uncapped) | 2160×1350 canvas | **112.4–127.6 fps** gameplay (67–72 fps on result screens — documented anomaly) |
| Default vsync (Chrome + Brave) | — | Locked to this host's 30 Hz compositor cadence; display cadence, not game cost |
| SwiftShader software baseline (headless Chromium, HIGH) | 960×540 | **7.4–10.2 fps** — reported separately, never conflated with GPU results |

Resource hygiene: geometries/textures flat after first use (137/28), shader programs flat at 14 across endurance samples, active tracked audio voices ≤ 8 (cap 34), heap sawtooth 13–26 MB with no monotonic growth, 0 console errors. Full methodology, scenarios and caveats: [`docs/WAVE_11_PERFORMANCE_REPORT.md`](docs/WAVE_11_PERFORMANCE_REPORT.md).

### Browser & device coverage

| Environment | Status |
| --- | --- |
| Google Chrome 159 (macOS, hardware ANGLE Metal) | **Tested** — production 15/15 + dev 18/18 checks, 0 console errors |
| Brave 159 (macOS, hardware ANGLE Metal) | **Tested** — production 15/15 + dev 18/18 checks, 0 console errors |
| Playwright Chromium 161.0.8219.4 (headless, SwiftShader) | **Tested** — full automated suite and visual QA engine |
| Safari 27.2 (macOS) | **Not tested** — automation refused because Safari's "Allow remote automation" setting was disabled; no Safari claim is made |
| Firefox, Edge, Windows, Linux, iOS/Android, touch devices | **Not tested** — not available in the verification environment; not claimed |

The game requires WebGL 2, ES modules and Web Audio; desktop keyboard + mouse is the intended input. Mobile gameplay compatibility is **not** verified.

### Human validation status

| Item | Status |
| --- | --- |
| Human playtest | **Pending — 0 participants.** A full protocol is ready in [`docs/WAVE_11_PLAYTEST_PROTOCOL.md`](docs/WAVE_11_PLAYTEST_PROTOCOL.md); no human playtest has been run and no results are claimed. |
| Headphone / listening validation | **Not performed.** Automated audio checks run muted and assert Web Audio graph state and automation only — not perceived mix, loudness, masking or spatialisation. |

---

## Release v1.1.0

**SUBLEVEL B v1.1.0 — First Public Release** (MIT licence).

| Artifact | Details |
| --- | --- |
| Version | `1.1.0` (`package.json`, release candidate prepared 2026-12-21; publication build 2026-12-22) |
| Production bundle | `dist/bundle.js` — 721,345 bytes (704.4 KiB minified), SHA-256 `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89` |
| Release ZIP | `dist/sublevel-b-1.1.0.zip` — deterministic STORED zip, 58 files, 1,706,616 bytes (1.63 MB), SHA-256 `971cb3a2545de7657da5e918eddf3a7cb72d03a6dfb16f5d62c198a4c15ae9e4`; built by `npm run package` and verified with `unzip -t`, a forbidden-path scan and a clean-extraction smoke test |
| ZIP contents | runtime (`index.html`, `deploy-config.json`, `dist/bundle.js`, `server.mjs`), source, scripts, tests (code only), docs, `package.json`, `package-lock.json`, `README.md`, `LICENSE`. Excludes `node_modules`, dev bundles/maps, test shots, measurement JSON, legacy probes, repo-only metadata and portfolio screenshots. |
| GitHub Release | **Live** — [`v1.1.0 — First Public Release`](https://github.com/connectwithakshayrv/sublevel-b/releases/tag/v1.1.0), tagged from commit `8680db2400c017456840cffadb72631e4a71bfb0244cd0a7b2b614949b1fbfbb`; [download the verified ZIP](https://github.com/connectwithakshayrv/sublevel-b/releases/download/v1.1.0/sublevel-b-1.1.0.zip) |
| Documentation | [`docs/WAVE_11_RELEASE_READINESS.md`](docs/WAVE_11_RELEASE_READINESS.md) · [`docs/WAVE_11_SECURITY_AND_RELEASE_AUDIT.md`](docs/WAVE_11_SECURITY_AND_RELEASE_AUDIT.md) · [`docs/WAVE_11_CHANGELOG.md`](docs/WAVE_11_CHANGELOG.md) · [`docs/GITHUB_PUBLISHING_REPORT.md`](docs/GITHUB_PUBLISHING_REPORT.md) · [`docs/VERCEL_DEPLOYMENT_REPORT.md`](docs/VERCEL_DEPLOYMENT_REPORT.md) · [`docs/PRODUCTION_HOSTING_GUIDE.md`](docs/PRODUCTION_HOSTING_GUIDE.md) |

### Deploying your own copy

`server.mjs` is a local development server only. For static hosting, run:

```bash
npm ci
npm run build:vercel   # → vercel-output/ (index.html, deploy-config.json, dist/bundle.js)
```

The root [`vercel.json`](vercel.json) configures install (`npm ci`), build (`npm run build:vercel`), output (`vercel-output`) and security headers (CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`). Upload or deploy `vercel-output/` to any static host, or connect the repository to Vercel with the same settings. Full instructions, rollback and update workflow: [`docs/PRODUCTION_HOSTING_GUIDE.md`](docs/PRODUCTION_HOSTING_GUIDE.md).

To use a custom canonical domain in share links instead of the deployed origin, set `publicUrl` in `deploy-config.json` to an absolute `https://` URL (loopback/LAN/`.local` URLs are rejected) and rebuild the export.

---

## Known limitations & validation gaps

- **Human playtest has not been run** (0 participants). Fear pacing, difficulty balance, onboarding clarity and comfort are not human-validated. Protocol ready in [`docs/WAVE_11_PLAYTEST_PROTOCOL.md`](docs/WAVE_11_PLAYTEST_PROTOCOL.md).
- **Headphone mix has not been human-listened to.** The audio graph, bus routing, pans, attenuation and voice cap are covered by automated checks, but perceived loudness, masking, jumpscare headroom and stereo imaging are unvalidated.
- **Browser coverage is partial.** Safari, Firefox, Edge, Windows, Linux, mobile and touch devices are untested; only Chrome 159, Brave 159 (macOS, hardware GPU) and Playwright Chromium (headless SwiftShader) were exercised. Do not assume untested browsers behave identically.
- **Desktop-first controls.** Pointer lock + keyboard/mouse; drag-look fallback exists. No gamepad, touch or mobile layout has been validated.
- **No mid-run save** (by design): persistence covers settings, records and the lore archive only.
- No key rebinding, colour-blind palettes or automatic quality detection.
- The share-card PNG relies on system fonts (`Impact`, `Courier New`, `Georgia`) and can vary slightly across operating systems.
- Real-GPU numbers above were measured on one Apple M2 machine; Brave's result-screen frame rate dip is documented and not fully explained.
- **Vercel Hobby plan** is intended for this personal, non-commercial portfolio demo. Commercial use (ads, payments, paid distribution) requires an appropriate paid plan or another host.

---

## Documentation

- **Deployment & publication:** [`docs/GITHUB_VERCEL_DEPLOYMENT_AUDIT.md`](docs/GITHUB_VERCEL_DEPLOYMENT_AUDIT.md) · [`docs/GITHUB_PUBLISHING_REPORT.md`](docs/GITHUB_PUBLISHING_REPORT.md) · [`docs/VERCEL_DEPLOYMENT_REPORT.md`](docs/VERCEL_DEPLOYMENT_REPORT.md) · [`docs/PRODUCTION_HOSTING_GUIDE.md`](docs/PRODUCTION_HOSTING_GUIDE.md)
- **Wave 11 release readiness:** [`docs/WAVE_11_RELEASE_READINESS.md`](docs/WAVE_11_RELEASE_READINESS.md) · [`docs/WAVE_11_CHANGELOG.md`](docs/WAVE_11_CHANGELOG.md) · [`docs/WAVE_11_BASELINE_AUDIT.md`](docs/WAVE_11_BASELINE_AUDIT.md)
- **Quality evidence:** [`docs/WAVE_11_PERFORMANCE_REPORT.md`](docs/WAVE_11_PERFORMANCE_REPORT.md) · [`docs/WAVE_11_VISUAL_QA_REPORT.md`](docs/WAVE_11_VISUAL_QA_REPORT.md) · [`docs/WAVE_11_AUDIO_VALIDATION.md`](docs/WAVE_11_AUDIO_VALIDATION.md) · [`docs/WAVE_11_SECURITY_AND_RELEASE_AUDIT.md`](docs/WAVE_11_SECURITY_AND_RELEASE_AUDIT.md) · [`docs/WAVE_11_SOCIAL_SHARING.md`](docs/WAVE_11_SOCIAL_SHARING.md)
- **Human testing:** [`docs/WAVE_11_PLAYTEST_PROTOCOL.md`](docs/WAVE_11_PLAYTEST_PROTOCOL.md) · [`docs/WAVE_11_HUMAN_PLAYTEST_REPORT.md`](docs/WAVE_11_HUMAN_PLAYTEST_REPORT.md) (PENDING — 0 participants)
- **Design:** [`docs/GAMEPLAY_ARCHITECTURE.md`](docs/GAMEPLAY_ARCHITECTURE.md) · [`docs/ENTITY_AI_DESIGN.md`](docs/ENTITY_AI_DESIGN.md) · [`docs/HORROR_DIRECTOR_DESIGN.md`](docs/HORROR_DIRECTOR_DESIGN.md) · [`docs/AUDIO_SYSTEM_DESIGN.md`](docs/AUDIO_SYSTEM_DESIGN.md) · [`docs/MASTER_TECHNICAL_AUDIT.md`](docs/MASTER_TECHNICAL_AUDIT.md)
- **Historical baselines:** [`docs/PERFORMANCE_REPORT.md`](docs/PERFORMANCE_REPORT.md) · [`docs/QA_TEST_REPORT.md`](docs/QA_TEST_REPORT.md) · [`docs/IMPLEMENTATION_CHANGELOG.md`](docs/IMPLEMENTATION_CHANGELOG.md)

---

## Licence

**MIT** — see [`LICENSE`](LICENSE). You are free to use, modify and distribute the project under the terms of that licence.

Built by **Akshay R V** ([@connectwithakshayrv](https://github.com/connectwithakshayrv)).
