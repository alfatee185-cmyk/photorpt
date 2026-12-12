---
tags:
  - working-log
date: 2026-12-12
session: 08
topic: day6-outlook-fix-guide
system: claude-code
status: in-progress
linked: [2026-12-09-day5-build]
impl-ref: git:efa9e14
---

# Day 6: edit code by LINE first, email link footer, quick guide

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

---

## Context

Session 08, Sat 12 Dec. The pilot is planned for Mon 14 Dec, and the Fri 11 plan day (device matrix, Android, rich menu, guide) was not done. The 9 Dec one-person run found two company-Outlook problems (log day5-build): edit-code mails are moved to Deleted Items, and links in mail don't open on tap (Safe Links). tp approved the fix for both plus the quick guide ("yes 2&3 now"). Contract: `docs/contracts/day6-interface.md` REV 01.

---

## Problem / Question

Real signers use company Outlook, so they may never see an edit code, and a tapped link may not open.

---

## Options / Analysis

| Option | Pros | Cons |
|--------|------|------|
| Edit code by LINE first, mail only when LINE fails | Avoids Outlook for anyone on LINE; small change | Mail fallback may still be removed |
| Show the code in the app to the chosen signer | No mail at all | Bigger UI + contract change, close to the pilot |
| Reword the mail only | Smallest | Unknown which wording survives; untestable offline |

---

## Decision & Rationale

> [!success] Decision
> LINE first (mail only as backup, subject without "code") + one help line at the end of every email + a 1-page Thai quick guide.

**Why:** smallest change that removes the Outlook path for everyone on LINE before the pilot, and the footer is added once per mail-send function, so every future mail gets it too.

---

## Implementation

- [x] T39 contract day6 REV 01 — `d89d134`
- [x] T40 back: `notifyUser_` `opt.line_first` (LINE SENT → no mail, email row `SKIPPED_LINE_SENT`), `editCodeRequest` returns `sent_by`, backup subject `[PhotoRpt] Request to edit report <no>`, `mailFooter_()` in `sendMail_`, `outboxMail_` and `pdfEmail` (Notify.gs REV 06, EditCode.gs REV 03, Pdf.gs REV 04)
- [x] T41 front: code-sent panel shows `<name> (LINE)` / `(email)` + "Ask them to check LINE…" (ClientSign.html REV 04)
- [x] T43 qa: `verify_day6_backend.js` (56), `verify_day6_client.py` (27); 5 older assertions updated to the contract
- [x] T44 main: clasp push (35 files), pinned deploy **@9** "Edit code LINE first + mail footer", ping 200, `verify_day1.py` 28/28
- Commit: `git:efa9e14`
- [x] T42 front: `docs/guide/quick-guide-v0.1.md` (Thai, 248 words, button names copied from `src/*.html`) — `e0ead07`

---

## Result

> [!check] Result
> qa PASS T40, T41, T42 (offline; all earlier suites green). Live @9. Not tried on a phone or in company Outlook.

qa LOWs, accepted as notes: `sent_by` keyed by full name (two people with the same name collide); the channel comes back through `opt.by` on the caller's object; `Edit` after a Reject not checked on a phone (the code shows it when `can.submit`).

Guide departures from the contract, accepted: no "Sign" button (Review and sign → Decision → signature); Choose signers → Save signers → Submit and sign; the edit code is given to the vendor by word of mouth. Comment is required for Reject and Accept with comment (`Workflow.gs:186`).

Session end: tp asked where to resume. Run 3 (`testSinopec`) was PASS on 9 Dec; the next step is 4.1 (`testPtt`). The DB sheet's last change (Drive) was 11 Dec 09:07, before @9. tp said they tested something more but its rows were not read: the Drive connector shows only 3 rows per tab and the Chrome extension was not connected.

---

## Part 2 (same session): device run 4.1–4.4, admin alerts, PDF poll, PDF redesign — WIP, not deployed

- **Device run (12 Dec, live @9):** 4.1 PASS (B `PR-BV5.9-ELE-0001` rejected 11:21 → Rev 1 DRAFT; FYI reject mail SENT). 4.3 done on **C** (`PR-BV5.9-TEL-0001` Rev 1 → COMPLETED 11:26:53), not A. The PDF was built on the server in 44 s (JOBS DONE 11:27:37); completed notices SENT 11:27:50. **4.4 client FAIL:** the screen stayed on "Preparing PDF…".
- **A cannot be signed:** PTT sign on A (`PR-BV5.10-CIV-0001`) refused twice (`hash_mismatch`, 11:38, 11:39). tp did not edit A in the sheet. Not found yet (see HANDOFF, HIGH). The gviz-based outside recompute is not reliable: it also says C differs, yet C signed fine.
- **Real user unseen:** a WTL E&I Inspector registered 11 Dec 08:57 and stayed PENDING: `user_pending` goes only to Telegram, which is not set up. Their email looks mistyped (`gmail.con`).
- Contract day6 **REV 02** (E admin alerts to ADMIN users, F PDF polling) and **REV 03** (G PDF redesign; corrections: QR 72 pt, notes overflow onto extra frame pages).
- **T46 (back, Notify.gs REV 07):** `notifyAdmins_` from `adminTelegram_`: every ACTIVE ADMIN by LINE first, `mail_quota` LINE only. qa PASS.
- **T47 (front, ClientPrint.html):** polling during build, off screen and on return. qa FAIL, 1 MED: `render()` must set `cur.done` and clear the timer on READY / FAILED (reopen onto FAILED keeps "Preparing PDF…"). qa LOW: the 6-minute give-up now counts from the end of the 330 s build wait (≈ 11 min). Main to confirm.
- **T50 (back, Pdf.gs REV 06):** new layout built; not reviewed and never rendered. 16 old day5 layout assertions are stale (T51).
- **Wind-down** at 80% of the 5-hour budget (12 Dec ~11:57). WIP commit; live stays **@9**.

## Part 3: resumed to 95% (tp)

- qa replaced (context full, lost connection) by a fresh qa. T51: 34 new PDF layout checks; T50 PASS (LOW: contract no. not printed, "Page 1/3" spacing, 0 photos impossible). T47 MED fixed, PASS (REV 04 bumped by main).
- T52 (back, TestTools.gs REV 04): `testHashWhy()`, editor-only. back's suspect: `inspection_at` (and `vendor_name`) are not in TEXT_COLS, so Sheets may turn them into a Date and the read-back can differ. Counter-evidence: gviz showed A's inspection_at as the ISO text.
- clasp push 35 files; pinned deploy **@10**, ping 200, verify_day1 28/28.

## Next Steps

- [ ] tp: resume the one-person run at 4.1 (`testPtt`); on 4.2 / 4.7 mails, check the "If the link does not open…" line (proves @9)
- [ ] tp: an edit-code request during the run should arrive by LINE only (email row `SKIPPED_LINE_SENT`)
- [ ] tp: read the guide's Thai wording
- [ ] Live: does company Outlook keep the backup edit-code mail? (needs a signer who is not a LINE friend)
- [ ] Phone: `Edit` shows for the vendor after a Reject
- [x] Read the 11–12 Dec log rows (Chrome extension, gviz `out:html`)
- [ ] T47 MED fix → qa → T51 (rewrite the day5 layout tests, review T50) → render one PDF → deploy @10
- [ ] `testHashWhy` diagnostic → find the cause of A's hash_mismatch

---

## Lessons Learned

- #tooling — The Drive connector's `read_file_content` returns only a sample (3 rows) per sheet tab; it cannot be used to read logs. A small read-only log export (or the Chrome extension) is needed for session-start checks of the live sheet.
- #team — the `git` teammate's commit trailer comes from its own session attribution (Haiku), and it would not take main's line; accepted as a label.

---

- #tooling — gviz `tqx=out:html` in tp's logged-in Chrome reads any tab of the live DB (the `out:csv` / `out:json` variants download or are blocked). Use it for session-start log checks.

---

## Revision History

| Date | Change |
|------|--------|
| 2026-12-12 | Initial |
| 2026-12-12 | Part 2: device run 4.1–4.4, REV 02/03 work, wind-down WIP |
