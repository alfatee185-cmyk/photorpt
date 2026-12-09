---
tags:
  - working-log
date: 2026-12-09
session: 07
topic: day5-backend
system: claude-code
status: draft
linked: [docs/contracts/day5-interface.md]
impl-ref: git:5c1d3c8
---

# Day 5 backend: notices, watchers, archived PDF (T30, T31)

## Context

Contract day5 REV 03. Spec v0.7 §10–11.

## Decision & Rationale

> [!success] Decision
> Notices go through an outbox in NOTIFY_LOG. The PDF is drawn by code on a copy of the blank A4 Slides file.

**Why:** many sends inside a sign call would pass the client's timeout; a drawn page needs no placeholders.

- Layout is built as a list of items per page, then drawn, so page count and footers are known before drawing.
- Text is measured by an estimate (Sarabun, Thai marks zero width, CJK full width).
- Extra pages are made with `appendSlide(blankSlide)`: no predefined layout needed.
- Content starts 41.5 pt from the edge, so the 7.2 pt padding of a text box stays inside the 34 pt margin.

## Implementation

- New: `Notices.gs` 02, `Watchers.gs` 01, `Pdf.gs` 02, `QrLib.gs` 01 (qrcode-generator 1.4.4, MIT).
- Changed: `Notify.gs` 05, `Workflow.gs` 05, `Signers.gs` 03, `SheetConfig.gs` 09, `Config.gs` 04, `Setup.gs` 08.
- Commit: `git:5c1d3c8`

### T31 follow-up (qa review, 2026-12-09)

- **Context:** qa found two small points in `Pdf.gs` after the T30 + T31 commit.
- **Decision:** the Telegram alert for a failed PDF goes out only while the report is still COMPLETED without one (checked under the lock, sent outside it). Building and sending share 150 s, so a sweep run stays under the 6 min limit; the sweep sends what is left.
- **Implementation:** `src/Pdf.gs` 03. Commit: `git:3cd441a`
- **Result:** qa PASS offline: es5check OK, `node --check` OK, day4 505/0, day5 278/0. Not deployed.

### T36: test switch (2026-12-09)

- **Context:** tp has one LINE account and must test every role (contract day5 REV 04, "Test switch"). tp approved test users in the live sheet.
- **Decision:** `testVendor / testSinopec / testPtt / testAdmin / testEnd`, editor only. Everything is looked up before the first write. `testAdmin` and `testEnd` set `party` back to OWNER, as tp's ADMIN row had it (HANDOFF).
- **Implementation:** new `src/TestTools.gs` 03 (REV 05: `testEnd` also tombstones the test users' WATCHERS rows); nothing else in `src/` uses it. **Delete it before the pilot.** Commit: `git:2f2ec22`
- **Result:** qa PASS offline on `TestTools.gs` 03: es5check OK, `node --check` OK, all backend suites pass (day5 321/0). Not run live.
- **Next:** tp runs the switch from the Apps Script editor; `testEnd` and delete the file before the pilot.

## Result

> [!check] Result
> At `git:5c1d3c8`, offline: es5check OK, `node --check` OK, day1 all pass, day2 366/0, day3 329/0, day5 266/0, day4 503/2 (both are old expectations the day5 contract replaces). Layout rendered in headless Chromium with Sarabun, worst-case Thai / CJK / long text: no box overflows. Nothing pushed or run live.

## Next Steps

- [x] qa: the two day4 checks are updated (day4 505/0).
- [ ] Live only: real Slides draw and PDF export, 24-photo build time, QR scan with a phone, LINE and mail delivery with attachment, trigger run of `sweep`, `A4_TEMPLATE_ID` found by `runSetup`.

## Lessons Learned

- #contract — the contract moved from REV 01 to REV 03 during the build; reread it before the last test run.

## Revision History

| Date | Change |
|------|--------|
| 2026-12-09 | Initial |
