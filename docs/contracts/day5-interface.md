# Day 5 interface contract (back ↔ front ↔ qa) — owned by main

REV 05 · 2026-12-09 (clarifications at the end win over the text above). Spec v0.7 §10, §11, §13. Adds to day1 REV 04, day2 REV 03, day3 REV 02, day4 REV 05, which still apply. Change only through main.
Scope: archived PDF + JOBS, print view, report notices, watchers, one sweep trigger, "no connection" text.
Not today: pending digest, backup, OCR, rich menu, the "don't close LINE" warning (waits for tp).

Changes from the spec, on purpose:
- **Notices go through an outbox** (spec: sent inside the sign call). 16 sends in one call would pass the client's 25 s timeout. Rows are saved with the status change, so a notice cannot be lost.
- **The PDF page is drawn by code** on a copy of a blank A4 Slides file (`PhotoRpt-A4` in `_system/`, already there, 1 empty slide). No placeholders. The QR is made on the server; no `qr.png`.
- One 5-minute trigger instead of two.

## Setup

- `runSetup`: `A4_TEMPLATE_ID` empty → find the Google Slides file `PhotoRpt-A4` in SYSTEM_FOLDER_ID and store its id; none or more than one → WARN, go on. Set → never changed.
- TRIGGERS = `[['sweep', 5]]`. `sweep(e)` is a public name, so it does nothing unless `e.triggerUid` equals the unique id of one of the project's triggers for `sweep`, or `isEditorCall_()`.
- No new columns or tabs. TEXT_COLS additions: NOTIFY_LOG `recipient, payload, last_error, created_at, sent_at`; JOBS `last_error, created_at, updated_at`; WATCHERS `created_at`.
- CONFIG defaults, all blank = left out of the page: `pdf_project`, `pdf_contract_no`, `pdf_logo_left`, `pdf_logo_right` (Drive file ids; an unreadable logo is skipped and logged, never fails the PDF).

## Outbox (Notify.gs; events in a new Notices.gs)

`queueNotices_(event, r, [{user, text}])`, called **under the lock, right after the status write**, appends all NOTIFY_LOG rows in one setValues, notify_id = UUID, report_id set, attempts 0. A failure here is logged and never fails the sign. Per user: a `line` row (`PENDING`, or `SKIPPED_NOT_FRIEND` at once) and an `email` row when there is an address. `payload` = the text without link, ≤ 3000 chars; its first line is the mail subject (`[PhotoRpt] ` + line, ≤ 150).

`flushNotices_(reportId | null)`:
1. Under the lock: read the last 3000 NOTIFY_LOG rows; claim at most 20 → `SENDING`, sent_at = claim time, attempts + 1.
2. Outside the lock: send. 3. Under the lock: write the results in one batch read-modify-write by notify_id. Repeat until nothing is left or 4 minutes have passed.

Claimable: `PENDING`; `FAILED` with attempts < 3 and created < 48 h ago; `QUOTA_DEFERRED`; `SENDING` with claim time > 10 min ago and attempts < 3 (at 3 → `FAILED`). Never event `edit_code`, never channel telegram. With a reportId: only `PENDING` rows of that report. FAILED and QUOTA_DEFERRED are for the sweep, tried at most once per sweep. A deferred mail does not use up an attempt.
- Rows written by `notifyUser_` (account notices) are retried by the same rules; link = EXEC_URL when report_id is blank, else qrUrl_ of the report.
- Checked at send time: user still ACTIVE (account notices exempt) and may see the report; event `await_sign` only while the report waits for a step where this user is a picked signer. Else `SKIPPED_STALE`.
- LINE: header `X-Line-Retry-Key` = notify_id; 409 counts as SENT.
- Email: outbox mail leaves 10 recipients of the daily quota for edit codes (remaining ≤ 10 → `QUOTA_DEFERRED`). One Telegram admin notice per day when that happens.
- Event `completed`, email: attach the PDF when the report is COMPLETED and has one; attach failure → send without it.
- last_error: HTTP status or error name only. Tokens, QR links and EXEC_URL never go into NOTIFY_LOG.

`notifyFlush(token, {report_id})` any ACTIVE user who may see the report → `{sent, left}`. The client calls it silently, without waiting, after reportSubmit, signSubmit, reportSignersSet, reportReopen, reportVoid.

## Who gets what

| event | when | to |
|---|---|---|
| `await_sign` | submit; Sinopec accepts; signer added after submit | active picked signers of the step now waiting (added: only the new ones, only if their step is the current one) |
| `step_done` | Sinopec accepts | vendor submitter + the other active picked Sinopec signers |
| `rejected` | either step | vendor submitter; + the Sinopec signer when PTT / WTL rejects; has the comment |
| `completed` | PDF ready, or PDF finally failed ("The PDF is not ready yet.") | submitter, all active picked signers, everyone with a live signature |
| `reopened`, `voided` | ADMIN | vendor submitter, with the reason |

- Submitter = user of the newest VENDOR signature of the rev concerned. The acting user gets nothing, except for `completed`.
- Watchers get a copy of `await_sign` (submit and Sinopec accept, not signer added), `rejected` and `completed`: scope ALL; COMPANY = report company_id; STEP = the step just signed or now waiting (rejected / completed: any STEP). Second line "FYI (watcher)", and as event `fyi`, so the `await_sign` stale check does not apply; attachment as for the others. Never for `edit_code`.
- One message per user per status change: the direct one wins over the FYI; `await_sign` over `step_done`. Only users for whom `canSee_` is true.
- Text: what happened (first line, with the report no), Vendor, Station / KP, RFI, Title, then comment / reason. English, plain text.

## Watchers (ADMIN, Watchers.gs)

| fn | in | out / rules |
|---|---|---|
| `watcherList` | `{}` | `[{watch_id, user_id, full_name, company_name, active, scope_type, scope_value, scope_label}]` by name |
| `watcherSave` | `{user_id, scope_type, scope_value}` | adds, returns the row. ALL → value blank; STEP → VENDOR / SINOPEC / PTT; COMPANY → an existing VENDOR company. User not ACTIVE → `Invalid` `user_id`; a VENDOR user only COMPANY = own company, else `Invalid` `scope_type`. Same live row exists → that row, nothing written |
| `watcherDelete` | `{watch_id}` | tombstone; unknown → `NotFound` |

EVENT_LOG `watcher_save`, `watcher_delete`.

## PDF (Pdf.gs, QrLib.gs)

- Going to COMPLETED appends a JOBS row (type `PDF`, `PENDING`, attempts 0) under the same lock. A failure there never fails the sign: the sweep makes a job for any COMPLETED report with blank pdf_file_id and no job created at or after its completed_at.
- States: `PENDING → RUNNING → DONE`, back to PENDING after an error, `FAILED` after the 3rd; `CANCELLED` when the report is no longer COMPLETED or has changed rev. RUNNING older than 10 min counts as an error.
- Build: claim under the lock → check stored content_hash = computed (else `FAILED` `hash_mismatch` at once) → copy the template into `_system` as `tmp_pdf_{job_id}` → draw → export → save `{report_no}_R{rev}.pdf` in the report folder → lock: report still COMPLETED, same rev, same completed_at, pdf_file_id blank → write only the pdf_file_id cell, job DONE, queue `completed`; otherwise trash the new PDF. The copy is always trashed (finally); the sweep trashes `tmp_pdf_*` older than 1 h. A rev completed twice cannot happen; an existing file is never overwritten or trashed.
- Finally FAILED → Telegram admin + `completed` without PDF. `completed` is queued once per completion (skip when a `completed` row for this report was created at or after completed_at).
- After a build: `flushNotices_(report_id)`.
- Sweep order: notices first, then at most one PDF: a PENDING job older than 5 min or with attempts > 0.

| fn | who | in | out |
|---|---|---|---|
| `pdfBuild` | any ACTIVE who may see the report | `{report_id}` | builds now if the job is PENDING; returns Pdf. FAILED: only ADMIN restarts it (attempts 0). Not COMPLETED → `Conflict` |
| `pdfStatus` | same | `{report_id}` | Pdf |
| `pdfGet` | same | `{report_id}` | `{name, b64}`; not ready → `Conflict` |
| `pdfEmail` | same | `{report_id}` | mails the PDF to the caller's own address → `{sent: bool}`. No address → `Invalid` `email`; once per 60 s per user and report → `Invalid` `too_soon`. NOTIFY_LOG event `pdf_email`, never retried |

Pdf = `{status: NONE | PENDING | RUNNING | READY | FAILED}`. `reportGet` gains `pdf` (NONE unless COMPLETED) and `can.pdf_retry` (ADMIN and FAILED).

**Page (A4 portrait 595 × 842 pt, margin 34 pt, font Sarabun: text may be Thai).** English labels, spec §10.1.
- Page 1: logos, INSPECTION PHOTO REPORT, Report No, Rev, QR (≥ 2.5 cm, quiet zone, error level M, content = qr_url), header fields, photo count, location, remarks, 3-column sign-off table (image keeping its shape, name, position, company, date / time, decision), comments. **Live signatures only** (day4 REV 05).
- Photo pages 2 × 3: photo fitted without cropping or stretching, `#n caption`, captured time, lat, lon ±m ("No GPS" when missing).
- Footer on every page: Report No · Rev n · Page x/y · first 12 of content_hash.
- Nothing is cut silently: remarks / comments that do not fit on page 1 show the start + "(continued on the last page)" and the full text goes on extra page(s) at the end. Title and caption (≤ 200) must fit; make the font smaller when needed.
- A photo or signature that cannot be read is an error (retry), never a blank box.
- Dates as `dd MMM yyyy HH:mm` (+07), dash for empty fields.
- QrLib.gs = `qrcode-generator` (MIT, ES5) with its licence note, via its GIF data URL output. It must not add public functions that the client can call: everything inside one closure, one name ending in `_`.

## Client

- **Report detail, COMPLETED:** "Preparing PDF…" / [Download PDF] [Email me the PDF] / "The PDF could not be made." + [Try again] (`can.pdf_retry`). After a final signature, or on opening a report with pdf PENDING: call `pdfBuild` silently (timeout 330 s), not blocking the page. RUNNING or a timeout → `pdfStatus` every 15 s, at most 6 min, only while this report is open.
- Download = `pdfGet` (timeout 120 s) → Blob → `<a download>` tapped by the user ([Save file] appears when the data is ready). Under it: "If nothing is saved, use Email me the PDF."
- **Print view** (`ClientPrint.html`, included after ClientSign), [Print] in every state, shown on PC-width screens only: same layout and page order as the PDF, `@page{size:A4;margin:12mm}`, each sheet its own page, footer, fixed watermark DRAFT until COMPLETED (VOID when void), `-dr` as in the app. Full-size photos by `photoGet`, 3 at a time with a progress count; [Print now] only when all are loaded, failed ones → [Retry]. Opening and leaving keeps the detail page as it was. QR by the existing loader; on failure the link text. No libraries added.
- **Watchers screen** (ADMIN Home → [Watchers]): list, add (user search, scope, value), remove with a second tap.
- **No connection:** a failure handler call while `navigator.onLine` is false, or with a network-type message, → err `Offline`: "No connection. Check your signal and try again." Same retry behaviour as ServerError / Timeout wherever those are handled (sign modal, queue, edit code reload).
- Same rules as before: English, 320 px, `textContent`, no browser dialogs except `window.print()`, buttons off while working.

## REV 02 clarifications

- a. `reportGet` gains `pdf_head: {project, contract_no}` from CONFIG `pdf_project`, `pdf_contract_no` (strings, blank = left out). The print view shows them; logos are in the PDF only.

## REV 03 decisions (main, from qa)

1. A PDF made after a final failure (ADMIN restart) queues event `pdf_ready` to the `completed` list, watchers included, with the attachment.
2. Stale checks at send time. The first payload line carries the report no and `Rev n`. `await_sign` / `fyi_await_sign`: stale when the report rev differs from that n or (direct one) the user is not a picked signer of the step now waiting. `completed`, `pdf_ready` and their FYIs: stale when the report is not COMPLETED or its rev differs. No other event has a content stale check. Attachment only under the same condition.
3. Submitter = newest VENDOR signature of any rev ≤ the rev concerned, voided ones included; none → the report creator. For `rejected` / `reopened` the rev concerned (and the `Rev n` in the text) is the old one, before Revise added 1.
4. PDF dead ends: `pdf` is never NONE for a COMPLETED report (no file, no job → PENDING), and `pdfBuild` makes a missing job. The client polls after any pdfBuild answer other than READY / FAILED, errors included. When polling ends without a result: "The PDF is not ready yet. It will be sent by email." + [Check again].
5. Watcher events: `fyi_await_sign`, `fyi_rejected`, `fyi_completed`, `fyi_pdf_ready`, `fyi_cancelled` (replaces `fyi`).
6. In the sweep, the flush stops after 3 min and a PDF starts only when less than 90 s have passed.
7. The sweep first handles RUNNING jobs older than 10 min with the same code as a build error (3rd → the final-failure steps).
8. New event `admin_alert` (outbox, every ACTIVE ADMIN, + Telegram): a step starts waiting with no active picked signer; a PDF finally failed. If `queueNotices_` itself fails, the notice is lost: log it to console and EVENT_LOG `notice_lost`.
9. `pdf_email` is never claimed by a flush. pdfEmail keeps the 10-mail reserve → `{sent: false}`.
10. `reopened` / `voided` of a report that was COMPLETED goes to the whole `completed` list + watchers (`fyi_cancelled`): they hold a PDF that is no longer valid, and the text says so. From other states: the submitter only. (Default by main; told to tp.)

## REV 04: upload bar + test switch (tp, 9 Dec)

**Upload bar (client).** While any photo on this phone is not uploaded, every view after login shows one bar (fixed, must not cover buttons, 320 px):
- A progress bar + "Uploading photos: n of m". m = photos queued since the queue was last empty (after a reload: those still waiting), n = those done. Counted per photo, because the server call gives no byte progress; it never goes backwards, and a photo removed from the queue lowers m.
- Below it, always: "Don't close LINE until all photos are uploaded." Outside LINE (no `Line/` in the user agent): "Don't close this page until all photos are uploaded."
- Not moving: "No connection. n of m uploaded, the rest will continue by itself." A photo that needs the user (failed for good) → "n photos need attention" + [Open], which opens that report.
- All done: full bar, "All photos uploaded. You can close LINE." (outside LINE: "this page") for 5 s, then gone.

**Test switch (TestTools.gs, temporary, removed before the pilot).** Lets one LINE account play every role. Public names without arguments, each refused unless `isEditorCall_()`; under the lock; EVENT_LOG `test_switch`; the log prints names only, never an email or id.
- "The tester" = the one live USERS row with a line_user_id whose email is in ADMIN_EMAILS; none or several → throw, nothing changed.
- `testVendor()`, `testSinopec()`, `testPtt()`, `testAdmin()`: set the tester's role, party and company_id (TestVendor / Sinopec / PTT / PTT; ADMIN keeps party as the live rows use it), drop the cached user so it works at once. Company not found or not ACTIVE → throw.
- Every one of them first makes sure two ACTIVE users exist: "TEST Sinopec signer" (CONTRACTOR) and "TEST PTT signer" (OWNER), fixed user_ids `test-sinopec`, `test-ptt`, no line_user_id, the tester's email (so mail to signers can be seen). Rerun-safe: never doubled.
- `testSinopec()` / `testPtt()` also add the tester as a picked signer of that step on every live report the tester created that is now waiting for it. Nobody else's report is touched.
- `testEnd()`: tester back to ADMIN as in `testAdmin()`; the two test users DISABLED + deleted; their and the tester's live REPORT_SIGNERS rows on the tester's reports tombstoned. Reports stay; tp voids them in the app. A later `test…()` call revives the two users.

## REV 05 (main, from qa, on REV 04)

1. "No connection…" only after err `Offline` (or `navigator.onLine` false). Other waits (Timeout, Busy, ServerError): "Waiting to try again. n of m uploaded."
2. A photo that failed for good stays in m. "All photos uploaded" never shows while one remains. Others still moving → progress line + "n photos need attention". [Open] = the report of the oldest failed one.
3. The bar is hidden in the print view and in `@media print`.
4. `testEnd()` also tombstones WATCHERS rows of `test-sinopec` / `test-ptt`.
