# SUBLEVEL B — Horror Director Design

Source of truth: `src/horror/HorrorDirector.js` (491 lines). Pure logic with injected `{world, entity, audio, fx, rng, difficultyScale}` — no DOM access, no timers, unit-testable in Node (`tests/suites/director_unit.mjs`).

---

## 1. Purpose

The Director is the pacing layer above the creature AI. It reads the player's situation (fear, position, room, speed, look-around, hesitation, hiding, fuses, power, battery, entity state) and schedules **non-lethal** psychological events: directional sounds, distant visuals, doors moving, props shifting, electrical/steam effects, silence drops and a scripted non-lethal apparition. It exists so horror beats are spaced, varied and proportionate rather than random or constant, and so the game provides breathing room after peaks.

---

## 2. Tension model (0–5)

Levels: `0 CALM`, `1 SUSPICION`, `2 UNEASE`, `3 DANGER`, `4 EXTREME FEAR`, `5 SURVIVAL CRISIS`.

Per frame:

```
danger      = info.active ? clamp(1 - info.dist / 22, 0, 1) : 0
seeEntity   = info.visible ? clamp(1 - info.dist / 26, 0, 1) : 0

target = 0.12
       + fear * 1.5
       + danger * 1.5
       + seeEntity * 0.4
       + (info.enraged ? 1.6 : 0)
       + (info.hideSearch ? 1.0 : 0)
       + fuses * 0.11
       + (power ? 0.5 : 0)
       + (battery < 25 ? 0.3 : 0)
       + (hidden ? 0.2 : 0)

if quietT > 0:
    target *= 0.92
    if not (info.enraged and danger > 0.4):
        target = min(target, 3.2)

cap = 3
if danger > 0.55: cap = 4
if info.enraged and info.dist < 11: cap = 5
target = clamp(min(target, cap), 0, 5)

tension += (target - tension) * min(1, dt * 0.45)     // smooth approach, ~2.2 s time constant
level = clamp(round(tension), 0, 5)
```

Calibration verified by `director-unit`:
- Calm exploration sits at level 0.
- A visible stalker pushes to level 2.
- Sustained dread + low battery reaches level 3.
- A locker hide-search reaches levels 3–4 and never exceeds the default cap 4.
- An enraged close chase reaches level 5.
- During a quiet window (after any event), non-enraged tension is capped at level 3 (target ≤ 3.2), except when enraged with danger > 0.4.

`quietT` is a deliberate recovery window: normal events set at least 2.5–6 s; major events set 12–19 s; silent-event (`silence`) sets 4.5 s; `notify` adds more (see §5).

---

## 3. Player-behaviour observation

| Signal | How computed | Used by |
| --- | --- | --- |
| `room` | `world.roomAt(player.x, player.z)` each frame; room changes reset `roomT` | Room intro, room bonus weights, `requires` gates |
| `lookAround` | Total |yaw delta| accumulated over 1.5 s windows, normalised `/2.4`, clamped 0–1 | `breathClose` ×1.4, `falseSteps` ×1.6 |
| `hesitation` | Grows while speed < 0.35 and not hidden/reading (clamped 0–4); decays ×0.7/s otherwise | `silhouette` ×1.4 when > 1 |
| `hidden`, `hideSpot` | From ctx | `lockerRattle` requires hidden; `apparition` requires not hidden |
| `playerSpeed` | From ctx | `hesitation` |
| `suppressT` | Decays each frame | Blocks all scheduling while > 0 |

---

## 4. Event catalogue (17 events)

All events are non-lethal. `run()` returning `false` means the event could not be staged (no valid position/door/prop); the Director then retries quickly (`eventT = 1.5 s`) without recording the event.

| # | id | Level window | Cooldown (s) | Weight | Major | `requires` | Action |
| --- | --- | --- | ---: | ---: | --- | --- | --- |
| 1 | `whisper` | 1–5 | 15 | 1.15 | no | — | Whisper panned/positioned 3–10 m away; subtitle "Whispering — <direction>" |
| 2 | `distantSteps` | 1–4 | 17 | 1.10 | no | — | Slow footsteps 5–10 m behind (55 %) or 5–11 m around; directional subtitle |
| 3 | `metalImpact` | 1–4 | 19 | 0.90 | no | — | Metal clang 4–11 m; directional subtitle |
| 4 | `breathClose` | 2–5 | 30 | 0.70 | no | — | Breathing 0.8–1.8 m directly behind; subtitle "Breathing — right behind you" |
| 5 | `silhouette` | 2–4 | 34 | 0.80 | no | — | Distant figure 7–12 m ahead with LOS for 1.5 s + low whoosh; subtitle "A figure at the end of the corridor" |
| 6 | `shadowPass` | 2–4 | 32 | 0.75 | no | — | Screen-space shadow pass FX + whisper; subtitle "Something crosses the wall" |
| 7 | `lights` | 1–4 | 22 | 0.90 | no | — | Flickers a subset of ceiling lights + electric zap 2–7 m; subtitle "The lights stutter" |
| 8 | `door` | 1–4 | 26 | 0.80 | no | at least one door > 5 m away | Toggles one distant door + creak at the door's world position; subtitle |
| 9 | `objectShift` | 1–3 | 38 | 0.65 | no | movable non-locker prop 4–10 m | Drags one crate/barrel/gurney a small validated distance + metal drag sound; subtitle |
| 10 | `falseSteps` | 2–5 | 28 | 0.80 | no | — | Footsteps directly behind (non-positional); subtitle "Footsteps behind you" |
| 11 | `scream` | 2–5 | 46 | 0.50 | no | — | Distant scream 10–20 m; directional subtitle |
| 12 | `steam` | 1–3 | 25 | 0.80 | no | room ∈ Boiler Room, Generator Room, Pump Room | Pooled steam burst 3–8 m + steam hiss; subtitle |
| 13 | `sparks` | 1–4 | 28 | 0.70 | no | room ∈ Generator Room, Records, Boiler Room | Pooled spark burst 2–6 m + 0.35 s blackout + zap; subtitle |
| 14 | `gurney` | 1–3 | 30 | 0.70 | no | room ∈ Morgue, Ward 3, Cold Storage | Shifts a prop 3–9 m (or picks a point) + gurney wheel sound; directional subtitle |
| 15 | `silence` | 0–3 | 34 | 0.60 | no | — | Ducks SFX + ambience for 4.2 s on the audio clock; subtitle "The building goes quiet"; sets `quietT ≥ 4.5` |
| 16 | `apparition` | 3–4 | 65 | 0.55 | **yes** | entity active, not enraged, dist > 13, player not hidden, and `apparitionInView` succeeds | Stages non-lethal creature apparition 9–12 m ahead in view + stinger; subtitle "It is standing in the corridor" |
| 17 | `lockerRattle` | 1–5 | 20 | 1.40 | no | player hidden with a hide spot | Rattles the locker + subtitle "Something taps the locker" |

### Room bias (`ROOM_BONUS`)

Weight multipliers per room (as exported from `ROOM_BONUS` in `src/horror/HorrorDirector.js`): Morgue (`metalImpact 1.6, gurney 1.7, breathClose 1.4`), Chapel Storage (`whisper 1.8, silence 1.5, scream 1.5, apparition 1.3`), Boiler Room (`steam 2.0, metalImpact 1.4, sparks 1.2`), Records (`objectShift 1.7, whisper 1.3, door 1.2`), Ward 3 (`gurney 1.3, distantSteps 1.3, breathClose 1.2`), Generator Room (`sparks 1.8, lights 1.4, objectShift 1.2`), Cold Storage (`breathClose 1.8, silence 1.4`), Reception (`silence 1.4, lights 1.2, distantSteps 1.2`), Pump Room (`steam 1.3, metalImpact 1.2, silence 1.1`).

**Wave 11 correction:** earlier revisions of this document listed inert leftover keys (`coldBreath`, `paper`, `hum`, `elevator`) that matched no event id. `ROOM_BONUS` was reconciled so every key names a real catalogue event with a positive weight, every playable room has an entry, and `ROOM_BONUS` is exported from the module. `director-unit` now asserts both invariants (no unknown keys, positive weights, all nine rooms present).

---

## 5. Scheduling algorithm

State: `quietT` (no events while > 0), `eventT` (countdown to next selection), `suppressT` (hard block), `history` (last 8 ids), `cooldowns` Map, `lastMajor`, `difficultyScale`.

Initial values: `quietT = 8` (constructor) / `6` (reset), `eventT = 7` / `9`, tension 0.1. This guarantees the opening seconds are quiet.

Per frame, after the tension update:

1. **Forced event** (`forceEvent(id)`, debug/tests): consumes the request; looks up the event; if `!ev.requires || ev.requires()` then runs it; on success records `lastEvent`, `history`, cooldown, and if major sets `lastMajor` and `quietT ≥ 8`; returns. Forced events **respect `requires`** and return without altering `lastEvent` when refused.
2. **Gates:** return if disabled, `ctx.reading`, or `suppressT > 0`. Decrement `eventT`; return if `quietT > 0` or `eventT > 0`.
3. **Low tension:** if `tension < 1`, set `eventT = 8 + rng*8` and return (calm players are not spammed).
4. **Candidate pool:** all events passing `_canRun(ev)`:
   - `enabled && suppressT <= 0`
   - `level` within `[ev.min, ev.max]`
   - `ev.requires()` truthy (if defined)
   - not on cooldown
   - id not in the last 3 history entries
   - if `ev.major`: `time - lastMajor ≥ 28 × difficultyScale`
   If the pool is empty, `eventT = 2 + rng*3` and return.
5. **Weighted pick:** weight = `ev.weight × room bonus × look-around/hesitation modifiers`; roulette selection using `rng()`.
6. **Run & reschedule:**
   - On success: record `lastEvent`, `lastEventAt`, push history (max 8), set cooldown `ev.cd / max(0.8, difficultyScale)`.
     - Major: `lastMajor = time`, `quietT = max(quietT, 12 + rng*7)`, `eventT = 8 + rng*5`.
     - Non-major: `quietT = max(quietT, 2.5 + rng*3.5)`, `eventT = max(2.2, 5.5 + rng*4.5 − tension × 0.4)`.
   - On failure (`run()` returned `false`): `eventT = 1.5`.

### Guarantees

- Minimum 2 s between any two scheduled events (`eventT` floor 2.2 s) and a quiet window after every event.
- No repeat of an event within the last 3 scheduled events; per-event cooldowns add further spacing.
- Major (`apparition`) events at least **28 s** apart × `difficultyScale` (28 s Normal, 33.6 s Nightmare, 40.6 s Hardcore) and open a 12–19 s quiet window.
- Calm players (tension < 1) see at most one scheduling attempt every 8–16 s and none while `quietT > 0`.
- Difficulty effect on cadence is explicit: cooldowns are divided by `max(0.8, difficultyScale)` (shorter on higher difficulty) while the major-event gap is multiplied by `difficultyScale` (longer). Creature speed, battery drain and fear gain scale independently in `settings.js`/`main.js`.

### Tested pacing (executed, `director-unit`)

A 10-minute simulated session with `Math.random`-like injected RNG (seeded) verified: no event repeats within the last 3; consecutive events ≥ 2 s apart; average gap ≥ 6 s; at most 7 events in any 30 s window; ≥ 400 s span produced at least one major event; major events never closer than 28 s.

---

## 6. Room intros

- `ROOM_LINES` maps each of the 9 rooms to a line (e.g. Reception: "The elevator is dead. The building is not."; Morgue: "The drawers are empty. All of them.").
- On the first observation of a room (`roomsSeen` Set), a 0.8 s countdown (`roomIntroPending`) triggers `fx.roomIntro(room, line)` → `main.js` banner (`#roomBanner`, 3.8 s tracked timer).
- Re-entering a seen room does not replay the intro. `reset()` clears `roomsSeen`, `room = ''`, `prevRoom = null` so a fresh run replays intros from Reception.

---

## 7. Subtitles and direction labels

- `_sub(text, ms)` calls `fx.subtitle(text, ms)`. `main.js` ignores it when `settings.subtitles` is false and cancels any active timer when subtitles are toggled off.
- `_dirLabel(pos)` classifies the position relative to the player's yaw: forward dot > 0.35 → "ahead", < −0.35 → "behind you", else "beside you", or left/right by the lateral component. `_audioPos(pos, text, ms)` formats `<Text> — <direction>`.
- Events with inherent direction (whisper, distantSteps, metalImpact, scream, gurney) use directional subtitles; body-centred events use fixed text ("Breathing — right behind you", "Footsteps behind you", etc.).

---

## 8. `notify(kind)` — external suppression

| kind | Caller | Effect |
| --- | --- | --- |
| `fuse` | `pickFuse` | `suppressT ≥ 5`, `quietT ≥ 3.5` (let the scripted fuse beat breathe) |
| `power` | `activatePower` | `suppressT ≥ 10`, `quietT ≥ 6` (let the endgame chase dominate) |
| `scare` | `die()` (jumpscare) | `suppressT ≥ 4`, `quietT ≥ 5` |
| `hide` | `enterHide` | `quietT ≥ 2.5` |
| `reading` | `openNote`/`openSigil` | `quietT ≥ 2` (plus scheduling is hard-blocked while `ctx.reading`) |
| `death` | `die()`, `win()` | `enabled = false` |

**Wave 11 correction:** the `scare` suppression kind is now wired to the jumpscare in `die()` (previously it was an unused API branch), and `death` is sent by both `die()` and `win()` so the Director stops scheduling as soon as a run ends. `reading` also blocks scheduling directly (`ctx.reading` check) so no subtitle, audio cue or event starts while a note is open. `fuse`, `power`, `scare`, `death` and `reading` suppression behaviour is verified in `director-unit`.

---

## 9. Integration map (`main.js` → Director)

`director.update(dt, time, ctx)` receives:
`{ player: {x, z, yaw}, hidden, hideSpot, speed, reading, fear, fuses, power, battery, entityInfo }`.

`fx` object supplied by `main.js`:
- `subtitle(text, ms)` — `#subtitle`, respects subtitles setting.
- `roomIntro(name, line)` — `#roomBanner`.
- `silhouette(pos, dur)` — pitch-black humanoid silhouette mesh placed at `pos`, facing the player, visible for `dur` seconds (`silhouetteT` countdown, then `visible = false`).
- `shadowPass()` — screen-space wall-flicker scare: raises the post-FX glitch pulse (reduced-flashing cap when enabled), flickers a subset of lights and plays a whoosh. **It does not render a shadow map** (the event id is a legacy name; corrected in Wave 11).

`setRng(rng)` is called per run; daily runs use `mulberry32(seed)`. `setDifficulty(scale)` receives `DIFFICULTIES[diff].director` (1.0 / 1.2 / 1.45). `reset()` is called from `resetTransient()`.

---

## 10. Verification summary

| Suite | Checks | Status |
| --- | ---: | --- |
| `director-unit` (pure Node, fake world/audio/fx/entity) | 38 | 38 passed |
| `director-entity-audio` (in-browser integration: real event staging in rooms, subtitles, silhouette, particles, prop shift, locker rattle, apparition gating, automatic scheduler, reset) | 69 total (shared with AI/audio) | 69 passed |

Covered in `director-unit`: 17 event IDs present with cooldowns ≥ 15 s; non-lethal events never call `onKill`/damage; `ROOM_BONUS` contains only real event ids with positive weights and an entry for every playable room; initial quiet window; first-room intro once; calm tension level 0 and no spam; sustained tension fires varied events; 10-minute pacing bounds (no repeat within last 3, ≥ 2 s gaps, average ≥ 6 s, ≤ 7 per 30 s); major gating (≥ 28 s); tension levels 0–5 + quiet cap; forced-event `requires` gating for `apparition`/`lockerRattle`/`sparks`; reading/disabled suppression; `notify('fuse')`, `notify('power')`, `notify('scare')`, `notify('death')` + `reset`; new-room intro; directional subtitle formatting.

Covered in `director-entity-audio`: room tracking + HUD label; first-visit banner; `door` event toggles exactly one door (regression for defect #1); audio events emit directional subtitles; silhouette placement/teardown; pooled steam/spark bursts; `objectShift` moves exactly one non-locker prop a small validated distance; `lockerRattle` only while hidden; `apparition` refused while dormant and staged once active with a quiet window; automatic scheduler runs without back-to-back repeats.

Not unit-tested directly: subjective scare quality and real-player pacing (requires human playtesting — see `WAVE_11_HUMAN_PLAYTEST_REPORT.md`, currently **PENDING — 0 participants**). `shadowPass` is verified by no-error execution in `director-entity-audio` and visually inspected in `tests/shots/w11-event-shadowpass.png` (see `WAVE_11_VISUAL_QA_REPORT.md`). The end-to-end `die()`/`win()` wiring of `notify('scare')`/`notify('death')` is asserted in `tests/suites/wave11.mjs`.
