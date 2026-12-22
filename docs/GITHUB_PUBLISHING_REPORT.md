# SUBLEVEL B — GitHub Publishing Report

**Date:** 2026-12-22
**Release:** `sublevel-b@1.1.0`
**Owner:** `connectwithakshayrv` (Akshay R V, GitHub user id 237313255)

> ## STATUS: PENDING EXPLICIT OWNER APPROVAL (gate G1)
> Local repository preparation, verification, packaging and secret scanning are **complete**. **Nothing has been pushed, renamed or published.** The repository, tag and release actions below will run only after explicit owner approval, and this report will be updated with the verified URLs and commit SHA afterwards.

---

## 1. Verified GitHub identity and target repository

| Item | Value |
| --- | --- |
| Authenticated account | `connectwithakshayrv` (`gh auth status`: keyring session, scopes `gist, read:org, repo, workflow`) |
| Existing repository found | `connectwithakshayrv/SUBLEVEL-B` — **Public**, created 2026-12-19T13:04:35Z, **completely empty** (`size: 0`, no branches/commits/tags/releases), default branch `main`, admin permission |
| Proposed target | **`connectwithakshayrv/sublevel-b`** — use the existing empty repository and optionally rename it to lowercase `sublevel-b` (GitHub resolves names case-insensitively; rename is reversible and requires admin) |
| Visibility | **Public** |
| Default branch | `main` |
| Proposed description | *A procedural 3D psychological survival horror game built with Three.js, WebGL and Web Audio API.* |
| Proposed topics | `threejs`, `javascript`, `webgl`, `horror-game`, `survival-horror`, `procedural-generation`, `game-development`, `web-audio-api`, `playwright`, `indie-game` |
| Licence | **MIT** (`LICENSE`, "Copyright (c) 2026 SUBLEVEL B contributors") |

**No existing remote was modified.** The existing empty repository was discovered during Phase 0; it has no content to overwrite. Renaming it to lowercase is optional and will not be done unless included in the owner's approval.

---

## 2. Local repository state

| Item | Value |
| --- | --- |
| Branch | `main` |
| Remote | None yet (`origin` will be added only on approval; HTTPS via `gh` credential helper — no token in chat or repo) |
| Commit history | Initial local commit prepared on `main` (single release commit; see `git log`). No force-push, no history rewriting. |
| Working tree | Clean after commit (ignored artifacts remain on disk: `node_modules/`, `dist/` including `dist/dev` and the release ZIP, `.DS_Store`, test shots, benchmark JSON, legacy probes). |
| Git identity | `Akshay R V` / `237313255+connectwithakshayrv@users.noreply.github.com` |

### Included files (tracked)

- **Runtime/game:** `index.html`, `deploy-config.json` (`{"publicUrl": ""}`), `src/` (12 modules)
- **Build/hosting:** `package.json`, `package-lock.json`, `scripts/package.mjs`, `scripts/build-vercel.mjs`, `vercel.json`, `server.mjs`, `deploy-config.json`
- **CI:** `.github/workflows/ci.yml`
- **Tests:** `tests/run.mjs`, `tests/harness.mjs`, `tests/suites/` (8 suites), `tests/visual_qa.mjs`, `tests/perf_real_gpu.mjs`, `tests/compat_check.mjs`, `tests/safari_probe.mjs`
- **Docs:** `README.md`, `LICENSE`, `docs/` (design docs, Wave 11 reports, deployment audit/reports/guide)
- **Portfolio assets:** `screenshots/` (7 optimised PNGs: `main-menu.png`, `reception.png`, `entity.png`, `entity-enraged.png`, `generator-room.png`, `escape-ending.png`, `settings.png`)
- **Git hygiene:** `.gitignore`

### Excluded/ignored files (not tracked)

- `node_modules/`, `.DS_Store`, `tests/.DS_Store`, `__MACOSX/`
- `dist/` (generated bundle, dev bundle/source map, release ZIP), `vercel-output/`, `.vercel/`, `.vercel-output/`
- `tests/shots/` (raw QA captures), `tests/perf-*.json`, `tests/perf-results.json`, `coverage/`
- Legacy local probes with machine-specific paths: `tests/smoke.mjs`, `tests/kill.mjs`, `tests/live-check.mjs`
- `.env*`, `*.log`, temp/backup/editor files, caches

> `dist/` is **not tracked**: it is fully reproducible from source (`npm run build`), rebuilt by Vercel (`npm run build:vercel`), and distributed as a verified asset on the GitHub Release. The curated `screenshots/` are tracked for the README; raw QA shots and test artifacts are not.

---

## 3. Secret / licence audit summary

| Check | Result |
| --- | --- |
| Credential/secret pattern scan (source, config, scripts, docs, CI, `.gitignore`) | **0 matches** — no API keys, tokens, passwords or private keys |
| `.env*` / secret config files | None |
| Git history scan | No prior commits exist; initial commit will be re-scanned with `git grep` before push |
| Dependencies | `three` 0.187.0 MIT; `esbuild` 0.28.2 MIT; `playwright`/`playwright-core` 1.66.1 Apache-2.0 — all compatible with MIT distribution |
| Project licence | MIT (`LICENSE`), preserved |
| External assets/fonts | None shipped (fully procedural art/audio; system fonts only rendered client-side for PNG share cards) |
| Screenshots | Game-UI only, inspected, metadata stripped, no personal data |
| Runtime requests/telemetry | None (no analytics, no backend, no third-party requests) |
| Production bundle | No debug hooks, no source maps, no hardcoded localhost URL (verified by production suite, 33 checks) |

---

## 4. Verification results (final publication build, 2026-12-22)

```text
npm test
  director-unit             38 passed   0 failed
  core                      40 passed   0 failed
  settings-accessibility    44 passed   0 failed
  hide-lore                 49 passed   0 failed
  director-entity-audio     69 passed   0 failed
  performance               26 passed   0 failed
  wave11-release           116 passed   0 failed
  production                33 passed   0 failed
  TOTAL 415 passed, 0 failed in 188.8s   (exit code 0)
```

- **Playwright Chromium:** 161.0.8219.4 headless, SwiftShader (software rasteriser).
- **Production bundle:** `dist/bundle.js` — 721,313 bytes (704.4 KiB), SHA-256 `77de22aeb0ebd584d6d5206f67009d864a8cbb98dff176bc258d9d38c65f0148`.
- **Static export:** `npm run build:vercel` → `vercel-output/` with 3 files, all validation checks passing.
- **Release ZIP:** `dist/sublevel-b-1.1.0.zip` (deterministic STORED, 58 entries, ~1.6 MB), verified with `unzip -t` (no errors), forbidden-path scan (0 matches) and a clean-extraction smoke test (`server.mjs` served `/`, `index.html`, `dist/bundle.js` and `deploy-config.json` with 200; dev bundle/source/server/package returned 404; encoded traversal 400; served bundle hash matched `77de22…`). Exact byte size and SHA-256 are printed by `npm run package` and recorded in the release asset metadata / delivery report (a ZIP cannot contain its own hash).
- **Visual QA (Wave 11 RC build):** 36/36 screenshots, 41/41 assertions, 0 console errors.
- **Human validation:** playtest **PENDING — 0 participants**; headphone listening **NOT PERFORMED** (not claimed as done).
- **Browser coverage:** Chrome 159 + Brave 159 (macOS, real GPU, Wave 11 probes), automated Chromium 161 headless; Safari/Firefox/Edge/Windows/Linux/mobile/touch untested.

---

## 5. Planned publication actions (on approval)

1. Confirm repository name: keep `SUBLEVEL-B` or rename existing empty repo to lowercase `sublevel-b` (owner choice).
2. Add remote `origin` (HTTPS) and push `main` **without force**:
   `git push -u origin main`
3. Verify remote state: branch `main`, commit SHA matches local `HEAD`, repository public and rendered README/screenshots.
4. Update repo metadata: description + topics listed in §1.
5. Check for existing tags/releases (`git tag -l`, `gh release list`) — none expected.
6. Create annotated tag `v1.1.0`, push tag, create GitHub Release:
   - **Title:** `SUBLEVEL B v1.1.0 — First Public Release`
   - **Body:** overview, feature list, verified tech stack, build/test evidence (415/415), known limitations, human-validation status (pending/not performed), browser coverage gaps, download/install instructions, controls, licence.
   - **Asset:** verified `dist/sublevel-b-1.1.0.zip`.
7. Verify release page shows the asset, title, notes and tag; record repo/release URLs and commit SHA in this report and README (README only after verified publication).
8. Watch GitHub Actions CI on the pushed `main` commit; record actual result/status (never claim a passing CI run before it exists).

---

## 6. Post-publication record (to be filled after approval)

| Field | Value |
| --- | --- |
| Repository URL | _Pending approval (G1)_ |
| Default branch | `main` (planned) |
| Latest commit SHA | _Pending commit/push_ |
| CI status | _Pending first workflow run_ |
| Release URL | _Pending publication (G2)_ |
| Release ZIP asset | _Pending publication — verified local ZIP ready_ |
| Publication timestamp | _Pending_ |

---

## 7. Related documents

- [`GITHUB_VERCEL_DEPLOYMENT_AUDIT.md`](GITHUB_VERCEL_DEPLOYMENT_AUDIT.md) — Phase 0 audit and decisions
- [`PRODUCTION_HOSTING_GUIDE.md`](PRODUCTION_HOSTING_GUIDE.md) — repository, CI, Vercel, rollback and update procedures
- [`VERCEL_DEPLOYMENT_REPORT.md`](VERCEL_DEPLOYMENT_REPORT.md) — Vercel export verification and deployment record (PENDING G3)
- [`WAVE_11_RELEASE_READINESS.md`](WAVE_11_RELEASE_READINESS.md) — release verification evidence
