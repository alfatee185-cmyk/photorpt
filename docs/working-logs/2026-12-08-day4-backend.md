---
tags:
  - working-log
date: 2026-12-08
session: 06
topic: day4-backend
system: claude-code
status: in-progress
linked: [day3-backend]
impl-ref: git:4f48b12 (T24), git:de81b1c (T24b)
---

# Day 4 backend (T24): submit, sign-off, revision, edit code

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

---

## Context

Server side of `docs/contracts/day4-interface.md` (REV 02), spec v0.7 §6.2 and §9. Built beside T25–T26 (client) and T27 (tests).

---

## Problem / Question

Add the 3-party sign-off: submit, signatures, reject → revision, one-time-code reopen (D37), ADMIN reopen / void, QR lookup. Two signers can act at once, and the script lock is shared by everyone.

---

## Options / Analysis

Points the contract REV 01 left open, now recorded in REV 02:

| Point | Chosen |
|--------|------|
| `content_hash` input | 13 header values, then one `[file_id, caption]` element per live photo; `rev` is a number |
| `editCodeUse` on a report no longer PENDING | `Conflict`; `code_expired` is for a pending report whose request is gone or stale |
| Code that is not 6 digits | counts as a wrong try |
| Link in the edit-code message | the report's `qr_url` |
| Check order | submit: state, fields, readiness, hash. Sign: stored hash (logs `hash_mismatch`), then the client's hash |

---

## Decision & Rationale

> [!success] Decision
> One `revise_` step for reject, edit code and ADMIN reopen. Signature PNG is made outside the lock, then everything is checked again under it; a refused or repeated call trashes its own file.

**Why:** one place voids signatures and cancels codes; the lock holds sheet work only; client `sig_id` makes a retry safe.

---

## Implementation

- [x] `src/Workflow.gs` REV 01 (new): content hash, `reportSubmit`, `signSubmit`, `signatureImages`, `reportReopen`, `reportVoid`, `reportByQr`, the `reportGet` object
- [x] `src/EditCode.gs` REV 01 (new): `editCodeRequest`, `editCodeUse`; HMAC in CacheService only
- [x] `src/SheetConfig.gs` REV 08: TEXT_COLS for `content_hash` and SIGNATURES
- [x] `src/Reports.gs` REV 04: `completed_at`, `reportList {to_sign}`
- [x] `src/Signers.gs` REV 02: signer changes after submit
- [x] `src/Notify.gs` REV 03: `notifyUser_` takes `{log_text, link}`, returns true when sent
- [x] qa code review: PASS, no bugs to fix
- [x] Push + deploy @6 (main)
- Commit: `git:4f48b12` (T24)
- No new OAuth scopes, tabs or columns

---

## Result

> [!check] Result
> **qa PASS (offline), live @6.** 2026-12-08 against contract REV 02: `es5check` and `node --check` OK; `verify_backend` 159/0; day 2 366/0; day 3 329/0; day 4 424/0; qa read the two new files and the four diffs.

Not shown by the offline fakes: Sheets type coercion, real lock waiting, real Drive / LINE / mail.

---

## T24b: hash_mismatch answer, half-finished sign

**Context:** contract REV 03 c and REV 04. The signature row and the status are two sheet writes, so the second can fail alone.

**Decision:** sign keeps row-then-status and repairs on retry (status first would leave a step passed with no signature). Revise is reordered instead: the one report-row write (new rev + DRAFT) is the change, a signature of an earlier rev reads as void, and `voided_at` is stamped afterwards. So Revise has no half state that needs repair code.

**Implementation** (commit: `git:de81b1c`):
- [x] `src/Workflow.gs` REV 02: stored hash mismatch → `Invalid` `hash_mismatch`; retry of a half-finished sign finishes it from the stored row (only if its hash still matches the content); a new sign voids a left-over row of that party and rev first; `revise_` writes the report first
- [x] `src/EditCode.gs` REV 02: the request is dropped after the report is saved, so the same code works if that save failed

**Result:** `es5check`, `node --check` OK; `verify_backend` all pass; day 2 366/0; day 3 329/0; day 4 418/6, all six expecting the old `Conflict` on a hash mismatch (qa updating). Forced write failures in a scratch run: 22/0.

**qa PASS (offline):** day 4 505/0, days 1–3 all pass, diff reviewed against REV 03 c / 04 / 05, mutations of the repair rules each caught by a test. Live @6.

---

## Next Steps

- [x] Main: push, pinned deploy @6, ping
- [ ] tp: run `runSetup` so the new text formats reach the live sheets
- [ ] 3-party device gate (`docs/qa/day4-device-checklist.md`)
- [ ] Thu 10: PDF, JOBS, report notices; the notify retry trigger must skip event `edit_code`

---

## Lessons Learned

- #gas — two sheet writes are not one transaction. Make one write carry the change and derive the rest from it (rev decides which signatures are live), or let the retry finish the job.

---

## Revision History

| Date | Change |
|------|--------|
| 2026-12-08 | Initial |
| 2026-12-08 | qa PASS recorded |
| 2026-12-08 | T24b added; T24 hash filled in |
| 2026-12-08 | T24b qa PASS |
