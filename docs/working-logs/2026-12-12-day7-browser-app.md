---
tags:
  - working-log
date: 2026-12-12
session: 09
topic: day7-browser-app
system: claude-code
status: in-progress
linked: [2026-12-12-day6-outlook-fix-guide, 2026-12-07-day3-device-gate]
impl-ref: git:pending
---

# Day 7: the app in Safari / Chrome, PDF photo cell, report A's hash

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

---

## Context

Session 09, Sat 12 Dec. tp's direction from session 08: PhotoRpt is a web app in the phone's own browser; LINE is only for login and notices. Also open: report A could not be signed (`hash_mismatch`), and the PDF repeated the date / GPS already burned into each photo. Contract: `docs/contracts/day7-interface.md` REV 01.

---

## Problem / Question

1. Why does A's stored hash not match?
2. How do people get out of LINE's in-app browser?
3. What stays under each photo in the PDF?

---

## Options / Analysis

| Option (leaving LINE) | Pros | Cons |
|--------|------|------|
| `openExternalBrowser=1` on LINE links only | LINE opens the phone's browser by itself | Old messages and scanned QRs still open inside LINE |
| The same, also in the printed QR | Covers the LINE QR scanner | Denser QR, harder to scan from paper |
| LINE links + a banner inside LINE | Covers every way in, QR unchanged | Whether the button can leave LINE from Google's iframe is not proven |

---

## Decision & Rationale

> [!success] Decision
> LINE links get the parameter, and everyone still inside LINE sees a banner with **Open in browser**. The QR stays as it is. The PDF prints only `#n Caption`, plus a flag line when the photo has a flag.

**Why:** links cover new notices, the banner covers old links and QR scans, and nothing is blocked if the button does not work.

---

## Implementation

- [x] T53 main: A's cause. A was signed with the title `Hhgjn`; the sheet says `Hhgjnx`. Found by reading the live rows (Chrome, gviz) and trying changes to one field at a time: 5,040 photo orders, 85,490 titles, every second of 9 Dec for the inspection time. One exact SHA-256 match. The `x` comes from checklist step 3.4; step 3.5 was missed. Not a code bug.
- [x] T54 back: `externalLink_`, new `mailFooter_` (Notify.gs REV 08)
- [x] T55 back: PDF photo cell, `PDF_FLAG_TEXT` (Pdf.gs REV 07)
- [x] T56 front: banner, upload bar says "this page" (App REV 12, ClientApp REV 11, ClientQueue REV 03, Css REV 10)
- [x] T57 front: `docs/guide/quick-guide-v0.2.md`
- [x] T58 qa: `verify_day7_backend.js` (70), `verify_day7_client.py` (122), `docs/qa/day7-device-checklist.md`; day5 checklist 3.4 / 3.5 now write down and check the old title
- [x] T59 main: pushed 35 files, pinned deploy **@11** 13:31, ping 200, `verify_day1.py` 28/28 (2 checks updated to contract B)
- Commit: `git:pending`

---

## Result

> [!check] Result
> qa PASS T54–T57 offline, all suites 0 FAIL. Live @11. Nothing tried on a phone yet, and no real PDF in the new layout seen.

qa LOWs, accepted: the banner is about 230 px tall on a 320 px screen when photos are waiting; the guide needs 2 pages at 12 pt / 25 mm margins; PDFs already built keep the old line; a browser signed in to several Google accounts may fail to open the app (watch I3 / A1).

---

## Next Steps

- [ ] tp: in `REPORTS`, set A's title back to `Hhgjn`, then sign A as PTT (`testPtt`)
- [ ] tp: `docs/qa/day7-device-checklist.md`, iPhone then Android
- [ ] tp: LINE greeting message with the app link + `?openExternalBrowser=1`
- [ ] tp: read the Thai of guide v0.2
- [ ] If I16 / I18 / A3 / A4 fail: decide on a capture page on our own web address
- [ ] RFI list as a read-only source: waiting for tp's full link or an export

---

## Lessons Learned

- #testing — A test step that changes live data must say how to undo it and check the undo. A leftover `x` cost most of a session.
- #debugging — When a hash does not match, try edits in both directions (removing as well as adding). Session 08 noted "title + x variants" as ruled out, but the stored title was the current one **without** the x.
- #testing — qa's offline run doesn't include the live suite, so a contract change that reverses a rule must also list `verify_day1.py`.

---

## Revision History

| Date | Change |
|------|--------|
| 2026-12-12 | Initial |
