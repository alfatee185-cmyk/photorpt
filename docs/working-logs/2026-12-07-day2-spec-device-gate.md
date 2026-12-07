---
tags:
  - working-log
date: 2026-12-07
session: 04
topic: day2-spec-device-gate
system: claude-code
status: done
linked: [docs/specs/photorpt-spec-v0.7.md, docs/plans/photorpt-build-plan-v0.6.md, docs/contracts/day2-interface.md, docs/working-logs/2026-12-07-day2-backend.md]
impl-ref: git:2a316ce
---

# Day 2: spec v0.5–v0.7, device gate, screens, deploy @4

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

## Context

Plan v0.3 was void after the LINE-only redesign, Q5 (numbering) was open and the Day 1 device gate had not been run.

## Problem / Question

When does a report get its number, what happens when its location changes, and does the camera work inside an Apps Script page?

## Options / Analysis

- Number at first submit (chosen first, spec v0.5), number at create and locked, or number at create and renumbered.
- In-page camera (`getUserMedia`) or the phone's own camera (`<input capture>`).

## Decision & Rationale

- D36 (tp): number at create, shown with `-dr` until the first submit; a Station/KP or Discipline change gives a new number; old numbers stay in REPORT_NOS. Replaces D34.
- D37 (tp): after submit, reopen with a one-time code from the ADMIN or a current-step signer.
- D35 (tp): photo stamp = date-time, GPS, vendor. D38 (tp): shrink photos before upload (default 1280 px / q0.7). D39 (tp): one ADMIN.
- D40 (device test): phone camera only, phone/tablet only, no in-app QR scanner. Chrome reports `policy: camera` = false for the Apps Script page; iPhone fails with the same error name.

## Implementation

- T10 spec v0.5–v0.7, plan v0.4–v0.6, Day 2 contract REV 03: `git:484327f`
- T11 + T12 backend: `git:a93e09f` (see the day2-backend log)
- T13 + T14 screens: ClientAdmin.html@02, ClientReports.html@02, App.html@05, ClientApp.html@04, ClientRpc.html@03, Css.html@04: `git:928a434`
- T15 tests + device checklist: `git:2a316ce`
- T16: 20 files pushed, pinned deployment @4 (08:11); tp ran runSetup

## Result

- Offline: backend 159 + 366, client 109 + 182, 0 FAIL. Live `verify_day1.py` on @4: 28/28.
- DB after runSetup (read back): 3 new tabs, MASTER_LOC 38, MASTER_PKG 283, 2 CONFIG keys; USERS and COMPANIES rows unchanged.
- Day 1 gate: iPhone in LINE login, native camera, GPS, stay-logged-in PASS; Mac Chrome login PASS; Android skipped (no device).
- Day 2 checklist on iPhone (tp): A4 add company worked (tp first answered "no"; cause not known, worked later without a code change); A5 duplicate short code refused. A1–A3, A6–A8 and Part D not reported.

## Next Steps

- [ ] Rest of the Day 2 checklist: A1–A3, A6–A8, D1–D3
- [ ] Before the pilot: Android test; second LINE account for Parts B, C, E
- [ ] Tue 8 build (plan v0.6)

## Lessons Learned

- #process: check device answers against EVENT_LOG. "Yes" to the LINE login step was really a Safari view inside another app, not logged in.
- #design: run the platform spike before designing on it; the camera policy removed both the viewfinder and the QR scanner.
- #process: idle teammates' messages cross with main's; repeat the decision in one line rather than assume it arrived.

## Revision History

| Date | Change |
|------|--------|
| 2026-12-07 | Initial (session 04) |
