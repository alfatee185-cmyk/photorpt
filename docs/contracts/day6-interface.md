# Day 6 interface contract (back ↔ front ↔ qa) — owned by main

REV 01 · 2026-12-12 (session 08). Adds to day1 REV 04, day2 REV 03, day3 REV 02, day4 REV 05, day5 REV 05, which still apply. Change only through main.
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
