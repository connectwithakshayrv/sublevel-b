# SUBLEVEL B — Vercel Deployment Report

**Date:** 2026-12-22
**Release:** `sublevel-b@1.1.0`

> ## STATUS: LOCAL EXPORT VERIFIED — PRODUCTION DEPLOYMENT PENDING OWNER APPROVAL (gate G3)
> `npm run build:vercel` builds and validates the static export locally. **No Vercel project has been created, linked or deployed yet.** The live URL, deployment ID and post-deployment verification results below will be filled in only after explicit owner approval and actual verification of the live site.

---

## 1. Account & plan (verified at audit)

| Item | Value |
| --- | --- |
| Vercel CLI | 69.6.1 (native) |
| Authenticated user | `connectwithakshayrv` (`vercel whoami`) |
| Team | `connectwithakshayrv-4088s-projects` |
| Plan | **hobby** |
| Existing projects / deployments | 0 / 0 |

**Plan fit:** Hobby is restricted to personal, non-commercial use. Intended use is a **personal portfolio demo** for SUBLEVEL B — no ads, payments or commercial distribution. This fits Hobby. If the project becomes commercial, stop and move to an owner-approved paid plan or alternative host. No plan change or payment will be made without explicit permission.

---

## 2. Build configuration

| Setting | Value |
| --- | --- |
| Git repository | `sublevel-b` (pending GitHub publication — G1) |
| Production branch | `main` |
| Root Directory | `./` (repository root) |
| Framework Preset | **Other** — encoded as `"framework": null` in `vercel.json` (Vercel's schema has no `"other"` enum value) |
| Install Command | `npm ci` |
| Build Command | `npm run build:vercel` (`npm run build && node scripts/build-vercel.mjs`) |
| Output Directory | `vercel-output` (3 runtime files only) |
| Deployment method | Preferred: Vercel GitHub integration. Fallback (only if approved): CLI `vercel link --yes` + `vercel deploy --prod`. |
| Environment variables / secrets | None required |

`vercel.json` (committed at repository root) declares the same install/build/output settings, framework `null`, and security headers. `npm run build:vercel` fails if the wiring or required headers are missing.

---

## 3. Static export (`scripts/build-vercel.mjs`)

`npm run build:vercel` recreates `vercel-output/` from scratch with Node `fs`/`path` only (cross-platform, no macOS-only commands) and validates every file:

| Export file | Size | SHA-256 |
| --- | ---: | --- |
| `index.html` | 24,162 B | `b258b37d286005b9eb38d8eaa615baacda6f02a6bcfa4c992478357944f39e3c` |
| `deploy-config.json` | 22 B | `316b69e4a333480112b354661295c76e980e4413d84c2bf34c227746e9cb438c` |
| `dist/bundle.js` | 721,313 B | `77de22aeb0ebd584d6d5206f67009d864a8cbb98dff176bc258d9d38c65f0148` |

Bundle size: 704.4 KiB minified. `deploy-config.json` exported content:

```json
{
  "publicUrl": ""
}
```

### Validations enforced by the export script (passing)

- Required inputs exist and are non-empty; export path is restricted to `<repo>/vercel-output`.
- Production bundle contains no debug/test hooks (`window.__game`, `__benchEmit`, `__DEV_HOOKS__`, `renderer`/`scene`/`camera` globals), no source-map reference.
- `index.html` loads only `./dist/bundle.js` as a module script, contains no inline script, no unsafe local paths, and every local `src`/`href` reference resolves inside `vercel-output/`.
- `deploy-config.json` is a JSON object with a string `publicUrl`; empty or a valid public `http(s)` URL; loopback/LAN/`.local` rejected; output normalised and round-trip checked.
- `vercel.json` wiring verified (`framework: null`, `installCommand: npm ci`, `buildCommand: npm run build:vercel`, `outputDirectory: vercel-output`) and required headers present (`Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`).
- Output allowlist: only `index.html`, `deploy-config.json`, `dist/bundle.js` and any genuinely required `assets/` or `dist/assets/` files (currently none — the build is fully procedural). Any `src/`, `tests/`, `docs/`, `node_modules/`, `.git/`, `.vercel/`, `server.mjs`, manifests, env files, maps, archives, logs, symlinks, dotfiles or unsafe paths cause a hard failure.
- No exported directory contains source, tests, docs, credentials or dev bundles; `vercel-output/` is gitignored.

### Security headers (`vercel.json`, all paths)

- `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`
- `Cross-Origin-Resource-Policy: same-origin`
- `Cache-Control: no-cache`

The CSP mirrors `server.mjs`; inline styles are required by the single-file UI, while scripts remain restricted to `'self'`. WebGL, Web Audio, canvas/blob share cards and data-URI favicon remain permitted.

---

## 4. Runtime URL handling

- `effectivePublicUrl(configured, origin)` in `src/share.js`, wired into `src/main.js` on `deploy-config.json` load:
  1. configured valid public URL → canonical base;
  2. otherwise the actual deployed origin, when it is a public http(s) origin;
  3. loopback/private/LAN/`.local`/non-http(s) → `''` (local dev remains functional and never advertises localhost).
- On a Vercel deployment with `publicUrl: ""`, share text links and Daily Challenge links automatically use the live deployment origin. Challenge links preserve `seed`, `difficulty`, `nb` and `sr`.
- Tests: 4 `effectivePublicUrl` / origin-challenge assertions in `wave11-release` (116 passed) and 1 production-bundle check that no hardcoded localhost URL exists (33 passed).

---

## 5. Pending actions after approval (G3)

1. Confirm Hobby plan use remains personal/non-commercial.
2. Publish GitHub repository first (G1), then create/link Vercel project `sublevel-b` (GitHub integration preferred; or CLI link with owner approval).
3. Apply settings from §2 (Production Branch `main`, Root `./`, Framework Other, `npm ci`, `npm run build:vercel`, `vercel-output`).
4. Trigger production deployment from `main`; record deployment ID, build log result, and production URL.
5. Run the full post-deployment live verification checklist (`PRODUCTION_HOSTING_GUIDE.md` §9) on the live HTTPS URL.
6. Update README (live demo link), `GITHUB_PUBLISHING_REPORT.md` / this report with verified URLs and results, then make a follow-up commit.

---

## 6. Post-deployment verification (Phase 9) — NOT YET RUN

| Check | Status |
| --- | --- |
| HTTPS active, valid certificate | **Pending deployment** |
| Homepage loads, title `SUBLEVEL B — horror` | **Pending deployment** |
| No 404s for `index.html`, `dist/bundle.js`, `deploy-config.json` | **Pending deployment** |
| Game starts (`ENTER THE DARK`), WebGL 2 context active, HUD shown | **Pending deployment** |
| Flashlight toggles, mouse look works, movement/sprint work | **Pending deployment** |
| Web Audio unlocks after user gesture without errors | **Pending deployment** |
| Settings open/persist; reduced flashing/subtitles work | **Pending deployment** |
| Battery drains; fuse pickup increments; breaker/power flow works | **Pending deployment** |
| Creature freezes in beam, enrages after power; hiding/breath works | **Pending deployment** |
| Pause/resume, restart/quit-to-title work | **Pending deployment** |
| Sharing uses actual deployed HTTPS URL (not localhost) | **Pending deployment** |
| Daily Challenge link retains seed/difficulty/modifiers and recreates run | **Pending deployment** |
| No critical console/page errors | **Pending deployment** |
| Desktop viewport (1440×900) + mobile viewport (390×844) UI check | **Pending deployment** |
| Deployed response headers match §3 | **Pending deployment** |
| Deployed `vercel-output` file check (3 files, prod bundle hash matches) | **Pending deployment** |

**Mobile note:** a mobile-viewport UI/responsiveness check is required; mobile gameplay compatibility is **not** claimed unless separately verified.

---

## 7. Deployment record (to be filled after approval)

| Field | Value |
| --- | --- |
| Vercel project name | _Pending approval (G3)_ — planned `sublevel-b` |
| Production URL | _Pending deployment and verification_ |
| Deployment ID | _Pending_ |
| Build output path | `vercel-output/` (validated locally: 3 files) |
| Live verification summary | _Pending_ |
| Rollback target/notes | See `PRODUCTION_HOSTING_GUIDE.md` §11 (`vercel rollback` / dashboard promote; Git revert) |

---

## 8. Related documents

- [`GITHUB_VERCEL_DEPLOYMENT_AUDIT.md`](GITHUB_VERCEL_DEPLOYMENT_AUDIT.md)
- [`GITHUB_PUBLISHING_REPORT.md`](GITHUB_PUBLISHING_REPORT.md)
- [`PRODUCTION_HOSTING_GUIDE.md`](PRODUCTION_HOSTING_GUIDE.md)
- [`WAVE_11_RELEASE_READINESS.md`](WAVE_11_RELEASE_READINESS.md)
