# SUBLEVEL B — GitHub Publication & Vercel Deployment Audit

**Date:** 2026-12-22
**Release:** `sublevel-b@1.1.0` · **Owner account:** `connectwithakshayrv` (Akshay R V, GitHub user id 237313255)
**Scope:** prepare the existing v1.1.0 game for public GitHub publication and Vercel static deployment as a professional portfolio project — without rewriting the game, changing its visual identity, or publishing anything before explicit owner approval.

> **Status:** Phase 0 audit and local preparation were completed first. Owner approval was then
> granted for GitHub publication (G1) and the Vercel production deployment (G3). The public
> repository is live at **https://github.com/connectwithakshayrv/sublevel-b**, the production demo is
> live at **https://sublevel-b.vercel.app**, and the live site passed **72 / 72** post-deployment
> browser/HTTP checks on 2026-12-22. The `v1.1.0` annotated tag and GitHub Release were published
> from commit `8680db2400c017456840cffadb72631e4a71bfb0244cd0a7b2b614949b1fbfbb`; exact release
> execution and asset verification are recorded in `GITHUB_PUBLISHING_REPORT.md`.

---

## 1. Environment (independently verified)

| Item | Verified value | Command |
| --- | --- | --- |
| OS / arch | macOS (darwin), Apple arm64 (Mac14,2, Apple M2), macOS 27.2.1 | `sw_vers`, `sysctl` |
| Node.js / npm | v22.23.4 / 10.9.9 | `node --version`, `npm --version` |
| GitHub CLI | `gh version 2.108.0` | `gh --version` |
| GitHub auth | **Authenticated**: account `connectwithakshayrv` (keyring), scopes `gist, read:org, repo, workflow` | `gh auth status`, `gh api user` |
| Existing GitHub repository | `connectwithakshayrv/SUBLEVEL-B` was **PUBLIC**, created `2026-12-19T13:04:35Z`, `size: 0`, default branch `main`, **no branches, commits, tags or releases** at audit | `gh api repos/connectwithakshayrv/SUBLEVEL-B` |
| Vercel CLI | `Vercel CLI 69.6.1 (native)` | `vercel --version` |
| Vercel auth | **Authenticated**: `vercel whoami` → `connectwithakshayrv` | `vercel whoami` |
| Vercel account | Team `connectwithakshayrv-4088s-projects`, plan **hobby**; 0 projects/deployments at audit, then project `sublevel-b` created after approval | `vercel teams ls`, `vercel project ls`, `vercel ls` |
| Git repository | Locally initialised on branch **`main`**; remote added and pushed only after approval | `git status`, `git log`, `git remote -v` |
| Git identity | `Akshay R V` / `237313255+connectwithakshayrv@users.noreply.github.com` | `git config user.name/email` |
| `.gitignore` | Ignores `node_modules/`, `dist/`, `vercel-output/`, `.vercel/`, `.vercel-output/`, `tests/shots/`, `tests/perf-*.json`, `coverage/`, legacy probes, `.env*`, OS/editor/temp junk, `*.log` | `cat .gitignore` |
| `.vercel/` link dir | Created after approval for project `sublevel-b`; ignored by Git | `ls .vercel` |
| `.env*` files | None | `find` |

Both CLIs were already authenticated through their own keyring sessions. No interactive authentication
or tokens were required. No tokens or passwords were requested, displayed, committed or stored in the
repository or chat.

---

## 2. Published project state (verified)

- **Repository:** `connectwithakshayrv/sublevel-b`, Public, default branch `main`, MIT licence, description and topics set. Initial public commit: `565b87e8fd53699072ed2361573e6b2f06f6dcf68309936b58fe0614bc54a138`.
- **Production URL:** **https://sublevel-b.vercel.app**; Vercel project `sublevel-b`, project ID `prj_6HX6duIKDiDvC63ks0QYU1ZFxYlW`, production branch `main`.
- **Latest verified production deployment:** `dpl_EatXu82T4oBGadH3g16zha3cWqeQ` (docs-only source `8680db2…`); the initial runtime deployment for `2ecb741…` was `dpl_FQyuHSKY6ZfTadmnpcamLQZiwcQu`. All were READY and aliased to production, serving the same verified 3-file export.
- **Entry/runtime:** `index.html` loads only `./dist/bundle.js` as an ES module, with inline CSS and an inline data-URI favicon; no inline scripts, no third-party URLs. The game is 100 % procedural.
- **Source:** 12 modules under `src/` (`main`, `map`, `world`, `entity`, `ai/navigation`, `horror/HorrorDirector`, `audio`, `postfx`, `textures`, `face`, `settings`, `share`).
- **Build architecture:** `npm run build` → minified production bundle; `npm run build:dev` → test bundle with hooks; `npm test` runs both builds then 8 suites; `npm run package` writes the deterministic release ZIP; `npm run build:vercel` builds and exports the validated static site.
- **Dependencies (locked):** `three` 0.187.0 (MIT, runtime), `esbuild` 0.28.2 (MIT, dev), `playwright` 1.66.1 (Apache-2.0, dev).
- **Final production bundle:** `dist/bundle.js` — **721,345 bytes** (704.4 KiB), SHA-256 `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89`. The live bundle hash matched this local export.
- **Static export:** exactly 3 files — `index.html` (24,162 B), `deploy-config.json` (22 B), `dist/bundle.js` (721,345 B); total 745,529 B.
- **Tests:** final local gate **418 / 418** across 8 suites — director-unit 38, core 40, settings-accessibility 47, hide-lore 49, director-entity-audio 69, performance 26, wave11-release 116, production 33. The exact final timing and run history are in `GITHUB_PUBLISHING_REPORT.md`.
- **Live verification:** **72 / 72 checks passed** against the production URL on 2026-12-22, including TLS/security headers, desktop gameplay, challenge-link navigation, fuse pickup, creature/death/share flow and mobile layout.
- **Human validation still open:** human playtest **PENDING — 0 participants**; human headphone listening **NOT PERFORMED**. Safari/Firefox/Edge/Windows/Linux/mobile/touch gameplay remain untested. These labels are preserved in the README and reports.

---

## 3. Secret, credential & privacy audit

- **Pattern scan of the working tree** (excluding `node_modules/`, `dist/`, `.git/`, `tests/shots/`): API keys, tokens, passwords, private-key blocks, AWS/Google/Slack-style credentials and credential assignments → **0 matches**.
- **Config/env:** no `.env*` files, no committed `.vercel/`, no CI secrets, no credentials in `vercel.json`, `package.json`, `deploy-config.json` (`{"publicUrl": ""}`) or workflow files.
- **Git history:** the initial release commit and subsequent publication/CI commits were scanned before push. No credential exposure was found. Publication used normal pushes; no force-push or history rewrite was used.
- **Assets/screenshots:** the game ships no external assets; curated `screenshots/*.png` are game-UI captures, visually inspected, stripped of PNG metadata and contain no personal information.
- **Runtime network surface:** no analytics, telemetry, CDN, third-party requests or backend. The production bundle contains no hardcoded localhost URL.
- **Screenshot evidence:** seven optimised 1280×720 PNGs in `screenshots/`: `main-menu.png`, `reception.png`, `entity.png`, `entity-enraged.png`, `generator-room.png`, `escape-ending.png`, `settings.png`.

---

## 4. Findings and how they were resolved

| # | Finding | Resolution |
| --- | --- | --- |
| 1 | Git repository initially had no commits/remotes; `.gitignore` needed to cover generated output, env files, logs and legacy probes | `.gitignore` in place; local `main` initialised; `dist/`, `vercel-output/`, `.vercel/`, test shots, benchmarks and legacy probes ignored; curated `screenshots/` tracked. |
| 2 | A public repository already existed: `connectwithakshayrv/SUBLEVEL-B`, completely empty | After approval it was renamed to lowercase `sublevel-b` and used as the public repository. It contained no published content to overwrite. |
| 3 | Share/challenge links had no URL when `deploy-config.json` ships empty | Added `effectivePublicUrl(configured, origin)` in `src/share.js`, used on config load in `src/main.js`: configured canonical public URL wins; otherwise the public page origin; loopback/LAN/`.local` rejected. Live challenge links use `https://sublevel-b.vercel.app` and retain seed/difficulty/modifiers. |
| 4 | Vercel cannot use local `server.mjs` | Added `scripts/build-vercel.mjs` + `npm run build:vercel` and root `vercel.json`. The live Vercel project uses the same install/build/output settings and serves only the 3-file export. |
| 5 | Test harness had a hardcoded macOS Playwright cache path default | `tests/harness.mjs` uses `CHROMIUM_PATH` only when explicitly set and probes `http://127.0.0.1:<port>/` for server readiness. |
| 6 | CI workflow absent | Added `.github/workflows/ci.yml`: Ubuntu, Node 22, Playwright Chromium with system deps, build, full tests, Vercel export validation, failure-log artifact, `contents: read`, **no deploy step**. |
| 7 | README was engineering-doc style; no portfolio screenshots | Rewritten as a portfolio README with live demo/repository status, screenshots, mechanics, AI/Director, architecture, verified stack, tests, performance, controls, release information, limitations and human-validation gaps. |
| 8 | Linux CI rendered through SwiftShader at ~1.7–5.2 fps, causing fixed-wait test flakes | Added frame-driven waits for prompts, movement, room discovery, encounter latches, resizes, locker camera height, audio-listener updates and restart leaks. First green CI run: `50986535234` on `3e103c74…`. |
| 9 | Vercel account on Hobby plan (personal, non-commercial only) | Deployment is a personal portfolio demo with no ads/payments/commercial distribution. No plan change or payment was made. |
| 10 | Legacy probes (`tests/smoke.mjs`, `kill.mjs`, `live-check.mjs`) contain local macOS paths | Left untouched; ignored, excluded from the release ZIP and not part of `npm test`. |

---

## 5. Publication architecture (actual)

```text
GitHub (public source of truth)                         Vercel (public web layer, Hobby)
┌──────────────────────────────────────────────┐        ┌─────────────────────────────────────┐
│ connectwithakshayrv/sublevel-b (main)        │        │ Project: sublevel-b                 │
│  src/ tests/ docs/ scripts/ screenshots/     │ push   │  install:  npm ci                   │
│  index.html server.mjs deploy-config.json    │──────▶ │  build:    npm run build:vercel     │
│  package.json package-lock.json              │        │  output:   vercel-output/ (3 files) │
│  vercel.json .gitignore .github/workflows/ci │        │  framework: Other (null)            │
│  README.md LICENSE                           │        │  prod branch: main; PR previews     │
│  Actions CI: build + 418 checks + export     │        │  CSP + security headers             │
│  Release: tag v1.1.0 + verified ZIP asset    │        │  https://sublevel-b.vercel.app      │
└──────────────────────────────────────────────┘        └─────────────────────────────────────┘
```

- **CI never deploys.** Vercel builds from Git; failed builds do not replace production.
- **Immutable release history:** no force-push, no history deletion, no overwrite of existing releases/tags.
- **Update workflow:** edit → `npm test` → `npm run build:vercel` → commit → push → CI + Vercel auto-deploy → live verification (see `PRODUCTION_HOSTING_GUIDE.md`).
- **Rollback:** Vercel dashboard promote/rollback or `vercel rollback <deployment>` (CLI 69.6.1 syntax verified); Git `revert` commit.

---

## 6. Approval gates (executed)

| Gate | Action | Status |
| --- | --- | --- |
| **G1** | Rename the empty public repository and push the prepared source to `connectwithakshayrv/sublevel-b`; publish tag + GitHub Release `v1.1.0` with the verified ZIP | **APPROVED AND EXECUTED** — repository live; `v1.1.0` tag and Release published with verified ZIP |
| **G3** | Create/link Vercel project `sublevel-b` and perform the production deployment (Hobby, personal non-commercial portfolio use) | **APPROVED AND EXECUTED** — https://sublevel-b.vercel.app live and verified 72/72 |

No operation beyond the approved scope was performed. No secrets were added and no plan was changed.

---

## 7. Related documents

- [`GITHUB_PUBLISHING_REPORT.md`](GITHUB_PUBLISHING_REPORT.md)
- [`VERCEL_DEPLOYMENT_REPORT.md`](VERCEL_DEPLOYMENT_REPORT.md)
- [`PRODUCTION_HOSTING_GUIDE.md`](PRODUCTION_HOSTING_GUIDE.md)
- [`WAVE_11_RELEASE_READINESS.md`](WAVE_11_RELEASE_READINESS.md) (§10 publication update)
- [`WAVE_11_SECURITY_AND_RELEASE_AUDIT.md`](WAVE_11_SECURITY_AND_RELEASE_AUDIT.md)