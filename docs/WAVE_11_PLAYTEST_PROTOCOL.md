# WAVE 11 — Human Playtest Protocol

**Status:** protocol finalized; sessions **not yet conducted** (see `WAVE_11_HUMAN_PLAYTEST_REPORT.md`).
**Target:** 5–10 first-time players, individual moderated sessions, ~30–40 minutes per participant.
**Game:** SUBLEVEL B release candidate (see `WAVE_11_RELEASE_READINESS.md` for the exact build hash).

This protocol is written so that a facilitator with no prior knowledge of the project can run every session the same way, record real observations, and hand the results to the analyst without ambiguity. **No participant data may be invented, estimated, or back-filled.**

---

## 1. Research questions

| # | Question | Primary evidence |
|---|----------|------------------|
| RQ1 | Can a first-time player understand the objective, the fuse → breaker → elevator loop, and the flashlight/freeze rule without help? | Observer notes, Q1–Q3 ratings, time-to-first-fuse |
| RQ2 | Are controls, sensitivity and hiding/breath mechanics learnable and comfortable? | Q4–Q5 ratings, input errors observed |
| RQ3 | Does the creature read as threatening and fair, and are deaths attributable to player decisions? | Q6–Q8 ratings, death circumstances, beam-strain feedback |
| RQ4 | Is audio (procedural, stereo/headphone) clear, spatial, and not painful or fatiguing? | Q9–Q10 ratings, headphone listening notes, volume changes |
| RQ5 | Is frame pacing acceptable on the test hardware, and do visuals hold up in all nine rooms? | Q11 rating, telemetry frame stats, observed stutter |
| RQ6 | Would players play again / recommend it, and what are the top friction points? | Q12–Q13 ratings, open-ended themes |

---

## 2. Participants

- **Recruit 5–10 first-time players** who have never seen or played SUBLEVEL B. If possible include:
  - at least 2 people who play horror games regularly,
  - at least 2 people who rarely or never play horror games,
  - a mix of input habits (WASD gamers and non-gamers).
- **Age 18+** (or the local age of majority). No employees of the project, no one who has read the source or watched internal footage.
- **Accessibility:** ask in screening whether the participant has photosensitivity, vestibular sensitivity/motion sickness, hearing aids/headphones constraints, or colour-vision differences. The game has a **Reduced flashing mode**, separate volume buses, sensitivity slider and subtitles; offer them, but do not force them.
- Assign anonymous IDs **P01…P10** in order of consent. Keep the ID ↔ name mapping on a separate sheet stored locally by the facilitator, never inside the gameplay dataset.

---

## 3. Ethics and duty of care

1. **Informed consent before anything else.** Read the consent script (§7.1) aloud and give a copy. The participant signs (paper or local e-sign) before the first click.
2. **Content disclosure.** State plainly that the game contains: sudden loud jumpscares (a scream/stinger and a flashing face), flickering lights, disturbing imagery (a humanoid creature, a morgue, blood-like red overlays), first-person pursuit and simulated death, and deliberate screen shake/glitch effects. It is a horror game; discomfort is expected but distress is not.
3. **Right to withdraw at any time** with no reason and no penalty. The facilitator watches for signs of distress and pauses if needed. The participant may skip any question or stop the session.
4. **Reduced flashing mode** is demonstrated during briefing; the participant chooses whether to use it. Sessions are run in a quiet room at moderate volume, with the participant controlling the volume at all times.
5. **Photophobia / motion sickness guard:** if a participant reports dizziness, headache, nausea or visual discomfort, stop immediately, dim the screen, offer water and a break. Do not resume unless the participant asks to.
6. **Data minimisation & privacy.** All game data stays on the test machine (browser `localStorage` + local JSON export). No network upload, no backend, no leaderboard. Questionnaires use the anonymous ID only. Audio/video recording is **off by default**; if used, ask separately and record the exact consent.
7. **Deception:** none. Tell the participant the purpose (evaluating usability and comfort of a horror game), that it is not a test of their skill, and that the facilitator did not make the game.
8. **Honest reporting.** Report all sessions, including dropouts, technical failures and negative ratings. Do not exclude data except where the participant withdraws consent.
9. **Storage & deletion.** Raw data stored locally by the facilitator, accessible only to them; delete on participant request. Retain no more than 12 months.

---

## 4. Session setup

- **Hardware:** MacBook Air M2 16 GB (or equivalent), external mouse preferred, wired or over-ear headphones available.
- **Browser:** latest installed Google Chrome (hardware-accelerated WebGL; confirm the release candidate build; record version).
- **Profile:** fresh browser profile with no saved settings; close notifications and other apps. Screen brightness and system volume at comfortable defaults.
- **Viewport:** 1440×900 window (or fullscreen); record actual viewport, device pixel ratio and quality preset (default HIGH) from the settings screen.
- **Build verification:** load the published game URL (or local release-candidate server) and confirm the title shows the expected version/build string in the observer log.
- **Audio check (30 s, before consent signing is complete):** play any UI click and confirm output is audible in the headphones. Ask the participant to set a comfortable starting volume using the in-game sliders.
- **Observer station:** `Session Log` (§9), a quiet keyboard or pen, timer. The facilitator does not touch the mouse/keyboard during free play unless the participant asks for help; every intervention is logged with timestamp and reason.

---

## 5. Session timeline (≈35 minutes)

| Minutes | Step | Notes |
|--------|------|-------|
| 0–3 | Welcome, consent, content disclosure, questions | §7.1 consent script; participant signs |
| 3–6 | Pre-questionnaire (demographics, horror familiarity, gaming frequency) | §8.1 |
| 6–9 | Briefing & calibration | §7.2; participant moves, looks, toggles light, opens settings, tries reduced flashing; facilitator confirms audio |
| 9–24 | Free play | Max 15 minutes or until escape or 3 deaths, whichever first. Think-aloud encouraged but optional. No hints unless the participant is stuck > 2 min AND explicitly asks; log any hint. |
| 24–27 | Break / water | Mandatory pause before questions |
| 27–33 | Post-questionnaire (ratings + open questions) | §8.2 |
| 33–36 | Debrief, honest purpose, thank-you, data deletion options | §7.3 |

If the participant escapes before 15 minutes: continue with a second run only if they volunteer; otherwise record the time and go to break.

---

## 6. Observer guidance

- Record what you see, not what you infer. Quote the participant where possible.
- Note every **death**: time, room, fuse count, what happened (chased, ambush, stuck, hiding found), whether the participant could explain why they died.
- Note **friction events**: "where am I going?", "what do I press?", "I can't see", "this is too loud", "it's unfair", controller/mouse slips, frame hitches, subtitles missed, settings confusion.
- Note **positive moments** (e.g., successful beam-freeze, first fuse, jumpscare reaction) — these matter for tuning what works.
- Do not rescue the participant from the creature to "make the session nicer"; the game experience must be measured as shipped.
- If the game throws an error, crashes, freezes > 5 s, or becomes unplayable, record the time and console text, stop the run, and mark the session "technical failure" (the participant is not replaced unless they agree to reschedule).

---

## 7. Scripts (read verbatim or paraphrase closely)

### 7.1 Consent script

> "Thank you for helping us test SUBLEVEL B. This is a first-person horror game. It contains sudden loud noises — screams and stingers — a brief flashing face, flickering lights, blood-like red visuals, a morgue, a creature that chases you, and simulated death. You may feel startled or uneasy; that is intentional. It is not a test of you — we are testing the game.
>
> You can stop at any time, take a break, or skip any question, for any reason, without giving one. If you feel dizzy, unwell or too uncomfortable, say so and we will stop immediately.
>
> We will record your gameplay as anonymous data — times, outcomes, the settings you change — and your answers to a short questionnaire using an anonymous ID. Nothing is uploaded to the internet and no audio or video of you is recorded unless you separately agree. You can ask for your data to be deleted afterwards.
>
> The game has a Reduced flashing mode; we can switch it on now if you prefer, and you can also change it at any time in Settings.
>
> Do you have any questions? Do you consent to take part?"

Record: ☐ Consent given ☐ Reduced flashing chosen ☐ Recording consented (optional)

### 7.2 Briefing & calibration (≈3 min)

> "Use W A S D to move, the mouse to look around, Shift to sprint, and F or right-click to toggle the flashlight. E interacts with objects; notes open with E when you're near them. The goal is shown top-left: find five fuses, restore the breaker in the Generator Room in the centre of the facility, then come back to the elevator where you started. Your flashlight beam holds the creature still — but the longer you hold it on the creature, the faster the battery burns. Let me show you the settings screen once, then you can explore it."

Calibration checklist (observer ticks):
- ☐ Moves and looks around comfortably
- ☐ Toggles flashlight
- ☐ Opens/closes settings; sees Reduced flashing and volume sliders
- ☐ Finds a note or interacts with one object (optional)
- ☐ Audio confirmed comfortable

### 7.3 Debrief script

> "That's the end of the session. The game is an original browser horror game built procedurally; we are checking whether the objective, controls, fairness, audio and performance make sense to new players. Is there anything that surprised you, or that you'd want changed first? Thank you — your feedback goes directly into the release decision. Do you want your data kept or deleted?"

---

## 8. Questionnaires

All ratings are **integers 1–10**. Anchors are printed on the form so participants interpret the scale consistently. No leading wording.

### 8.1 Pre-session (demographics — anonymous ID only)

1. Age band: ☐ 18–24 ☐ 25–34 ☐ 35–44 ☐ 45–54 ☐ 55+
2. How often do you play video games? ☐ Daily ☐ Weekly ☐ Monthly ☐ Rarely ☐ Never
3. How often do you play horror games? ☐ Regularly ☐ Occasionally ☐ Rarely ☐ Never
4. First-person games (WASD + mouse): ☐ Very comfortable ☐ Comfortable ☐ Neutral ☐ Uncomfortable
5. Headphones/audio: ☐ Over-ear headphones ☐ Earbuds ☐ Laptop speakers
6. Accessibility needs or preferences you want us to know: ______________
7. Reduced flashing requested? ☐ Yes ☐ No

### 8.2 Post-session ratings (circle one integer per row)

| # | Item | 1 = … | 10 = … | Rating |
|---|------|-------|--------|--------|
| Q1 | How clear was the goal at the start? | Not at all clear | Completely clear | 1 2 3 4 5 6 7 8 9 10 |
| Q2 | How well did the HUD and prompts help you find your way? | Not at all | Extremely well | 1 2 3 4 5 6 7 8 9 10 |
| Q3 | How clear was the "flashlight freezes the creature" rule? | Not at all clear | Completely clear | 1 2 3 4 5 6 7 8 9 10 |
| Q4 | How easy were the controls to use? | Very difficult | Very easy | 1 2 3 4 5 6 7 8 9 10 |
| Q5 | How comfortable was moving/looking (sensitivity, head-bob, motion)? | Very uncomfortable | Very comfortable | 1 2 3 4 5 6 7 8 9 10 |
| Q6 | How scary or tense was the creature? | Not at all | Extremely | 1 2 3 4 5 6 7 8 9 10 |
| Q7 | When you died, did it feel fair (could you tell what went wrong)? | Never fair | Always fair | 1 2 3 4 5 6 7 8 9 10 |
| Q8 | How readable was the creature and its states (frozen, hunting, enraged)? | Not at all | Completely | 1 2 3 4 5 6 7 8 9 10 |
| Q9 | How good was the sound overall (clarity, atmosphere)? | Very poor | Excellent | 1 2 3 4 5 6 7 8 9 10 |
| Q10 | How comfortable was the volume / loudness (higher = comfortable, not painful)? | Very uncomfortable | Very comfortable | 1 2 3 4 5 6 7 8 9 10 |
| Q11 | How smooth did the game feel (frame rate / responsiveness)? | Very choppy | Very smooth | 1 2 3 4 5 6 7 8 9 10 |
| Q12 | How much did you enjoy the session overall? | Not at all | Extremely | 1 2 3 4 5 6 7 8 9 10 |
| Q13 | How likely are you to recommend this game to a friend? | Not at all likely | Extremely likely | 1 2 3 4 5 6 7 8 9 10 |

### 8.3 Open questions

1. What was the first thing you did not understand? (If nothing, say so.)
2. Describe what happened the first time you saw the creature, and what you thought you should do.
3. If you died, what caused it? Could you have avoided it?
4. Which room or sound stuck with you most, and why?
5. Was anything too loud, too bright, too confusing, or physically uncomfortable?
6. Name the single change that would improve the game most.

---

## 9. Session log & instrumentation

### 9.1 Observer session log (one per participant)

| Field | Value |
|-------|-------|
| Participant ID | P__ |
| Date / start time / facilitator | |
| Build version + bundle hash | |
| Browser + version / viewport / DPR / quality preset | |
| Headphones / audio setup | |
| Reduced flashing | ☐ Yes ☐ No |
| Consent signed | ☐ |
| Calibration completed | ☐ |
| Runs played (outcome, time, fuses, room at end) | 1) 2) 3) |
| Death 1 — time, room, fuses, circumstance, participant explanation | |
| Death 2 / Death 3 (if any) | |
| Hints given (time + exact hint) | |
| Friction events (time + observation/quote) | |
| Positive moments (time + quote) | |
| Volume/sensitivity/quality changes made by participant | |
| Technical issues + console errors | |
| Session ended early? Reason | |
| Data kept or deleted | |

### 9.2 Automated run telemetry (local only)

The observer copies the following per-run values from the game's end-of-run result card after each run (and from the local browser profile afterwards if needed):

- **Outcome:** escaped / died (with 3-death cap noted).
- **Time:** `mm:ss`.
- **Fuses restored:** `n / 5`.
- **Difficulty & modifiers:** Normal/Nightmare/Hardcore; Daily seed #; No batteries; Speedrun.
- **Encounters:** close-range creature encounters during the run.
- **Batteries picked up:** count.
- **Hides used:** count.
- **Notes / Echoes found:** `n / 8`, `n / 2`.
- **Records (localStorage `sublevelb.records.v1`):** runs, escapes, deaths, fastest time.
- **Settings used:** quality, shadows, postfx, reduced flashing, volumes, sensitivity.
- **Technical:** console/page errors (from the observer's devtools if open — normally none), any observed frame hitches.

If the facilitator has access to the test harness or the developer console, export the per-run JSON snapshot to `playtest-P__-runN.json` on the local machine only. If not, the result-card transcription above is sufficient. **Never upload participant data.**

### 9.3 Facilitator's run-of-show checklist

☐ Room quiet, notifications off, fresh browser profile
☐ Build URL opens; title + version confirmed
☐ Headphones audible; game volume sliders reachable
☐ Consent discussion + signature
☐ Pre-questionnaire complete
☐ Calibration complete
☐ Free play timer started (15:00 cap)
☐ Log filled during play
☐ Break offered
☐ Post-questionnaire complete
☐ Debrief + data choice recorded
☐ Raw forms stored locally; ID↔name sheet separated
☐ Export telemetry JSON files named `playtest-P__-runN.json`

---

## 10. Analysis plan

- **Descriptive:** for each Q1–Q13, report N, median, min–max, interquartile range and full distribution. Do not collapse to a mean alone.
- **Pre-specified acceptability signals** (not pass/fail gates on their own, but decision thresholds for the release review):
  - Q1, Q3, Q4 median ≥ 7 and no participant ≤ 3 on more than one of these.
  - Q5 (comfort) median ≥ 7; any participant ≤ 3 triggers a settings/accessibility review.
  - Q7 (fairness) median ≥ 6.
  - Q10 (audio comfort) median ≥ 7; any participant ≤ 3 triggers an audio loudness review.
  - Q11 (smoothness) median ≥ 8 on the reference MacBook Air M2.
  - No P0/P1 usability defect (cannot start, cannot complete objective due to bug, crash, soft-lock) in more than 1 of 5–10 sessions.
- **Qualitative:** two-pass thematic coding of open answers and observer friction log; count participants per theme.
- **Behavioural:** median time to first fuse, median deaths per session, death circumstances table, hint count.
- **Reporting:** every enrolled participant appears in the report, including withdrawals and technical failures, with the reason. The final report replaces the PENDING banner in `WAVE_11_HUMAN_PLAYTEST_REPORT.md` and is linked from `WAVE_11_RELEASE_READINESS.md`.

---

## 11. Status of this wave

No human participants were available to the automated build environment in which this release candidate was prepared. This protocol is ready to execute; **no session data exists yet**, and `WAVE_11_HUMAN_PLAYTEST_REPORT.md` is therefore explicitly marked **PENDING — 0 participants**. The instrumented run statistics needed by §9.2 (outcome, time, fuses, difficulty, encounters, batteries, hides, notes/echoes, modifiers) are exposed on the end-of-run report card and shareable report, so a facilitator can transcribe them without developer tools.
