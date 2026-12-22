# WAVE 11 — Performance Report (Real GPU vs SwiftShader)

**Date:** 2026-12-21
**Release candidate:** `sublevel-b@1.1.0` — `dist/bundle.js` 721,218 bytes (704.3 KiB), SHA-256 `bd64a5b1f8c1faa1074a77f115ceeff0e12eafc511ad62ff9ab44a9941bd4509`
**Harness:** `tests/perf_real_gpu.mjs` (not part of `npm test`; raw JSON in `tests/perf-gpu-*.json`, excluded from the release zip)

> **Publication rebuild note (2026-12-22):** these measurements were recorded on the 2026-12-21 release-candidate build `dist/bundle.js` (721,218 bytes, SHA-256 `bd64a5b1…`, quoted below). The final publication build (`47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89`, 721,345 bytes) changes runtime public-URL resolution in `src/share.js` / `src/main.js`, adds keyboard operation of settings controls and adds the Vercel export script; rendering/gameplay/audio code is unchanged and the benchmark was **not** re-run. The conclusions below remain measurements of the same gameplay build.

> **Bottom line:** On the real Apple M2 GPU (ANGLE Metal, installed Google Chrome 159 and Brave 159, headed), the build's gameplay scenarios at a 1440×900 viewport on the Retina display run at **112–128 fps at HIGH (2160×1350 canvas; Chrome 117–125, Brave 112–128), 138–148 fps at MEDIUM (1440×900 canvas; result screens up to 153) and 273–362 fps at LOW (1080×675 canvas)** when the browser's display-cadence limit is removed. With the browser's default vsync cadence on this machine, every preset is locked at **30 fps (33.3 ms frames)** — a display/compositor cadence, not a game cost, as the uncapped headroom shows. SwiftShader (headless bundled Chromium 156, 960×540 DPR 1) runs the same HIGH preset at **7.4–10.2 fps** and is reported separately as a software baseline. **No frame-rate collapse, no shader recompiles once materials are first compiled, no voice pile-up and no monotonic memory growth were observed in any run.** No macOS hardware GPU browser other than Chrome and Brave was measurable (Safari automation blocked by a Safari setting; see `WAVE_11_RELEASE_READINESS.md`).

---

## 1. Test hardware, OS and browsers

| Item | Value |
| --- | --- |
| Machine | MacBook Air (Apple M2), 8-core CPU, 16 GB RAM (17,179,869,184 bytes), macOS 27.2.1 (build 26B131, Darwin 27.2.0, arm64) |
| Display | Built-in Liquid Retina, 2560×1664 Retina, Metal 4 support |
| GPU | Apple M2 (8-core GPU); WebGL vendor `Google Inc. (Apple)`, renderer `ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)`, WebGL 2.0 (OpenGL ES 3.0 Chromium) |
| Installed Chrome | Google Chrome 159.0.8154.110 (`/Applications/Google Chrome.app`) — hardware profile, headed (`headless: false`), ANGLE Metal flags |
| Installed Brave | Brave 159.0.8154.113 (`/Applications/Brave Browser.app`) — hardware profile, headed, ANGLE Metal flags |
| Software reference | Playwright bundled Chromium 156.0.8078.4, headless, `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)`, 960×540 DPR 1 |
| Not available | Safari (automation not enabled), Firefox, Edge, Windows/Linux, mobile hardware |

**Real-GPU checks enforced by the harness:** the hardware profiles launch headed (`headless: false`) with `--use-angle=metal --ignore-gpu-blocklist --enable-gpu-rasterization --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --autoplay-policy=no-user-gesture-required --mute-audio --hide-scrollbars --no-first-run --no-default-browser-check`. Headless installed Chrome was tried earlier and timed out waiting for the game hook; headed runs work and report the ANGLE Metal renderer string above. Every preset's `env.glRenderer` is recorded in the JSON and checked to be a hardware renderer (the harness aborts a hardware profile if it sees SwiftShader).

**Observed env fields differing per Brave run:** Brave's anti-fingerprinting farbling reports `hardwareConcurrency` 4 (capped run) / 6 (uncapped run) and `deviceMemoryGB` 8 / 4, and `screen` 1680×1050, while the viewport was 1440×900, DPR 2 and the canvas 2160×1350 in both. Chrome reported `hardwareConcurrency` 8, `deviceMemoryGB` 16, `screen` 1440×900, viewport 1440×900, DPR 2. The host itself is 8 cores / 16 GB (from `host` in both JSONs and `sysctl`). These values are reported as recorded, not as hardware truth.

---

## 2. Method

- **Presets** (applied through the real settings API `setSetting()` before each preset):

| Preset | Render quality | Shadows | Post-processing | Canvas at 1440×900 viewport, DPR 2 |
| --- | --- | --- | --- | --- |
| LOW | low (75 % resolution) | off | off | 1080×675 (pixelRatio 0.75) |
| MEDIUM | medium (100 %) | low (512) | on (3 passes) | 1440×900 (pixelRatio 1) |
| HIGH | high (native up to 150 %) | high (1024) | on (3 passes) | 2160×1350 (pixelRatio 1.5) |

- **10 scenarios**, each staged with a fresh `restart()` and deterministic setup: `title` (idle title camera), `reception` (idle, flashlight on), `observing` (creature unlit, 4.3 m), `hunting` (creature running down the corridor toward the player, light off), `lit` (creature frozen in the beam at 6.5 m), `highfear` (close beam stare until fear > 0.93), `generator` (Generator Room with repeating steam + spark bursts every 300 ms via `world.steamBurst`/`world.sparkBurst`), `enraged` (creature enraged, charging the player), `death` (result card), `win` (post-twist result card).
- **Sampling:** 900 ms warm-up, then **3 × 2000 ms** requestAnimationFrame windows per scenario. Window metrics: frames, mean, median, p95, p99, max, fps, over-33.4 ms count. Scenario-level mean/p95/max are computed across all post-warm-up frames; per-window fps in the tables shows the window-to-window spread. Sampling duration varies per scenario because some scenarios wait for state before/during the windows (`title` ≈9 s including startup, `highfear` ≈8.4 s while fear is driven above 0.93, `win` ≈16.8 s while the ending twist resolves); fps and frame-time statistics are per-frame values and are not affected by the different frame counts.
- **Per-frame counters:** `renderer.info` with `autoReset` disabled, accumulated over two whole frames and divided by two, so **draw calls and triangles include the scene, shadow pass and every post-processing pass** (`readInfo()` in `tests/perf_real_gpu.mjs`). Additional fields captured: geometries, textures, shader programs, pixelRatio, canvas size, shadow map enabled, post-FX passes, `performance.memory.usedJSHeapSize`, `audio.debug().voices`, state/room/fear/entity state, active particle count, WebGL vendor/renderer/version.
- **Hygiene loop:** after the 10 scenarios, an endurance loop restarts play and samples geometries, textures, programs, heap and audio voices 8 times (plus a final sample) while toggling Director events, to detect leaks / voice pile-up / program recompiles.
- **Dev bundle routing:** the harness intercepts `/dist/bundle.js` and serves `dist/dev/bundle.js` (same game code with dev hooks enabled, `__DEV_HOOKS__=true`). The **production** bundle is separately verified by `tests/suites/production.mjs` (32 checks) and the browser compatibility probes in `WAVE_11_RELEASE_READINESS.md`; the dev bundle differs only in the compile-time debug-hook block and minification. Performance of the production bundle is expected to be equal or slightly better; that was not separately benchmarked with the real-GPU harness because the harness needs the hooks to stage scenarios.
- **Uncapped mode (`--uncapped`):** adds `--disable-gpu-vsync --disable-frame-rate-limit` to the hardware browser. The default headed browser on this host is compositor/vsync-capped at **30 fps** (measured 33.32–33.52 ms frames in every capped scenario; see §3.1), so the uncapped runs measure the actual GPU/CPU headroom. The flag changes only browser frame pacing, not the game code.

### Executed commands

```bash
node tests/perf_real_gpu.mjs --browser=chrome --presets=high,medium,low --uncapped --out=tests/perf-gpu-chrome-uncapped.json
# started 2026-12-21T06:10:56.945Z → finished 06:15:23.730Z, exit 0
node tests/perf_real_gpu.mjs --browser=chrome --presets=high,medium,low --out=tests/perf-gpu-chrome.json
# started 2026-12-21T06:15:33.696Z → finished 06:19:43.083Z, exit 0
node tests/perf_real_gpu.mjs --browser=brave --presets=high --out=tests/perf-gpu-brave.json
# started 2026-12-21T06:19:44.778Z → finished 06:21:12.750Z, exit 0
node tests/perf_real_gpu.mjs --browser=brave --presets=high --uncapped --out=tests/perf-gpu-brave-uncapped.json
# started 2026-12-21T06:21:13.515Z → finished 06:22:50.062Z, exit 0
node tests/perf_real_gpu.mjs --browser=swiftshader --presets=high --width=960 --height=540 --dsf=1 --out=tests/perf-gpu-swiftshader.json
# started 2026-12-21T06:22:51.495Z → finished 06:24:52.714Z, exit 0
```

All five runs were recorded against the same source. `dist/bundle.js` (721,218 bytes, SHA-256 `bd64a5b1…`) was rebuilt during the final `npm test` at 06:27:31Z from unchanged `src/`; it has the identical SHA-256 recorded in `WAVE_11_VISUAL_QA_REPORT.md` at 05:53Z, before the benchmark batch started at 06:10Z.

---

## 3. Results

### 3.1 Why the capped runs read 30 fps (display cadence, not game cost)

Headed Chrome/Brave launched without vsync flags on this host delivered **exactly 30 fps** in all gameplay scenarios at all three presets, with mean frame times of 33.32–33.34 ms and p95 ≤ 35.17 ms — a 30 Hz compositor cadence (refresh rate not shown by `system_profiler`; Low Power Mode was off per `pmset -g`, and the cadence's cause was not investigated further). The uncapped runs on the same binaries and bundle show the engine cost is ~8 ms/frame at HIGH and ~3 ms/frame at LOW:

| Preset (canvas) | Capped HIGH/MEDIUM/LOW FPS | Uncapped gameplay FPS (Chrome) |
| --- | --- | ---: |
| HIGH 2160×1350 | 30 in every scenario | 116.6 – 124.8 (title 96.4; death 130.9; win 132.8) |
| MEDIUM 1440×900 | 30 in every scenario | 137.6 – 147.5 (title 114.3; death 152.9; win 147.7) |
| LOW 1080×675 | 30 in every scenario | 272.5 – 362.3 (title 206.2; death 341.3; win 348.4) |

So in normal (vsynced) play on this machine the game holds the 30 fps display cadence: all 30 Chrome scenarios and all 8 Brave gameplay/result scenarios measured 180 frames over the sampling windows (e.g. Chrome hunting 180 frames, mean 33.33 ms, worst 34.3 ms), with maxima of 34.2–35.4 ms — frame intervals quantise to the 33.33 ms cadence, and no gameplay interval approaches 66 ms (no dropped frame was observed). The only larger hitches in capped runs were Brave's `title` (179 frames, max 66.6 ms) and `reception` (177 frames, max 133.3 ms), i.e. startup hitches on the first scenarios after page load, not sustained gameplay stutter. Chrome capped maxima were 34.1–35.4 ms in every scenario including title and reception.

### 3.2 Real GPU — Google Chrome 159 (uncapped), HIGH, canvas 2160×1350

| Scenario | FPS | Mean ms | p95 ms | Max ms | Frames | Win FPS (3 windows) | Calls | Tris | Heap MB | Voices |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| title | 96.4 | 10.37 | 20.2 | 731.5 | 616 | 56.4 / 130.8 / 109.2 | 78 | 6,724 | 17.7 | 0 |
| reception | 124.8 | 8.01 | 9.27 | 25.4 | 755 | 124.6 / 125.3 / 124.4 | 33 | 3,410 | 16.1 | 0 |
| observing | 120.8 | 8.28 | 16.23 | 25.4 | 727 | 120.2 / 120.4 / 121.5 | 360 | 19,830 | 22.8 | 1 |
| hunting | 120.3 | 8.31 | 15.93 | 24.6 | 728 | 119.2 / 120.8 / 121.3 | 360 | 19,830 | 22.1 | 2 |
| lit | 117.5 | 8.51 | 17.1 | 23.7 | 709 | 117.7 / 117.4 / 117.3 | 361 | 19,842 | 26.9 | 0 |
| highfear | 117.0 | 8.55 | 16.5 | 24.4 | 706 | 117.2 / 116.1 / 117.3 | 360 | 19,830 | 29.5 | 0 |
| generator | 116.6 | 8.58 | 16.9 | 25.9 | 703 | 116.9 / 116.1 / 116.6 | 227 | 11,046 | 33.7 | 0 |
| enraged | 119.0 | 8.40 | 16.57 | 25.9 | 718 | 118.7 / 119.1 / 119.2 | 363 | 19,940 | 36.5 | 3 |
| death | 130.9 | 7.64 | 8.63 | 17.0 | 790 | 131.3 / 130.4 / 131.0 | 21* | 3,480* | 39.5 | 0 |
| win | 132.8 | 7.53 | 8.30 | 17.8 | 801 | 132.4 / 133.0 / 133.1 | 18 | 3,240 | 19.7 | 0 |

- Errors array: `[]` for the preset. Canvas 2160×1350, pixelRatio 1.5, shadow map enabled, post-FX 3 passes.
- Window-to-window spread in gameplay is within ~1 fps (e.g. hunting 119.2 / 120.8 / 121.3); no FPS collapse in any window.
- `title` has a single 731.5 ms frame hitch in its first sampling window (first window averages 56.4 fps; windows 2–3 run at 130.8 and 109.2 fps) — a startup/initial-compile hitch while the title scene settles. No comparable spikes occur in any gameplay scenario (max 23.7–25.9 ms).
- *`death` draw calls were measured at 21 (Reception spawn view) in the uncapped runs and 352 (corridor view) in capped runs — a harness staging quirk: `die()` is called in the same tick as `setPos()`, so the camera remains where the restart frame left it. FPS is unaffected; the 352-call figure is what a death in the corridor costs, the 21-call figure is the same result card with the start-area view.
- Resource counters per scenario (HIGH, from `info`): geometries `62` (title) → `64` (reception) → `117` (creature in view: observing/hunting/lit/highfear) → `135` (generator) → `137` (enraged/death/win); textures `11` → `25` (creature in view) → `28` (generator onward); shader programs `9` (title) → `10` (reception) → `13` (creature in view) → `14` (generator onward, constant through the endurance loop). The steps are first-time creation/compilation of creature materials, generator burst effects and report-card assets, not per-frame churn.

**Hygiene loop (HIGH, Chrome uncapped):** memStart `{geometries 64, textures 11, heap 16.1 MB}` → memEnd `{geometries 137, textures 28, programs 14, heap 19.7 MB}`. 8 endurance samples: geometries `137,137,…` (constant), textures `28,28,…` (constant), programs `14,14,…` (constant), voices `3,4,5,6,7,7,8,7` (final 4), heap `21,17,21,17,21,17,21,17` MB (final 19 MB, i.e. GC sawtooth with no upward trend). The growth in geometries/textures from start (64/11) to end (137/28) happens during the first scenarios as the creature mesh, generator effects and report assets are first instantiated; it then stays flat for the rest of the run (no growth across scenarios and none during the endurance loop → **no geometry/texture leak**). The heap snapshot readings rise across the scenario sweep (17.7 → 39.5 MB before the win reset) because `performance.memory` is sampled before GC; the post-sweep endurance samples and final value (19 MB) show collection reclaims it and there is no monotonic growth. **No shader recompiles during steady state**: programs step up once per new material group (9 → 10 → 13 → 14 across the sweep) and are constant at 14 across all 8 endurance samples. **No voice pile-up**: voices 0–3 in scenarios and ≤ 8 in the endurance loop (cap 34).

### 3.3 Real GPU — Google Chrome 159 (uncapped), MEDIUM, canvas 1440×900

| Scenario | FPS | Mean ms | p95 ms | Max ms | Win FPS | Calls | Tris | Voices |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| title | 114.3 | 8.75 | 18.37 | 597.5 | 67.3 / 150.4 / 126.5 | 78 | 6,724 | 0 |
| reception | 147.5 | 6.78 | 8.17 | 15.9 | 147.7 / 146.9 / 148.0 | 33 | 3,410 | 0 |
| observing | 142.2 | 7.03 | 13.40 | 15.0 | 142.2 / 142.0 / 142.6 | 360 | 19,830 | 1 |
| hunting | 142.2 | 7.03 | 13.63 | 15.7 | 140.5 / 143.3 / 142.9 | 360 | 19,830 | 0 |
| lit | 138.9 | 7.20 | 14.00 | 15.3 | 138.9 / 138.8 / 138.8 | 361 | 19,842 | 0 |
| highfear | 138.3 | 7.23 | 13.97 | 15.4 | 138.3 / 138.1 / 138.6 | 360 | 19,830 | 3 |
| generator | 137.6 | 7.27 | 14.10 | 25.3 | 137.6 / 137.1 / 138.2 | 226 | 11,022 | 0 |
| enraged | 138.5 | 7.22 | 13.93 | 15.0 | 138.8 / 138.6 / 138.3 | 363 | 19,940 | 1 |
| death | 152.9 | 6.54 | 7.23 | 15.0 | 152.7 / 153.4 / 152.7 | 21 | 3,480 | 0 |
| win | 147.7 | 6.77 | 7.57 | 14.9 | 151.5 / 148.0 / 143.8 | 18 | 3,240 | 0 |

Errors `[]`; pixelRatio 1.0; title has one 597.5 ms startup hitch, all other scenario maxima 14.9–25.3 ms. (Hygiene sampling is recorded for the HIGH preset only in this harness.)

### 3.4 Real GPU — Google Chrome 159 (uncapped), LOW, canvas 1080×675

| Scenario | FPS | Mean ms | p95 ms | Max ms | Win FPS | Calls | Tris | Voices |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| title | 206.2 | 4.85 | 11.73 | 517.8 | 184.6 / 216.6 / 217.5 | 72 | 5,790 | 0 |
| reception | 362.3 | 2.76 | 3.73 | 10.5 | 378.2 / 353.4 / 354.9 | 21 | 2,404 | 0 |
| observing | 309.6 | 3.23 | 5.80 | 7.3 | 316.4 / 307.2 / 304.1 | 320 | 15,792 | 1 |
| hunting | 311.5 | 3.21 | 5.70 | 7.2 | 313.5 / 311.1 / 309.0 | 320 | 15,792 | 0 |
| lit | 296.7 | 3.37 | 6.17 | 7.9 | 297.4 / 297.0 / 296.6 | 321 | 15,804 | 1 |
| highfear | 285.7 | 3.50 | 6.47 | 9.4 | 286.8 / 285.6 / 284.5 | 320 | 15,792 | 1 |
| generator | 272.5 | 3.67 | 6.87 | 10.4 | 272.3 / 272.6 / 272.6 | 193 | 8,480 | 0 |
| enraged | 286.5 | 3.49 | 6.73 | 8.8 | 289.1 / 285.0 / 285.3 | 324 | 15,914 | 2 |
| death | 341.3 | 2.93 | 3.63 | 7.9 | 339.9 / 341.5 / 341.3 | 15 | 2,546 | 0 |
| win | 348.4 | 2.87 | 3.60 | 7.2 | 348.8 / 348.2 / 347.6 | 12 | 2,306 | 0 |

Errors `[]`; pixelRatio 0.75; shadow map off, post-FX off (`enabled: false`; the 3-pass composer is bypassed), which is why gameplay calls drop to 320–324 and triangles to ~15.8k. Shader-program count per scenario: 13 (title) → 14 (reception) → 17 (creature in view) → 18 (generator onward and constant in the endurance samples) — post-FX off compiles a different program set and the creature/generator/report materials add theirs on first use. All gameplay maxima are ≤ 10.5 ms; title has one 517.8 ms startup hitch.

### 3.5 Real GPU — Google Chrome 159 (capped), HIGH / MEDIUM / LOW

`tests/perf-gpu-chrome.json`: every one of the 30 scenario/preset combinations reports **30.0 fps** and 180 frames, with mean 33.32–33.34 ms, p95 33.47–35.17 ms and max 34.1–35.4 ms. Per-scenario draw calls / triangles:

| Preset | title | reception | observing | hunting | lit | highfear | generator | enraged | death | win |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HIGH | 78 / 6,724 | 33 / 3,410 | 360 / 19,830 | 360 / 19,830 | 361 / 19,842 | 360 / 19,830 | 225 / 10,974 | 363 / 19,940 | 352 / 19,644 | 18 / 3,240 |
| MEDIUM | 78 / 6,724 | 33 / 3,410 | 360 / 19,830 | 360 / 19,830 | 361 / 19,842 | 360 / 19,830 | 225 / 10,974 | 363 / 19,940 | 352 / 19,644 | 18 / 3,240 |
| LOW | 72 / 5,790 | 21 / 2,404 | 320 / 15,792 | 320 / 15,792 | 321 / 15,804 | 320 / 15,792 | 188 / 8,240 | 324 / 15,914 | 314 / 15,646 | 12 / 2,306 |

Errors `[]` in all presets. HIGH hygiene: memStart 64 geo / 11 tex / 10.7 MB → memEnd 137 geo / 28 tex / 14 programs / 24.2 MB; 8 samples geo 137, tex 28, programs 14, voices `2,3,4,5,6,6,6,5` (final 3), heap `20,23,20,23,26,21,24,20` MB (final 20 MB). The capped runs differ slightly from the uncapped ones in the `generator` (225 vs 227 HIGH, 225 vs 226 MEDIUM, 188 vs 193 LOW) and `death` (352/352/314 vs 21/21/15) call counts; `death` is the camera-staging quirk described in §3.2, and the generator difference is a few calls of burst-particle draw state — neither affects frame rate.

### 3.6 Real GPU — Brave 159 (capped and uncapped), HIGH, canvas 2160×1350

**Brave capped** (`tests/perf-gpu-brave.json`, `framePacing: compositor / vsync cadence`): title 29.8 fps (max 66.6 ms), reception 29.5 fps (max 133.3 ms), every gameplay/result scenario 30.0 fps (mean 33.32–33.34 ms, p95 33.67–35.13 ms, max 34.2–35.4 ms, 180 frames each). Calls 360–363 gameplay, 225 generator, 352 death, 18 win; triangles 19,830–19,940. Errors `[]`. Hygiene: memStart 64 geo / 11 tex / 15.2 MB → memEnd 137 geo / 28 tex / 14 programs / 23.1 MB; samples geo 137, tex 28, programs 14, voices `2,3,4,5,5,5,6,6` (final 3), heap `20,23,20,23,19,13,16,13` MB (final 13 MB).

**Brave uncapped** (`tests/perf-gpu-brave-uncapped.json`, `framePacing: uncapped (--disable-gpu-vsync --disable-frame-rate-limit)`):

| Scenario | FPS | Mean ms | p95 ms | Max ms | Win FPS | Calls | Tris | Voices |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| title | 98.9 | 10.11 | 19.57 | 708.6 | 57.3 / 134.8 / 110.7 | 78 | 6,724 | 0 |
| reception | 127.6 | 7.84 | 9.10 | 24.1 | 127.3 / 127.6 / 127.6 | 33 | 3,410 | 0 |
| observing | 122.7 | 8.15 | 16.03 | 25.2 | 122.5 / 122.9 / 122.8 | 360 | 19,830 | 0 |
| hunting | 122.5 | 8.16 | 15.53 | 24.4 | 121.9 / 123.1 / 122.9 | 360 | 19,830 | 2 |
| lit | 119.6 | 8.36 | 16.30 | 24.7 | 118.5 / 120.3 / 120.1 | 361 | 19,842 | 0 |
| highfear | 119.0 | 8.40 | 16.27 | 25.8 | 118.8 / 119.2 / 119.3 | 360 | 19,830 | 1 |
| generator | 119.2 | 8.39 | 16.50 | 26.4 | 119.0 / 118.8 / 119.7 | 225 | 10,974 | 0 |
| enraged | 112.4 | 8.90 | 19.57 | 29.8 | 119.3 / 117.1 / 100.5 | 364 | 19,952 | 2 |
| death | 67.0 | 14.92 | 21.23 | 33.4 | 61.5 / 68.1 / 71.5 | 21 | 3,480 | 0 |
| win | 72.3 | 13.83 | 14.73 | 33.0 | 73.5 / 71.1 / 72.4 | 18 | 3,240 | 0 |

Errors `[]`. Hygiene: memStart `{geo 64, tex 11, heap 15.7 MB}` → memEnd `{geo 137, tex 28, programs 14, heap 20.7 MB}`; samples geo 137, tex 28, programs 14, voices `3,4,5,6,7,8,8,8` (final 5), heap `14,13,14,14,14,14,14,14` MB (final 13 MB).

Notes:
- Brave uncapped matches Chrome uncapped in gameplay (112–128 fps vs 117–125; `enraged` dips to a 100.5 fps third window; max 29.8 ms).
- **Brave uncapped `death`/`win` are slower than gameplay (67 / 72 fps, 14.9 / 13.8 ms mean) while Chrome uncapped runs them at 131–133 fps.** Both are still far above the 30 fps cadence and show no collapse (p95 21.2 / 14.7 ms, max 33.4 ms), but the cause was not isolated (possibly Brave's own frame-limit handling under `--disable-frame-rate-limit` for DOM-heavy overlays or farbling/Shields work on those screens). Recorded as a measured anomaly, not explained away.
- Brave capped `reception` shows a single 133.3 ms max (one-time first-room hitch after start).

### 3.7 Software baseline — SwiftShader (headless bundled Chromium 156, 960×540 DPR 1), HIGH

Not comparable to hardware; included as the automated-test reference and to show the software vs hardware separation.

| Scenario | FPS | Mean ms | p95 ms | Calls | Tris | Voices |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| title | 10.2 | 97.77 | 105.63 | 78 | 6,724 | 0 |
| reception | 10.1 | 99.43 | 161.10 | 33 | 3,410 | 0 |
| observing | 7.4 | 134.94 | 172.20 | 366 | 21,004 | 0 |
| hunting | 7.4 | 135.27 | 150.03 | 366 | 21,004 | 1 |
| lit | 7.5 | 132.96 | 144.47 | 367 | 21,016 | 1 |
| highfear | 7.4 | 135.22 | 150.00 | 366 | 21,004 | 3 |
| generator | 7.9 | 126.04 | 172.27 | 227 | 11,024 | 0 |
| enraged | 7.5 | 134.08 | 150.07 | 371 | 21,138 | 3 |
| death | 9.9 | 101.43 | 116.70 | 24 | 3,516 | 0 |
| win | 5.5 | 182.81 | 194.47 | 19 | 3,252 | 0 |

Renderer string: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)`. Errors `[]`. Hygiene: memStart 64 geo / 11 tex / 13.7 MB → memEnd 139 geo / 28 tex / 14 programs / 16 MB; samples geo 139, tex 28, programs 14, voices `2,2,3,2,2,2,2,2` (final 2), heap `13,13,12,13,13,13,13,13` MB (final 12 MB).

**Hardware vs SwiftShader:** at HIGH, the real M2 GPU at 2160×1350 (5.625× the pixels of SwiftShader's 960×540) runs gameplay at 117–125 fps (Chrome uncapped) versus SwiftShader's 7.4–7.9 fps — roughly **16× the frame rate at 5.6× the pixel count**. SwiftShader's 366–371 gameplay draw calls / 21.0k triangles are ~6 calls and ~1.2k triangles higher than hardware's 360–364 / 19.8k–19.9k at the same preset; the small delta was not investigated further (same bundle, different Chromium build 156 vs 159 and pixel ratio 1.0 vs 1.5) and does not affect the conclusion.

**In-suite SwiftShader reference (`npm test`, `tests/suites/perf.mjs`, 5 s run at 960×540, dev bundle):** title 16.5 fps (65 calls, 6,376 tris); gameplay high 11 fps (90.91 ms, p95 100.1 ms, 230 calls, 14,202 tris, heap 15 MB); low 17.7 fps (200 calls, 10,664 tris, buffer 720×405); medium (shadows low) 11.2 fps; 1280×720 high 6.8 fps. That suite measures a different camera/scene state (spawn view, dormant creature) than the `perf_real_gpu.mjs` scenarios, so its call/triangle counts are not directly comparable to the tables above; it is a pass/fail regression bound, not a hardware benchmark.

---

## 4. Optimisations made in Wave 11.2 (and their measured effect)

- **Entity geometry merging (`src/entity.js`, `mergedPart()` via `mergeGeometries`):** static anatomy per material (rib cage / spine / clavicles / shoulders knobs, head skin features, head dark parts, upper/lower teeth, fingers, toes, eye-socket frames, brows) is built from primitives then merged into one mesh per material in local space; articulated chains (hip→knee→ankle, shoulder→elbow→wrist, jaw, neck, eye-glow sprite) remain separate so all 11 animation states still work. Only silhouette-bearing pieces (ribcage/skull/neck) set `castShadow`; small merged details do not.
  - Measured during Wave 11.2 with the same `readInfo()` two-frame accumulation while the creature was in view: **478–483 draw calls before → 360–363 after**; geometries 156 → 117 in those creature-in-view scenarios; triangles ~19.8k. (The pre-merge figures are the Wave 11.2 working measurement and were not stored as a JSON; the post-merge figures are the ones in `tests/perf-gpu-*.json` above, where `renderer.info.memory.geometries` reads 117 during `observing`–`highfear` and 137 at the end of the sweep once generator/report meshes exist.)
- **Room dressing merge (`src/world.js`):** each room's static dressing is merged into up to three meshes (solid / glow / transparent) rather than hundreds of per-prop meshes; verified visually (all nine room identities retained — `WAVE_11_VISUAL_QA_REPORT.md`).
- **Prop-move navigation rebuild:** `world.onPropsChanged = () => entity.rebuildNav()` is wired (previously a dead hook); `shiftPropNear()` and prop reset call it. Tested by repeated prop shifts + nav consistency in `wave11-release`.
- **No gameplay or visual quality was reduced to gain speed:** the same presets, lights, shadows, post-FX passes and particle counts remain; the result is less per-frame CPU/draw-call overhead at equal or better visual detail.

---

## 5. Findings & classification

| Severity | Finding | Status |
| --- | --- | --- |
| HIGH | Baseline had no real-GPU measurement (SwiftShader only) | **Resolved** — Chrome 159 + Brave 159 hardware runs on Apple M2 / ANGLE Metal recorded, separated from SwiftShader |
| MEDIUM | Headed hardware browsers on this host vsync-cap at 30 fps, which would hide GPU headroom if reported naively | **Documented + measured both ways** — capped (§3.1, §3.5, §3.6) and uncapped (§3.2–3.4, §3.6) |
| MEDIUM | Entity draw calls were high (478–483 with the creature in view) | **Resolved (Wave 11.2)** — merged static anatomy: 360–363 calls, creature-in-view geometries 156 → 117 |
| LOW | Single startup hitch on the title screen (518–732 ms first frame) in uncapped runs | **Observed / accepted** — occurs on the title screen before gameplay; shader compile + first upload; not seen in gameplay scenarios (max ≤ 29.8 ms) |
| LOW | Brave uncapped death/win screens run at 67–72 fps vs Chrome 131–133 fps; cause not isolated | **Observed / documented** — still > 2× the 30 fps cadence; p95 ≤ 21.2 ms |
| LOW | SwiftShader shows ~6 more draw calls and ~1.2k more triangles than hardware at the same preset (Chromium 156 vs 159 / pixelRatio difference); death scenario call count depends on harness camera staging | **Documented** — does not affect conclusions |
| LOW | Real-GPU harness benchmarks the dev bundle (for hooks), not the minified production bundle | **Accepted / documented** — same source, only debug-hook block and minification differ; production verified separately by `production` suite + compat probes |
| VERIFIED COMPLETE | Frame rate stability across 10 scenarios, 3 windows each; no FPS collapse | Verified in Chrome (HIGH/MEDIUM/LOW uncapped + capped), Brave (HIGH capped + uncapped) |
| VERIFIED COMPLETE | No geometry/texture leak, no shader recompiles in steady state (programs flat at 14 across all 8 endurance samples after first-use steps 9→10→13→14), no voice pile-up (≤ 8 observed, cap 34), heap reclaims to baseline | Verified by hygiene loop in Chrome HIGH capped/uncapped, Brave HIGH capped/uncapped, SwiftShader HIGH |
| HIGH (coverage gap) | Safari, Firefox, Edge, Windows/Linux and mobile GPUs were not measured | **Open** — documented in `WAVE_11_RELEASE_READINESS.md`; not claimed |
