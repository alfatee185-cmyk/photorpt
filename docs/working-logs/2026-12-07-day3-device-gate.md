---
tags:
  - working-log
date: 2026-12-07
session: 05
topic: day3-device-gate
system: claude-code
status: in-progress
linked: [docs/contracts/day3-interface.md, docs/qa/day3-device-checklist.md, docs/working-logs/2026-12-07-day3-backend.md, docs/working-logs/2026-12-07-day3-client.md]
impl-ref: git:ba4a50c
---

# Day 3: contract, deploy @5, device gate

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

## Context

The Tue 8 build (capture, upload queue, RFI, signers) was started and deployed on Mon 7 Dec, then tested by tp on an iPhone inside LINE.

## Problem / Question

Does the capture flow work on a real phone, and do photos waiting to upload survive no network and a closed app?

## Options / Analysis

For photos lost when LINE is closed:

| Option | Pros | Cons |
|--------|------|------|
| Always warn "Don't close LINE until all photos are uploaded" while photos wait | Small, same day | Photos are still lost if ignored, or if the phone closes LINE |
| Capture page on our own web address | The phone should keep its storage (to be tested) | Changes D2 (pure Apps Script); puts Fri 11 at risk |

## Decision & Rationale

- tp: test the vendor flow with their own account, switched to VENDOR in the USERS sheet.
- Main suggests the warning first, then a decision on the second option after two more tests. **tp has not decided yet.**

## Implementation

- T17 contract REV 02 + T18: `git:5993333`; T19 + T20: `git:309acb5`; T21 + T22: `git:ba4a50c`
- 26 files pushed, pinned deployment @5 (17:18). tp ran `runSetup`: no HEADER MISMATCH.
- T18 and T19 reviewed by qa. T20 reviewed by main (qa was at 77% usage).

## Result

Offline before the deploy: backend 329 + 366 + day 1 all pass, client 277 + 191 + 112, 0 FAIL. Live `verify_day1.py` on @5: 28/28. Device results checked against a DB export (17:46):

- **Part A: PASS** (tp: all pass). 3 photos, GPS ±6 m, no flags.
- **Part B: not a valid test.** 12 photos, in order, once each, but photos 7–12 each arrived about 10 s after capture, so the phone was online.
- **Part C: FAIL.** 2 waiting photos in `QA close` never arrived after LINE was fully closed. A new login at 17:45:15 shows the saved login was gone too, so the page's storage was probably cleared. Not proven.
- Upload about 3 s per photo (sent → received). Photo size 124–295 KB.
- tp saw one "server error" between Parts A and C; a retry worked. Cause unknown, no trace in EVENT_LOG. The client shows the same text for a lost connection.
- Parts D, E, F, H not reported. One RFI was saved on `QA day3`.

## Next Steps

- [ ] tp's USERS row stays VENDOR for the next test (tp, 7 Dec), then back to ADMIN; values in HANDOFF
- [ ] Test: photo waiting, close only the page (×), LINE still running
- [ ] Test: photo waiting in Safari, swipe Safari away
- [ ] tp: how often do vendors work with no signal? Then choose the fix
- [ ] Redo Part B in Airplane mode with Wi-Fi off; then D, E, F, H
- [ ] Different error text for a lost connection

## Lessons Learned

- #gas: "stored in IndexedDB" inside the Apps Script iframe does not mean kept. Test storage across a full app close before promising an offline queue.
- #process: check device answers against the DB. "Data off" was really online, and only the timestamps showed it.

## Revision History

| Date | Change |
|------|--------|
| 2026-12-07 | Initial (session 05) |
| 2026-12-07 | tp keeps the VENDOR role until the next test |
