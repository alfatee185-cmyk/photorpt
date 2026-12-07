---
tags:
  - working-log
date: 2026-12-07
session: 05
topic: day3-backend
system: claude-code
status: done
linked: []
impl-ref: git:5993333
---

# Day 3 backend: photos, RFI, signers (T18)

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

---

## Context

Day 3 build of the pilot sprint (started Mon 7 Dec, session 05), task T18. Contract `docs/contracts/day3-interface.md` REV 02, spec v0.7. Owner: back. Status "done" means done offline: nothing is pushed or deployed yet (T22).

---

## Problem / Question

A draft report needed photos (upload, caption, order, delete, view), an RFI link and chosen signers. Phones retry uploads from a queue, so a retry must never make a second photo. Not in scope: submit, signatures, notifications, OCR.

---

## Options / Analysis

| Option | Pros | Cons |
|--------|------|------|
| Create the Drive files under the script lock | One check is enough | Every other save waits on Drive |
| Create the files outside the lock, check again under it | The lock stays short | A losing call must trash its own files |

---

## Decision & Rationale

> [!success] Decision
> Files are created outside the lock. Under the lock everything is checked again; a refusal, `Busy`, or an already stored `photo_id` trashes the new files.

**Why:** a retry that arrives while the first call is still running cannot duplicate a row, and a slow upload does not block other users.

- `photo_count` and report lat / lon are recalculated from the live photos, not incremented.
- Photo, RFI and signer changes write only their own cells; `REPORTS.updated_at` is untouched, so a background upload does not make a header save fail.
- Where the contract was silent, the choices made in T18 are recorded as its REV 02 clarifications.

---

## Implementation

- [x] `src/Photos.gs` (new, REV 01): photoUpload, photoUpdate, photoReorder, photoDelete, photoThumbs, photoGet
- [x] `src/Rfi.gs` (new, REV 01): rfiSearch, rfiConfirm
- [x] `src/Signers.gs` (new, REV 01): signerCandidates, reportSignersSet
- [x] `src/Reports.gs` REV 03: rfi_id, rfi_no, lat, lon; reportGet photos / rfi / signers / limits; list search matches rfi_no
- [x] `src/SheetConfig.gs` REV 07: PHOTOS and RFI text columns
- Commit: `git:5993333`

---

## Result

> [!check] Result
> qa PASS (offline): `tests/verify_day3_backend.js` 329/0, `tests/verify_day2_backend.js` 366/0, `tests/verify_backend.js` ALL PASS, `node tools/es5check.js` OK, `node --check` on all .gs. Code review: no HIGH or MEDIUM findings.

The tests use in-memory fakes. Nothing here has run on live Sheets or Drive.

---

## Next Steps

- [x] Push and deploy to the pinned deployment: @5, 7 Dec 17:18
- [x] tp runs `runSetup` after the deploy and before the first upload (text format for the new PHOTOS / RFI columns)
- [ ] Live Drive: upload, retry, thumbs, full-size view; only one `photos/` and one `thumbs/` folder per report
- [ ] Live lock: two uploads at once give two rows with different seq and no `Busy` that stays
- [ ] Live speed: time one upload, reportGet with a full report, and a 6-thumb call

---

## Lessons Learned

- #gas — A retry can overlap the call it repeats, so the idempotency check is needed both before the Drive work and again under the lock.

---

## Revision History

| Date | Change |
|------|--------|
| 2026-12-07 | Initial |
| 2026-12-07 | Deployed @5; live results in the day3-device-gate log |
