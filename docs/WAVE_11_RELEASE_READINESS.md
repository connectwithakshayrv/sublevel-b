# WAVE 11 — Release Readiness

**Date:** 2026-12-21
**Release:** `sublevel-b@1.1.0` (MIT) — final publication bundle `dist/bundle.js`, 721,345 bytes (704.4 KiB minified), SHA-256 `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89` (2026-12-22 publication build; the earlier 2026-12-22 candidate was 721,313 bytes / `77de22ae…`, and the 2026-12-21 release candidate was 721,218 bytes / `bd64a5b1f8c1faa1074a77f115ceeff0e12eafc511ad62ff9ab44a9941bd4509`). See §10–§11 for the publication delta, deployment and final gate records.
**Machine:** MacBook Air (Mac14,2), Apple M2 8-core CPU / 8-core GPU, 16 GB RAM, macOS 27.2.1 (26B131, arm64), built-in 2560×1664 Liquid Retina display.

> **Verdict: PUBLISHED — technically ready; final publication source passes 418/418 checks and the live production deployment passed 72/72 verification checks.** No open RELEASE BLOCKER. The full automated gate passes (8 suites, 418/418 checks on the final publication source — 415/415 on the earlier 2026-12-22 candidate and 410/410 on the 2026-12-21 RC build; 36/36 visual-QA screenshots with 41/41 assertions; 0 console errors), the production bundle exposes no debug interface, the hardened server and deterministic packager are verified, GitHub Actions is green, and real-GPU performance on Apple M2 (Chrome 159 + Brave 159, ANGLE Metal) is measured and separated from the SwiftShader software baseline. Two items remain **open and are not claimed as done**: the human playtest / headphone review (**PENDING — 0 participants**; protocol ready in `WAVE_11_PLAYTEST_PROTOCOL.md`) and browser coverage beyond Chrome/Brave (Safari automation refused by a Safari setting; Firefox/Edge/Windows/Linux/mobile not available). Classification table in §7; recommendation in §8; publication/deployment record in §11.

---

## 1. Scope and execution order

Wave 11 (release readiness) was executed on the finished ten-wave build, in place, in the mandated order 11.0 → 11.9: baseline audit → visual/creature polish → performance → audio → human playtest protocol → social sharing → production hardening → browser compatibility → tests/visual QA → release candidate. No ten-wave feature, control, room, creature rule, Director event, audio bus or test was removed; nothing was rebuilt from scratch and no dependency was added. Full list of changes: `WAVE_11_CHANGELOG.md`.

Evidence documents (all in `docs/`):

| Doc | Covers |
| --- | --- |
| `WAVE_11_BASELINE_AUDIT.md` | Pre-wave state, defects found, gate decision |
| `WAVE_11_PERFORMANCE_REPORT.md` | Real-GPU (Chrome/Brave, ANGLE Metal) vs SwiftShader benchmarks, 10 scenarios × 3 presets, hygiene |
| `WAVE_11_AUDIO_VALIDATION.md` | Automated audio validation, voice-budget fix, human listening status |
| `WAVE_11_PLAYTEST_PROTOCOL.md` | Ready-to-execute human playtest protocol |
| `WAVE_11_HUMAN_PLAYTEST_REPORT.md` | **PENDING — 0 participants** (never fabricated) |
| `WAVE_11_SOCIAL_SHARING.md` | Survival report cards, Web Share/clipboard/PNG, challenge links, public-URL policy |
| `WAVE_11_SECURITY_AND_RELEASE_AUDIT.md` | Debug-hook gating, server hardening, packaging audit |
| `WAVE_11_VISUAL_QA_REPORT.md` | 36 screenshots, 41/41 assertions, per-shot findings |
| `WAVE_11_CHANGELOG.md` | Every Wave 11 change |
| this document | Gates, browser matrix, classifications, recommendation |

## 2. Automated test gate (final run on the release candidate)

Command (rebuilds both bundles, then runs all eight suites sequentially on one server/browser):

```bash
npm test
# > sublevel-b@1.1.0 test
# > npm run build:all && node tests/run.mjs
```

Final transcript (2026-12-21, exit code 0; full log preserved in the delivery report):

```
▶ director-unit            38 passed, 0 failed (0.1s)
▶ core                     40 passed, 0 failed (35.2s)
▶ settings-accessibility   44 passed, 0 failed (15.5s)
▶ hide-lore                49 passed, 0 failed (32.8s)
▶ director-entity-audio    69 passed, 0 failed (28.3s)
▶ performance              26 passed, 0 failed (34.5s)
▶ wave11-release          112 passed, 0 failed (59.4s)
▶ production               32 passed, 0 failed (10.6s)

================ TEST SUMMARY ================
  director-unit             38 passed   0 failed
  core                      40 passed   0 failed
  settings-accessibility    44 passed   0 failed
  hide-lore                 49 passed   0 failed
  director-entity-audio     69 passed   0 failed
  performance               26 passed   0 failed
  wave11-release           112 passed   0 failed
  production                32 passed   0 failed
  TOTAL 410 passed, 0 failed in 216.5s
```

- Suites run against the **dev bundle** (`routeDevBundle`, `__DEV_HOOKS__=true`) except `production`, which loads the **production** `dist/bundle.js` and asserts no debug interface, allowlisted serving and CSP headers. Headless Chromium renders through SwiftShader, so `performance` numbers in the suite are software regression bounds (see `WAVE_11_PERFORMANCE_REPORT.md` §3.7 for the real-GPU and SwiftShader separation).
- `wave11-release` re-run standalone after the final build: `TEST_PORT=5220 node tests/run.mjs wave11-release` → **112 passed, 0 failed (56.4s)**.
- Visual QA (separate script, its own server on :5218): `node tests/visual_qa.mjs` → **36 screenshots, 41/41 assertions, state = playing, 0 console errors**; all 36 inspected. Report: `WAVE_11_VISUAL_QA_REPORT.md`.
- Share-card capture (dev build, real downloads): death card `sublevel-b-caught-2026-12-21.png` (746,120 B) and escape card `sublevel-b-escaped-2026-12-21.png` (801,675 B), both 1200×630 PNG, inspected at full resolution; stats matched the scripted run values. Report: `WAVE_11_SOCIAL_SHARING.md` §4.

## 3. Browser & device compatibility matrix

Probes: `tests/compat_check.mjs` (headed installed browser, ANGLE Metal flags, production **and** dev bundle) and `tests/safari_probe.mjs` (Safari WebDriver attempt). Neither is part of `npm test` (they need installed browsers); run manually, e.g.

```bash
node tests/compat_check.mjs --browser=chrome --mode=prod --out=/tmp/compat-chrome-prod.json
node tests/compat_check.mjs --browser=brave  --mode=dev  --out=/tmp/compat-brave-dev.json
node tests/safari_probe.mjs /tmp/safari_probe.json
```

| Browser | Version | GPU path | Result | Evidence |
| --- | --- | --- | --- | --- |
| Google Chrome (installed, macOS arm64) | 159.0.8154.110 | Hardware — `ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)`, WebGL 2.0 | **PROD 15/15 checks passed; DEV 18/18 checks passed**; 0 console/page errors | `compat-chrome-prod.json`, `compat-chrome-dev.json`, title screenshot |
| Brave (installed, macOS arm64) | 159.0.8154.113 | Hardware — same ANGLE Metal renderer string | **PROD 15/15; DEV 18/18**; 0 console/page errors | `compat-brave-prod.json`, `compat-brave-dev.json`, title screenshot |
| Safari (installed, macOS) | 27.2 (22625.2.8.11.9) | — | **NOT TESTED — automation refused.** `/usr/bin/safaridriver` ("Included with Safari 27.2 (22625.2.8.11.9)") started and reported `ready: true`, but `POST /session` returned HTTP 500: *"Could not create a session: You must enable 'Allow remote automation' in the Developer section of Safari Settings to control Safari via WebDriver."* Enabling it is a user action in Safari Settings (Developer section); it was not enabled for this run, so no Safari claim is made. | `safari_probe.json` (steps + exact error body) |
| Playwright bundled Chromium (headless) | 156.0.8078.4 | Software — SwiftShader (Vulkan 1.3.0, LLVM 10.0.0) | Functional verification only: all 8 test suites, visual QA, share-card capture | `npm test` log, `tests/shots/wave11_manifest.json` |
| Firefox / Edge / Windows / Linux / iOS / Android / touch devices | — | — | **Not available on this machine — not tested, not claimed.** | — |

Checks covered by the Chrome/Brave probes (same list on both browsers, both bundles):

- WebGL2 context created; renderer string is hardware ANGLE Metal (the probe fails loudly on a software renderer).
- Title screen visible with a sized canvas; clicking `#btn-start` enters the game and shows the HUD (`FUSES 0 / 5`, room label); battery bar drains over 2.5 s of play.
- `KeyF` flashlight toggle handled without errors; `KeyP`/Escape pause opens the pause screen; quit-to-title returns to title cleanly.
- Settings: toggling reduced flashing + quality `low` in the pause→settings panel writes `sublevelb.settings.v2` to localStorage and **survives a page reload** (checkbox + select re-read on the title settings panel).
- Challenge link `?challenge=1&seed=424242&difficulty=nightmare&nb=1&sr=1`: title run-options line shows seed 424242 / NIGHTMARE / no-batteries / speedrun (prod and dev); starting the run applies the modified battery level; in the dev bundle `snap()` confirms `challenge:true, difficulty:'nightmare', seed:424242, mode.noBatteries:true, mode.speedrun:true`.
- Platform APIs present on both: `requestPointerLock`, `navigator.share`, `navigator.clipboard.writeText`, localStorage.
- **Production bundle exposes no debug interface:** `window.__game`, `__benchEmit`, `__DEV_HOOKS__`, `renderer`, `scene`, `camera` are all `undefined`, and the page loads exactly one script, `./dist/bundle.js`.
- Dev-only additions (18 vs 15 checks): dev hooks exposed; death card renders 9 stats from the real run; `COPY REPORT` gives feedback (`Report copied to clipboard` via the real clipboard API) or the manual fallback textarea; the native share path (with `navigator.share` stubbed to resolve) sends `{ title: 'SUBLEVEL B — CAUGHT', text: <report> }` with **no URL** (because `deploy-config.json` ships with an empty `publicUrl`) and reports `Shared`.
- 0 console/page errors in every run.

Fallbacks covered by the automated suites (`wave11-release`, 112 checks) that the probes above do not re-exercise: Web Share absence → clipboard → `execCommand` → manual textarea; share cancel/failure paths; `deploy-config.json` missing/invalid/private-URL rejection; pointer-lock failure (drag-look + Esc pause paths); WebGL context loss → auto-pause → restore (synthetic and real `WEBGL_lose_context`); localStorage unavailable/corrupt; malformed challenge URLs; audio-context resume on gesture.

## 4. Performance summary (details: `WAVE_11_PERFORMANCE_REPORT.md`)

| Profile | Result |
| --- | --- |
| Chrome 159, uncapped (headroom), HIGH 2160×1350 | gameplay 116.6–124.8 fps (mean 8.0–8.6 ms/frame), 360–363 draw calls, ~19.8k tris |
| Chrome 159, uncapped, MEDIUM 1440×900 | gameplay 137.6–147.5 fps (result screens up to 152.9) |
| Chrome 159, uncapped, LOW 1080×675 | gameplay 272.5–362.3 fps |
| Chrome 159 + Brave 159, default (vsync) | 30.0 fps locked on this host's 30 Hz compositor cadence, 180 frames/6 s, no dropped frames — display cadence, not game cost |
| Brave 159, uncapped, HIGH | gameplay 112.4–127.6 fps (death/win result screens 67–72 fps — documented anomaly, still > 2× cadence) |
| SwiftShader (headless Chromium 156, 960×540), HIGH | 7.4–10.2 fps — software baseline, reported separately, never conflated with hardware |
| Hygiene (all hardware runs + SwiftShader) | geometries/textures flat after first use (137/28), shader programs flat at 14 across 8 endurance samples, audio voices ≤ 8 (cap 34), heap GC-sawtooth 13–26 MB with no monotonic growth, 0 console errors, no FPS collapse in any window |

Wave 11.2 optimisations: entity static-anatomy mesh merging (478–483 → 360–363 draw calls with the creature in view), room-dressing merging, and the `world.onPropsChanged → entity.rebuildNav()` wiring. No visual or gameplay quality was reduced.

## 5. Audio summary (details: `WAVE_11_AUDIO_VALIDATION.md`)

- 4-bus procedural engine retained (master / ambience / SFX / creature), all synthesised, no assets, no network.
- Wave 11.3 defect fixed: `_voice()` voice-budget wedge (prune-every-call) + `_applyVolumes()` hard-silence preservation; `audio.debug()` now exposes `maxVoices` (34) and `silenceRemaining`.
- Automated: 69 `director-entity-audio` checks, 7+1 `wave11-release` audio-lifecycle checks, 1 `performance` voice-bound check — all passing on the final run (§2). Benchmark runs sampled 0–5 active voices in scenarios, ≤ 8 in endurance.
- **Human headphone/speaker listening: NOT PERFORMED — PENDING.** Automated checks run muted and assert graph state/automation, not perceived mix, peaks, masking or spatialisation. Procedure is in `WAVE_11_AUDIO_VALIDATION.md` §2.

## 6. Security & packaging summary (details: `WAVE_11_SECURITY_AND_RELEASE_AUDIT.md`)

- Debug interface is compile-time gated (`__DEV_HOOKS__`); production bundle scan: 0 references to `__game`, `__benchEmit`, `__DEV_HOOKS__`, `sourceMappingURL`, `debugger`, `window.renderer/scene/camera`, `new Function`, `eval(`; the only URL-like string in the bundle is the XHTML namespace. Runtime-verified by the 32-check `production` suite and by the §3 probes on Chrome and Brave.
- `server.mjs`: static allowlist (no directory traversal, no source/dev/test/node_modules serving, 400/404/405 as probed), CSP + security headers, ETag/Last-Modified, POST rejected.
- Client-side only: no telemetry, no third-party requests; public URL only via runtime `deploy-config.json` (shipped empty — no fabricated domain, no localhost in share output).
- Packaging: `npm run package` → deterministic STORED zip `dist/sublevel-b-1.1.0.zip` with explicit exclusions (`node_modules/`, `dist/dev/`, maps, `tests/shots/`, `tests/perf-*.json`, legacy probes, `.DS_Store`, `__MACOSX/`). Verification performed on the final package is recorded in §6.1 below.

### 6.1 Final packaging verification

`npm run package` output (2026-12-21):

```
Wrote dist/sublevel-b-1.1.0.zip (1.53 MB, 53 files)
zip sha256   d98afd10342c84c53202b28010b9e23b6f927e737ac8b05e0d2e3482ba8f688d
bundle sha256 bd64a5b1f8c1faa1074a77f115ceeff0e12eafc511ad62ff9ab44a9941bd4509
bundle size  704.3 KB
```

(The verification below was performed on the package built once all runtime, source, test and report content was final except these two packaging-description documents — this §6.1 and the 11.9 entry of `WAVE_11_CHANGELOG.md`. The final zip re-run afterwards can differ from it only in the text of those two documents; the bundle, server, `src/`, `tests/` and every other file are byte-identical, and the zip's SHA-256/size are printed by that final `npm run package` invocation and quoted in the delivery report. A zip cannot contain its own hash, so no zip hash is embedded in any shipped file. The 2026-12-22 publication rebuild supersedes this 53-entry RC package with a 58-entry package and the new bundle hash above; see §10.)

Verification performed on that package:

- `unzip -t dist/sublevel-b-1.1.0.zip` → `No errors detected in compressed data of dist/sublevel-b-1.1.0.zip.`
- Forbidden-path grep over the 53 entries (`node_modules|\.DS_Store|__MACOSX|dist/dev|\.map$|tests/shots|perf-.*\.json|smoke\.mjs|kill\.mjs|live-check\.mjs`) → **0 matches**.
- Top-level entries only: `deploy-config.json`, `dist/` (only `dist/bundle.js`), `docs/`, `index.html`, `LICENSE`, `package-lock.json`, `package.json`, `README.md`, `scripts/`, `server.mjs`, `src/`, `tests/`. Docs: 18 files (all 10 Wave 11 reports + 8 historical design docs). Tests: runner, harness, 8 suites, `visual_qa.mjs`, `perf_real_gpu.mjs`, `compat_check.mjs`, `safari_probe.mjs`.
- `deploy-config.json` inside the zip is `{ "publicUrl": "" }` (no fabricated domain, no localhost).

Clean-extraction smoke test (extract to an empty directory, serve **from the extracted copy**, probe over HTTP):

```bash
rm -rf /tmp/clean_extract && mkdir -p /tmp/clean_extract
unzip -q dist/sublevel-b-1.1.0.zip -d /tmp/clean_extract
cd /tmp/clean_extract && PORT=5252 node server.mjs &
```

| Probe | Result |
| --- | --- |
| `GET /` · `GET /index.html` · `GET /dist/bundle.js` · `GET /deploy-config.json` | **200** |
| `GET /dist/dev/bundle.js` · `/src/main.js` · `/server.mjs` · `/package.json` | **404** |
| `GET /assets/%2e%2e/index.html` (encoded traversal) | **400** |
| Response headers on `/` | `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` |
| SHA-256 of served `/dist/bundle.js` | `bd64a5b1f8c1faa1074a77f115ceeff0e12eafc511ad62ff9ab44a9941bd4509` — identical to the repo bundle |
| Served `/deploy-config.json` | `{ "publicUrl": "" }` |

The game therefore runs from a clean extraction of the release zip with no repository, `node_modules`, dev bundle or test files present.

## 7. Issue classification

| Severity | Item | Status |
| --- | --- | --- |
| RELEASE BLOCKER | Debug API (`__game`, `renderer/scene/camera`, `__benchEmit`) exposed in production (baseline #1/#12) | **Resolved** — compile-time gate; prod bundle scan 0 refs; `production` suite 32/32; Chrome/Brave prod probes confirm all `undefined` |
| RELEASE BLOCKER | (none open) | — |
| HIGH | Human playtest not performed | **OPEN — PENDING (0 participants).** Protocol ready (`WAVE_11_PLAYTEST_PROTOCOL.md`); report explicitly marked pending (`WAVE_11_HUMAN_PLAYTEST_REPORT.md`); never fabricated. Technical release is not blocked, but the human-experience claims (fear pacing, comfort, difficulty) are unvalidated until sessions run |
| HIGH | Human headphone listening not performed | **OPEN — PENDING.** Automated audio checks are muted graph-state assertions only; perceived mix/peaks/masking/spatialisation unvalidated |
| HIGH | Safari not tested | **OPEN — coverage gap.** `safaridriver` refuses sessions without the user-enabled "Allow remote automation" Developer setting (exact transcript §3). Manual Safari spot-check recommended before targeting a Safari-heavy audience; nothing about Safari is claimed |
| MEDIUM | Firefox, Edge, Windows, Linux, iOS/Android, touch not tested | **OPEN — coverage gap.** Not available on this machine; documented, not claimed. WebGL2 + pointer-lock + Web Audio are standard there, but no verification exists |
| MEDIUM | Headed hardware browsers on this host vsync-cap at 30 fps | **Resolved (measurement)** — capped and uncapped runs both recorded; capped = display cadence, uncapped = headroom (`WAVE_11_PERFORMANCE_REPORT.md` §3.1) |
| MEDIUM | Brave uncapped death/win result screens 67–72 fps vs Chrome 131–133 fps | **Documented anomaly** — cause not isolated; still > 2× the 30 fps cadence, p95 ≤ 21.2 ms; not a blocker |
| LOW | Single startup hitch on the title screen (518–732 ms first frame, uncapped runs) | **Observed / accepted** — pre-gameplay shader/geometry first-upload; gameplay maxima ≤ 29.8 ms |
| LOW | SwiftShader reports ~6 more draw calls / ~1.2k more triangles than hardware at the same preset | **Documented** — Chromium 156 vs 159 / pixel-ratio difference; no conclusion depends on it |
| LOW | Real-GPU harness benchmarks the dev bundle (hooks needed to stage scenarios) | **Accepted / documented** — same source; only the debug-hook block and minification differ; production bundle verified separately (§2, §3, §6) |
| LOW | Share-card PNG bytes not deterministic across renders | **Accepted** — local date + font rasterisation; layout/content verified by inspection (`WAVE_11_SOCIAL_SHARING.md` §4) |
| LOW | Legacy probes (`tests/smoke.mjs`, `kill.mjs`, `live-check.mjs`) still exist in the working tree | **Contained** — removed from npm scripts and the release zip; harmless if present |
| VERIFIED COMPLETE | Automated gate: 8 suites, 410/410, 0 failed; `wave11-release` standalone 112/112 | Final `npm test` transcript §2 |
| VERIFIED COMPLETE | Visual QA: 36/36 screenshots, 41/41 assertions, 0 console errors, all inspected | `WAVE_11_VISUAL_QA_REPORT.md` |
| VERIFIED COMPLETE | Real-GPU performance measured on Apple M2 (Chrome + Brave), separated from SwiftShader; no leaks/recompiles/voice pile-up/FPS collapse | `WAVE_11_PERFORMANCE_REPORT.md` |
| VERIFIED COMPLETE | Production bundle has no debug interface; server hardened; CSP/headers present | `WAVE_11_SECURITY_AND_RELEASE_AUDIT.md`, `production` suite, §3 probes |
| VERIFIED COMPLETE | Sharing: real-run stats, native share/clipboard/manual fallbacks, PNG cards inspected, daily-seed challenge links recreate config, no fabricated URLs | `WAVE_11_SOCIAL_SHARING.md`, `wave11-release`, §3 dev probes |
| VERIFIED COMPLETE | Audio engine intact; voice-budget wedge fixed; voice counts bounded in play and endurance | `WAVE_11_AUDIO_VALIDATION.md` |
| VERIFIED COMPLETE | Distribution zip: deterministic, clean (no forbidden paths), `unzip -t` OK, clean-extraction smoke test passes | §6.1 |

## 8. Release recommendation

**Ship as release candidate `sublevel-b@1.1.0`, conditional on the two pending human items being scheduled, not on any technical blocker.**

Rationale:

1. Every automated gate that can be executed on this machine passes on the final build: 410/410 checks, 36/36 visual screenshots with 41/41 assertions, 0 console errors, production bundle free of debug interfaces, hardened server, clean package.
2. Real-GPU performance on the target-class hardware (Apple M2, Chrome/Brave, ANGLE Metal) shows 112–148 fps headroom at HIGH/MEDIUM and a rock-stable 30 fps under the host's display cadence, with clean resource hygiene; the SwiftShader numbers are explicitly separated so no software figure can be mistaken for hardware.
3. The open items are **human/coverage** items, not defects: the playtest protocol and headphone procedure are written and ready to execute (0 participants so far, honestly marked), and Safari/Firefox/Edge/Windows/Linux/mobile were unavailable or automation-disabled here — documented, never claimed.
4. Before a public release aimed at a broad audience, the recommended (non-blocking) follow-ups are: run the playtest protocol with ≥ 6 participants and complete `WAVE_11_HUMAN_PLAYTEST_REPORT.md`; do a manual headphone pass and record it in `WAVE_11_AUDIO_VALIDATION.md` §2; optionally enable Safari's "Allow remote automation" (or test manually) and record the result in §3; set `deploy-config.json` `publicUrl` to the real deployment domain at deploy time so challenge/share links carry a public URL.

If any of the above is skipped, the release notes must keep the pending status labels exactly as written in the referenced documents.

## 9. How to reproduce everything

```bash
npm install                 # dev deps only (playwright); nothing ships in the zip
npm run build:all           # dist/bundle.js (prod, no hooks) + dist/dev/bundle.js (hooks)
npm test                    # 8 suites, 410 checks (dev bundle except `production`)
node tests/visual_qa.mjs    # 36 screenshots + 41 assertions -> tests/shots/
node tests/perf_real_gpu.mjs --browser=chrome  --presets=high,medium,low --uncapped --out=tests/perf-gpu-chrome-uncapped.json
node tests/perf_real_gpu.mjs --browser=brave   --presets=high --out=tests/perf-gpu-brave.json
node tests/perf_real_gpu.mjs --browser=swiftshader --presets=high --width=960 --height=540 --dsf=1 --out=tests/perf-gpu-swiftshader.json
node tests/compat_check.mjs --browser=chrome --mode=prod --out=/tmp/compat-chrome-prod.json
node tests/compat_check.mjs --browser=brave  --mode=dev  --out=/tmp/compat-brave-dev.json
node tests/safari_probe.mjs /tmp/safari_probe.json     # records the exact Safari outcome
npm run package             # dist/sublevel-b-1.1.0.zip + SHA-256 output
npm start                   # hardened static server (prod bundle only)
```

---

## 10. Publication update (2026-12-22)

After the 2026-12-21 release-candidate verification, the repository was prepared for public GitHub publication and Vercel deployment. No gameplay, visual identity, room, AI state, Director event, audio behavior or dependency changed. The delta is limited to:

- **Runtime public-URL resolution:** `effectivePublicUrl(configured, location.origin)` in `src/share.js`, used by `src/main.js` when loading `deploy-config.json`. A configured canonical public URL wins; otherwise the actual deployed origin is used when it is a public http(s) origin; loopback/LAN/`.local` origins are still rejected, so local development stays link-less. Challenge links still encode `seed`, `difficulty`, `nb` and `sr` and recreate the exact run configuration. `build:vercel` validates the same rules.
- **Tests:** 4 new `effectivePublicUrl` / origin-challenge assertions in `wave11-release` (112 → 116) and 1 new production-bundle assertion that no hardcoded localhost URL exists (32 → 33).
- **Cross-platform harness:** `tests/harness.mjs` no longer hardcodes a macOS Playwright cache path (uses `CHROMIUM_PATH` when set, otherwise Playwright's installed Chromium) and waits on `http://127.0.0.1:<port>/` to match `server.mjs`'s bind address on Linux runners.
- **Publication tooling & content:** `.gitignore`, `.github/workflows/ci.yml`, `vercel.json`, `scripts/build-vercel.mjs`, `build:vercel` npm script, curated `screenshots/`, portfolio `README.md`, and deployment reports/guides in `docs/`. `scripts/package.mjs` still packages the same source-only categories (new script and docs are included automatically; repo-only metadata and screenshots remain outside the ZIP).

### Automated gate (2026-12-22 publication candidate `77de22ae…`; superseded by §11)

Environment: Node v22.23.4, npm 10.9.9, Playwright 1.66.1 bundled Chromium 161.0.8219.4 headless (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)`).

```text
▶ director-unit            38 passed, 0 failed (0.1s)
▶ core                     40 passed, 0 failed (32.1s)
▶ settings-accessibility   44 passed, 0 failed (14.4s)
▶ hide-lore                49 passed, 0 failed (31.2s)
▶ director-entity-audio    69 passed, 0 failed (25.9s)
▶ performance              26 passed, 0 failed (30.5s)
▶ wave11-release          116 passed, 0 failed (46.7s)
▶ production               33 passed, 0 failed (7.8s)

================ TEST SUMMARY ================
  TOTAL 415 passed, 0 failed in 188.8s
```

Exit code 0. Production bundle `dist/bundle.js`: 721,313 bytes, SHA-256 `77de22aeb0ebd584d6d5206f67009d864a8cbb98dff176bc258d9d38c65f0148`; dev bundle rebuilt. `npm run build:vercel` exports `vercel-output/` with exactly 3 files (`index.html`, `deploy-config.json`, `dist/bundle.js`) and passes all validation. `npm run package` rebuilds the release ZIP (58 entries, ~1.61 MB) with the new bundle hash. On that final package: `unzip -t` → no errors; forbidden-path scan → 0 matches; clean extraction to a fresh directory served by `server.mjs` → `/`, `/index.html`, `/dist/bundle.js`, `/deploy-config.json` 200; `/dist/dev/bundle.js`, `/src/main.js`, `/server.mjs`, `/package.json` 404; encoded traversal `/assets/%2e%2e/index.html` 400; CSP header present; served bundle SHA-256 = `77de22aeb0ebd584d6d5206f67009d864a8cbb98dff176bc258d9d38c65f0148`; served `deploy-config.json` = `{"publicUrl": ""}`.

### Scope of earlier evidence

The performance measurements (`WAVE_11_PERFORMANCE_REPORT.md`), 36-screenshot visual QA (`WAVE_11_VISUAL_QA_REPORT.md`), Chrome/Brave compatibility probes (Chrome 159 / Brave 159, ANGLE Metal) and audio graph validation were executed on the 2026-12-21 RC build (`bd64a5b1…`). The runtime delta since then is public-URL resolution in `src/share.js` / `src/main.js` and the keyboard settings guard in `src/main.js`; rendering, physics, AI, Director, audio and the remaining UI are unchanged. Those measurements were **not re-run** on the final bundle and remain attributed to the RC build; the screenshots in `screenshots/` are optimised copies of captures from that inspected visual-QA run. Human playtest remains **PENDING — 0 participants** and human headphone listening remains **NOT PERFORMED**; browser coverage remains Chrome 159 / Brave 159 (macOS) plus headless Playwright Chromium (SwiftShader), with Safari/Firefox/Edge/Windows/Linux/mobile untested.

## 11. Public publication and production deployment (2026-12-22)

After explicit owner approval, the prepared source was published and deployed:

- **Repository:** https://github.com/connectwithakshayrv/sublevel-b — Public, owner `connectwithakshayrv`, default branch `main`, MIT. Initial public commit `565b87e8fd53699072ed2361573e6b2f06f6dcf68309936b58fe0614bc54a138`.
- **Production:** Vercel project `sublevel-b` (`prj_6HX6duIKDiDvC63ks0QYU1ZFxYlW`) serves https://sublevel-b.vercel.app from `main`. Initial verified runtime deployment `dpl_FQyuHSKY6ZfTadmnpcamLQZiwcQu`; latest test-only deployment `dpl_2KuDdsFgM1jmQHtnmg2Nv5cGWzVT`.
- **Live verification:** 72 / 72 production checks passed on 2026-12-22, covering HTTP/TLS/security headers, forbidden-path exposure, desktop gameplay and settings, challenge seed 424242, real navigation to fuse 1, creature hunt/death, live-URL sharing, challenge-link round-trip and 390×844 mobile layout. Mobile gameplay compatibility is **not** claimed. Full evidence: `VERCEL_DEPLOYMENT_REPORT.md` §6.
- **Runtime correction:** `2ecb741bc091ada223e6262c3b87745bd21cc0c0b8d627904c9af34453675e44` allows keyboard operation of settings controls while the settings panel is open; settings-accessibility suite grew 44 → 47 checks.
- **CI stabilisation:** fixed waits in browser tests were replaced with observable-state/frame waits because Linux SwiftShader runners rendered at ~1.7–5.2 fps. First green CI run `50986535234` on `3e103c74…`. These are test-only changes and do not alter game behaviour.
- **Final bundle:** 721,345 bytes, SHA-256 `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89`; `index.html` and `deploy-config.json` hashes unchanged.
- **Final local gate:** 418 / 418 checks passed across 8 suites. The exact final timing and CI run history are recorded in `GITHUB_PUBLISHING_REPORT.md`.
- **Release:** the `v1.1.0` annotated tag and GitHub Release **were published** from commit `8680db2400c017456840cffadb72631e4a71bfb0244cd0a7b2b614949b1fbfbb` with the rebuilt verified ZIP (1,706,616 bytes, SHA-256 `971cb3a2…`); execution and downloaded-asset verification are recorded in `GITHUB_PUBLISHING_REPORT.md` §6.
- **Open limitations are unchanged:** human playtest PENDING (0 participants); headphone listening NOT PERFORMED; Safari/Firefox/Edge/Windows/Linux/mobile gameplay untested; no mobile touch controls.
