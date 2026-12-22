# WAVE 11 — Security & Release Audit

**Date:** 2026-12-21 (publication rebuild update 2026-12-22: final bundle 721,345 bytes, SHA-256 `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89`; production suite 33 checks; see `WAVE_11_RELEASE_READINESS.md` §10–§11)
**Release candidate:** `sublevel-b@1.1.0`
**Scope:** debug-interface exposure in production, client-side data/privacy, static server hardening, content security policy, dependency surface, and release packaging hygiene.

---

## 1. Debug interface / production build separation

### 1.1 Threat model

SUBLEVEL B is a single-player, fully client-side game with no accounts, no backend, no cookies and no run telemetry. The debug API is therefore not a data-security boundary; the release requirement is that **production must not expose unrestricted state manipulation, rendering internals or benchmark hooks**, and that development/test tooling keeps working without weakening tests.

### 1.2 Implementation — compile-time gate

`src/main.js` wraps every dev hook in a literal `if (__DEV_HOOKS__) { … }` block:

- Line 57: `if (__DEV_HOOKS__) { window.renderer = renderer; window.scene = scene; window.camera = camera; }`
- Line 1228: `if (__DEV_HOOKS__) { window.__DEV_HOOKS__ = …; window.__benchEmit = …; window.__game = { … }; }`

`package.json`:

- `npm run build` → `esbuild … --minify --define:__DEV_HOOKS__=false` (no source map) → `dist/bundle.js`.
- `npm run build:dev` → `esbuild … --define:__DEV_HOOKS__=true` (+ source map) → `dist/dev/bundle.js`.

Because `__DEV_HOOKS__` is a compile-time literal, esbuild dead-code-eliminates the whole blocks in the production bundle; the properties are not merely hidden or conditionally assigned at runtime.

### 1.3 Evidence — production bundle scan

```
$ for pat in '__game' '__benchEmit' '__DEV_HOOKS__' 'sourceMappingURL' 'debugger' 'window\.renderer' 'window\.scene' 'window\.camera' 'new Function' 'eval('; do
    printf '%s: ' "$pat"; grep -o "$pat" dist/bundle.js | wc -l; done
__game: 0
__benchEmit: 0
__DEV_HOOKS__: 0
sourceMappingURL: 0
debugger: 0
window\.renderer: 0
window\.scene: 0
window\.camera: 0
new Function: 0
eval(: 0
```

- External URL strings in `dist/bundle.js`: only `http://www.w3.org/1999/xhtml` (three.js internal namespace constant). No telemetry, CDN, font or analytics endpoints.
- `index.html`: a single `<script type="module" src="./dist/bundle.js"></script>`, one inline `data:image/svg+xml` favicon; no inline scripts, no inline event handlers, no third-party `<link>`/`<img>`/`<script>`.
- The production bundle is 721,345 bytes (704.4 KiB), SHA-256 `47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89` (the 2026-12-22 publication candidate was 721,313 bytes / `77de22ae…`, and the 2026-12-21 RC build was 721,218 bytes / `bd64a5b1…`); the dev bundle is ≈1.48 MB with hooks and a source map and is **not** served by `server.mjs` nor included in the release zip.

### 1.4 Evidence — runtime verification (`tests/suites/production.mjs`, 32 checks in the RC; 33 checks in the final publication build)

The production suite boots the **production** bundle through the hardened server (no dev routing) and asserts:

- `dist/bundle.js` exists and is distinct from (smaller than) the dev bundle; source contains no `window.__game`, `__benchEmit`, `__DEV_HOOKS__`, or `window.renderer/scene/camera =` assignment.
- On the loaded production page: `typeof window.__game === 'undefined'`, `renderer`, `scene`, `camera`, `benchEmit`, `__DEV_HOOKS__` all undefined; the only script loaded is `/dist/bundle.js` with the production size.
- The game boots to a rendered title screen, starts through the real `ENTER THE DARK` button, HUD shows `FUSES 0 / 5`, battery drains (simulation loop alive), no console/page errors, no hooks appear at runtime.
- A `?challenge=1&seed=123456&difficulty=hardcore&nb=1&sr=1` link updates the title metadata with no hooks and starts with reduced battery (62 %).
- The dev bundle (served only through Playwright request interception in test/QA harnesses) is used by the other seven suites and `tests/visual_qa.mjs`; the harness helper `routeDevBundle()` fails loudly if the dev bundle is missing.

---

## 2. Static server hardening (`server.mjs`)

Rewritten for release. Summary of controls and the executed probe results (server on `127.0.0.1:5250`, `curl --path-as-is`):

| Probe | Result |
| --- | --- |
| `GET /` → `index.html` | 200, `text/html; charset=utf-8`, `Cache-Control: no-cache`, ETag + Last-Modified |
| `GET /index.html`, `/index.html?x=1` | 200 |
| `GET /deploy-config.json` | 200, `application/json; charset=utf-8`, `Cache-Control: no-cache`, weak ETag (revalidated each load; client fetches with `cache: 'no-store'`) |
| `GET /dist/bundle.js` | 200, `text/javascript; charset=utf-8`, `Content-Length` = 721,313, `Cache-Control: no-cache` |
| `HEAD /dist/bundle.js` | 200 with headers, empty body |
| `If-None-Match: <etag>` | 304, empty body |
| `GET /dist/dev/bundle.js` | 404 (dev bundle not served) |
| `GET /dist/bundle.js.map` | 404 (also never emitted by `npm run build`) |
| `GET /src/main.js`, `/package.json`, `/server.mjs`, `/tests/run.mjs`, `/docs/…`, `/node_modules/three/package.json` | 404 |
| `GET /assets/../index.html` (as-is) | 404 |
| `GET /assets/%2e%2e/index.html` | 400 |
| `GET //index.html` | 400 |
| `GET /assets/foo.png` (missing) | 404 |
| `GET /.DS_Store`, `/assets/.DS_Store` | 404 (dot segments rejected) |
| `POST /` (any non-GET/HEAD) | 405, `Allow: GET, HEAD` |
| Trailing-slash path `/x/` | 404 |
| NUL byte / backslash / malformed percent-encoding | 400 |

Implementation details:

- **Raw request-target check before any URL parsing:** rejects targets not starting with `/`, containing NUL, backslash, `//`, or any `%XX` / malformed percent-encoding. This closes the classic trick where WHATWG `URL` normalisation collapses `/assets/../index.html` or treats `\` as `/`.
- **Strict allowlist:** `/`, `/index.html`, `/deploy-config.json`, `/dist/bundle.js`, and `/assets/<name>` where `<name>` matches `^[A-Za-z0-9][A-Za-z0-9._-]*$`, contains no `..`, and has an allowed raster/icon/font extension (`.png .jpg .jpeg .webp .svg .woff2 .ico`). Directory listing is impossible; dot segments are rejected; the resolved path is re-checked against the root prefix.
- **Methods:** only GET and HEAD; everything else 405 with `Allow: GET, HEAD`.
- **Response headers on every response (including errors):**
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` (`style-src` permits inline `style` attributes used by HUD/overlays; no scripts may be inline or remote; `connect-src 'self'` allows only the local `deploy-config.json` fetch; `img-src data: blob:` supports the favicon, canvas face and PNG card download).
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`.
- **Caching:** `no-cache` for HTML/config/bundle with weak ETag (`W/"size-mtime"`) + `Last-Modified`; `public, max-age=3600` for `/assets/*`; `no-store` on 4xx/5xx plain-text responses.
- **Errors:** plain-text bodies (`text/plain; charset=utf-8`), never HTML with paths or stack traces; internal exceptions become 500 without leaking details.
- **Lifecycle:** binds `127.0.0.1` by default (`HOST`/`PORT` overridable), handles bind errors (`process.exitCode = 1`) and shuts down cleanly on SIGINT/SIGTERM.
- `tests/suites/production.mjs` repeats all of the above as assertions (32 checks, including 23 blocked-path probes and 10 traversal/null-byte probes that must never return 2xx).

**Residual note:** if the built files are hosted on a third-party static host instead of `server.mjs`, configure equivalent CSP/security headers at the host or CDN; `deploy-config.json` is the only runtime-configurable value and must contain an `http(s)` public URL (validated client-side; loopback/LAN/`.local` rejected).

---

## 3. Client-side data & privacy

- **Network calls at runtime:** one same-origin `fetch('./deploy-config.json', { cache: 'no-store' })`. Nothing else. No WebSocket, no beacon, no analytics, no third-party scripts, fonts or images (the bundle is fully self-contained; all textures and audio are procedural).
- **Storage:** `localStorage` only — `sublevelb.settings.v2` (settings/run modifiers), `sublevelb.records.v1` (escapes/deaths/fastest/best death fuses), `sublevelb.lore.v1` (collected note/sigil ids). All access is wrapped in `try/catch`; corrupt JSON falls back to defaults; unavailable storage degrades silently.
- **Sharing is user-initiated and local:** `navigator.share` only on button click with `{ title, text, url? }`; clipboard via `navigator.clipboard.writeText` → hidden textarea `execCommand('copy')` → manual fallback textarea; the PNG card is drawn on an in-memory canvas and downloaded via blob/data URL. No run data leaves the browser unless the player chooses a share target.
- **URL parameters:** challenge links are parsed defensively (`challenge=1` required, integer seed 1…0xFFFFFFFF, difficulty whitelist, booleans only when `=1`); malformed values are ignored and fall back to defaults. Generated links use `rel="noopener noreferrer"` and only appear when `isPublicUrl()` accepts the configured base.
- **DOM injection:** user-controllable or URL-controllable strings are not interpolated into `innerHTML` without validation — challenge fields are whitelisted/numeric; result card stats are numbers/known labels; `shareStatus` uses `textContent`; the share text is placed in a `<textarea>.value`.
- **Pointer lock:** released on pause/death/win (`document.exitPointerLock()` in try/catch); pointer-lock errors/rejections are swallowed so drag-look still works.

---

## 4. Dependency & supply surface

- Runtime dependency: `three@^0.187.0` only (resolved in `package-lock.json`, lockfile v3). Dev dependencies: `esbuild@^0.28.2`, `playwright@^1.66.1`. No new dependency was added in Wave 11 (sharing, PNG card, zip writer and benchmarks use platform APIs / Node stdlib only).
- No secrets, API keys, `.env` files or credentials exist in the repository or bundle.
- `node_modules/` is excluded from the release zip; `package-lock.json` is included for reproducible installs.
- The package script uses a self-contained STORED zip writer with fixed timestamps (no external `zip` binary, byte-identical output for identical inputs) and prints SHA-256 for the zip and the production bundle.

---

## 5. Release packaging audit

`npm run package` → `scripts/package.mjs` writes `dist/sublevel-b-1.1.0.zip`.

**Included (verified structure):** `index.html`, `deploy-config.json`, `dist/bundle.js`, `server.mjs`, `package.json`, `package-lock.json`, `README.md`, `LICENSE`, `src/*` (12), `scripts/package.mjs`, `docs/*` (all Wave 11 reports + historical design docs), `tests/harness.mjs`, `tests/run.mjs`, `tests/visual_qa.mjs`, `tests/perf_real_gpu.mjs`, `tests/suites/*.mjs` (8 suites).

**Excluded (verified absent):** `node_modules/`, `dist/dev/`, `dist/bundle.js.map`, `dist/*.zip`, `tests/shots/`, `tests/perf-*.json` (including `perf-results.json`, `perf-gpu-*.json`), legacy probes `tests/smoke.mjs` / `tests/kill.mjs` / `tests/live-check.mjs`, `*.DS_Store`, `__MACOSX/`, editor/OS junk, caches and temp files.

**Verification performed on a trial package with the same file-selection logic:**

- `unzip -t dist/sublevel-b-1.1.0.zip` → `No errors detected in compressed data`.
- Forbidden-path grep over the entry list (`node_modules|\.DS_Store|__MACOSX|dist/dev|\.map$|tests/shots|perf-.*\.json|smoke\.mjs|kill\.mjs|live-check\.mjs`) → 0 matches.
- Entry list contains only the expected top-level items (`index.html`, `deploy-config.json`, `dist/bundle.js`, `server.mjs`, `package.json`, `package-lock.json`, `README.md`, `LICENSE`, `scripts/`, `src/`, `docs/`, `tests/`).
- `deploy-config.json` in the zip is `{ "publicUrl": "" }` (no fabricated domain).
- Clean-extraction smoke test (extract to an empty directory, run `node server.mjs` on a spare port, fetch `/` and `/dist/bundle.js`) is recorded in `WAVE_11_RELEASE_READINESS.md`.

Exact final zip size and SHA-256 are printed by the final `npm run package` invocation and quoted in the release delivery report (the zip cannot contain its own hash; the bundle SHA-256 above is independent of the docs and is also printed).

---

## 6. Findings

| Severity | Finding | Status |
| --- | --- | --- |
| RELEASE BLOCKER | Debug API (`__game`, `renderer/scene/camera`, `benchEmit`) exposed in production (baseline #1/#12) | **Resolved** — compile-time gate; prod scan 0 refs; `production` suite 32/32 |
| HIGH | Minimal server with no allowlist/headers/traversal tests (baseline #2) | **Resolved** — hardened server; probes + 32-check suite |
| MEDIUM | `.DS_Store`/dev artifacts/test shots could leak into distribution (baseline #3) | **Resolved** — deterministic packager with explicit exclusions, verified entry list |
| LOW | Dev bundle and `tests/smoke.mjs`-style probes are unsafe/stale if shipped or served | **Resolved** — server returns 404 for `dist/dev`; legacy probes removed from npm scripts and zip |
| LOW | Source map shipped in production dist | **Resolved** — `npm run build` no longer emits a map |
| VERIFIED COMPLETE | No telemetry/network calls beyond same-origin `deploy-config.json`; no inline scripts (CSP compatible) | Verified by bundle scan, index review, CSP + production suite |
