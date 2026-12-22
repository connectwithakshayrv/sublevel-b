# SUBLEVEL B — GitHub Publishing Report

**Date:** 2026-12-22
**Release:** `sublevel-b@1.1.0`
**Owner:** `connectwithakshayrv` (Akshay R V, GitHub user id 237313255 / node id `U_kgDODiUc5w`)

> ## STATUS: PUBLISHED — repository is live; tag + release publication recorded in §6
> Owner approval for gate G1 was granted and the prepared repository was published as
> **`connectwithakshayrv/sublevel-b`** on 2026-12-22. The initial public commit is
> `565b87e8fd53699072ed2361573e6b2f06f6dcf68309936b58fe0614bc54a138`. Publication used ordinary
> pushes to `main`; no force-push, history rewrite or existing-release overwrite was performed.

---

## 1. Published GitHub repository

| Item | Verified value |
| --- | --- |
| Repository URL | **https://github.com/connectwithakshayrv/sublevel-b** |
| Owner | `connectwithakshayrv` (Akshay R V) |
| Visibility | **Public** |
| Default branch | **`main`** |
| Created | 2026-12-19T13:04:35Z (existing empty repository, renamed to lowercase before publication) |
| Description | *A procedural 3D psychological survival horror game built with Three.js, WebGL and Web Audio API.* |
| Topics | `game-development`, `horror-game`, `indie-game`, `javascript`, `playwright`, `procedural-generation`, `survival-horror`, `threejs`, `web-audio-api`, `webgl` |
| Licence | **MIT** (`LICENSE`, "Copyright (c) 2026 SUBLEVEL B contributors") |
| Remote | `origin` → `https://github.com/connectwithakshayrv/sublevel-b.git` (HTTPS; no token in repository, CI or chat) |

The pre-existing empty public repository was renamed from `SUBLEVEL-B` to `sublevel-b` before the
first push. It contained no commits, branches, tags or releases, so no published history or asset
was overwritten.

---

## 2. Public commit history (2026-12-22)

All commits below are on `origin/main`. The first commit is the verified v1.1.0 release source;
later commits contain the keyboard-operable settings fix and CI/test-harness stabilisation for slow
software-rendered Linux runners. No runtime rendering, physics, AI, Director or audio behaviour was
changed by the CI-stabilisation commits.

| Commit | Subject |
| --- | --- |
| `565b87e8fd53699072ed2361573e6b2f06f6dcf68309936b58fe0614bc54a138` | Release v1.1.0 — first public release |
| `8f95e477127d15054d4ce3ede723e6d7e696b828d021a8035a00ec65cfef93f7` | Stabilize CI on software-rendered Linux runners |
| `b8b5e6895acb631a33367396d6ca7be2aeed01812e55c212b69c1955b4793cbd` | Harden test suites for slow software-rendered CI runners |
| `2ecb741bc091ada223e6262c3b87745bd21cc0c0b8d627904c9af34453675e44` | Allow keyboard operation of settings controls |
| `1d69d6039b57f197960e226e79684ebf8f79ebf253e930ced29766e5d7a9258e` | Wait for slow frames in note-prompt and leak checks |
| `3e103c746659656e402a9d0f491c8d48375b780d657c4c4e03ce7a33ae6013e6` | Wait on real frames for prompts, movement, rooms and resizes in tests |
| `93c066de788d4f56719c27e023c053c4aa15d28ab882bb150009a7b63291e975` | Harden remaining frame-dependent test waits for slow CI runners |
| `6605bb654f0b4d49a622965861d81ba7d36b98f6476ff0f13a1b9e38f488ff81` | Fix duplicate frame-wait helper in wave11 suite |
| `496de7c7711fadb4c2baf48c16f829ef82308d9402ba6f82f58f1fe6f891e2bf` | Wait for locker camera height in hide test |
| `8680db2400c017456840cffadb72631e4a71bfb0244cd0a7b2b614949b1fbfbb` | Document verified publication, deployment and CI results — **tag `v1.1.0`** |

---

## 3. Secret / licence audit summary

| Check | Result |
| --- | --- |
| Credential/secret pattern scan (source, config, scripts, docs, CI, `.gitignore`) | **0 matches** — no API keys, tokens, passwords or private keys |
| `.env*` / secret config files | None |
| Published Git history | Initial release commit and subsequent test/documentation commits re-scanned before push; no credential exposure found |
| Dependencies | `three` 0.187.0 MIT; `esbuild` 0.28.2 MIT; `playwright`/`playwright-core` 1.66.1 Apache-2.0 — all compatible with MIT distribution |
| Project licence | MIT (`LICENSE`), preserved |
| External assets/fonts | None shipped (fully procedural art/audio; system fonts only rendered client-side for PNG share cards) |
| Screenshots | Game-UI only, inspected, metadata stripped, no personal data |
| Runtime requests/telemetry | None (no analytics, no backend, no third-party requests) |
| Production bundle | No debug hooks, no source maps, no hardcoded localhost URL (verified by production suite, 33 checks) |

---

## 4. Final verification results (publication source, 2026-12-22)

```text
npm test
  director-unit             38 passed   0 failed
  core                      40 passed   0 failed
  settings-accessibility    47 passed   0 failed
  hide-lore                 49 passed   0 failed
  director-entity-audio     69 passed   0 failed
  performance               26 passed   0 failed
  wave11-release           116 passed   0 failed
  production                33 passed   0 failed
  TOTAL 418 passed, 0 failed in 205.0s   (exit code 0)
```

- **Playwright Chromium:** 161.0.8219.4 headless, SwiftShader (software rasteriser).
- **Production bundle:** `dist/bundle.js` — 721,345 bytes (704.4 KiB), SHA-256 `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89`.
- **Static export:** `npm run build:vercel` → `vercel-output/` with exactly 3 files and all validation checks passing.
- **Live production verification:** **72 / 72 checks passed** against `https://sublevel-b.vercel.app` on 2026-12-22 (details: [`VERCEL_DEPLOYMENT_REPORT.md`](VERCEL_DEPLOYMENT_REPORT.md)).
- **Visual QA (Wave 11 RC build):** 36/36 screenshots, 41/41 assertions, 0 console errors.
- **Human validation:** playtest **PENDING — 0 participants**; headphone listening **NOT PERFORMED** (not claimed as done).
- **Browser coverage:** Chrome 159 + Brave 159 (macOS, real GPU, Wave 11 probes), automated Chromium 161 headless; Safari/Firefox/Edge/Windows/Linux/mobile/touch untested.

The bundle hash differs from the earlier 2026-12-22 publication candidate (`77de22ae…`, 721,313 B)
only through commit `2ecb741` (keyboard operation of settings controls). The later commits in §2
change tests/harnesses only. Performance, visual-QA and real-browser measurements remain attributed
to the 2026-12-21 RC bundle `bd64a5b1…`; see `WAVE_11_RELEASE_READINESS.md` §10.

---

## 5. CI history (`.github/workflows/ci.yml`)

GitHub Actions runs on push/PR/dispatch with `ubuntu-latest`, Node 22, Playwright Chromium and system
dependencies, then `npm run build`, the full 8-suite `npm test`, and `npm run build:vercel`. The
workflow has `contents: read`, no secrets and **no deploy step**.

| Run | Commit | Result | Duration | Notes |
| --- | --- | --- | --- | --- |
| `50979830544` | `565b87e8…` | failure | — | Initial Linux/SwiftShader timing failures |
| `50981248315` | `8f95e477…` | failure | 7m0s | 324/415; software-renderer timing flakes |
| `50983328497` | `b8b5e689…` | failure | 5m0s | 413/415; note-prompt and leak-baseline flakes |
| `50983946066` | `2ecb741b…` | failure | 7m50s | 414/418; four additional slow-frame test waits |
| `50986535234` | `3e103c74…` | **success** | 9m44s | **First green CI run** after frame-driven prompt/movement/room/resize waits |
| `50986858099` | `93c066de…` | failure | 7m25s | Test-only duplicate `waitFrames` binding in `wave11-release`; fixed immediately |
| `50993139778` | `6605bb65…` | **success** | 8m27s | Full 418-check gate passed on Linux after the duplicate-helper fix |
| `50994069071` | `496de7c7…` | **success** | 10m14s | Locker-camera frame wait; full 418-check gate passed on Linux |
| `50995951780` | `8680db24…` | **success** | 6m47s | Documentation/publication update; full CI gate passed on the tagged release source |

The early failures were caused by fixed wall-clock waits in tests on Linux runners rendering through
SwiftShader at roughly 1.7–5.2 fps. The fixes are test-only: prompts, player movement, room discovery,
encounter latches, resize handling, audio-listener updates and restart leaks now wait for real
simulation/animation frames or observable state instead of short fixed delays.

---

## 6. Tag and GitHub Release record

Release publication uses an annotated tag and a GitHub Release attached to the final publication
source. The deterministic public URLs are:

- Release: `https://github.com/connectwithakshayrv/sublevel-b/releases/tag/v1.1.0`
- ZIP asset: `https://github.com/connectwithakshayrv/sublevel-b/releases/download/v1.1.0/sublevel-b-1.1.0.zip`

**Execution status: COMPLETED on 2026-12-22.**

| Field | Verified value |
| --- | --- |
| Annotated tag | `v1.1.0` |
| Tag target commit | `8680db2400c017456840cffadb72631e4a71bfb0244cd0a7b2b614949b1fbfbb` |
| Release title | `SUBLEVEL B v1.1.0 — First Public Release` |
| Release URL | https://github.com/connectwithakshayrv/sublevel-b/releases/tag/v1.1.0 |
| ZIP asset | https://github.com/connectwithakshayrv/sublevel-b/releases/download/v1.1.0/sublevel-b-1.1.0.zip |
| Asset size | 1,706,616 bytes (58 files) |
| Asset SHA-256 | `971cb3a2545de7657da5e918eddf3a7cb72d03a6dfb16f5d62c198a4c15ae9e4` |
| GitHub asset digest | `sha256:971cb3a2545de7657da5e918eddf3a7cb72d03a6dfb16f5d62c198a4c15ae9e4` |
| Download verification | The public asset was downloaded again; size, SHA-256 and `unzip -t` matched the local ZIP |
| Local ZIP verification | `npm run package` → `unzip -t` clean; forbidden-entry scan 0 matches; clean extraction served by `server.mjs` with 200/404/400/CSP/bundle-hash checks passing |
| Release-source CI | `50995951780` on `8680db24…` — **success**, 6m47s |

No existing tag or release was present before creation, and no published release or asset was
overwritten.

Before creating anything, `git tag -l` and `gh release list` were checked; no existing `v1.1.0` tag or
release was present. The release ZIP is rebuilt from the final source immediately before upload and is
verified with `unzip -t`, a forbidden-path scan and a clean-extraction smoke test.

---

## 7. Related documents

- [`GITHUB_VERCEL_DEPLOYMENT_AUDIT.md`](GITHUB_VERCEL_DEPLOYMENT_AUDIT.md) — Phase 0 audit and decisions
- [`PRODUCTION_HOSTING_GUIDE.md`](PRODUCTION_HOSTING_GUIDE.md) — repository, CI, Vercel, rollback and update procedures
- [`VERCEL_DEPLOYMENT_REPORT.md`](VERCEL_DEPLOYMENT_REPORT.md) — Vercel export verification and deployment record
- [`WAVE_11_RELEASE_READINESS.md`](WAVE_11_RELEASE_READINESS.md) — release verification evidence