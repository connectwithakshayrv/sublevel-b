# WAVE 11 — Human Playtest Report

> ## STATUS: PENDING — 0 participants tested
> No human playtest session has been conducted for Wave 11. This file intentionally contains **no participant data, no ratings and no fabricated quotes**. The protocol, questionnaires, ethics scripts and instrumentation are ready in `WAVE_11_PLAYTEST_PROTOCOL.md`. Run the sessions, then replace this banner with the real results.

**Date prepared:** 2026-12-20
**Protocol:** `docs/WAVE_11_PLAYTEST_PROTOCOL.md` (5–10 first-time players, individual moderated sessions, ratings 1–10, informed consent and content disclosure, local-only data)
**Target build:** Wave 11 release candidate (see `docs/WAVE_11_RELEASE_READINESS.md` for bundle hash and build command)
**Participants enrolled:** 0 of 5–10 target
**Sessions completed:** 0

---

## 1. Why this is pending

The release candidate was prepared in an automated, non-interactive build environment. There were no first-time human players available to run moderated sessions, and no headphone listening session was performed either (see `WAVE_11_AUDIO_VALIDATION.md` §Human testing). Inventing participants, ratings, or anecdotes would be dishonest and would invalidate the release decision, so none are recorded here.

What **was** done instead:

- A complete, repeatable session protocol was written (`WAVE_11_PLAYTEST_PROTOCOL.md`): recruitment criteria, ethics/content disclosure and consent script, withdrawal and stop rules, 35-minute run of show, observer log, post-session ratings Q1–Q13 (1–10), open questions, analysis plan and pre-specified acceptability signals.
- The instrumentation the facilitator needs is available in the shipped product without developer tools: the end-of-run report card shows outcome, time, fuses restored, difficulty, encounters, batteries picked up, hides used, notes and Echoes; the shareable survival report (§ Wave 11.5) exposes the same real run values and a daily-challenge link.
- The game's settings provide the safeguards the protocol promises: Reduced flashing mode, separate master / ambience / SFX / creature volume sliders, sensitivity slider, subtitles, and quality/shadow presets.

---

## 2. Results

| Measure | Result |
|---------|--------|
| Participants enrolled | 0 |
| Sessions completed | 0 |
| Withdrawals | 0 |
| Technical failures | 0 |
| Q1–Q13 ratings | **no data** |
| Observer friction log | **no data** |
| Open-ended themes | **no data** |
| Headphone listening notes | **no data** |

*No rows of participant results are provided because none exist.*

---

## 3. What the automated verification can and cannot say

| Claim | Evidence today |
|-------|----------------|
| Full gameplay loop is mechanically completable (fuse pickup → breaker → power → escape) | Automated browser test suite (core / hide-lore / director-entity-audio / Wave 11 full-flow test) — **verified** |
| Settings persist, reduced flashing removes shake/pulse animations, volume buses follow sliders | Automated settings/accessibility suite — **verified** |
| Audio engine produces signal on the correct buses, respects the 4-bus mixer, attenuates/pans positional sounds, and stays voice-bounded | Automated signal checks in `WAVE_11_AUDIO_VALIDATION.md` — **verified** |
| A first-time human understands the objective, controls and fairness | **Not verified — pending playtest** |
| Human headphone comfort / perceived spatial quality | **Not verified — pending listening session** |
| Perceived scariness, enjoyment, recommendation | **Not verified — pending playtest** |

---

## 4. How to complete this report

1. Run 5–10 sessions using `WAVE_11_PLAYTEST_PROTOCOL.md`. Keep the signed consent forms and ID↔name sheet separate from anonymous data.
2. For each participant `P01…P10`, enter the session log row, Q1–Q13 integer ratings, and verbatim open answers (or "withdrawn — consent revoked / technical failure — reason").
3. Compute N, median, min–max, IQR for each rating; compare against the pre-specified acceptability signals in the protocol §10.
4. Code open answers and friction log into themes with participant counts.
5. Add a **Release impact** section: list every P0/P1 finding, what was changed or why it was deferred, and whether the human-testing gate is passed, passed-with-conditions, or not passed.
6. Update `WAVE_11_RELEASE_READINESS.md` blockers and this banner. Until then, the human-testing gate is **OPEN / NOT PASSED**.

---

## 5. Sign-off (blank — to be completed after real sessions)

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Facilitator(s) | | | |
| Analyst | | | |
| Release approver | | | |
