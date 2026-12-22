# SUBLEVEL B — Production Hosting Guide (GitHub + Vercel)

**Applies to:** `sublevel-b@1.1.0`
**Architecture:** GitHub is the public source of truth; GitHub Actions runs the CI gate; Vercel builds the repository from source and serves a validated static export (`vercel-output/`).
**Current public source:** https://github.com/connectwithakshayrv/sublevel-b (default branch `main`)
**Current production URL:** https://sublevel-b.vercel.app (verified live on 2026-12-22; 72/72 checks passed)

> **No credentials in this document.** Authentication uses the existing `gh` / `vercel` CLI keyring sessions. Never paste tokens into the repository, CI files, docs or chat.

---

## 1. How production hosting works

```text
GitHub repository (public, default branch main)
  ├─ .github/workflows/ci.yml   → npm ci → Playwright Chromium → build → npm test → build:vercel (no deploy)
  ├─ vercel.json                → install/build/output/headers configuration
  └─ source + tests + docs
           │ push to main (or Vercel Git integration / approved CLI deploy)
           ▼
Vercel project (Hobby, personal non-commercial portfolio demo)
  install: npm ci
  build:   npm run build:vercel   (= npm run build && node scripts/build-vercel.mjs)
  output:  vercel-output/
             ├─ index.html
             ├─ deploy-config.json
             └─ dist/bundle.js
  headers: CSP + security headers from vercel.json
           ▼
Production URL (HTTPS) — verified after each production deployment
```

- CI **never deploys**. Vercel's GitHub integration builds and deploys from the repository (or an approved `vercel deploy --prod` CLI deploy is used for the initial publication). A failed build never replaces the live deployment.
- Only `vercel-output/` is public. `src/`, `tests/`, `docs/`, `node_modules/`, `server.mjs`, dev bundles, maps, package manifests and repository metadata are never copied into the export.
- `server.mjs` remains the local development server and is **not** used by Vercel.

---

## 2. Prerequisites

| Requirement | Notes |
| --- | --- |
| GitHub account with admin rights to the repository | Authenticated locally with `gh auth status` |
| Vercel account on the **Hobby** plan | Hobby is for **personal, non-commercial** projects. This deployment is a personal portfolio demo: no ads, payments or commercial distribution. Commercial use requires a paid Vercel plan or another host; never upgrade or accept charges without owner approval. |
| Node.js 22+ and npm | Matches CI (`node-version: 22`) and local verification (Node 22.23.4 / npm 10.9.9) |
| Vercel CLI (optional) | Only needed for CLI deployment/rollback; the Vercel dashboard works without it. Verified with Vercel CLI 69.6.1. |
| GitHub CLI (optional) | Used for repo metadata, releases and remote checks |

No environment variables or repository secrets are required: the game is fully client-side, has no backend and makes no network calls.

---

## 3. One-time GitHub publication (executed 2026-12-22)

The empty pre-existing public repository `connectwithakshayrv/SUBLEVEL-B` was renamed to
`connectwithakshayrv/sublevel-b` and used as the public source. It contained no commits, branches,
tags or releases before publication.

1. The authenticated account was `connectwithakshayrv`; target repository name **`sublevel-b`**, visibility **Public**, default branch **`main`**.
2. The prepared local `main` branch was pushed **without force**:
   ```bash
   git remote add origin https://github.com/connectwithakshayrv/sublevel-b.git
   git push -u origin main
   ```
   Initial public commit: `565b87e8fd53699072ed2361573e6b2f06f6dcf68309936b58fe0614bc54a138`.
3. Repository description and topics were set with `gh repo edit`; the resulting topics are
   `game-development`, `horror-game`, `indie-game`, `javascript`, `playwright`,
   `procedural-generation`, `survival-horror`, `threejs`, `web-audio-api`, `webgl`.
4. The `v1.1.0` annotated tag and GitHub Release were created from the verified source
   (`8680db2400c017456840cffadb72631e4a71bfb0244cd0a7b2b614949b1fbfbb`) with the freshly rebuilt
   `dist/sublevel-b-1.1.0.zip`. Existing tags/releases were checked first; none were overwritten.
   Execution details and downloaded-asset verification are recorded in `GITHUB_PUBLISHING_REPORT.md`.

For a future version, repeat the same pattern with a new tag/version. Never force-push published
history or replace an existing release asset.

---

## 4. CI (`.github/workflows/ci.yml`)

Triggers: push to `main`, pull requests targeting `main`, and `workflow_dispatch`.

Steps (Ubuntu runner, Node 22, npm cache):

1. `actions/checkout`
2. `actions/setup-node` with `node-version: 22`, `cache: npm`
3. `npm ci`
4. `npx playwright install --with-deps chromium`
5. `npm run build`
6. `npm test` — all 8 suites, no skipped suites, no suppressed console errors
7. `npm run build:vercel` — validates the static export
8. On failure: uploads the full logs (`install`, Playwright install, build, test, Vercel export) as a workflow artifact

The workflow has `contents: read` permissions, no secrets, and no deploy step. Test logs are teed to files so failures are preserved for artifact upload.

---

## 5. Vercel project configuration

### 5.1 Git integration (actual project configuration)

The live project is **`sublevel-b`** (project ID `prj_6HX6duIKDiDvC63ks0QYU1ZFxYlW`) in team
`connectwithakshayrv-4088s-projects` on the Hobby plan. It is connected to
`connectwithakshayrv/sublevel-b`, uses production branch `main`, and serves
**https://sublevel-b.vercel.app**. The local `.vercel/` link directory is ignored by Git.

To recreate the same configuration on another account or repository:

1. Sign in to Vercel as the repository owner.
2. **Add New… → Project → Import Git Repository** and select the published repository.
3. Project settings:

   | Setting | Value |
   | --- | --- |
   | Project name | `sublevel-b` |
   | Framework Preset | **Other** (`vercel.json` encodes this as `"framework": null`; Vercel's schema has no `"other"` enum value) |
   | Root Directory | `./` (repository root) |
   | Install Command | `npm ci` |
   | Build Command | `npm run build:vercel` |
   | Output Directory | `vercel-output` |
   | Production Branch | `main` |

4. Deploy. `vercel.json` in the repository root carries the same build settings plus the security headers; the dashboard values above must match it.
5. Automatic behavior after import:
   - Pushes to `main` create **production deployments**.
   - Pull requests targeting `main` create **preview deployments** (they are not the production URL).
   - If **Root Directory** or **Framework Preset** is ever changed away from the values above, the build/export is misconfigured; revert to the table.

### 5.2 CLI setup / fallback deployment

The initial project creation and Git connection were performed from the CLI after approval:

```bash
vercel whoami
vercel link --yes
vercel git connect
```

This wrote the ignored local `.vercel/` project link and connected project `sublevel-b` to the public
GitHub remote. Later pushes to `main` deployed automatically. For an emergency or approved manual
production deployment from an already-verified working tree, run from the repository root:

```bash
vercel whoami                       # confirm account
vercel link --yes                   # create/link project sublevel-b (writes .vercel/, gitignored)
vercel deploy --prod                # build with vercel.json and publish production
```

To connect the linked project to GitHub from the CLI:

```bash
vercel git connect                  # connects the linked project to the current git remote
```

Only use CLI deployment when the repository has already been published (or the deployment source is intentionally the local working tree). Always run `npm test` and `npm run build:vercel` locally first.

### 5.3 Required project-level check

Vercel's **Hobby** plan is non-commercial. Before any deployment, confirm the intended use is still the personal portfolio demo. If the project is monetised or used commercially, stop and migrate to a paid plan or another host with owner approval.

---

## 6. The static export (`npm run build:vercel`)

`scripts/build-vercel.mjs` (cross-platform, Node `fs`/`path` only — no macOS-only commands):

1. Requires `dist/bundle.js`, `index.html` and `deploy-config.json`.
2. Refuses to export if `dist/bundle.js` contains debug/test hooks, `__DEV_HOOKS__`, source-map references or debug globals.
3. Validates `index.html`: single external module script `./dist/bundle.js`, no inline scripts (CSP `script-src 'self'`), no unsafe local paths, and every local `src`/`href` reference resolves inside the export.
4. Validates/normalises `deploy-config.json` (`publicUrl` must be empty or a public `http(s)` URL; loopback/LAN/`.local` URLs are rejected).
5. Validates `vercel.json` wiring (`framework: null`, `installCommand: "npm ci"`, `buildCommand: "npm run build:vercel"`, `outputDirectory: "vercel-output"`, required security headers present).
6. Safely removes and recreates **only** `<repo>/vercel-output` and copies:
   - `index.html`
   - validated `deploy-config.json`
   - `dist/bundle.js`
   - any genuinely required runtime assets from `assets/` or `dist/assets/` (currently none — the game is fully procedural)
7. Fails on: missing inputs, unsafe paths, symlinks, dotfiles, missing referenced assets, forbidden files in the export (`src/`, `tests/`, `docs/`, `node_modules/`, `server.mjs`, manifests, env files, maps, zip/log files, `.git/`, `.vercel/`).
8. Prints the file list, byte sizes, SHA-256 hashes and the resolved `publicUrl` setting.

---

## 7. Security headers (`vercel.json`)

All paths receive:

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `Cross-Origin-Resource-Policy` | `same-origin` |
| `Cache-Control` | `no-cache` |

Notes:

- The CSP matches `server.mjs`. `style-src` allows `'unsafe-inline'` because `index.html` embeds its stylesheet; there are **no inline scripts**. Images allow `data:` and `blob:` (inline favicon and locally rendered share-card canvas); media allows `blob:`; connections are limited to `'self'`.
- MIME types for `.html`, `.js` and `.json` are handled by Vercel's static file serving; `nosniff` prevents MIME sniffing.
- The game loads only `./dist/bundle.js` and `./deploy-config.json`; it makes no third-party requests. `connect-src 'self'` is therefore compatible with gameplay, WebGL and Web Audio.
- If headers are changed, re-run `npm run build:vercel` (it asserts the required headers exist) and re-check the deployed response headers.

---

## 8. Public URL & sharing behaviour

`deploy-config.json` ships as:

```json
{ "publicUrl": "" }
```

Runtime rule (`effectivePublicUrl(configured, location.origin)` in `src/share.js`):

1. If `deploy-config.json` contains a valid public `http(s)` URL, that canonical URL wins.
2. Otherwise the game uses its **actual deployed origin** (`location.origin`) — so a Vercel production URL automatically powers share links and Daily Challenge links.
3. Loopback (`localhost`, `127.0.0.1`, `::1`), private LAN (`10/8`, `172.16/12`, `192.168/16`, link-local), `.local` and non-http(s) values are rejected. Local development therefore never advertises localhost as a public URL.

Challenge links preserve the run configuration: `?challenge=1&seed=<n>&difficulty=normal|nightmare|hardcore[&nb=1][&sr=1]`. The seed drives both Director and entity RNGs. After any deployment, verify that the link shown in a run uses the live HTTPS origin and that opening it restores the same seed/difficulty/modifiers.

### Using a custom domain / canonical URL

1. Add the domain in Vercel → Project → Settings → Domains and complete DNS.
2. Either leave `publicUrl` empty (links use the deployment's active origin) or set an explicit canonical base:
   ```json
   { "publicUrl": "https://your-domain.example/" }
   ```
   Subpaths and query strings are allowed; fragments are stripped. Invalid/loopback values fail `npm run build:vercel`.
3. Commit and redeploy. Do not hardcode a deployment URL into source code.

---

## 9. Post-deployment verification (required for every production release)

> **Executed for the current production deployment on 2026-12-22: 72 / 72 checks passed, 0 failed.**
> The full evidence is recorded in `docs/VERCEL_DEPLOYMENT_REPORT.md` §6. The temporary browser driver
> is gitignored under `tests/shots/` and is not part of the shipped test suite.

Run against the **live HTTPS URL** (not localhost), and record actual results in `docs/VERCEL_DEPLOYMENT_REPORT.md`:

1. HTTPS active and certificate valid; response includes the security headers from §7.
2. Homepage loads with title `SUBLEVEL B — horror`; no 404s for `index.html`, `dist/bundle.js`, `deploy-config.json`.
3. Title → **ENTER THE DARK** starts the run; WebGL 2 context is created; HUD is visible.
4. Flashlight toggles (`F`), mouse look works (pointer lock or drag-look fallback), movement/sprint work.
5. Audio unlocks after a user gesture (click/start) with no console error.
6. Settings open from pause/title; reduced-flashing/subtitles persist across reload.
7. Flashlight battery drains over time; picking up a fuse increments `FUSES`; breaker/power flow works; creature freezes in beam and enrages after power; hide/breath handling works.
8. Pause/resume (`Esc`/`P`) and restart/quit-to-title behave correctly.
9. Result screen → share text/link uses the **actual deployed HTTPS URL** (never localhost); challenge link retains `seed`, `difficulty`, `nb`, `sr` and reopening it recreates the run configuration.
10. Zero critical console errors/page errors.
11. Desktop viewport (e.g. 1440×900) renders correctly; mobile viewport (e.g. 390×844) shows responsive title/UI without breaking layout. **Mobile gameplay compatibility is not claimed** unless separately verified.
12. `vercel-output/` content check: only `index.html`, `deploy-config.json`, `dist/bundle.js`; production bundle contains no debug hooks or `localhost` URLs.

If any check fails: fix the root cause, re-run `npm test` and `npm run build:vercel`, redeploy, and repeat verification. Never mark deployment complete based on a build log alone.

---

## 10. Update workflow (after publication)

1. Edit source/tests/docs locally.
2. Run the full gate:
   ```bash
   npm test
   npm run build:vercel
   npm run package       # only when cutting a release; ZIP must be rebuilt after any file change
   ```
3. Commit with a clear message; push `main` (never force-push, never rewrite published history).
4. GitHub Actions CI must pass on the push/PR.
5. Vercel automatically builds and deploys `main` to production (or preview for PRs). Watch the deployment status; failed builds are reported in the Vercel dashboard and do not replace the current production deployment.
6. Repeat §9 verification on the live URL; update reports/README links only after verification.
7. For a new version: bump version in `package.json` (and `package-lock.json`), rebuild, retest, repackage, tag, and create a new GitHub Release with the new verified ZIP. Never overwrite a published release asset; publish a new version instead.

---

## 11. Rollback & incident recovery

**Vercel (fastest):**

- Dashboard → Project → **Deployments** → select the last known-good production deployment → **Promote to Production** / instant rollback.
- CLI equivalents:
  ```bash
  vercel ls                             # list deployments
  vercel promote <deployment-url-or-id> # promote a known-good deployment to production
  vercel rollback <deployment-url-or-id> # roll back to a previous deployment
  ```
- CLI syntax verified against Vercel CLI 69.6.1 (`vercel promote --help`, `vercel rollback --help`); requires an authenticated session with project access.

**Git:**

- Revert the offending commit on `main` (`git revert <sha>`), push; Vercel rebuilds from the corrected source. Do not force-push or delete history.

**GitHub Release:**

- If an attached ZIP is wrong, keep the tag immutable and publish a corrected patch release (`v1.1.1`) or clearly document the replacement; never silently overwrite a released asset without owner approval.

---

## 12. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Vercel build fails with missing `dist/bundle.js` | Build command not running `npm run build:vercel` or output directory wrong | Check dashboard settings match §5.1 and `vercel.json` is committed |
| 404 on `/dist/bundle.js` | Output directory points at repo root instead of `vercel-output` | Set Output Directory to `vercel-output` |
| CSP blocks script/style | Inline script added to `index.html`, or header edited | Keep the single external module script; run `npm run build:vercel` |
| Share links omit a URL on production | `deploy-config.json` malformed or blocked from loading | Verify it returns `{"publicUrl":""}` or a valid canonical URL; no-store fetch is used |
| Local dev shows no link | Expected: localhost/127.0.0.1 are rejected as public URLs | Test sharing on the deployed HTTPS origin or via unit tests |
| `npm run build:vercel` fails with “debug/test hooks” | `dist/bundle.js` was built with dev hooks or stale artifacts | Run `npm run build` (production) and retry |
| CI browser launch fails | Playwright Chromium/system deps missing | Confirm the workflow runs `npx playwright install --with-deps chromium`; the test harness uses `CHROMIUM_PATH` only when explicitly set |
| Vercel URL asks for login | Deployment protection enabled on the project/preview | Production deployment should be public; check Project → Settings → Deployment Protection and confirm with owner |
| Hobby limits / commercial use | Hobby plan is non-commercial only | Stop; obtain owner approval for a paid plan or alternative host |

---

## 13. Related documents

- [`GITHUB_VERCEL_DEPLOYMENT_AUDIT.md`](GITHUB_VERCEL_DEPLOYMENT_AUDIT.md) — Phase 0 audit and decisions
- [`GITHUB_PUBLISHING_REPORT.md`](GITHUB_PUBLISHING_REPORT.md) — GitHub publication record and approval status
- [`VERCEL_DEPLOYMENT_REPORT.md`](VERCEL_DEPLOYMENT_REPORT.md) — export manifest, deployment record, live verification results
- [`WAVE_11_RELEASE_READINESS.md`](WAVE_11_RELEASE_READINESS.md) — release candidate verification evidence
