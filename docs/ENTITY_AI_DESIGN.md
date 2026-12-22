# SUBLEVEL B — Entity AI Design

Source of truth: `src/entity.js` (841 lines) and `src/ai/navigation.js` (155 lines). All constants below are read from the code, not aspirational.

---

## 1. Design goals

- **Preserve the creature's identity:** a tall pale figure with pinpoint eyes that **freezes in the flashlight beam**, gets faster with each fuse, appears in front of the player on the third fuse, and turns permanently enraged when the breaker is thrown.
- **Replace the binary "chase/freeze" loop with a legible state machine** that observes, stalks, investigates sound, searches, retreats, attacks with an escapable wind-up, and can be evaded by breaking line of sight, closing doors, or hiding in a locker.
- **Fair, not random.** Every kill passes through a telegraphed wind-up. There is no off-screen instant kill, no unavoidable spawn-on-player, and the beam is a real counter (it freezes the creature, cancels normal wind-ups, and slows an enraged one to 30 % speed while draining the battery faster).

---

## 2. State machine

Eleven states with an explicit transition table (`TRANSITIONS`). `setState(next)` refuses transitions not listed unless `force = true` is used by scripted events.

| State | Meaning | Typical exit |
| --- | --- | --- |
| `dormant` | Pre-first-fuse. Frozen, dim eyes. | `setActive()` on first fuse → `observing` |
| `observing` | Brief awakening: stands and turns toward the player for 2.4 s. | → `stalking` |
| `stalking` | Default passive-aggressive mode. Drifts toward the player's area, may blink closer when unobserved. | `noise` → `investigating`; sees player < 8.5 m → `hunting`; dist < 1.55 m → `attacking`; scripted → `apparition`/`enraged`/`stunned` |
| `investigating` | Walks to the last noise position. | sees player → `hunting`; reaches noise (< 1.5 m) or 8 s elapsed → `searching` |
| `hunting` | Direct pursuit of the visible player, or last known position while memory lasts. | loses player + memory expires → `searching`; dist < 1.05 m and not frozen → `attacking`; dist > 20 m unseen for 4 s → `stalking` |
| `searching` | Checks up to 3 points around the last known position, 1.1 s pause per point, 11 s cap. Also used while rattling a locker (see §7). | sees player → `hunting`; list exhausted / 11 s → `retreating` |
| `retreating` | Disengages for 5 s. | sees player → `hunting`; 5 s → `stalking` |
| `attacking` | Wind-up → lunge → recover (see §5). | recover done → `hunting` / `enraged`; wind-up cancelled → `hunting` / `enraged` |
| `stunned` | Scripted immobilisation (e.g. 3.5 s after power-on enrage). | timer expires → `enraged` |
| `enraged` | Post-power permanent pursuit. Never freezes; 2× speed; red eyes. | only `attacking` or `stunned` |
| `apparition` | Non-lethal scripted appearance in view (fuse 3 or Director `apparition`). Frozen 2.6 s, then vanishes. | `vanish()` → `stalking` |

`enraged` is a persistent flag: once true, the machine re-forces `enraged` whenever it finds itself in another state (except `attacking`/`stunned`).

### Speed

```
speedFor(collected):
  base = enraged ? 3.0 : (collected <= 0 ? 0 : 1.5 + 0.3 * (collected - 1))
  return base * speedScale           // speedScale = difficulty speed multiplier
```

- Fuses 1–5 (not enraged): 1.5, 1.8, 2.1, 2.4, 2.7 m/s (× difficulty 1.0 / 1.15 / 1.25).
- Enraged: 3.0 m/s (× difficulty) — faster than walking (3.05 m/s × 1.0 ≈ equal on Normal, outruns walk on Nightmare/Hardcore), slower than sprinting (5.15 m/s).
- In the beam: non-enraged `speed = 0`; enraged `speed *= 0.3` (0.9 m/s on Normal).
- In `stalking` while unseen and within 3.4 m, speed is 0 so it does not silently body-block the player around corners; at closer range and detected it attacks.

---

## 3. Perception

Computed every update from the camera state (`px, pz, camPos, camDir, lightOn`):

| Quantity | Rule |
| --- | --- |
| `dist` | Horizontal distance from entity to player |
| `los` | `world.hasLOS(camPos.x, camPos.z, this.x, this.z)` — 0.2 m wall sampling |
| `lit` (beam on me) | `lightOn && los && dist < 21 && dirDot > 0.885`, where `dirDot` is the dot product between the camera forward vector and the normalised vector camera → entity eye (y = 1.5) |
| `visible` (in view cone) | `los && dist < 26 && dirDot > 0.62` |
| `seenPlayer` (entity's own sight) | `!hidden && LOS(entity → player) && dist < sightRange && cos(angleBetween(entity.yaw, toPlayer)) > 0.05`, with `sightRange = 18` (26 enraged) |
| Memory | Seeing the player stores `lastKnown`, resets `lastSeenT`, sets `memoryT = 12 s`, `alert = 1`. Being hit by the beam while not seeing the player also records `lastKnown` and `memoryT ≥ 6 s`. |

`pan` is derived for directional audio: `clamp((dx·-camDir.z + dz·camDir.x) / max(0.8, dist), -1, 1)`.

### Freeze rules (priority order)

1. `apparition` → frozen; timer ticks down, then `vanish()` + `onTeleport('vanish')`.
2. `dormant` → frozen.
3. `stunT > 0` → decrement; frozen; on expiry, if enraged → `enraged`.
4. `attacking` → **not** frozen (beam can cancel the wind-up instead, §5).
5. `enraged` → never frozen.
6. Otherwise → `frozen = lit`.

When a wind-up is cancelled by the beam mid-frame, `_cancelAttack()` immediately sets `frozen = !enraged && beamOnMe` and writes `info.frozen` so the same frame reports the correct freeze state (covered by a regression test).

### Beam strain (fairness counter)

`beamLockT` accumulates up to 8 s while `lit`, decays 1.6× when not lit. `info.strain = clamp(beamLockT / 6, 0, 1)`. `main.js` multiplies battery drain by `1 + (strain - 0.35) × 1.9` above 0.35, so holding the beam on the creature continuously drains the battery roughly twice as fast. Visual feedback: the creature trembles (`r<position>` jitter `0.008 + beamLockT·0.002`), tilts more at high lock, eyes glow harder (emissive 3.8 vs 2.4), a subtitle warns once every 9 s when strain > 0.6, and the torch flickers at strain ≥ 0.98.

---

## 4. Movement, navigation and doors

- **`NavGrid`** (`src/ai/navigation.js`): 25×23 grid; a cell is blocked if it is a wall or if a prop's collision circle overlaps the cell centre at radius 0.36 m. `nearestFree` searches a ring up to radius 3; `path()` is BFS with reusable `Int32Array` buffers (no per-call allocation for the queue/predecessor tables).
- **Smoothing:** `smooth(path, x, z, 0.34)` greedily skips up to 4 waypoints ahead if `lineWalkable` passes. `lineWalkable` samples walls, props **and closed doors** every 0.2 m so a closed door cell is never skipped out of the route.
- **Repath cadence:** every 0.4 s (0.22 s enraged). If the target is unreachable, retargets to `nearestFree` within 3 cells. Unreachable target cells cause an empty path; `_moveAlongPath` then walks straight at the target as long as it is farther than 0.05 m (this fixes the "stops 1.15 m short" bug).
- **Doors:** when the next waypoint cell contains a closed door and the entity is within 2.8 m of it, it calls `world.openDoor(door)` and waits 0.55 s (`doorWait`) while the panel slides open. If the entity is somehow standing inside a closed door cell (e.g. the player closed it from the far side or the Director toggled it), it opens that door and waits 0.55 s.
- **Collision:** `world.tryMove(x, z, dx, dz, 0.34)` sub-stepped at ≤ 0.2 m; wall sliding per axis.
- **Stuck recovery:** if movement < 0.004 m for 0.55 s, clears the path, forces a repath in 1 s, and sidesteps 0.45 m to a random side.
- **Blink teleport:** in `stalking`, only while `!enraged && !lit && !visible && dist > 15`, `teleCooldown <= 0`, and 8 s since last teleport. `teleportNear(px, pz, camDir, 9, 13, true)` picks a free, non-blocked, collision-free cell 9–13 m from the player, with player line of sight, not in the player's forward cone (`dot ≤ 0.45`). Sets `teleCooldown = 7–12 s` on success, 2 s on failure. Fuse pickups also call `teleportNear` (9–13 m for fuse 2, 8–11 m for fuse 3 fallback, 7–10 m for fuse 4) with cooldown reset.
- **Footsteps:** `onStep(distance)` every 0.7 s stalking / 0.48 s otherwise / 0.32 s enraged while moving; `main.js` maps it to `audio.entityStep(proximity, pan)`.

---

## 5. Attacks & fairness

`_startAttack(ctx)` enters `attacking` with `attackPhase = 'windup'`, `yaw` locked toward the player, clears the path, emits `onVocal('shriek')` (stinger + glitch pulse), and sets `attackT`:

| Phase | Normal | Enraged | Behaviour |
| --- | ---: | ---: | --- |
| Wind-up | 0.52 s | 0.26 s | Faces player. **Cancelled** if `dist > 1.9` (2.2 enraged) or, when not enraged, if the beam `litNow` is on the creature (recomputed in `_updateAttack`). Cancellation returns to `hunting`/`enraged`, applies the immediate freeze fix, no damage. |
| Lunge | 0.24 s | 0.32 s | Moves along facing at `5.5 × lungeSpeed` (`lungeSpeed` 0.85 normal / 1.1 enraged, so ≈ 4.7 / 6.05 m/s) via `world.tryMove`; collision radius 0.32 m. At phase end kills if player within 1.05 m (normal) / 1.3 m (enraged). |
| Recover | 0.55 s | 0.55 s | Stands still (vulnerable to the beam), then returns to `hunting` / `enraged`. |

Additional kill entry points, all inside `_startAttack`:
- `hunting`: `dist < 1.05 && !frozen` → `_startAttack`.
- `enraged`: `dist < 1.2 && !frozen` (never frozen) → `_startAttack`.
- Generic end-of-update check (when not attacking/apparition/frozen/active): `dist < 0.95` (1.15 enraged) → `_startAttack`. Hidden players are exempt unless `hideFound && hideTarget`.
- `apparition` is lethal only if created with `lethal = true` and `dist < 0.6`; all gameplay uses (fuse 3, Director) are non-lethal with `dist ≥ 6–9 m`.

`_startAttack` is a no-op if already `attacking` — so the 0.52 s wind-up cannot be skipped.

---

## 6. Noise response

`hearNoise(x, z, strength, source)`:

- Ignored if inactive or enraged.
- Range `5 + strength × 16` metres (walk 0.34 → 10.4 m; sprint 0.8 → 17.8 m; gasp 1.0 → 21 m).
- Without line of sight, effective range is 60 % of the above.
- Stores `noise {x, z, strength, source}`, `noiseT = 2.6 s`, head-look target for 1.4 s.
- In `stalking` / `observing` / `searching`: switches to `investigating` aimed at the noise.
- **Gasp rule:** if `source === 'gasp'` and a `hideTarget` is set, sets `hideFound = true` and moves to `investigating` the locker (unless already attacking).

| Source | Strength | Where emitted |
| --- | ---: | --- |
| Walk step | 0.34 | Every 1.95 m walked |
| Sprint step | 0.80 | Every 2.65 m sprinted |
| Door use | 0.45 | On `E` open/close |
| Fuse pickup | 0.65 | On pickup |
| Locker exit | 0.80 | On leaving a locker if entity within 5.5 m |
| Gasp | 1.00 | Breath reaches 0 while hidden |

---

## 7. Hiding-spot interaction

- `noticeHide(spot, seen)` is called only when the player enters a locker **while the creature can see them** (`entity.active && !entity.enraged && entity.seenPlayer`). It stores `hideTarget = spot`, `hideFound = false`, `hideSearchT = 0`, targets the locker, and enters `investigating`.
- The hide-search block runs **above** the regular state machine. When `hideTarget && ctx.hidden` and the creature is within 1.45 m of the locker:
  - `hidePinned = true` — the entity is pinned to the spot (no patrol drift).
  - First frame: `hideSearchT = 4.2 s`, state forced to `searching`, `onVocal('rattle')` (→ `audio.lockerRattle` at the locker position, subtitle "Something taps the locker" / "Something brushes the bedframe").
  - Every frame it turns to face the locker and decrements `hideSearchT`.
  - If `hideFound || ctx.gasp` → `hideFound = true`, unpins, `_startAttack(ctx)`. A successful attack kills the hidden player because `hideFound && hideTarget` removes protection from the ordinary kill check.
  - If the timer reaches 0 → clears `hideTarget`, emits `onVocal('leave')` (→ `audio.breathClose`), enters `retreating`. The player can then exit safely.
- If the creature did **not** see the player enter, it has no `hideTarget`; the hidden player is invisible to its sight (`seenPlayer = false`) and exempt from the kill check. Noise (gasp) without a hideTarget simply redirects it to the noise position.
- Locker entry/exit and the forced 4.2 s window are exercised in `hide-lore` and `director-entity-audio`, including the pre-drained-breath → gasp → death path and the hold-breath → survive path.

---

## 8. Animation & readableness (`_animate`)

- **Body bob/lean:** bob amplitude 0.035 stalking / 0.05 walking / 0.075 running, frequency 5.2 / 8.5 / 11 Hz, lean 0.08 idle → 0.12 moving → 0.2 running → 0.34 enraged → 0.38 attacking.
- **Arms:** swing ±0.32/0.55/0.8 rad; during attacks reach −1.3 rad wind-up → −1.75 rad lunge; while frozen they droop with `tilt` (grows faster once `beamLockT > 2.5`); otherwise idle sway.
- **Head:** leads the body toward look targets/stimuli (±1.0 rad clamp); while frozen or observing it keeps facing the player (yaw ±0.95, pitch ±0.35); micro-jitter stronger when frozen (0.03 vs 0.012) plus tilt and dormant roll.
- **Eyes/pupils:** pupils track the player even while the body is frozen; glow lerps 0.35 dormant / 2.4 normal / 3.8 frozen with a 9 Hz ±0.5 pulse; enraged swaps eye and glow colours to red (`0xff2a1a` / `0xff3b2a`).
- **Mouth:** scale-Y target 1.5 idle → 2.4 (×1.5 = 3.6) on lunge, 2.7 wind-up, 2.7 enraged, 2.4 vocalising.
- **Hands:** fingers curl while running/attacking.
- **Tremble:** root jitter when frozen by the beam, amplitude scaling with `beamLockT`.

These cues make state legible without UI: drooping frozen pose + bright eyes = safe to hold; red eyes + wide mouth + forward lean = enraged; arms raised = wind-up (cancel now).

---

## 9. Hooks into the rest of the game

| Hook | Direction | Consumer |
| --- | --- | --- |
| `entity.update(dt, time, ctx)` | main → entity | returns nothing; writes `entity.info` |
| `entity.info` | entity → main/audio | `{dist, pan, lit, visible, active, enraged, state, frozen, attack, hidden, alert, strain, hideSearch}` |
| `onKill` | entity → main | `die()` |
| `onStep(dist)` | entity → main | `audio.entityStep(prox, pan)` |
| `onTeleport(kind)` | entity → main | `vanish`/`blink` whoosh; `rattle` no-op (rattle handled by `onVocal`) |
| `onVocal(kind)` | entity → main | `shriek` → stinger + glitch; `rattle` → `lockerRattle`; `leave` → `breathClose` |
| `onStateChange(next)` | entity → optional | debugging/tests |
| `startEnraged(stun = 3.5)` | main (power on) | `enraged = true, active = true, stunT = 3.5, teleCooldown = 999`, clears hide target |
| `apparitionInView(px, pz, dir, dist = 9, lethal = false)` | main / Director | picks farthest LOS position in `[dist+3 … 6]` along the view ray that is in a non-blocked cell, sets `apparition` for 2.6 s, faces player, returns bool |
| `rebuildNav()`, `reset(cx, cy)`, `setRng(fn)`, `setSpeedScale(s)` | main/tests | run reset and difficulty |
| `hearNoise(x, z, strength, source)` | main | see §6 |
| `noticeHide(spot, seen)` | main | see §7 |

`_startAttack` and `_updateAttack` live in `entity.js`; hit detection uses `ctx.onKill` provided by `main.js`.

---

## 10. Tuning summary

| Parameter | Value | Where |
| --- | --- | --- |
| Base speed per fuse (normal) | 1.5 + 0.3 × (fuses − 1) | `speedFor` |
| Enraged speed | 3.0 × speedScale (×0.3 in beam) | `speedFor`, update |
| Sight range | 18 m (26 enraged), FOV half-angle ≈ 87° (`dot > 0.05`) | update |
| Beam freeze cone | `dirDot > 0.885` (≈ 27.7° half-angle), range 21 m | update |
| Memory | 12 s on sight, ≥ 6 s on beam-only | update |
| Attack wind-up / lunge / recover | 0.52 / 0.24 / 0.55 s normal; 0.26 / 0.32 / 0.55 s enraged | `_startAttack`, `_updateAttack` |
| Kill radii | start: 1.05 (0.95 generic); lunge end: 1.05 / 1.3 enraged | update, `_updateAttack` |
| Hide search | 4.2 s within 1.45 m of locker | update |
| Blink teleport | 9–13 m, unseen, > 15 m away, 8 s minimum gap, 7–12 s cooldown | update |
| Apparition duration | 2.6 s | update |
| Post-power stun | 3.5 s | `startEnraged` |
| Search | 3 points, 1.1 s pause each, 11 s max | `_beginSearch`, `_updateSearch` |
| Door open wait | 0.55 s at < 2.8 m | `_moveAlongPath` |

---

## 11. Test coverage (executed)

Directly asserted by executed tests (`core`, 40 checks; `director-entity-audio`, 69 checks; `hide-lore`, 49 checks — all passing at the time of writing):

| Behaviour | Evidence |
| --- | --- |
| Dormant before first fuse; first fuse activates it | `core`: "entity starts dormant before first fuse", "first fuse wakes the entity" |
| Beam freezes a lit, non-enraged creature in place and it moves again when the beam leaves | `core`: "lit entity is held in place by the beam", "entity appears frozen while lit", "entity moves again once the beam is off it" |
| Beam-lock strain accumulates while held | `core`: "beam lock builds strain on the entity" |
| Apparition is non-lethal | `core`: "apparition does not kill on sight" |
| Unlit creature at close range opens an attack; a beam during the normal wind-up cancels it and the creature is frozen in the same frame | `director-entity-audio`: "unlit creature at close range starts an attack", "beam on the creature cancels the normal attack windup", "cancelled creature is frozen by the light", "snapshot finite during attack cancel" |
| Speeds: 1.5 m/s at 1 fuse; 3.0 m/s enraged | `director-entity-audio`: "normal creature speed at 1 fuse is 1.5 m/s", "enraged creature speed is 3.0 m/s" |
| Enraged is permanent, ignores freeze, closes slowly under the beam (0.3×), and the player survives 1 s | `director-entity-audio`: "enraged state persists after the stagger ends", "enraged creature is not frozen by the beam", "lit enraged creature closes slowly (reduced speed) and player survives 1 s" |
| Blink teleport only while unobserved, to a 9–13 m band, outside the view cone, suppressed while lit | `director-entity-audio`: four blink tests |
| Opens closed door `(4,6)` on its path | `director-entity-audio`: "creature opens the closed door on its path" |
| Seen locker entry → investigate → rattle → survive 4.2 s by holding breath → retreat | `hide-lore`: notify, reach locker (`searching` + `hideTarget`), survive, gives up and leaves (`retreating`) |
| Pre-drained breath → gasp → `hideFound` → attack → death | `hide-lore`: "gasping reveals the player to the searching creature", "creature attack after a gasp kills the player" |
| Unseen locker entry does not alert the creature | `hide-lore`: "unseen entry does not alert the creature" |

Not directly asserted by automated tests (verified by code review only, flagged as residual risk): the full `investigating → searching → retreating → stalking` recovery loop without hiding, lunge kill-radius arithmetic at the boundary, stuck-recovery sidestep after prop shifts, and real-time kiting with pointer lock. No console or page errors occurred in any suite.
