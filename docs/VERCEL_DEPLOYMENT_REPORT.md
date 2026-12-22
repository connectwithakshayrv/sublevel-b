# SUBLEVEL B — Vercel Deployment Report

**Date:** 2026-12-22
**Release:** `sublevel-b@1.1.0`

> ## STATUS: DEPLOYED AND LIVE-VERIFIED
> Owner approval for gate G3 was granted. Vercel project **`sublevel-b`** is connected to
> **`connectwithakshayrv/sublevel-b`**, deploys `main` to production, and serves
> **https://sublevel-b.vercel.app**. The live HTTPS site passed the full post-deployment verification
> checklist on 2026-12-22: **72 / 72 checks passed, 0 failed**.

---

## 1. Account, plan & project (verified)

| Item | Value |
| --- | --- |
| Vercel CLI | 69.6.1 (native) |
| Authenticated user | `connectwithakshayrv` (`vercel whoami`) |
| Team | `connectwithakshayrv-4088s-projects` |
| Plan | **hobby** |
| Project name | **`sublevel-b`** |
| Project ID | `prj_6HX6duIKDiDvC63ks0QYU1ZFxYlW` |
| Git connection | `connectwithakshayrv/sublevel-b`; production branch `main` |
| Local link | `.vercel/` (ignored by Git; no credentials committed) |
| Environment variables / secrets | None |

**Plan fit:** Hobby is restricted to personal, non-commercial use. This is a personal portfolio demo
with no ads, payments or commercial distribution. No plan change or payment was made or is required.

---

## 2. Build configuration

| Setting | Value |
| --- | --- |
| Framework Preset | **Other** — encoded as `"framework": null` in `vercel.json` |
| Root Directory | `./` (repository root) |
| Install Command | `npm ci` |
| Build Command | `npm run build:vercel` (`npm run build && node scripts/build-vercel.mjs`) |
| Output Directory | `vercel-output` (3 runtime files only) |
| Production Branch | `main` |
| Deployment trigger | Push to `main` (Vercel Git integration); PRs create previews |
| Deployment protection | Production URL is publicly reachable; no login challenge observed |

`vercel.json` (committed at repository root) declares the same settings and security headers.
`npm run build:vercel` fails if the wiring, export manifest or required headers are invalid.

---

## 3. Static export (`scripts/build-vercel.mjs`)

The exported production manifest is stable across the test-only commits after `2ecb741`:

| Export file | Size | SHA-256 |
| --- | ---: | --- |
| `index.html` | 24,162 B | `b258b37d286005b9eb38d8eaa615baacda6f02a6bcfa4c992478357944f39e3c` |
| `deploy-config.json` | 22 B | `316b69e4a333480112b354661295c76e980e4413d84c2bf34c227746e9cb438c` |
| `dist/bundle.js` | 721,345 B | `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89` |

Total export: **745,529 bytes** across exactly 3 files. Bundle size: 704.4 KiB minified.
`deploy-config.json` content:

```json
{
  "publicUrl": ""
}
```

The live files were fetched over HTTPS and their SHA-256 hashes matched this local export manifest.
The bundle contains no debug/test hooks and no hardcoded localhost URL.

### Validations enforced by the export script (passing)

- Required inputs exist and are non-empty; export path is restricted to `<repo>/vercel-output`.
- Production bundle contains no debug/test hooks (`window.__game`, `__benchEmit`, `__DEV_HOOKS__`, `renderer`/`scene`/`camera` globals), no source-map reference.
- `index.html` loads only `./dist/bundle.js` as a module script, contains no inline script, no unsafe local paths, and every local `src`/`href` reference resolves inside `vercel-output/`.
- `deploy-config.json` is a JSON object with a string `publicUrl`; empty or a valid public `http(s)` URL; loopback/LAN/`.local` rejected; output normalised and round-trip checked.
- `vercel.json` wiring verified (`framework: null`, `installCommand: npm ci`, `buildCommand: npm run build:vercel`, `outputDirectory: vercel-output`) and required headers present.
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

All headers were observed on the live HTTPS response. Vercel also returned
`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.

---

## 4. Production deployments

| Field | Value |
| --- | --- |
| Production URL | **https://sublevel-b.vercel.app** |
| Initial verified runtime deployment (`2ecb741`) | `dpl_FQyuHSKY6ZfTadmnpcamLQZiwcQu` — READY, aliased to production |
| Latest production deployment (`8680db2`, docs-only) | `dpl_EatXu82T4oBGadH3g16zha3cWqeQ` — READY, build duration 6s |
| Runtime bundle served | `47a8d81c…` (721,345 B), unchanged by test-only and docs-only commits |
| Build output path | `vercel-output/` |
| Failed-build behaviour | Vercel retains the previous production deployment; CI never deploys |

The final source commits after `2ecb741` contain test/harness and documentation changes only. Their
Vercel builds reproduce the same 3-file export and hashes; the live production alias continued to
serve the verified bundle. The latest docs-only deployment (`8680db2…`) was again READY and the live
`index.html`, `deploy-config.json` and `dist/bundle.js` hashes were re-fetched and matched the
manifest above.

---

## 5. Runtime URL handling

- `effectivePublicUrl(configured, origin)` in `src/share.js`, wired into `src/main.js` on `deploy-config.json` load:
  1. configured valid public URL → canonical base;
  2. otherwise the actual deployed origin, when it is a public http(s) origin;
  3. loopback/private/LAN/`.local`/non-http(s) → `''` (local dev remains functional and never advertises localhost).
- On this Vercel deployment with `publicUrl: ""`, share text links and Daily Challenge links use the live origin `https://sublevel-b.vercel.app`. This was verified on the live death report and copied clipboard text.
- Challenge links preserve `seed`, `difficulty`, `nb` and `sr`; reopening the emitted link restored seed `424242`, Normal difficulty, No Batteries and Speedrun in a fresh live page.

---

## 6. Live production verification (2026-12-22)

The complete checklist in `PRODUCTION_HOSTING_GUIDE.md` §9 was executed against the live HTTPS URL.
The temporary browser script lives in gitignored `tests/shots/` and is not part of the shipped suite.

### Result

| Phase | Result |
| --- | --- |
| HTTP / TLS / headers / exposure | **Passed** — 19 checks |
| Desktop browser gameplay (1440×900) | **Passed** — 22 checks |
| Challenge link, navigation, fuse, creature, death and sharing | **Passed** — 25 checks |
| Mobile viewport layout (390×844) | **Passed** — 6 checks |
| **Total** | **72 passed, 0 failed** |

### HTTP / TLS / exposure

- `GET /` → HTTP 200; homepage title `SUBLEVEL B — horror`; live `index.html` hash matched the local export.
- TLS certificate authorized; negotiated protocol TLS 1.3 (`TLS_AES_128_GCM_SHA256`).
- CSP and all configured security headers matched `vercel.json`; `Cache-Control: no-cache`; HSTS present.
- `index.html` contained no inline script.
- `GET /dist/bundle.js` → 200, `application/javascript; charset=utf-8`, 721,345 B, SHA-256 `47a8d81c…`; no debug hooks.
- `GET /deploy-config.json` → 200, valid `{"publicUrl":""}` and matching hash.
- 18 forbidden source/docs/dev/secret paths returned clean 404s.
- `/index.html/` normalised to the unchanged 24,162 B homepage; traversal/null-byte probes were rejected; `POST /` returned 405.

### Desktop browser (Chromium 161.0.8219.4, new headless, SwiftShader)

- Title screen rendered with records/options; production page exposed no debug globals and loaded only the production bundle.
- **ENTER THE DARK** started gameplay; HUD appeared.
- Web Audio context was absent before the gesture and reached `running` after a real click (sample rate 48 kHz), with no console error.
- WebGL 2 context was active, not lost, and remained alive after simulation frames (1440×900 drawing buffer).
- Real pointer lock was requested and acquired; mouse movement changed camera yaw. The drag-look fallback was not needed in this run but remains covered by automated tests.
- Flashlight battery drained during play; `F` turned the light off, drain stopped, and `F` again restored drain.
- `P` froze the simulation; **KEEP GOING** resumed it; **RESTART RUN** reset position/yaw/battery/HUD; **QUIT TO TITLE** returned to title and retained records.
- Settings controls updated live, persisted to `localStorage`, survived page reload, and Escape closed the panel. The publication bundle’s keyboard settings guard was exercised on the live site.
- Desktop context finished with **zero console/page/network errors**.

### Challenge, navigation, creature and sharing

- Challenge URL `?challenge=1&seed=424242&difficulty=normal&nb=1&sr=1` set the expected title options and run configuration.
- No-Batteries mode hid all 5 pickup batteries; the run started with normal battery and a dormant entity.
- Real keyboard navigation reached and opened the lobby door `(4,6)`, crossed the main hallway, reached and opened Ward 3 door `(13,6)`, entered Ward 3 and reached fuse 1 with prompt `[E] TAKE FUSE`.
- `E` picked up fuse 1; HUD changed to `FUSES 1 / 5`; the story message appeared and the entity woke.
- Entity state progressed through active hunt states (`hunting` → `attacking`) and caught the stationary player; death screen appeared after the jumpscare.
- Death report showed 1/5 fuses, time and challenge badges.
- The death-screen challenge link used the real deployed URL and retained seed/difficulty/modifiers.
- **COPY REPORT** and **SHARE RESULT** produced/copied a 403-character report containing the live play URL and seeded challenge link; no localhost URL appeared. Native share was available in the automated context and completed through the report path.
- Reopening the challenge link restored the same seed/difficulty/modifiers in a fresh page.
- Challenge context finished with **zero console/page/network errors**.

### Mobile viewport (390×844 Chromium emulation)

- Title screen rendered with no horizontal overflow; START and SETTINGS controls were inside the viewport.
- Settings panel opened, fit the viewport width, and closed via tap.
- Gameplay booted and HUD rendered without horizontal overflow; WebGL context remained alive.
- Zero console/page errors on title/settings and during boot.
- **This was a layout/UI check only. Mobile touch gameplay compatibility is not claimed.**

---

## 7. Deployment record summary

| Field | Value |
| --- | --- |
| Vercel project name | `sublevel-b` |
| Project ID | `prj_6HX6duIKDiDvC63ks0QYU1ZFxYlW` |
| Production URL | https://sublevel-b.vercel.app |
| Latest production deployment ID | `dpl_EatXu82T4oBGadH3g16zha3cWqeQ` (`8680db2…`, docs-only; runtime bundle unchanged) |
| Build output path | `vercel-output/` |
| Live verification | **72 / 72 passed, 0 failed** |
| Rollback | See `PRODUCTION_HOSTING_GUIDE.md` §11 (`vercel promote` / dashboard promote; Git revert) |

---

## 8. Related documents

- [`GITHUB_VERCEL_DEPLOYMENT_AUDIT.md`](GITHUB_VERCEL_DEPLOYMENT_AUDIT.md)
- [`GITHUB_PUBLISHING_REPORT.md`](GITHUB_PUBLISHING_REPORT.md)
- [`PRODUCTION_HOSTING_GUIDE.md`](PRODUCTION_HOSTING_GUIDE.md)
- [`WAVE_11_RELEASE_READINESS.md`](WAVE_11_RELEASE_READINESS.md)