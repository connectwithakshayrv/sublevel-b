# SUBLEVEL B — Performance Report

> **Historical baseline (pre-Wave 11, 2026-12-19).** This report is the original ten-wave SwiftShader (CPU software rasteriser) baseline, written before the Wave 11 entity/batching optimisation and before real-GPU measurement. Its frame rates and draw-call counts describe that earlier build and are **not** the release build. The release measurement — real hardware GPU on Chrome and Brave (Apple M2, ANGLE Metal) plus a re-measured SwiftShader baseline on the final build — is in [`WAVE_11_PERFORMANCE_REPORT.md`](WAVE_11_PERFORMANCE_REPORT.md). This file is kept as the pre-Wave-11 reference point.

**Measured build (historical):** `dist/bundle.js` produced by `npm run build` (esbuild 0.28.2, three.js r187) at the final state of the repository.
**Raw data:** `tests/perf-results.json` (written by `tests/suites/perf.mjs` on every `npm test` run).
**Final full-run command:** `npm run build && npm test` → 262 passed, 0 failed, 138.2 s wall clock; performance suite 26/26 in 31.9 s.

---

## 1. Test environment (important caveat)

| Field | Value |
| --- | --- |
| Browser | HeadlessChrome/156.0.0.0 (Playwright Chromium 1248, macOS arm64) |
| Viewport | 960 × 540, DPR 1 (resize test: 1280 × 720) |
| WebGL | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)` |
| Audio | `--mute-audio`, Web Audio graph running with `--autoplay-policy=no-user-gesture-required` |
| Flags | `--enable-unsafe-swiftshader --use-angle=swiftshader --enable-webgl --ignore-gpu-blocklist` |

**SwiftShader is a CPU software rasteriser.** Every frame is rendered on the CPU, so the frame times below are worst-case software-rendering baselines, **not** GPU frame rates. They are valid for regression comparison on the same machine and for measuring the relative effect of settings and resource hygiene. They do not predict performance on real GPUs, integrated graphics or mobile devices, which were not measured here.

**Measurement method:** `perf.mjs` runs five 1.5–3 s `requestAnimationFrame` sampling windows after settling the scene; reports frame count, mean, median, p95, max and fps. Draw calls/triangles/geometries/textures are read via `renderer.info`. Because `renderer.info.autoReset` is `true` by default and resets after every `renderer.render()` call (so a multi-pass composer only reports the last fullscreen quad), the harness disables `autoReset`, resets once, accumulates **two complete frames** (scene + shadow pass + all post passes) and reports the per-frame totals.

Run-to-run variance: the previous full-suite run of this build measured high-quality gameplay at 10.2 fps (98.38 ms mean, 204 calls, 7,592 tris) and low quality at 17.3 fps (57.69 ms, 178 calls, 6,678 tris), with 1280×720 high at 6.1 fps (163.63 ms). The final run below measured 11.2 / 18.9 / 7.2 fps. Treat differences under ~20 % as noise. The numbers below are from the final executed `npm test` run.

---

## 2. Frame pacing (final run)

| Scenario | Settings | Frames sampled | Mean ms | Median ms | p95 ms | Max ms | Avg fps |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Title screen | Default (high, shadows high, postfx on) | 31 (2.0 s) | 63.97 | 66.7 | 83.3 | 100.0 | **15.6** |
| Gameplay — Generator Room, creature active, beam on | high quality, shadows high (1024), postfx on | 34 (3.0 s) | 89.21 | 99.9 | 100.0 | 100.1 | **11.2** |
| Gameplay — medium | quality medium (pixel ratio 1), shadows low (512), postfx on | 17 (1.5 s) | 87.25 | 83.4 | 100.1 | 100.1 | **11.5** |
| Gameplay — low | quality low (pixel ratio 0.75), shadows off, postfx off | 57 (3.0 s) | 52.92 | 50.0 | 66.7 | 66.8 | **18.9** |
| Gameplay at 1280 × 720 | high quality, shadows high, postfx on | 14 (1.8 s) | 138.09 | 150.0 | 166.7 | 166.7 | **7.2** |

Derived comparisons:
- **Low vs high (960×540):** mean frame cost 89.21 → 52.92 ms (**−40.7 %**), throughput 11.2 → 18.9 fps (**+68.8 %**). Low quality renders at 720×405 (0.5625× the pixels of 960×540), with no shadow map and no composer passes.
- **Medium (512 shadows, postfx on, pixel ratio 1) vs high (1024 shadows, postfx on):** 87.25 vs 89.21 ms (≈ 2 % difference, within noise under software rendering) — shadow map resolution is not the dominant cost here.
- **Resolution scaling:** 1280×720 has 1.78× the pixels of 960×540; mean cost 138.09 vs 89.21 ms = **1.55×**. This is consistent with a fill-rate-bound software rasteriser (shadow pass and 3 full-screen post passes scale with pixel count).
- Frame times cluster at multiples of ~16.7 ms (66.7 / 83.4 / 100 / 166.7 ms) because headless Chromium's compositor schedules at 60 Hz and software frames miss vsync deadlines.

---

## 3. Renderer statistics (per frame, accumulated over 2 frames)

| Scenario | Draw calls | Triangles | Lines/Points | Geometries | Textures | Shader programs | Pixel ratio | Buffer |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Title screen | 52 | 4,482 | 0 / 0 | 37 | 10 | 9 | 1 | 960 × 540 |
| Gameplay high | 204 | 7,592 | 0 / 0 | 68 | 19 | 10 | 1 | 960 × 540 |
| Gameplay medium | 199 | 7,232 | 0 / 0 | 68 | 19 | 17 | 1 | 960 × 540 |
| Gameplay low | 178 | 6,678 | 0 / 0 | 68 | 19 | 17 | 0.75 | 720 × 405 |
| Gameplay high, 1280×720 (after particle FX fired) | 168 | 5,746 | 0 / 0 | 69 | 19 | 18 | 1 | 1280 × 720 |

Scene composition (static): **425 meshes**, of which **239 cast shadows**; **16 lights** (11 flickering ceiling `PointLight`s, the breaker's red `PointLight`, the exit's red `PointLight`, the flashlight `SpotLight` with a 1024² shadow map, the camera fill `PointLight`, and one `AmbientLight`); **0 InstancedMesh** (all props/geometry are merged or plain meshes). At 1280×720, after the pooled particle test and extended simulation, the scene traversal count reaches **485 meshes**: the particle pool creates its meshes lazily on first burst (`scene.add(mesh)` up to `MAX_PARTS = 60`), which accounts for the +60 meshes and the +1 geometry / +1 shader program observed after the pool test.

Interpretation:
- Draw calls (≈ 200/frame) and triangles (≈ 7.6 k/frame) are small by browser-game standards. The triangle count is low because walls/floors are merged planes and props are simple boxes/cylinders/spheres.
- The 1280×720 sample shows fewer calls/triangles only because the player/camera had been teleported and the entity had moved to a different room by then; it is not a quality reduction.
- `programs` grows from 10 to 17–18 as shadow/post-FX variants and particle materials are first compiled. After warm-up it stays at 17–18.

---

## 4. Settings toggles verified

| Check | Result |
| --- | --- |
| Low quality sets pixel ratio 0.75 | `pixelRatio = 0.75`, buffer 720 × 405 (pass) |
| Shadows off disables shadow map | `shadowMap = false` (pass) |
| Post-processing toggle off disables composer | `postfx.enabled = false`, `renderer.render` direct path (pass) |
| Low quality triangles ≤ high quality | 6,678 ≤ 7,592 (pass — fewer shadow-pass triangles) |
| Medium uses pixel ratio 1 + 512 px shadows | pass |
| High quality uses pixel ratio 1 on DPR-1 display | pass |
| High quality enables shadows + 3-pass postfx | pass |
| Low quality mean frame cost ≤ 1.06 × high | 52.92 ≤ 94.56 ms (pass) |

---

## 5. Resource hygiene

| Check | Before | After | Result |
| --- | --- | --- | --- |
| Toggle quality/shadows/postfx 4× back and forth (geometries) | 68 | 68 | pass (0 growth) |
| … textures | 19 | 19 | pass (0 growth) |
| … shader programs | 17 | 17 | pass (0 growth, capped ≤ +6) |
| Particle pool: 8 steam bursts + 8 spark bursts | — | 60 meshes total, 49 live | pass (cap 60) |
| Extended simulation (≈ 5 s simulated time / 14.38 s sim clock) — geometries | 68 | 69 | pass (+1, threshold ≤ 2; on-demand FX mesh) |
| … textures | 19 | 19 | pass |
| … shader programs | 17 | 18 | pass |
| Audio voices during play | — | 10 → 24 → 32 → 34 | bounded (tracked soft cap 34, list cap 48) |
| JS heap (`performance.memory`) | 8–12 MB | 14 MB | pass (< 400 MB bound) |
| Console / page errors | — | 0 | pass |
| NaN in player/entity coordinates after extended play | — | none | pass |

The pool test creates 49 live particles (60 total) after 16 burst calls and never exceeds 60. The +1 geometry and +1 shader program after the extended run are the lazily created pooled particle mesh's geometry and particle material being compiled for the first time; they remain constant thereafter (the 1280×720 and post-simulation `readInfo` calls both report 69 geometries and 18 programs).

---

## 6. What the numbers mean (and do not mean)

- **These are software-rendering numbers.** At 960×540 on SwiftShader, the high-quality path runs ~11 fps and low quality ~19 fps. Real GPU hardware (even integrated laptop GPUs) typically renders this scene (≈ 200 draw calls, ≈ 7.6 k triangles, one shadow-casting spot light, 3 cheap post passes) well above 60 fps, but **that claim is an inference, not a measurement from this environment.**
- **Fill rate dominates in software.** Pixel-ratio scaling, shadow-off and composer-off together cut frame cost by ~41 %. Shadow-map resolution (1024 → 512) has no measurable effect within noise, so medium quality is not a meaningful intermediate step under software rendering; it may matter on real GPUs with different bottlenecks.
- **CPU-side game logic was not a bottleneck.** The simulation (entity FSM + BFS on a 25×23 grid + director) advanced 2.95 s of simulated time in 3.0 s wall time during the high-quality gameplay window at ~11 fps (dt clamping at 0.066 s means simulation runs slightly slow only when frames exceed 66 ms).
- **Default quality is "high".** Given headless software numbers, low-end machines should choose Low quality (and optionally disable post-processing). A runtime auto-detect is not implemented (see limitations).
- **No GPU benchmark was run.** See `PERFORMANCE_REPORT.md` limitations in the audit. Recommended follow-up: run `tests/perf.mjs` on target hardware with hardware acceleration enabled and record `gl.renderer` to confirm the GPU path.

## 7. Known performance limitations

1. No hardware-GPU measurements; all figures are SwiftShader CPU-rendered.
2. No mesh instancing; repeated props/particles are individual meshes (239 shadow casters). Instancing could cut draw calls further, not pursued because draw-call counts are already modest.
3. Shadow map resolution changes barely register under software rendering; quality tiers are primarily resolution + shadows on/off + post-processing on/off.
4. No dynamic resolution scaling or automatic quality selection.
5. `performance.memory.usedJSHeapSize` is Chromium-specific and noisy (8–16 MB across windows); it is used only as a coarse leak bound.
6. Post-processing uses 3 passes (Render → Grade → Output); under software rendering at 1280×720 the composer passes are the largest contributor to the 138 ms mean.
