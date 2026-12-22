# SUBLEVEL B — GitHub Publication & Vercel Deployment Audit

**Date:** 2026-12-22
**Release:** `sublevel-b@1.1.0` · **Owner account:** `connectwithakshayrv` (Akshay R V, GitHub user id 237313255)
**Scope:** prepare the existing v1.1.0 game for public GitHub publication and Vercel static deployment as a professional portfolio project — without rewriting the game, changing its visual identity, or publishing anything before explicit owner approval.

> **Status:** Phase 0 audit and all local preparation are **complete and verified**. GitHub publication (rename/push/release) and the Vercel production deployment are **PENDING explicit owner approval** (gates G1/G2 and G3). No remote was modified and nothing was deployed when this audit was written.

---

## 1. Environment (independently verified)

| Item | Verified value | Command |
| --- | --- | --- |
| OS / arch | macOS (darwin), Apple arm64 (Mac14,2, Apple M2), macOS 27.2.1 | `sw_vers`, `sysctl` |
| Node.js / npm | v22.23.4 / 10.9.9 | `node --version`, `npm --version` |
| GitHub CLI | `gh version 2.108.0` | `gh --version` |
| GitHub auth | **Authenticated**: account `connectwithakshayrv` (keyring), scopes `gist, read:org, repo, workflow` | `gh auth status`, `gh api user` |
| Existing GitHub repository | `connectwithakshayrv/SUBLEVEL-B` — **PUBLIC**, created `2026-12-19T13:04:35Z`, `size: 0`, default branch `main`, **no branches, commits, tags or releases**, description null, topics empty, licence null. Owned by the authenticated account (admin). | `gh api repos/connectwithakshayrv/SUBLEVEL-B` |
| Vercel CLI | `Vercel CLI 69.6.1 (native)` | `vercel --version` |
| Vercel auth | **Authenticated**: `vercel whoami` → `connectwithakshayrv` | `vercel whoami` |
| Vercel account | Team `connectwithakshayrv-4088s-projects`, plan **hobby**, **0 projects**, **0 deployments** at audit | `vercel teams ls`, `vercel project ls`, `vercel ls` |
| Git repository | Initialised locally on branch **`main`**; **no commits and no remotes at audit time** | `git status`, `git log`, `git remote -v` |
| Git identity | `Akshay R V` / `237313255+connectwithakshayrv@users.noreply.github.com` | `git config user.name/email` |
| `.gitignore` | Present; ignores `node_modules/`, `dist/`, `vercel-output/`, `.vercel/`, `.vercel-output/`, `tests/shots/`, `tests/perf-*.json`, `coverage/`, legacy probes, `.env*`, OS/editor/temp junk, `*.log` | `cat .gitignore` |
| `.vercel/` link dir | None yet (no project linked) | `ls .vercel` |
| `.env*` files | None | `find` |

Both CLIs are already authenticated through their own keyring sessions; **no interactive authentication or tokens are required** from the user. No tokens or passwords were requested, displayed or stored in the repository or chat.

---

## 2. Project state (verified)

- **Entry/runtime:** `index.html` loads only `./dist/bundle.js` as an ES module, with inline CSS and an inline data-URI favicon; no inline scripts, no third-party URLs. The game is 100 % procedural — `src/` imports no image/audio/font/JSON assets; `assets/` is empty; the only runtime fetch is `./deploy-config.json` (`cache: 'no-store'`).
- **Source:** 12 modules under `src/` (`main`, `map`, `world`, `entity`, `ai/navigation`, `horror/HorrorDirector`, `audio`, `postfx`, `textures`, `face`, `settings`, `share`).
- **Build architecture:** `npm run build` → minified `dist/bundle.js` (`__DEV_HOOKS__=false`, no source map); `npm run build:dev` → `dist/dev/bundle.js` + map (`__DEV_HOOKS__=true`, tests only); `npm run build:all` → both; `npm test` runs both builds then 8 suites; `npm run package` writes a deterministic STORED `dist/sublevel-b-1.1.0.zip`; `npm run build:vercel` (new) builds production and exports `vercel-output/`.
- **Dependencies (locked):** `three` 0.187.0 (MIT, runtime), `esbuild` 0.28.2 (MIT, dev), `playwright` 1.66.1 (Apache-2.0, dev).
- **Licence:** project `LICENSE` is MIT ("Copyright (c) 2026 SUBLEVEL B contributors"). Dependency licences are compatible with MIT distribution; no bundled third-party assets or fonts exist.
- **Final publication bundle:** `dist/bundle.js` — **721,313 bytes** (704.4 KiB), SHA-256 `77de22aeb0ebd584d6d5206f67009d864a8cbb98dff176bc258d9d38c65f0148`. (The 2026-12-21 RC bundle was 721,218 bytes / `bd64a5b1…`; see `WAVE_11_RELEASE_READINESS.md` §10.)
- **Release ZIP:** rebuilt with `npm run package` after the publication changes — deterministic STORED archive, **58 entries**, ~1.6 MB; excludes dev artifacts, test shots, benchmarks, legacy probes, repository-only metadata and screenshots.
- **Tests (final run 2026-12-22, exit 0):** **415 passed, 0 failed in 188.8 s** — director-unit 38, core 40, settings-accessibility 44, hide-lore 49, director-entity-audio 69, performance 26, wave11-release 116, production 33.
- **Human validation still open:** human playtest **PENDING — 0 participants**; human headphone listening **NOT PERFORMED**. Safari/Firefox/Edge/Windows/Linux/mobile/touch remain untested. These labels are preserved in the README and reports.

---

## 3. Secret, credential & privacy audit (pre-publication)

- **Pattern scan of the working tree** (excluding `node_modules/`, `dist/`, `.git/`, `tests/shots/`): API keys, tokens, passwords, private-key blocks, AWS/Google/Slack-style credentials and credential assignments → **0 matches**.
- **Config/env:** no `.env*` files, no `.vercel/`, no CI secrets, no credentials in `vercel.json`, `package.json`, `deploy-config.json` (`{ "publicUrl": "" }`) or workflow files.
- **Git history:** no commits existed at audit; the planned initial commit is the first history and will be scanned again before push. (No historical credential exposure is possible.)
- **Assets/screenshots:** game ships no external assets; the curated `screenshots/*.png` are game-UI captures, visually inspected, stripped of PNG metadata (`pngquant --strip`) and contain no personal information.
- **Runtime network surface:** no analytics, telemetry, CDN, third-party requests or backend. The production bundle's only URL-like string is the XHTML namespace `http://www.w3.org/1999/xhtml`; it contains no hardcoded localhost URL (asserted by the production suite).
- **Screenshot evidence:** seven optimised 1280×720 PNGs (~3.2 MB total) in `screenshots/`: `main-menu.png`, `reception.png`, `entity.png`, `entity-enraged.png`, `generator-room.png`, `escape-ending.png`, `settings.png`.

---

## 4. Findings and how they were resolved

| # | Finding | Resolution |
| --- | --- | --- |
| 1 | Git repository had no commits/remotes; `.gitignore` needed to cover generated output, env files, logs and legacy probes | `.gitignore` in place; local `main` initialised; `dist/` deliberately **not tracked** (fully reproducible from source; shipped as GitHub Release asset and rebuilt by Vercel); `.vercel/`, `vercel-output/`, test artifacts and legacy local probes ignored; curated `screenshots/` tracked. |
| 2 | A public repository already existed: `connectwithakshayrv/SUBLEVEL-B`, completely empty | **Not modified.** Proposal at approval gate G1: use this repository and optionally rename it to lowercase `sublevel-b` for consistency with the package/release naming; owner decision required before any rename or push. |
| 3 | Share/challenge links had no URL when `deploy-config.json` ships empty; deployed origin should be usable without fabricating a domain and without ever showing localhost | Added `effectivePublicUrl(configured, origin)` in `src/share.js`, used on config load in `src/main.js`: configured canonical public URL wins; otherwise the public page origin; loopback/LAN/`.local` rejected. Challenge links retain `seed`, `difficulty`, `nb`, `sr`. Covered by 4 new `wave11-release` checks. |
| 4 | Vercel cannot use local `server.mjs`; a validated static export and headers were required | Added `scripts/build-vercel.mjs` (Node fs only, cross-platform) + `npm run build:vercel`, and root `vercel.json` (`framework: null` = Other, `installCommand: npm ci`, `buildCommand: npm run build:vercel`, `outputDirectory: vercel-output`, CSP matching `server.mjs`, security headers, `Cache-Control: no-cache`). Export contains exactly 3 runtime files. |
| 5 | Test harness had a hardcoded macOS Playwright cache path default | `tests/harness.mjs` now uses `CHROMIUM_PATH` only when explicitly set, otherwise Playwright's installed Chromium; server readiness probes `http://127.0.0.1:<port>/` to match `server.mjs`'s bind address on Linux CI. Playwright Chromium 161.0.8219.4 installed and full suite re-run: 415/415. |
| 6 | CI workflow absent | Added `.github/workflows/ci.yml`: push/PR/`workflow_dispatch`, `ubuntu-latest`, Node 22 + npm cache, `npm ci`, Playwright Chromium + system deps, `npm run build`, `npm test`, `npm run build:vercel`, failure-log artifact upload, `contents: read`, **no deploy step**. |
| 7 | README was engineering-doc style; no portfolio screenshots | Rewritten as a portfolio README with hero image, screenshots, honest placeholders for demo/release/trailer/CI, mechanics, AI/Director, architecture, verified stack, tests, performance, controls, release info, limitations and human-validation gaps. Curated optimised screenshots added under `screenshots/`. |
| 8 | Docs needed for publication/deployment/approval flow | Created `GITHUB_PUBLISHING_REPORT.md`, `VERCEL_DEPLOYMENT_REPORT.md`, `PRODUCTION_HOSTING_GUIDE.md`; updated this audit, the README, and the Wave 11 docs for the final bundle hash/test counts. |
| 9 | Vercel account on Hobby plan (personal, non-commercial only) | Audit confirms no ads/payments/commercial use — personal portfolio demo fits Hobby. Commercial use would require a paid plan or alternative host; **no plan change/payment** will be made without explicit owner approval. |
| 10 | Legacy probes (`tests/smoke.mjs`, `kill.mjs`, `live-check.mjs`) contain local macOS paths | Left on disk untouched; added to `.gitignore`, still excluded from the release ZIP and not part of `npm test`. |

---

## 5. Publication architecture

```text
GitHub (public source of truth)                         Vercel (public web layer, Hobby)
┌──────────────────────────────────────────────┐        ┌─────────────────────────────────────┐
│ connectwithakshayrv/sublevel-b (main)        │        │ Project: sublevel-b                 │
│  src/ tests/ docs/ scripts/ screenshots/     │ push   │  install:  npm ci                   │
│  index.html server.mjs deploy-config.json    │──────▶ │  build:    npm run build:vercel     │
│  package.json package-lock.json              │        │  output:   vercel-output/ (3 files) │
│  vercel.json .gitignore .github/workflows/ci │        │  framework: Other (null)            │
│  README.md LICENSE                           │        │  prod branch: main; PR previews     │
│  Actions CI: build + 415 checks + export     │        │  CSP + security headers             │
│  Release: tag v1.1.0 + verified ZIP asset    │        │  Production URL verified post-deploy│
└──────────────────────────────────────────────┘        └─────────────────────────────────────┘
```

- **CI never deploys.** Vercel builds from Git; failed builds do not replace production.
- **Immutable release history:** no force-push, no history deletion, no overwrite of existing releases/tags; repo rename/push requires approval.
- **Update workflow:** edit → `npm test` → `npm run build:vercel` → commit → push → CI + Vercel auto-deploy → live verification (see `PRODUCTION_HOSTING_GUIDE.md`).
- **Rollback:** Vercel dashboard promote/rollback or `vercel rollback <deployment>` (CLI 69.6.1 syntax verified); Git `revert` commit.

---

## 6. Approval gates

| Gate | Action | Status |
| --- | --- | --- |
| **G1** | Rename (optional) and push the prepared repository to public GitHub (`connectwithakshayrv/sublevel-b`, visibility Public, branch `main`); publish tag + **GitHub Release `v1.1.0`** with the verified ZIP | **PENDING explicit owner approval** |
| **G3** | Create/link Vercel project `sublevel-b` and perform the **production deployment** (Hobby, personal non-commercial portfolio use) | **PENDING explicit owner approval** |

Everything up to and including local build, tests, packaging, static export validation, secret scan, screenshots and documentation is **complete**. No operation past these gates has been performed.

---

## 7. Related documents

- [`GITHUB_PUBLISHING_REPORT.md`](GITHUB_PUBLISHING_REPORT.md)
- [`VERCEL_DEPLOYMENT_REPORT.md`](VERCEL_DEPLOYMENT_REPORT.md)
- [`PRODUCTION_HOSTING_GUIDE.md`](PRODUCTION_HOSTING_GUIDE.md)
- [`WAVE_11_RELEASE_READINESS.md`](WAVE_11_RELEASE_READINESS.md) (§10 publication update)
- [`WAVE_11_SECURITY_AND_RELEASE_AUDIT.md`](WAVE_11_SECURITY_AND_RELEASE_AUDIT.md)
