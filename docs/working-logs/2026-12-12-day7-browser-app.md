---
tags:
  - working-log
date: 2026-12-12
session: 09
topic: day7-browser-app
system: claude-code
status: in-progress
linked: [2026-12-12-day6-outlook-fix-guide, 2026-12-07-day3-device-gate]
impl-ref: git:865dc93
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
- Commits: `e342985`, `cff6536`, `2c01fc6`, `865dc93`

---

## Result

> [!check] Result
> qa PASS T54–T57 offline, all suites 0 FAIL. Live @11. Nothing tried on a phone yet, and no real PDF in the new layout seen.

qa LOWs, accepted: the banner is about 230 px tall on a 320 px screen when photos are waiting; the guide needs 2 pages at 12 pt / 25 mm margins; PDFs already built keep the old line; a browser signed in to several Google accounts may fail to open the app (watch I3 / A1).

---

## Part 2 (same session): phone run on @11, new PDF look, upload warning. WIP, not deployed

- **Report A:** title set back, signed by PTT 13:53, COMPLETED, PDF in 32 s.
- **iPhone run (@11):** PASS I1–I4, I7, I8, I12, I13, I14: LINE links and the banner button open Safari, login returns there, camera + GPS work, all PDF pages show, Back works. **FAIL I16, I18:** after Safari is fully closed, the login and the waiting photos are gone (server rows confirm the new login). Open: I19, I20, Android (tp has no phone).
- **Decision (tp):** pilot only where there is signal; then move the app's pages to our own web address, together with the premium UX (plan v0.7).
- **PDF look:** tp found the @11 PDF "not premium". Mockups A / B → A, with the same photo size on every page (contract E). T61, T64, T69 (Pdf.gs REV 08–12): IBM Plex Sans Thai, 3 × 2 or 2 × 3 grid, Thai word breaks with `Intl.Segmenter` (Apps Script has it). Real PDF by `testPdfLook` 14:36, 31 s, **accepted by tp**.
- **T65 (ClientRpc REV 06):** read-only calls retry once. Reason: "Something went wrong on the server (reportGet)" at 14:15, cause unknown.
- **T67 (front):** warning at the top, Thai + English, states, capture notice, `beforeunload`, guide v0.3. tp: "too flat" → card mockup approved (contract I, `docs/design/upload-warning-mockup-v0.1.html`), not built yet.
- **Wind-down** 14:45 at 87% of the 5-hour budget. Live stays **@11**. HEAD in the editor = @11 + Pdf.gs REV 11 + TestTools REV 06.

---

## Part 3 (session 10, 12 Dec 18:10-19:20): warning card, deployed @12

- **T70 (front):** floating card, contract REV 05 I. No connection / failed were built as solid red cards with white text (main's recommendation, for sunlight).
- **Decision (tp, on the screenshots):** "the red alert is too hard" → back to the mockup: white card with red accents, pale red capture notice (contract REV 06 J, T71). tp: "much better, go".
- **Contract I.8 (main):** waiting + failed together may take 33% of a 640 px screen; other states about 25%.
- **T68 (qa):** PASS T65, T67, T69, T70, T71. Client: warning 297, day1 114, day2 197, day3 283, day4 365, day5 339, day6 69, day7 123, retry 39. Backend: 159, 366, 329, 505, 340, 83, 59, pdf 177. 0 FAIL. Font blocked, hanging and late all tested.
- **T63 (main):** pushed, remote code pulled back and compared = same as `src/`, pinned deploy **@12** 19:17, ping OK, `verify_day1.py` 28 / 28.
- **Not proven:** the card on a real iPhone (notch, sunlight, font inside Google's iframe); a real PDF with the T69 change.

## Next Steps

- [x] A's title set back and signed by PTT
- [ ] tp: I19, I20 on @12; Android when a phone is available
- [ ] tp: LINE greeting message with the app link + `?openExternalBrowser=1`
- [ ] tp: read the Thai of guide v0.3
- [x] I16 / I18 failed → decision above
- [x] T70, T71 warning card → T68 qa → @12 (T63)
- [ ] tp: warning card on the iPhone; one real PDF made on @12
- [ ] RFI list as a read-only source: waiting for tp's full link or an export

---

## Lessons Learned

- #testing — A test step that changes live data must say how to undo it and check the undo. A leftover `x` cost most of a session.
- #debugging — When a hash does not match, try edits in both directions (removing as well as adding). Session 08 noted "title + x variants" as ruled out, but the stored title was the current one **without** the x.
- #testing — qa's offline run doesn't include the live suite, so a contract change that reverses a rule must also list `verify_day1.py`.
- #design — A departure from a mockup tp has approved needs its own picture before it is built. The solid red cards were agreed in words only and cost one more round.
- #tooling — `clasp push | tail` hides the "Pushed N files" line. Pulling into a scratch folder and comparing with `src/` is the better proof (a pull saves `.gs` as `.js`).

---

## Revision History

| Date | Change |
|------|--------|
| 2026-12-12 | Initial |
| 2026-12-12 | Part 2: phone run, PDF look, warning, wind-down |
| 2026-12-12 | Part 3: warning card, softer red, @12 live |
