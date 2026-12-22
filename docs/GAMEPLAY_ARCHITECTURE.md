# SUBLEVEL B — Gameplay Architecture

This document describes how the upgraded game plays and how the runtime is put together. It reflects the code as built (`npm run build` → `dist/bundle.js`).

---

## 1. Preserved core loop (unchanged identity)

1. The player wakes in **Reception** (south-west lobby). The elevator is dead.
2. Collect **5 fuses** hidden across the facility: Ward 3 (fuse 1), Morgue (fuse 2), Chapel Storage (fuse 3), Records (fuse 4), Boiler Room (fuse 5).
3. Bring them to the **breaker** on the north wall of the Generator Room (centre of the map) and hold `E` once all five are carried. Fuses insert over 5 × 150 ms clunks, power comes on, the exit unlocks, and the creature becomes permanently **enraged** after a short 3.5 s stun.
4. Run back to the **Reception elevator** and reach the exit to win.
5. The creature **only moves when the flashlight beam is not on it** (normal phase). Every fuse collected makes it faster. The beam drains the battery (1.02 %/s base, plus beam-strain penalty), and batteries (+50 %, or difficulty-scaled) are placed in five fixed spots.
6. Winning triggers the original **twist**: 5.5 s after the win card, the face flashes and the subtitle gains "It followed you out." (suppressed face flash in reduced-flashing mode).

Original map identity (Ashgrove Sanatorium, 25×23 cells of 3 m, 9 rooms) is preserved cell-for-cell in `src/map.js`.

---

## 2. Runtime state machine

```
loading ──► title ──► playing ──► paused ──► playing
               ▲         │  │        │
               │         │  └────────┴──► title (quit)
               │         ├──► dead  ──► playing (walk back in) | title
               │         └──► win   ──► playing (play again)   | title
               └────────────────────────────┘
```

| State | Simulation | Rendered | Notes |
| --- | --- | --- | --- |
| `title` | no | yes (slow camera orbit, 49–52 draw calls) | Records, archive progress and run options shown; settings accessible |
| `playing` | yes (unless `reading`) | yes | HUD visible; pointer lock requested on click |
| `paused` | no | yes (dimmed/faded) | Opened by `Esc`/`P`, pointer-lock loss, or `pause()`; `Esc`/`P` or KEEP GOING resumes |
| `dead` | no | yes | Death jumpscare face → result card + badges after 0.9 s (or 0.5 s reduced) |
| `win` | camera fly-out only | yes | White-out → face → win card at 0.75 s → twist at 5.5 s |

`reading` is an orthogonal flag: opening a note or sigil freezes the simulation while remaining in `playing`, clears held keys, and closes on `E`/`Esc`/`Space`/`Enter` or after 16 s.

---

## 3. Player model (`src/main.js`)

| Property | Value / behaviour |
| --- | --- |
| Position / eye height | `player.x, z`; `camera.position.y = 1.66` + head-bob when moving |
| Walk / sprint speed | 3.05 m/s / 5.15 m/s; stamina 0–100, sprint drains 21/s and requires stamina > 1, regenerates 13/s when not sprinting |
| Collision radius | 0.42 m (creature uses 0.34 m) via `world.tryMove` (sub-stepped in ≤ 0.2 m increments; blocks walls, closed doors, solid props) |
| Look | `yaw`, `pitch` clamped ±1.32 rad; mouse sensitivity `0.0022 × settings.sensitivity`; drag-look fallback when pointer lock unavailable; while hidden yaw is clamped to ±0.6 rad around the locker view and pitch ±0.55 |
| Flashlight | `F` toggles; SpotLight 0xfff0d0, distance 27, angle 0.56, casts 1024² shadow; cannot be toggled while hidden; dead battery refuses toggle |
| Battery | Starts 82 (Normal) / 72 (Nightmare) / 62 (Hardcore); drains `1.02 × mods.drain` per second, multiplied by up to ~2.2× under beam strain; +50 / +40 / +30 per battery (capped at 100); auto-pickup within 1.15 m (unless No Batteries challenge) |
| Stamina | 100; sprint drains 21/s, walking/idling regenerates 13/s (HUD bar) |
| Noise | Footsteps every 1.95 m walking (strength 0.34) / 2.65 m sprinting (0.8); fuse pickup 0.65; door use 0.45; locker exit 0.8; gasp 1.0 |

### 3.1 Hiding & breath hold (Wave 04)

- Hiding spots are the **13 locker props** in the world. Each exposes `{x, z, ax, az, baseYaw, occupied, kind}`; `ax/az` is the approach side 0.9 m in front of the locker.
- `E` within 1.38 m of an unoccupied locker on its approach side enters: light is switched off and remembered, view snaps to the locker slats, `#hideOverlay` covers the view (z-index 15, under the HUD meters), breath meter and hint become visible, a creak and breath-hold audio cue play, `stats.hides++`.
- **Breath hold:** hold `ControlLeft`, `ControlRight` or `Space`. Breath drains 1 → 0 in **5.5 s**; recovers in **4.2 s** while hidden and not holding, **3 s** outside. If breath hits 0, `breathLocked` engages, the player gasps audibly (`hearNoise(x, z, 1.0, 'gasp')`), a subtitle appears. Breath re-locks only after recovering above 0.3.
- **If the creature watched you enter** (`entity.active && !entity.enraged && entity.seenPlayer`), `entity.noticeHide(spot, true)` sends it to investigate the locker. On arrival it enters the hide-search block: `hideSearchT = 4.2 s`, rattles the locker (`onVocal('rattle')` → `audio.lockerRattle`), pins itself there, faces the locker. A gasp sets `hideFound` and triggers `_startAttack`. Surviving the 4.2 s window makes it leave (`retreating`, `onVocal('leave')`).
- Exiting (`E`) is blocked while the creature is searching that locker within 2.3 m ("Not yet. It is still out there."). On exit, light is restored if it was on and battery remains, the entity's hide state is cleared, and a small noise is emitted if the creature is within 5.5 m.
- Hidden players are protected from the ordinary kill check unless `hideFound && hideTarget` (i.e. the creature knows and is attacking that locker).

---

## 4. World & interactables (`src/world.js`, `src/map.js`)

### 4.1 Facility

- Rooms: Reception (spawn + elevator), Ward 3, Records, Morgue, Generator Room (breaker), Chapel Storage, Boiler Room, Pump Room, Cold Storage.
- Connections: main east-west hallway (row 7), south corridor (row 15), and **11 vertical connectors** that each contain a door cell:
  `(4,6)`, `(13,6)`, `(20,6)`, `(3,8)`, `(20,8)`, `(13,14)`, `(3,14)`, `(20,14)`, `(12,16)`, `(3,16)`, `(21,16)`.
- **Doors:** `(4,6)` always starts closed; each other door starts open with seeded probability ~0.32. `E` within 2.2 m toggles a door; closing is refused if the player stands within 1.35 m of the door centre. Each door has a sliding mesh and a thin collider matching its state; `doorAtCell(cx, cy)` maps cells to doors; `randomDoorAwayFrom(x, z, 5)` serves the Director.
- **Props:** lockers, crates, barrels, gurneys placed by hand per room. Crates/barrels/gurneys are movable via `shiftPropNear(x, z, rMin, rMax)` for the Director's `objectShift`/`gurney` events (validated against walls, other props, and the player). Lockers are excluded from shifting. Nav grid marks cells whose centre is blocked by a prop.
- **Lights:** 11 ceiling emergency lights with flicker; world blackout (`blackout(t)`) and selective flicker (`flickerSome()`). Power restoration switches the facility lighting state (`setPower`).

### 4.2 Interactables

| Interactable | Count | Placement | Interaction |
| --- | ---: | --- | --- |
| Fuses | 5 | Ward 3, Morgue, Chapel, Records, Boiler | `E` within 1.8 m → pickup with staged events per fuse (see below) |
| Batteries | 5 | Records, Boiler, Pump, Cold Storage, Morgue | Auto-pickup within 1.25 m (+50 %/40/30 battery); disabled by No Batteries challenge |
| Notes | 8 | One per room cluster (Ward 3, Morgue, Records, Generator, Chapel, Boiler, Cold Storage, Reception) | `E` within 1.5 m → opens reader, pauses sim, adds to run + persistent archive |
| Sigils ("Echoes") | 2 | `(4,20)` Pump Room, `(21,5)` Records | Needs the flashlight on and battery > 0; `E` within 1.5 m recovers lore, glitch pulse, adds to archive |
| Breaker | 1 | Generator Room north wall | `E` within 2.0 m: with < 5 fuses shows remaining count; with 5 inserts all fuses and restores power |
| Elevator exit | 1 | Reception | Locked until power; once unlocked, walking within 1.5 m of the elevator wins |
| Doors | 11 | vertical connectors | `E` toggles |
| Lockers | 13 | rooms | `E` hides/exits |

**Fuse pickup staging** (keeps the original progression beats, now amplified):
- Fuse 1: lights gutter, 1.0 s blackout, whisper, "Something wakes in the dark."
- Fuse 2: slam + whisper, creature teleports 9–13 m away (if valid).
- Fuse 3: apparition in view 9 m ahead if the corridor allows (or teleport + stinger), face flash unless reduced flashing.
- Fuse 4: stinger, face flash, flicker + 1.4 s blackout, teleport 7–10 m away.
- Fuse 5: stinger, 1.0 s blackout, objective directs to the Generator Room.

### 4.3 Narrative texts

8 notes: *Admitting Form — Patient 41*, *Nursing Log — Ward 3*, *Morgue Inventory — Drawer 9*, *Records — Missing Page*, *Generator Maintenance*, *Chapel Letter*, *Boiler Incident Report*, *Cold Storage Manifest*.
2 sigils/Echoes: *Echo — The First Night*, *Echo — Room 41*.
Notes and sigils persist in `localStorage` under `sublevelb.lore.v1` and are listed as `ARCHIVE n/8 NOTES · n/2 ECHOES` on the title screen. Per-run counts `notes`, `sigils` appear on result cards and unlock badges (`ARCHIVIST` for ≥ 6 notes, `TWO ECHOES` for both sigils).

---

## 5. Items, difficulty and modes

| Difficulty | Creature speed | Battery drain | Fear gain | Start battery | Battery pickup | Director cadence scale (`difficultyScale`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Normal | 1.0× | 1.0× | 1.0× | 82 | +50 | 1.0 |
| Nightmare | 1.15× | 1.15× | 1.25× | 72 | +40 | 1.2 |
| Hardcore | 1.25× | 1.3× | 1.4× | 62 | +30 | 1.45 |

Run options are snapshotted at `resetTransient()` so toggling settings mid-run cannot mutate the active run:

- **Daily seed:** `mulberry32(dailySeed())` for Director and (with a derived seed) entity RNG; badge `DAILY #<yyyymmdd>`.
- **No batteries:** battery pickups are not collected; badge `NO BATTERIES`.
- **Speedrun:** badge `SPEEDRUN`, tracks fastest escape (fastest time is always tracked in records).
- **Result badges:** difficulty label, daily seed, no batteries, speedrun, `UNDER 2:30` (win ≤ 150 s), `ARCHIVIST` (≥ 6 notes), `TWO ECHOES`, `NEW RECORD`.
- **Title meta line:** `ESCAPES n / RUNS n · FASTEST mm:ss · ARCHIVE n/8 NOTES · n/2 ECHOES`; run options line lists active difficulty/mode flags.

---

## 6. HUD & screens (`index.html`)

- **HUD:** fuse count `FUSES n / 5` + 5 pips, objective line, room label, `NOTES n / 8 · ECHOES n / 2`, LIGHT bar, STAMINA bar, BREATH bar + hide hint (only shown while hidden), crosshair, interaction prompt (`[E] …`), toast message, fear edge vignette.
- **Room banner:** first entry into each room shows the room name and a flavour line from the Director (`ROOM_LINES`), timed via tracked timer.
- **Subtitle:** bottom-centre directional subtitle for Director audio cues; suppressed entirely when subtitles are disabled (and any active subtitle is immediately cancelled).
- **Note reader:** title + preformatted body; closes on key or 16 s timeout; pauses simulation.
- **Title / Pause / Dead / Win screens:** all buttons wired, result cards computed from `stats`, badges, retry paths reset the run (`startFresh`).
- **Settings screen:** opened from title or pause; 4 volume sliders, sensitivity, post-processing toggle, reduced-flashing toggle, subtitles toggle, quality select, shadow select, difficulty select, daily/no-batteries/speedrun toggles. Every control updates the live system and saves to `localStorage`.

---

## 7. Input map

| Input | Action |
| --- | --- |
| `W A S D` / arrows | Move |
| Mouse (pointer lock or drag) | Look |
| `F` | Toggle flashlight |
| `Shift` | Sprint |
| `E` | Interact (notes, sigils, fuses, breaker, doors, lockers, leave locker, close note) |
| `Ctrl` (left/right) / `Space` | Hold breath while hidden (Space/Enter also close the note reader when reading) |
| `Esc` / `P` | Pause / resume (Esc also closes settings or note reader first) |

---

## 8. Debug / test API (`window.__game`)

> **Wave 11:** this entire surface is now **development-only**. It is defined inside `if (__DEV_HOOKS__) { … }` in `src/main.js`; `npm run build` (`__DEV_HOOKS__=false`) dead-code-eliminates it so the production `dist/bundle.js` exposes no debug globals, while `npm run build:dev` emits `dist/dev/bundle.js` with hooks enabled for the test suites (which intercept `/dist/bundle.js` → dev bundle) and for `tests/visual_qa.mjs`. `tests/suites/production.mjs` asserts the production bundle has none of `__game`, `__benchEmit`, `__DEV_HOOKS__`, `renderer`, `scene`, `camera` on `window`.

Used by the test suites and manual QA (dev bundle only):

- **State:** `snap()`, `state`, `records`, `lore`, `player`, `settings`, `run`
- **Control:** `start()`, `restart()`, `quitToTitle()`, `pause()`, `resume()`, `setSetting(key, value)`, `setPos(x, z)`, `look(yaw, pitch)`, `forceEvent(id)`, `silhouette(pos, dur)`, `collectFuse(n)`, `collectNote(id)`, `win()`, `die()`
- **References:** `entity`, `director`, `audio`, `world`, `postfx`, `flashlight`, `fx` (`subtitle`, `roomIntro`, `silhouette`, `shadowPass`), `hideSpots`, `settingsPanel`, `camera`
- **Globals:** `window.renderer`, `window.scene`, `window.camera`

`snap()` returns: `state, fear, fuses, power, t, battery, lightOn, stamina, px, pz, yaw, hidden, breath, holdingBreath, reading, notes, sigils, difficulty, seed, room, tension, tensionLevel, lastEvent, mode, entity{x,z,state,frozen,active,enraged,dist,seenPlayer,hideTarget,hideFound,strain}, audio{ready,voices}, postfx{enabled,calm}, winTimer, winTwisted, reducedFlash, subtitles`.

---

## 9. Data-flow per frame (playing)

```
input/mouse ──► player movement (world.tryMove) ──► footstep noise ──► entity.hearNoise
player.hidden ──► breath drain/recover ──► gasp ──► entity.hearNoise('gasp')
audio.setListener(player)
battery drain (with entity.info.strain)
reading guard ──► pauses below
director.update(dt, time, ctx) ──► events ──► audio / world FX / subtitles / entity.apparitionInView
entity.update(dt, time, ctx) ──► state, attack, hide search, movement, onKill/onVocal/onStep/onTeleport
audio.updateEntity(entity.info) ──► frozen/lit/distance driven loop
flashlight/fill intensity lerp, pickups, exit check, fear update, heartbeat, postfx uniforms
world.update(dt) (particles, lights, interactable glow)
HUD update, title meta — fade/white transitions
```

All callbacks from entity (`onKill`, `onStep`, `onTeleport`, `onVocal`) route back into `main.js`, which owns all timers and screen transitions.
