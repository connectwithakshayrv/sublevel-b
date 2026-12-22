# WAVE 11 — Social Sharing & Survival Report

**Date:** 2026-12-21
**Implementation:** `src/share.js` (393 lines, pure ES module, zero runtime dependencies, no network calls), UI wiring in `src/main.js`, markup/CSS in `index.html`.
**Verification:** `tests/suites/wave11.mjs` (browser + unit-style checks, all passing), `tests/suites/production.mjs`, and the result-card screenshots `tests/shots/w11-death-card.png`, `w11-escape-card.png`, `w11-escape-twist.png`.

---

## 1. What was built

Every run ends on a **Survival Report**: a death card ("IT FOUND YOU") or an escape card ("YOU ESCAPED") that is rendered from the real run state, can be shared via the browser's native share sheet, copied as formatted text, or saved as a 1200×630 PNG card. Everything is **client-side only** — there is no backend, no analytics, no upload, and no third-party request. The game never sends run data anywhere; the player chooses to share, copy or save.

### 1.1 Data source — real run values only

`buildRunReport({ won, stats, run, records, publicUrl, todaySeed, twisted })` reads the same live counters the HUD uses. The counters were audited and fixed in Wave 11 so every reported value is real:

| Counter | Incremented in | Notes |
| --- | --- | --- |
| `time` | run clock (`runT`) | Snapshotted at `die()` / `win()`; formatted `m:ss` by `formatTime` |
| `fuses` | `collectFuse` / `pickFuse` | 0–5 |
| `encounters` | active close-range latch (distance < 5 m), re-arms only after the creature retreats beyond 7.5 m or goes inactive | Verified with a hysteresis test (`enc1=1`, no double-count in 5–7.5 m band, second count after retreat > 7.5 m and return) |
| `batteries` | battery pickup | "Batteries picked up" (not battery remaining) |
| `hides` | `enterHide` | Counts each locker entry |
| `notes` | `openNote` | Shown `n / 8` |
| `echoes` (`sigils`) | `openSigil` | Shown `n / 2` |
| `difficulty` | run snapshot | `NORMAL` / `NIGHTMARE` / `HARDCORE` |
| `records` | `localStorage` (`sublevelb.records.v1`) | Death card RECORD row: `escapes / runs` |

`resetTransient()` calls `stats = newStats()` and clears the report on every new run, so values never bleed between runs. The death card shows **nine** stats (TIME, FUSES, DIFFICULTY, ENCOUNTERS, BATTERIES, HIDES, NOTES, ECHOES, RECORD); the escape card swaps RECORD for FASTEST ESCAPE. Both cards show a `DAILY CHALLENGE — …` line and the three sharing buttons.

### 1.2 Outcome narrative and badges

- Death: `outcome = CAUGHT`, narrative depends on fuses (`0` → "The dark keeps what it catches.", `1–2` → "Found n of 5 fuses before the dark caught up.", `3–4` → "So close — n of 5 fuses restored before the dark caught up.", `5` → "The power came back. It was faster.").
- Escape: `outcome = ESCAPED`, narrative "The breaker held. The elevator doors closed behind you."; when the twist fires 5.5 s into the result screen, `refreshReport(true)` updates the narrative, share text and visible card to "It followed you out." (`w11-escape-twist`).
- Badges (`computeReportBadges`): difficulty label for non-normal runs, `DAILY #<seed>`, `NO BATTERIES`, `SPEEDRUN`, `UNDER 2:30` (win ≤ 150 s), `ARCHIVIST` (≥ 6 notes), `TWO ECHOES` (≥ 2 echoes), `GHOST` (≥ 3 hides), `STEADY NERVE` (≥ 4 encounters and won), `NEW RECORD`. Deaths never receive `NEW RECORD` or `UNDER 2:30` (asserted).

### 1.3 Share text

`buildShareText(report)` produces plain text containing: brand + outcome, narrative, `TIME · FUSES · DIFFICULTY`, `Encounters · Batteries picked up · Hides` (+ `Notes · Echoes` when non-zero), badges, `Daily Challenge — <seed · difficulty · modifiers>`, a `Challenge link:` and a `Play:` line **only when a valid public URL is configured**.

### 1.4 Native Web Share API, clipboard fallback, manual fallback

`shareRunReport()` / `copyTextRobust()` implement a layered fallback chain:

| Situation | Behaviour | Status message |
| --- | --- | --- |
| `navigator.share` resolves | Native share sheet with `{ title, text, url? }` (`url` only when a valid public URL exists) | `Shared` |
| `navigator.share` rejects with `AbortError` | Treated as user cancel, **not** an error | `Share cancelled` (not styled as error) |
| `navigator.share` rejects for another reason | Falls back to clipboard copy | `… report copied to clipboard` |
| `navigator.share` missing (most desktop browsers) | Falls back to clipboard copy | `Sharing is not available here — report copied to clipboard` |
| `navigator.clipboard.writeText` rejects or is missing | Falls back to hidden-textarea `document.execCommand('copy')` | `Report copied to clipboard` |
| Both clipboard paths fail (or share unsupported + clipboard blocked) | Reveals `#shareFallback-{dead,win}` `<textarea>` containing the exact share text, focused and selected | `… The report is selected below — copy it manually.` (error style) |
| COPY REPORT button | `copyTextRobust(shareText)` → clipboard → execCommand → manual fallback | as above |
| SAVE CARD button | `renderShareCard()` + `canvas.toBlob` → `URL.createObjectURL` download, `toDataURL` fallback; error message if drawing/saving fails | `Survival card saved as PNG · <filename>` or explicit failure text |

Window errors thrown by `navigator.share`/clipboard are caught by the click handlers; the manual fallback is always reachable and there is no dead-end error state. The fallback textarea and status line are cleared on every new run and on retry; `Escape`/note overlays are unaffected.

### 1.5 Downloadable PNG survival card

`renderShareCard(report)` draws a fresh 1200×630 canvas locally (no DOM screenshot, no library):

- dark gradient background with outcome-coloured radial glow (red for CAUGHT, green for ESCAPED), deterministic grain, scanlines, corner frame;
- header `SUBLEVEL B` / `SURVIVAL REPORT`, date (`YYYY-MM-DD` local) and `DAILY SEED #<seed>` or `STANDARD RUN` on the right;
- large outcome word (`CAUGHT` / `ESCAPED`) with glow, followed by up to two wrapped narrative lines;
- 4×2 grid of eight stats (TIME, FUSES, DIFFICULTY, ENCOUNTERS, BATTERIES PICKED UP, HIDES, NOTES, ECHOES);
- up to five badge chips;
- footer: `DAILY CHALLENGE — <description>` and, on the right, the challenge URL when a public URL is configured, otherwise the game tagline (never localhost).

Filename: `sublevel-b-<escaped|caught>-<daily-YYYYMMDD|YYYY-MM-DD>.png` (sanitised lowercase). Download uses `canvas.toBlob(…, 'image/png')` + `URL.createObjectURL` (revoked after 4 s), falling back to `toDataURL('image/png')`; if the browser cannot do either, the status line says "This browser could not save the PNG card". The automated test confirms a real download whose suggested filename matches, decodes the PNG header for **1200×630**, checks file size > 30 KB, and the card image was also saved to disk during verification and inspected (see §4).

### 1.6 Challenge descriptions and links

- A run's challenge descriptor is `Daily seed #<seed> · <DIFFICULTY>[ · No batteries][ · Speedrun]` (`challengeDescription`).
  - A daily-seed run uses its own seed.
  - A non-daily run shares *today's* daily seed under the same rules (`todaySeed = dailySeed()` local date `YYYYMMDD`), so every run produces a comparable daily challenge.
- A challenge **URL** is generated only when a valid public base URL exists (see §1.7): `?challenge=1&seed=<seed>&difficulty=<normal|nightmare|hardcore>[&nb=1][&sr=1]` (preserving any existing query such as `?v=2`, dropping the hash).
- Opening such a URL (`parseChallengeParams`, run once at boot) applies `settings.difficulty`, `dailySeed = true`, `noBatteries`, `speedrun`; the title screen announces `DAILY #<seed>`, difficulty, modifiers and `CHALLENGE LINK`; each run snapshots `seed`, difficulty and all modifiers (`run.challenge = true`); the Director and entity RNGs are seeded from the run seed (`mulberry32`), so the same link recreates the same run configuration. Malformed links (`challenge` ≠ 1, non-numeric/out-of-range seed, unknown difficulty) are ignored safely and fall back to normal settings (asserted for `?challenge=1&seed=abc&difficulty=…`).
- Round-trip: `parseChallengeParams(new URL(buildChallengeUrl(base, challenge)).search)` deep-equals the challenge object.

### 1.7 Public URL policy — runtime `deploy-config.json` only

- No domain is hard-coded anywhere in source, docs or bundle. `deploy-config.json` at the project root is `{ "publicUrl": "" }`.
- At boot `loadDeployConfig()` fetches `./deploy-config.json` with `cache: 'no-store'` (served by `server.mjs` with `Cache-Control: no-store`). If the file is missing, malformed, or `publicUrl` fails validation, the public URL stays `''` and the UI shows the daily challenge description **without** a link and the share payload omits `url`.
- `isPublicUrl()` accepts only absolute `http(s)` URLs whose host is not `localhost`/`*.localhost`/`*.local`, `::1`, `0.0.0.0`, `::`, `127.0.0.0/8`, `10/8`, `172.16/12`, `192.168/16`, `169.254/16`. `normalizePublicUrl()` strips the hash. Loopback/LAN/`.local`/`javascript:`/empty values are rejected (asserted for 8 rejected shapes + 1 accepted https URL).
- If the config resolves after a result card is already on screen, the pending report is refreshed (public URL appears) without clearing the status line.
- Deploying to a real host: set `"publicUrl"` to the public base (e.g. `https://your-host.example/sublevel-b/`) and rebuild/repackage (the config is copied verbatim into the zip). Nothing else needs to change.

---

## 2. UI surface

On both the death and escape screens the report panel contains:

1. Run name line (`NORMAL RUN`, or `NIGHTMARE RUN · DAILY SEED #…`), badges.
2. The 9-stat card.
3. `DAILY CHALLENGE — …` line, plus a clickable challenge link (`rel="noopener noreferrer"`) only when configured.
4. Buttons: `SHARE RESULT`, `COPY REPORT`, `SAVE CARD (PNG)`.
5. A status line (`.share-status`, error styling when applicable) and the hidden manual-copy textarea fallback.

`SHARE RESULT` works on touch devices with Web Share; on desktop Chrome/Brave/Safari without `navigator.share` it degrades to clipboard copy with a clear status message.

---

## 3. Automated verification

All sharing checks below executed and passed in the final run (see `WAVE_11_RELEASE_READINESS.md` for exact command output):

- `tests/suites/wave11.mjs`: **report accuracy and badge logic** (real stats, notes/echoes text, badge set, death impossible badges, share text content, challenge URL build/round-trip, death narrative); **public URL guard** (8 rejected shapes, accepted https URL, report URL, clickable link, no link without config); **copy** (navigator.clipboard success, clipboard rejection → execCommand fallback, total failure → visible selected manual fallback); **native share** (payload title/text/url, cancel is not error, failure → clipboard fallback, unsupported → clipboard fallback, unsupported + blocked → manual fallback); **PNG card** (real download, filename pattern, 1200×630 dimensions decoded from file, > 30 KB); **result cards** (9 stats match run, record line, retry clears report/status/fallback, deploy URL survives retry, win card accuracy, twist refreshes narrative/share text, fresh run clears report); **challenge links** (parsed from URL, title announces seed/difficulty/modifiers, run snapshots seed+modifiers, difficulty mods applied, no-batteries removes pickups, report preserves challenge, generated URL recreates params, malformed link ignored).
- `tests/suites/production.mjs`: the production bundle loads, plays, ends a run and renders the same result-card/share DOM without any debug hooks.
- `tests/visual_qa.mjs`: `w11-death-card`, `w11-escape-card`, `w11-escape-twist` screenshots inspect the rendered cards (9 stats, badges, buttons, daily-challenge line, twist refresh).

---

## 4. PNG card inspection

A real death card and escape card were downloaded by clicking `SAVE CARD (PNG)` in the running dev build (Playwright headed Chromium, `1280×720`, 2026-12-21) and both PNGs were opened and inspected at full resolution (`1200×630`, 8-bit RGBA):

- **Caught card** — suggested filename `sublevel-b-caught-2026-12-21.png`, 746,120 bytes. Red `CAUGHT` headline on a dark red-glow background, header `SUBLEVEL B / SURVIVAL REPORT`, date `2026-12-21`, `STANDARD RUN`; narrative *"Found 2 of 5 fuses before the dark caught up."*; 4×2 grid `TIME 0:00 · FUSES 2 / 5 · DIFFICULTY NORMAL · ENCOUNTERS 1 · BATTERIES PICKED UP 1 · HIDES 1 · NOTES 1 / 8 · ECHOES 0 / 2` (the scripted run performed pickups/hide in under a second, hence `0:00`; the hidden ENCOUNTERS/1 came from staging the creature within 5 m once, BATTERIES from walking onto battery #1, HIDES from one real `enterHideNearest()`/`exitHide()` cycle); no badge chips (none earned on that run); footer `DAILY CHALLENGE — Daily seed #20261221 · NORMAL` on the left and the tagline `Nine rooms. Five fuses. One thing down here with you.` on the right (no URL because `deploy-config.json` ships with an empty `publicUrl`). No clipped text, no overlap, no missing glyphs. Share status line read `Survival card saved as PNG · sublevel-b-caught-2026-12-21.png`.
- **Escaped card (after the ending twist)** — suggested filename `sublevel-b-escaped-2026-12-21.png`, 801,675 bytes. Green `ESCAPED` headline with green frame accents, narrative *"Escaped with 5 of 5 fuses restored. It followed you out."* (the twist refreshed the card), grid `TIME 0:00 · FUSES 5 / 5 · DIFFICULTY NORMAL · ENCOUNTERS 0 · BATTERIES PICKED UP 0 · HIDES 0 · NOTES 5 / 8 · ECHOES 0 / 2`, two badge chips `UNDER 2:30` and `NEW RECORD`, same daily-challenge footer + tagline (no URL). Share status line read `Survival card saved as PNG · sublevel-b-escaped-2026-12-21.png`.
- A configured public URL is rendered in the footer right in place of the tagline by the same `renderShareCard(report)` path (`report.challengeUrl`), which is covered by the unit-level public-URL guard tests; the visual inspection above was performed with the shipped empty `deploy-config.json`. A 5-badge card was **not** visually inspected; `renderShareCard` draws `report.badges.slice(0, 5)` as a single horizontal row of chips, and only the zero-chip (caught) and two-chip (escaped) cases were inspected on the PNG.
- Both cards render entirely locally from the report object; there is no player-identifying data beyond the chosen display of stats. PNG bytes are not byte-deterministic across renders because they include a local date and system font rasterisation.

---

## 5. Limitations

- No public hosting URL is provided; `deploy-config.json` ships with an empty `publicUrl`. Challenge links therefore appear only after an operator fills in a real public URL at deploy time. The card, share text and manual copy remain fully functional without one.
- Native share-sheet behaviour (`navigator.share` UI, target apps) is browser/OS controlled; the automated tests verify the calls, payload and cancellation handling via stubs, and the desktop fallbacks in the real headless Chromium. Web Share itself is available in Safari (macOS) and mobile browsers, and not on desktop Chrome/Firefox without flags; the clipboard path is used there by design.
- The PNG card uses system font stacks (`Impact`, `Courier New`, `Georgia`) with monospace fallbacks; exact glyph metrics vary slightly per OS/browser.
- No image of the card was uploaded or OCR-verified; inspection was visual by the agent.
