# WAVE 11 — Visual QA Report

**Date:** 2026-12-21
**Build captured:** `npm run build:all` output (`dist/bundle.js` 721,218 bytes / 704.3 KiB minified on 2026-12-21, SHA-256 `bd64a5b1f8c1faa1074a77f115ceeff0e12eafc511ad62ff9ab44a9941bd4509`)
**Capture script:** `tests/visual_qa.mjs` (headless Chromium via Playwright, 1280×720, DPR 1, default HIGH quality / shadows HIGH / post-FX on unless stated)
**Renderer used for capture:** `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)` — **software rasteriser, not the M2 GPU**. Real-GPU rendering is measured and evidenced separately in `docs/WAVE_11_PERFORMANCE_REPORT.md` (Chrome/Brave hardware ANGLE Metal). Visual QA here verifies content, composition, readability and state correctness, not real-GPU frame rate.
**Publication rebuild note (2026-12-22):** captures were taken on the 2026-12-21 release-candidate build `dist/bundle.js` (721,218 bytes, SHA-256 `bd64a5b1…`). The final publication build (`47a8d81c90db92df1377a37f5dae7528e8c2224d76c6eec77c54b199369fbd89`, 721,345 bytes) changes runtime public-URL resolution, adds keyboard operation of settings controls and adds hosting/test tooling; the rendered world, visuals and all screens are unchanged. The visual QA was not re-run on the final bundle. The curated `screenshots/` portfolio images are optimised copies of inspected captures from this run.
**Artifacts:** `tests/shots/w11-*.png` (36 screenshots), `tests/shots/wave11_manifest.json` (live game state alongside each frame), generated `2026-12-21T05:53:42.947Z`.

---

## 1. Result summary

| Item | Result |
|---|---|
| Screenshots captured | 36 / 36 |
| Script assertions | 41 / 41 passed |
| Uncaught page console errors | 0 |
| Final state after walkthrough | `playing` (low-quality preset check) |
| Screenshots inspected | all 36 (4 contact sheets at 3×3 plus full-resolution inspection of rooms, creature states, hidden views, event shots and result cards) |

Command run:

```bash
rm -f tests/shots/w11-*.png tests/shots/wave11_manifest.json
node tests/visual_qa.mjs
```

Output tail:

```
visual QA complete: 36 screenshots, 41/41 assertions passed, state = playing, console errors = 0
manifest: tests/shots/wave11_manifest.json
```

The script exits non-zero if any assertion fails or any console error is logged. It spawns its own server on `:5218`, routes `/dist/bundle.js` to the dev bundle (`routeDevBundle`) only so the capture script can stage rare states through the compile-time-gated dev hooks, and saves the production-shaped frames.

---

## 2. Coverage matrix

| Required subject | Shot(s) | Live state recorded in manifest |
|---|---|---|
| Title | `w11-title` | `state=title`, lantern, run options, records line |
| Settings & accessibility | `w11-settings` | panel open, audio/controls/display/difficulty groups |
| Run start / HUD | `w11-hud-start` | `Reception`, `FUSES 0 / 5`, objective message, RECEPTION banner |
| Reception | `w11-room-reception` | `room=Reception` |
| Ward 3 | `w11-room-ward3` | `room=Ward 3` |
| Records | `w11-room-records` | `room=Records` |
| Morgue | `w11-room-morgue` | `room=Morgue` |
| Generator Room | `w11-room-generator` | `room=Generator Room` |
| Chapel Storage | `w11-room-chapel` | `room=Chapel Storage` |
| Pump Room | `w11-room-pump` | `room=Pump Room` |
| Boiler Room | `w11-room-boiler` | `room=Boiler Room` |
| Cold Storage | `w11-room-cold-storage` | `room=Cold Storage` |
| Room intro banner | `w11-room-banner` | `banner = WARD 3 — Someone is still breathing in here.` |
| Note reader | `w11-note-reader` | Nursing Log — Ward 3, `notes=1` |
| Flashlight on / off | `w11-flashlight-on`, `w11-flashlight-off` | real `F` key toggle, `lightOn` true → false |
| Locker hiding | `w11-locker-hiding` | `hidden=true`, `holdingBreath=true`, `hides=1`, breath meter draining |
| Creature stalking | `w11-creature-stalking` | `entity.state=stalking`, `frozen=false`, `seenPlayer=false`, `active=true` |
| Creature frozen in beam | `w11-creature-frozen` | `frozen=true`, `lightOn=true`, `active=true` |
| Creature searching | `w11-creature-searching` | `entity.state=searching`, `frozen=false`, `active=true`, `seenPlayer=false` |
| Creature searching the locker | `w11-creature-locker-search` | `entity.state=searching`, `hideTarget=true`, `hidden=true`, `hides=1` |
| Creature attacking | `w11-creature-attacking` | `state=playing`, `entity.state=attacking` |
| Jumpscare | `w11-jumpscare` | `state=dead`, jumpscare face `.active` |
| Death result card | `w11-death-card` | 9 stats: TIME `0:00`, FUSES `2 / 5`, DIFFICULTY `NORMAL`, ENCOUNTERS `1`, BATTERIES `0`, HIDES `0`, NOTES `1 / 8`, ECHOES `0 / 2`, RECORD `0 / 19 runs` |
| Director: silhouette | `w11-event-silhouette` | subtitle `A figure at the end of the corridor`, silhouette visible |
| Director: shadowPass | `w11-event-shadowpass` | subtitle `Something crosses the wall`, glitch/flicker pulse |
| Director: apparition | `w11-event-apparition` | `entity.state=apparition`, subtitle `It is standing in the corridor` |
| Director: gurney | `w11-event-gurney` | `room=Morgue`, subtitle `A gurney rolls — to your right` |
| Director: steam | `w11-event-steam` | `room=Boiler Room`, subtitle `Steam bursts from a pipe` |
| Generator activation | `w11-generator-activated` | `power=true`, `fuses=5`, message `POWER RESTORED. IT IS COMING. RUN TO THE ELEVATOR.` |
| Escape result card | `w11-escape-card` | 9 stats: TIME `0:00`, FUSES `5 / 5`, ENCOUNTERS `0`, NOTES `0 / 8`, FASTEST ESCAPE `0:00`, badges `UNDER 2:30` + `NEW RECORD` |
| Ending twist | `w11-escape-twist` | `winTwisted=true`, subtitle `It followed you out.` |
| Pause | `w11-pause` | `state=paused` |
| High fear, standard post-FX | `w11-highfear-normal` | `fear=1.00`, `enraged=true`, `stunned/frozen`, `postfx.calm=false`, `reducedFlash=false` |
| Reduced flashing, same moment | `w11-reduced-flashing` | `fear=1.00`, `enraged=true`, `postfx.calm=true`, `reducedFlash=true`, `body.reduced-flash` |
| Low quality | `w11-low-quality` | `pixelRatio=0.75`, buffer 960×540, `postfx=false`, `shadows=false`, creature frozen in beam |

---

## 3. Per-shot findings (inspected)

### 3.1 Title, settings, run start

- **`w11-title`** — Clean hierarchy: glowing "SUBLEVEL B" wordmark, tagline, primary "ENTER THE DARK", secondary "SETTINGS & ACCESSIBILITY", ESCAPES/RUNS/FASTEST/ARCHIVE line, run-option line (DIFFICULTY NORMAL · INTENDED EXPERIENCE), key legend and warning. Readable at 1280×720.
- **`w11-settings`** — All five groups visible: Audio (Master, Ambience, SFX, Creature), Controls & accessibility (Mouse sensitivity, Reduced flashing mode, Subtitles), Display (Render quality HIGH "native up to 150% resolution", Shadow quality HIGH (1024), Post-processing), difficulty selector. No clipping; one scrollable column.
- **`w11-hud-start`** — Spawn faces the powered elevator door with red status lamp; objective list top-left, fuse pips and counter, room label, light/stamina bars, centre message "Find the 5 fuses. Restore the breaker. Get back to this elevator." RECEPTION banner is legible.

### 3.2 Nine room identities (each captured on a fresh run, flashlight on, Director parked)

| Room | Shot | Identity elements confirmed legible |
|---|---|---|
| Reception | `w11-room-reception` | Long reception desk, teal desk lamp, wall shelf with binders, waiting-area bench and floor mat; cool green-tinted lamp pool gives the room its own temperature. |
| Ward 3 | `w11-room-ward3` | Privacy curtain panels, ceiling-light rail, IV stand, fuse-1 pedestal lamp on tiled floor; green-tinted curtain reads clearly. |
| Records | `w11-room-records` | Tall file shelving with coloured binders, scattered paper sheets, floor warning paint, large red stencilled "DO NOT SCREAM", ceiling tube. |
| Morgue | `w11-room-morgue` | Dissection table, overhead surgical lamp, stainless drawer bank with visible drawer fronts, wall cabinets, red stencilled "SILENCE IS A LUXURY". |
| Generator Room | `w11-room-generator` | Generator block with hazard stripes and louvres, exhaust stack, yellow conduit line, dark cable tray; breaker panel is the focal object in the activated shot. |
| Chapel Storage | `w11-room-chapel` | Altar with white cloth, candles and cross, red aisle runner, stored pews; warm candle-like pool separate from the cold corridor palette. |
| Pump Room | `w11-room-pump` | Pump housing + red-capped motor, manifold pipe run, pressure gauge dial, wet-floor sheen, red warning stencil. |
| Boiler Room | `w11-room-boiler` | Riveted boiler tank with gauge dial and orange band, overhead pipe runs, two red valve wheels, coal pile; distinct industrial silhouette. |
| Cold Storage | `w11-room-cold-storage` | Hanging translucent plastic strip curtain catching the beam, red wall stencil behind it, hook rail and chilled crates. |

Each shot's manifest entry confirms `room` equals the intended room name (script assertion per room, 9/9 passed).

### 3.3 Overlays and flashlight contrast

- **`w11-room-banner`** — "WARD 3" over "Someone is still breathing in here." centred upper third, no overlap with HUD.
- **`w11-note-reader`** — Centred paper panel with drop shadow, serif body text, "NURSING LOG — WARD 3" heading, "[E] CLOSE" hint; `notes=1`.
- **`w11-flashlight-on` / `w11-flashlight-off`** — Same Records aisle (62.6, 13.8) looking north to the ceiling tube and fuse-4 lamp. On: binders, shelf frame and "DO NOT SCREAM" stencil are brightly lit with visible cone falloff. Off: the scene stays readable only by the ceiling tube bar and warm fuse lamp glow — correct contrast, no black frame. Real `F` key press drives the toggle (assertion `lightOn === false`).

### 3.4 Locker hiding and creature states

- **`w11-locker-hiding`** — Records locker [5], player holding breath. Slat bars frame the room; shelves, paper sheets, ceiling tube, warm fuse lamp and red lamp are visible through the slits; breath meter drains, LIGHT bar empty, "[CTRL] HOLD BREATH · [E] LEAVE LOCKER" hint. **Change made during QA:** hiding previously rendered near-black behind the slats because the flashlight is forced off. `src/main.js` now applies a hidden-only eye-adaptation ramp (ambient lift, widening camera fill light, small exposure lift, all faded in over ~0.6 s and fully released on exit). It is visual-only and changes no gameplay statistic; the script waits for the fill light to finish widening before capturing.
- **`w11-creature-stalking`** — Main corridor, player at (37.5, 22.5) looking west; creature at 7 m facing away (back to camera), flashlight off, low red wash. Silhouette, shoulder pads, spinal ridge and dangling arms read against the corridor. `seenPlayer=false` confirmed.
- **`w11-creature-frozen`** — Creature 6.3 m ahead centred in the beam: white-lit torso, slack arms, tilted head, bright tracking eyes; beam ellipse on wall + floor, red ambient haze. `frozen=true`.
- **`w11-creature-searching`** — Creature 2.7 m ahead at ~29.5° off beam axis and facing away: fully lit in the beam penumbra, wall pool visible left, head turned in scan, unfrozen (`frozen=false`, `seenPlayer=false`, `active=true`). Positioned just outside the 27.7° freeze cone and inside the 51.7° visibility cone, so the pose is visible without triggering the freeze state.
- **`w11-creature-locker-search`** — Records locker [5] slat view with the creature 2.5 m in front of the door and the upper body/head framed in the wide centre slit, glowing eyes, mouth agape, lobby/store-room background visible through the other slits. Script asserts `entity.state=searching`, `hideTarget=true`, `hidden=true`, `hides=1`.
- **`w11-creature-attacking`** — Held attack pose (recover branch) at 3.1 m: torso leaning in, both arms thrown wide and reaching, head/eyes hot white, strong red dread wash; player still `playing` (pose frozen with `attackT=999`, no lunge or kill).
- **`w11-jumpscare`** — Full-frame pale face with black tear-streaked eye sockets, blue-white pupils, needle teeth, VHS glitch slices; face element `.active` confirmed before screen switch.
- **`w11-death-card`** — "IT FOUND YOU", narrative line, 9-stat card (all values match the run: 2 fuses collected, 1 note read, 0 hides, 1 encounter), daily-challenge line, three share buttons (SHARE RESULT, COPY REPORT, SAVE CARD (PNG)), WALK BACK IN, TITLE. **Polish applied during QA:** the ninth stat now formats as `0 / 19 runs` instead of `0 escapes / 19 runs`, which previously wrapped to a second line inside the card.

### 3.5 Director events

- **`w11-event-silhouette`** — Black humanoid silhouette standing at the centre of the flashlight-lit corridor wall, shadow pool at its feet, subtitle "A figure at the end of the corridor". Clearly readable as a figure, not a rendering artifact.
- **`w11-event-shadowpass`** — Corridor dimmed with horizontal glitch bands, grain spike and chromatic displacement; subtitle "Something crosses the wall". Matches the documented screen-space implementation.
- **`w11-event-apparition`** — Creature standing rigid in the corridor within the beam (state `apparition`), subtitle "It is standing in the corridor".
- **`w11-event-gurney`** — Morgue view with a gurney shifted in the room, dissection table + drawer bank in frame, subtitle "A gurney rolls — to your right".
- **`w11-event-steam`** — Boiler tank, pipe run and red valve wheel behind a rising cluster of grey-white steam puffs; subtitle "Steam bursts from a pipe"; no prompt overlapping the effect. (Camera reframed away from the Boiler note pickup so the `[E] READ NOTE` prompt does not sit over the plume.)

### 3.6 Generator, escape, pause

- **`w11-generator-activated`** — Breaker panel on generator block with all five fuse lamps green, surrounding floor/wall washed in green, alert "POWER RESTORED. IT IS COMING. RUN TO THE ELEVATOR." (red), objective updated. Creature registered `enraged` per `activatePower()`, as designed.
- **`w11-escape-card`** — "YOU ESCAPED", 5/5 fuses, 9-stat card, `UNDER 2:30` and `NEW RECORD` badges (only badges present), daily-challenge line, share buttons, PLAY AGAIN, TITLE.
- **`w11-escape-twist`** — Same card after the 45 s twist: "It followed you out." in red above the run label, face flash no longer active. Card text refresh and win state confirmed.
- **`w11-pause`** — Dimmed frozen scene with PAUSED panel: KEEP GOING, SETTINGS, RESTART RUN, QUIT TO TITLE. No HUD overlap.

### 3.7 Post-processing, fear scaling, reduced flashing, low quality

- **`w11-highfear-normal`** — `fear=1.00`, enraged creature frozen in beam. Heavy film grain, chromatic fringe, red vignette/pulse wash; creature and corridor still readable.
- **`w11-reduced-flashing`** — Same frame, same creature position/pose (`setSpeedScale(0)` applied for both so the A/B comparison is exact), after flipping the in-game `reducedFlashing` setting: grain and chromatic aberration substantially calmer, red wash steady with no pulsing overlay; `postfx.calm=true`, `reducedFlash=true`, `document.body` carries `reduced-flash`.
- **`w11-low-quality`** — Render quality LOW → buffer 960×540 on a 1280×720 canvas (pixel ratio 0.75, assertion passed), post-FX off, shadows off. Image is softer/aliased as expected, flashlight scene and frozen creature remain clearly readable.

---

## 4. Defects found and resolved during Wave 11 visual QA

| # | Finding | Resolution | Status |
|---|---|---|---|
| V-1 | Locker slat view was effectively black after the flashlight is forced off on entering a locker. | Hidden-only eye-adaptation ramp in `src/main.js` (ambient + camera fill widening + small exposure lift), released on exit. | Fixed & re-captured |
| V-2 | `w11-death-card`: ninth stat `0 escapes / 19 runs` wrapped to two lines. | Format shortened to `0 / 19 runs` (`renderResultCards` in `src/main.js`). | Fixed & re-captured |
| V-3 | QA staging only: `suppressBanners()` left `director.roomIntroPending` armed, leaking the RECEPTION banner into later shots; the searching shot had the creature inside its own view cone. | `tests/visual_qa.mjs` clears `roomIntroPending` and banner text in `cleanOverlays`, and stages the searching pose outside the freeze cone / behind the creature's facing. | Fixed (test script) |
| V-4 | QA staging only: silhouettes/steam/attack/stalking/high-fear A/B were framed too far, overlapped by a prompt, or drifted between captures. | Re-staged in `tests/visual_qa.mjs` per the rules in §5. | Fixed (test script) |

No visual regressions were found in the ten-wave feature set: title, HUD, nine room identities, hiding, Director events, generator/escape flow, twist, pause and settings all render as designed.

---

## 5. Staging rules used for rare/transient states

Because the SwiftShader software renderer is slow (a screenshot plus settle can span seconds of game time), transient states are held through the dev-only hook surface (`window.__game`, folded out of production builds):

- **Stalking / searching / stalking-through-slat:** `entity.setSpeedScale(0)` holds position and gait; `searchPause=999` holds the search stop; the player is kept outside the creature's facing half-plane (`seenPlayer=false`) and, when the beam is on, the creature is placed at 29.5° off the beam axis (between the 27.7° freeze threshold and 51.7° visibility threshold).
- **Attacking:** `entity.setState('attacking', true)` then `attackPhase='recover'`, `attackT=999` — the recover branch ignores light and distance, so the attack pose is held indefinitely without lunging or killing.
- **Locker search:** the creature is placed 2.5 m in front of the locker with `hideTarget = player.hideSpot`; the pinned-locker hunt switches to `searching` on its own; `hideSearchT=999` prevents the rattle timer from resolving. Player pitch is set to 0.30 rad so the creature's head falls in the wide centre slit.
- **Enraged A/B:** `startEnraged(999)` + `stunT=999` + `setSpeedScale(0)` (enraged + lit normally still creeps at 0.3× speed, so the override is needed for an exact A/B).
- **Silhouette / steam:** `director.forceEvent(id)` fires the real event (cancelling the Director elsewhere with `enabled=false`), then `fx.silhouette({x,z}, 999)` holds the figure and `world.steamBurst(x,z)` emits a plume in frame. The real event's subtitle and state changes are asserted.
- **Director parked:** `director.enabled=false`, entity parked out of play (`dormant`, `active=false`), all rooms pre-added to `roomsSeen`, `roomIntroPending=null` — except the banner shot, where the real 0.8 s room-intro timer is awaited.

---

## 6. Limitations and what this report does not claim

- All 36 frames were rendered with **SwiftShader** (software). Colours and lighting are representative of the WebGL output, but frame rate, real shadow-map quality and GPU shader compilation are out of scope here and are covered by the real-GPU benchmark report.
- Captures are 1280×720 at DPR 1. Ultra-wide, 4K, touch/mobile and portrait layouts are not visually inspected here (responsive resize behaviour is covered by automated tests in `tests/suites/wave11.mjs`).
- Several creature states are staged holds (speed scale 0, timer holds). They verify pose, framing, lighting and state-machine correctness, not animation timing; animation continuity is covered by behavioural tests.
- Screenshots under `tests/shots/` are excluded from the release zip; `wave11_manifest.json` records the state facts cited above.
- No human visual-design sign-off has been performed; the human playtest report remains **PENDING — 0 participants** (`docs/WAVE_11_HUMAN_PLAYTEST_REPORT.md`).
