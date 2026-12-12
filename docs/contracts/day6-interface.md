# Day 6 interface contract (back ↔ front ↔ qa) — owned by main

REV 03 · 2026-12-12 (session 08; clarifications at the end win over the text above). Adds to day1 REV 04, day2 REV 03, day3 REV 02, day4 REV 05, day5 REV 05, which still apply. Change only through main.
Scope: (A) edit code sent by LINE first, email only as backup; (B) one "link does not open" line on every email; (C) 1-page quick guide for pilot users.
Why: company Outlook moves edit-code mail to Deleted Items and blocks link taps (HANDOFF Needs Decision, 9 Dec). tp chose this fix on 12 Dec.

## A. Edit code: LINE first (back, EditCode.gs + Notify.gs)

- `notifyUser_(user, event, subject, text, opt)` gets `opt.line_first` (boolean).
  - `line_first` true: send LINE first. LINE `SENT` → **no email**; write the email NOTIFY_LOG row with status `SKIPPED_LINE_SENT` (only when the user has an email address; error blank). LINE not `SENT` (not a friend, no config, failed) → send the email as today.
  - `line_first` missing or false: as today (LINE and email both).
  - Return value as today: true when at least one channel was `SENT`.
- `editCodeRequest` calls with `line_first: true`. Nothing else uses it (user_approved / user_rejected stay on both channels).
- The backup email for the edit code:
  - Subject: `[PhotoRpt] Request to edit report <no>`, with no "code" in the subject.
  - Body: unchanged from today (the code is still in the body). Whether company Outlook keeps it is **not known**; this is a guess to be tested live, not a promise.
- `editCodeRequest` result: unchanged `{sent_to, ttl_s}`. Add `sent_by: {<full_name>: 'line' | 'email'}`, giving the channel that actually got through for each name in `sent_to` (LINE if both were tried and LINE was SENT).
- NOTIFY_LOG still never holds the code (log_text stays the head only) or the link.
- New status value `SKIPPED_LINE_SENT` must not be picked up by the outbox sweep (`claimable_` already skips `edit_code`; keep it that way).

## B. Footer on every email (back, Notify.gs)

- One helper `mailFooter_()` returns this text, and every email PhotoRpt sends ends with it, after the link. That covers `notifyUser_` mail, outbox `deliver_` mail, and any later mail path; add it in one place per send function, not per event:

  ```
  If the link does not open when you tap it: open PhotoRpt in LINE (official account 5tp.photo-rpt), then To sign, or copy the link into Safari / Chrome.
  ```
- LINE messages and Telegram: no footer.
- The PDF attachment, quota guard and `MAIL_RESERVE` are unchanged.

## C. Client (front, ClientSign.html)

- After `editCodeRequest` succeeds, the "code sent" panel says, per name: `<name> (LINE)` or `<name> (email)` from `sent_by`. A name missing from `sent_by` (older server): show the name alone.
- Under the names: "Ask them to check LINE. If they got it by email, it may be in Junk or Deleted Items."
- No other UI change.

## D. Quick guide (front writes, main reviews)

- File: `docs/guide/quick-guide-v0.1.md` (new folder; front owns it for this task). Main owns it after review.
- One A4 page when printed (aim for ≤ 450 words). **Thai**, with button and screen names in English exactly as the app shows them (for example: `To sign`, `New report`, `Submit`), because the app UI is English.
- Two short sections, plus a short troubleshooting part:
  1. **Vendor / Sub:** add the LINE OA → login → register (name, company, email) → wait for approval → New report → photos (`Capture`, keep LINE open until the upload bar says done) → pick signers → `Submit` + signature. Rejected → fix → submit again. Edit after submit = ask for an edit code.
  2. **Sinopec / PTT / WTL signers:** LINE notice → open → `To sign` → check photos → Sign or Reject (reason). Edit-code request → the code comes by LINE; give it only if you agree that the report goes back to the vendor.
  3. **Troubleshooting** (3–5 lines): a link in email doesn't open (use LINE → To sign); a photo is "Waiting" (stay in LINE, it continues by itself); no notice (check you added the LINE OA as a friend).
- Take every screen and button name from the current `src/*.html`, never from memory. Where the app has no such button, say so to main instead of inventing one.

## Tests (qa)

- `tests/verify_day6_backend.js`: line_first paths (LINE SENT → no mail + `SKIPPED_LINE_SENT` row; LINE not friend / no config / failed → mail sent; no email address → no email row); `sent_by` values; subject without "code"; the footer on notifyUser_ mail and on outbox mail (with and without the PDF); no footer on LINE; the code not in NOTIFY_LOG; outbox never claims `SKIPPED_LINE_SENT`.
- `tests/verify_day6_client.py`: the panel with `sent_by` (LINE / email / missing).
- The quick guide: check every button / screen name it uses against `src/*.html`, and that it fits one A4 page.
- Re-run all earlier suites + `node tools/es5check.js`.

## REV 02 (tp, 12 Dec: device run 4.4 + a real user waited unseen)

### E. Every admin alert also reaches the ADMIN users (back, Notify.gs)

Found: a real user registered 11 Dec 08:57 and stayed PENDING, because `user_pending` goes only to Telegram, and Telegram is not set up (SKIPPED_NO_CONFIG).
- `adminTelegram_(event, text)` keeps its Telegram send and **also** calls `notifyUser_(u, event, 'Admin: ' + event, text, { line_first: true })` for every USERS row with role `ADMIN`, status `ACTIVE`, not deleted. Fixed in that one function, so every caller (user_pending, admin_alert, pdf_failed, mail_quota, Auth.gs:89) is covered now and later.
- The link on these = EXEC_URL (default). No ADMIN user → Telegram only, as now. Never throws.
- `mail_quota`: LINE only, never mail (mail is what is running out).
- The user list is read outside any lock and needs no lock.

### F. PDF state keeps being checked while the PDF is built (front, ClientPrint.html)

Found (4.4): the PDF was ready on the server after 44 s, but the screen stayed on "Preparing PDF…". `build()` clears the poll timer and waits up to BUILD_MS (330 s) for the `pdfBuild` answer. If that answer is lost (LINE pauses the page), nothing asks again. Also `tick()` returns without a new timer when the report is not on screen, so polling stops for good.
- While `pdfBuild` runs, keep polling `pdfStatus` every POLL_MS (15 s). The first READY / FAILED from either call wins; a later answer from the other call changes nothing.
- `tick()` off screen: keep the timer going (do not call the server) and call it again when the report is shown. Opening the report again always starts a fresh poll if the state is not READY / FAILED.
- `visibilitychange` to visible (LINE back from background) → poll at once.
- POLL_FOR_MS (6 min) still ends with "The PDF is not ready yet. It will be sent by email." + [Check again].

### Tests (qa)

- E: ADMIN users get the alert (LINE first, mail when LINE fails); non-ADMIN, PENDING, DISABLED and deleted users don't; mail_quota never mails; no ADMIN → Telegram only; never throws.
- F: a `pdfBuild` answer that never comes → READY shown after the next poll (≤ 15 s); leaving and reopening the report restarts polling; visibilitychange polls; no double paint or double timers.

## REV 03 (tp, 12 Dec: PDF redesign "premium, less space")

### G. New PDF layout (back, Pdf.gs; front not affected)

tp on the R1 PDF (`PR-BV5.9-TEL-0001_R1.pdf`): not good-looking, too much empty space; signatures should be smaller and on every page; merge page 1's details into each photo page. Today: page 1 = header + fields + big sign-off table; then pages of 6 photos with wide gaps and loose caption lines.

Every page (A4 portrait, 34 pt margin, Sarabun) is the same frame, so there is **no separate cover page**:
1. **Header band** (≈ 90 pt): thin dark navy bar (#1F3A5F) full width with white "INSPECTION PHOTO REPORT" + project name (pdf_project) left, logos (pdf_logo_left/right) if set; below it a compact 2-column key/value block in 8 pt: Report No + Rev (bold, 10 pt), Station / KP, Discipline, Inspection item (title), RFI No, Vendor / Sub, Inspection date, Location, System / Package (only when set). QR 56 pt square at the right of the block. Labels grey (#6B7280), values near-black (#111827). Remarks: one line, clipped with "…" (full text on the last page, see 4).
2. **Photo grid**: 6 per page, 2 columns × 3 rows, filling all the space between header and sign-off strip. Gutter 8 pt. Each photo fit inside its cell (never stretched, never cropped) on a very light grey cell (#F3F4F6), centred. Under it one caption line in 8 pt: "#n Caption" bold number, then a grey 7 pt line "date · lat, lon ±acc m" (or "No GPS"). Caption longer than 2 lines → clipped with "…".
3. **Sign-off strip** at the bottom of every page (≈ 70 pt): 3 equal boxes (Vendor / Subcontractor · Sinopec · PTT / WTL), thin rule border (#D1D5DB). In each: party label 7 pt grey, signature image max 26 pt high (fit, not stretched), name 8 pt bold, "Position · Company" 7 pt, "dd Mon yyyy HH:mm · Decision" 7 pt. A missing signature → empty box with "—".
4. **Last page only**, above the strip: "Comments" (all signer comments, "Party — name: comment") and full Remarks, when there are any; if they don't fit, they take the photo space of that page (photos move to an extra page). No comments and no long remarks → nothing extra.
5. **Footer** (7 pt grey, one line under the strip): "Report No · Rev n · Page x / y · <12-char content-hash prefix>" as today.

Unchanged: file name, Drive folder, JOBS / retry, QR target, the content-hash footer, `PDF_FONT` Sarabun, Thai text measuring (wrapText_ / fitText_). A report with 0–6 photos = 1 page.

### Tests (qa)

- Page count = ceil(photos / 6) (≥ 1), + 1 only when the last page's comments/remarks need it.
- Every page has header band, QR, the 3 sign-off boxes and the footer with the right x / y.
- No photo is stretched (ratio kept) and none leaves its cell; nothing overlaps the strip or footer (check the item boxes in the fake Slides).
- Missing signature → "—"; long caption / remarks clipped with "…"; Thai captions measured with the existing helpers.
- Live (main + tp): rebuild one PDF (ADMIN [Try again] or a new completion) and look at it.

### REV 03 corrections (main, on T50)
- QR = **72 pt** (2.54 cm), not 56 pt: paper scanning needs ≥ 2.5 cm (device checklist 4.14).
- When comments / full remarks don't fit, they go on extra frame pages (full header, strip, footer) and the photos stay in place. This is back's choice, and it replaces "photos move to an extra page".
