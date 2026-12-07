# Day 3 interface contract (back ↔ front ↔ qa) — owned by main

REV 02 · 2026-12-07 (REV 02 = clarifications at the end). Spec: `docs/specs/photorpt-spec-v0.7.md` §6.1, §7, §8, §13. Adds to `day1-interface.md` REV 04 and `day2-interface.md` REV 03, which still apply. Change only through main.
Scope: capture, upload queue, photos, RFI (manual + pick existing), signer picking. Not today: submit, signatures, notifications, OCR.

## Common rules

- **"Draft editor"** = VENDOR of the report's company while status is DRAFT. Not DRAFT → `Conflict`. Report not visible to the user → `NotFound`. Other roles → `Forbidden`.
- Photo, RFI and signer changes **never touch REPORTS.updated_at** (it is the version of the header form; background uploads must not make a header save fail). They write only their own REPORTS cells, after re-reading the row under the lock.
- Every change: under `withLock_`, EVENT_LOG row. Drive file work happens outside the lock.
- TEXT_COLS additions: PHOTOS `caption, captured_at_device, received_at_server, device_ua, flag_reason`; RFI `rfi_title, confirmed_by`. No new columns or tabs.

## Report object and reportGet

- Report object (all report RPCs) gains: `rfi_id, rfi_no, lat, lon` (lat / lon = number or null).
- `reportList` text also matches `rfi_no`.
- `reportGet` returns the report object plus:
  - `photos`: Photo[] in seq order, not deleted
  - `rfi`: `{rfi_id, rfi_no, rfi_title}` or null
  - `signers`: `{sinopec: Signer[], ptt: Signer[]}`; Signer = `{user_id, full_name, position, company_name, active}`. `active` = the user is still ACTIVE with the right role
  - `limits`: `{max_photos, photo_max_px, photo_jpeg_q}` as numbers, from CONFIG

Photo = `{photo_id, report_id, seq, caption, lat, lon, accuracy_m, captured_at, received_at, flags: [..], bytes}`. lat / lon / accuracy_m = number or null. No Drive ids go to the client.

## Photos (Photos.gs)

| fn | who | data in | result / rules |
|---|---|---|---|
| `photoUpload` | draft editor | `{photo_id, report_id, b64, thumb_b64, meta}` | Photo. See below |
| `photoUpdate` | draft editor | `{photo_id, caption}` | Photo |
| `photoReorder` | draft editor | `{report_id, photo_ids}` | Photo[]. `photo_ids` must be exactly the live photos, each once, else `Conflict`. seq becomes 1..n |
| `photoDelete` | draft editor | `{photo_id}` | Photo[] left. Tombstone; the file stays in Drive; seq closes up to 1..n. Already deleted → same answer, no error |
| `photoThumbs` | any ACTIVE who may see the report | `{report_id, photo_ids}` (1–6) | `{photo_id: b64}`; an unreadable or unknown one is left out |
| `photoGet` | same | `{photo_id}` | `{photo_id, b64}` full size |

`photoUpload`:
- `meta` = `{caption, lat, lon, accuracy_m, captured_at, sent_at, file_age_s, ua}`. captured_at / sent_at = ISO with offset or Z. GPS values are null when there is no fix.
- `photo_id` = client UUID (else `BadRequest`). **Idempotent:** known id on the same report → the stored Photo, nothing written. Known but deleted → `{photo_id, deleted: true}`. Known on another report → `Conflict`. This check comes before the DRAFT and max checks.
- Checks → `Invalid` + field: `caption` required, ≤ 200; `b64` ≤ 2,000,000 chars and `thumb_b64` ≤ 95,000 chars, both plain base64 of a JPEG (bytes start FF D8 FF); `captured_at` / `sent_at` must parse; lat −90..90, lon −180..180, accuracy ≥ 0, all three or none.
- Already `max_photos` live photos → `Invalid` detail `max_photos`.
- Order: check → create the 2 files outside the lock → lock, **check everything again**, append the row with seq = last + 1, update photo_count and lat / lon. If the second check finds the photo already stored, or refuses it, trash the 2 new files.
- Flags (comma-joined in flag_reason): `clock_skew` |sent_at − server now| > `clock_skew_flag_s` (use sent_at, not captured_at: a photo may wait hours in the queue); `no_gps`; `low_gps_accuracy` accuracy_m > `gps_accuracy_flag_m`; `old_file` file_age_s > 120. Flags never block. clock_skew_s is stored, whole seconds.
- source = `capture_input`. device_ua cut to 300.
- Files: `photos/` and `thumbs/` under the report folder. If folder_id is blank call `ensureFolder_` first; still blank → `ServerError`. Two uploads at once must not make two `photos` folders. File name = `{yyyyMMdd-HHmmss captured, +07}_{first 8 of photo_id}.jpg`, never renamed. (Replaces `{seq:02d}.jpg` in spec §5.1: seq changes on reorder.) Order lives in PHOTOS.seq.
- REPORTS lat / lon = average of the live photos that have GPS; blank when none.
- Thumbs go into CacheService (6 h) at upload and at first read; a cache error is ignored.

## RFI (Rfi.gs)

| fn | who | data in | result / rules |
|---|---|---|---|
| `rfiSearch` | VENDOR, ADMIN | `{text?}` | `[{rfi_id, rfi_no, rfi_title}]`, newest first, max 20; text matches number or title. VENDOR sees only RFIs linked to a report of its own company (not deleted), or confirmed by a user of its company |
| `rfiConfirm` | draft editor | `{report_id, rfi_id}` or `{report_id, rfi_no, rfi_title?}` | `{rfi_id, rfi_no, rfi_title, format_ok}`; links the report (REPORTS.rfi_id + rfi_no), replacing any earlier link |

- By rfi_id: must be one this user could find with `rfiSearch`, else `NotFound`.
- By number: rfi_no required, ≤ 60, trimmed, inner spaces collapsed; rfi_title ≤ 200. Same number as an existing row (ignoring case and spaces) → that row is used, so one RFI = one row even with two calls at once. Its title is kept; only a blank title is filled. Otherwise a new row, source `MANUAL`, confirmed_by = user_id.
- `format_ok` = CONFIG `rfi_no_regex` is blank or matches. False never blocks. A broken regex counts as true.

## Signers (Signers.gs)

| fn | who | data in | result / rules |
|---|---|---|---|
| `signerCandidates` | VENDOR, ADMIN | `{}` | `{sinopec: [..], ptt: [..]}` of `{user_id, full_name, position, company_name}`, by name. ACTIVE, not deleted; role CONTRACTOR → sinopec, OWNER → ptt. No email, phone or LINE id |
| `reportSignersSet` | the report's creator (VENDOR), or ADMIN | `{report_id, sinopec: [user_id], ptt: [user_id]}` | `signers` as in reportGet. Replaces both lists |

- DRAFT only today, else `Conflict` (changes after submit come Wed 9). Same-company VENDOR who is not the creator → `Forbidden`.
- Lists may be empty while DRAFT. Max 10 per step. Repeats are dropped. A newly added user must be a current candidate of that step → else `Invalid` `sinopec` / `ptt`. One already picked may stay even if no longer active.
- Diff only: removed → tombstone, added → new row (step `SINOPEC` / `PTT`), unchanged rows untouched. EVENT_LOG holds added and removed ids.

## Client

New partials: `ClientQueue.html` (image work, IndexedDB, uploader), `ClientCapture.html` (capture view), `ClientDetail.html` (photo grid, RFI, signers on report detail). `ClientReports.html` keeps list + form. English only, usable at 320 px, `textContent` for all server text, no browser dialogs.

**rpc:** optional 4th argument `{timeoutMs, silent}`. silent = no banner; auth errors still go to `onAuthError`.

**Capture** (draft editor, from detail [Take photos]):
- Phone / tablet only: `matchMedia('(pointer: coarse)')` and `navigator.maxTouchPoints > 0`. Otherwise show "Use a phone to take photos." and put no file input in the page.
- [Capture] = `<input type="file" accept="image/*" capture="environment">`, no `multiple`. Reset its value after each pick.
- `watchPosition` (high accuracy) runs while the view is open; show "GPS ±12 m" / "Waiting for GPS" / "No GPS". Attach the latest fix if it is ≤ 60 s old when the file arrives. If not, keep waiting while the caption is typed, up to 10 s after Save is tapped, then go on without GPS.
- captured_at = file.lastModified, or the pick time when that is missing or in the future. file_age_s = pick time − lastModified, never below 0. An old file therefore shows its real time.
- After the shot: preview + caption (required, focused) + [Save] [Retake]. Save burns the stamp, queues, and returns to [Capture] with "n of 24". Count = server photos + queued. At the max, Capture is disabled.
- Stamp: footer band with `YYYY-MM-DD HH:mm:ss +07` (always Bangkok time, whatever the phone's zone), `lat, lon ±m` (6 decimals) or `No GPS`, and the vendor name. Readable at 1280 px and not cut off in portrait. Nothing else (D35).
- Long edge `photo_max_px`, JPEG `photo_jpeg_q`, never enlarged. Thumb 400 px long edge, quality lowered until ≤ 95,000 base64 chars. A picture the browser cannot read → "This photo could not be read. Take it again."

**Queue:**
- IndexedDB `photorpt`, store `queue`, key photo_id; base64 strings (no Blobs, for Safari). Item keeps user_id, report_id, captured meta, state, tries. The item is removed only after the server answers ok.
- No IndexedDB, or a write fails → keep it in memory and show "Keep this page open until all photos are uploaded."
- One upload at a time, oldest first, so photos of a report arrive in order. Timeout 60 s. sent_at is set at each try.
- Timeout / Busy / ServerError / offline → stop, retry the same item after 5, 10, 20, 40, then every 60 s; also at once on `online`, on page show, and after login.
- Invalid / Conflict / NotFound / Forbidden / BadRequest → item state `failed`, shown with the reason and [Try again] [Remove] (second tap to confirm); the next item goes on.
- NoSession / SessionExpired / NotActive → pause and keep everything. Only items of the logged-in user are uploaded or shown.
- Badge "n photos waiting" on Home and on report detail while the queue is not empty.

**Report detail:**
- Photo grid in seq order: thumb, `#n`, caption, time, flags in words ("No GPS", "GPS not accurate", "Phone clock is wrong", "Older photo"). Thumbs load 6 at a time. Queued photos follow with "Waiting" / "Uploading" / "Failed". Tap → full size with details.
- Draft editor: edit caption, Move up / Move down, Delete (second tap). Order is saved with one `photoReorder` per change; on `Conflict` reload. Reorder is off while this report has queued photos.
- RFI block: number + title; [Set RFI] → search existing, or type number + optional title. `format_ok` false → "Check the RFI number." shown, still saved.
- Signers block: two lists. [Choose signers] for the creator and ADMIN while DRAFT → checkboxes by step with name, position, company. No candidates → "No approved Sinopec users yet. Contact admin." (same for PTT / WTL). `active` false → "No longer active".
- "Before submit" list: at least 1 photo, all photos uploaded, RFI set, 1 Sinopec signer, 1 PTT / WTL signer. Information only today.
- Everyone else sees the same blocks read-only.

## REV 02 clarifications (main, after T18)

- `photoThumbs` with 0 or more than 6 ids, or not a list → `BadRequest`.
- captured_at is stored and returned as Bangkok +07:00. clock_skew_s is signed: + = the phone is ahead.
- Partial GPS → `Invalid` with the first missing of lat, lon, accuracy_m.
- On a report that is not DRAFT, photoUpdate / photoDelete / photoReorder → `Conflict`, also for an already deleted photo. Only photoUpload answers a retry before the DRAFT check.
- photoUpdate / photoGet on a deleted photo → `NotFound`.
- `reportSignersSet`: both lists must be arrays, else `Invalid` sinopec / ptt. No change → no EVENT_LOG row.
