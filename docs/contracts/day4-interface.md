# Day 4 interface contract (back ↔ front ↔ qa) — owned by main

REV 05 · 2026-12-08 (REV 02 to 05 = clarifications at the end; they win over the text above). Spec: `docs/specs/photorpt-spec-v0.7.md` §6.2, §9, §13. Adds to day1 REV 04, day2 REV 03, day3 REV 02, which still apply. Change only through main.
Scope: submit, signatures, reject → revision, one-time-code reopen (D37), ADMIN reopen / void, QR, review screen.
Not today: PDF, JOBS rows, `qr.png` in Drive, report notices (submitted / signed / rejected / signer added), watchers, retry trigger. All Thu 10.

## States

`DRAFT → PENDING_SINOPEC → PENDING_PTT → COMPLETED`, and `VOID`. A revision is status `DRAFT` with rev > 0, so every existing DRAFT rule applies to it unchanged.

- **Revise** (one private helper for reject, code, ADMIN reopen; caller holds the lock): rev + 1, status DRAFT, content_hash + completed_at + pdf_file_id blank, voided_at set on every live signature of the report, any edit code cancelled. submitted_at stays, so `-dr` never comes back. Signers stay.
- Every status change: under `withLock_`, re-read the row, updated_at = `nextStamp_`, EVENT_LOG row with from, to, rev.
- Live signature = voided_at blank.
- TEXT_COLS additions: REPORTS `content_hash`; SIGNATURES `signer_name, signer_position, company, comment, signed_at, content_hash_at_sign, voided_at`. No new columns or tabs.

## content_hash

`contentHash_(r, photos)` = SHA-256 hex of JSON.stringify of a fixed-order array: report_id, report_no, rev, company_id, vendor_name, station_kp, system_package, discipline, title, remarks, inspection_at, rfi_id, rfi_no, then `[file_id, caption]` per live photo in seq order. Always computed from values read back from the sheet and normalised with `unq_` / `isoStr_`, so a cell Sheets turned into a Date gives the same hash. Status, signers and timestamps of the workflow are not in it.

## reportGet additions

- `content_hash`: computed now, in every state. The client sends it back when signing.
- `signatures`: Signature[] oldest first, voided ones included. Signature = `{sig_id, rev, party, signer_name, signer_position, company, decision, comment, signed_at, voided}`; party `VENDOR | SINOPEC | PTT`; decision `SUBMIT | ACCEPT | ACCEPT_COMMENT | REJECT`.
- `qr_url`: `EXEC_URL?r={enc(report_no)}&q={qr_token}` (`+` must become `%2B`).
- `can`: booleans for this user now: `{submit, sign, edit_signers_sinopec, edit_signers_ptt, request_edit, reopen, void}`. The client shows buttons from these only. `submit` = draft editor (the checklist is separate). The server checks again on every call.

`reportList` gains `{to_sign: true}`: only reports where this user is a picked signer of the current step. The report object gains `completed_at`.

## Workflow RPCs (Workflow.gs)

| fn | who | data in | result / rules |
|---|---|---|---|
| `reportSubmit` | draft editor | Sign data, no decision | DRAFT → PENDING_SINOPEC. Also needs ≥ 1 live photo, an RFI, ≥ 1 active signer per step → else `Invalid` `photos` / `rfi` / `sinopec` / `ptt`. Sets submitted_at and REPORTS.content_hash |
| `signSubmit` | picked signer of the current step | Sign data + `decision` | ACCEPT / ACCEPT_COMMENT → next state (PTT → COMPLETED + completed_at). REJECT → the REJECT row is written, then Revise |
| `signatureImages` | any ACTIVE who may see the report | `{report_id}` | `{sig_id: b64}` of live signatures; unreadable ones left out |
| `reportReopen` | ADMIN | `{report_id, reason}` | PENDING_* or COMPLETED → Revise; else `Conflict` |
| `reportVoid` | ADMIN | `{report_id, reason}` | any state but VOID → VOID; VOID → `Conflict`. Signatures are kept; edit code cancelled |
| `reportByQr` | any ACTIVE | `{q}` | `{report_id}` by qr_token only (r is ignored). Unknown, deleted or not visible → `NotFound` |

reportSubmit, signSubmit, reportReopen, reportVoid return the full `reportGet` object.

**Sign data** = `{report_id, sig_id, content_hash, png_b64, signer_name, signer_position, comment, reviewed, lat, lon}`
- `sig_id` = client UUID (else `BadRequest`), made once per opened modal and reused on retry. **Idempotent:** known sig_id, same report, same user → the current reportGet object, nothing written, checked before everything else but visibility. Known otherwise → `Conflict`.
- `Invalid` + field: `signer_name`, `signer_position` required, ≤ 100; `comment` ≤ 1000, required for ACCEPT_COMMENT and REJECT; `decision` unknown; `reviewed` must be true; `png_b64` plain base64 of a PNG (89 50 4E 47), ≤ 200,000 chars; lat / lon both valid or both null.
- Who, in this order: role VENDOR / CONTRACTOR / OWNER as the function needs → `Forbidden`; not visible → `NotFound`; report not in a state this role signs → `Conflict`; not picked → `Forbidden`.
- content_hash sent ≠ computed now → `Conflict`. For signSubmit, also stored ≠ computed → `Conflict` + EVENT_LOG `hash_mismatch` (someone edited the sheet).
- Company on the row = the user's company name. rev on the row = the rev signed.
- Order: check → create the PNG outside the lock in `signatures/` under the report folder as `{party}_R{rev}_{first 8 of sig_id}.png` → lock, **check everything again**, append the row, change status. Refused at the second check → trash the new file. Two signers at once: one wins, the other gets `Conflict`.
- `reason` (all uses): required, ≤ 500, else `Invalid` `reason`.

`reportSignersSet` after submit (creator or ADMIN): PENDING_SINOPEC → both steps open; PENDING_PTT → only ptt; COMPLETED / VOID → `Conflict`. A closed step's list must equal the stored one, else `Invalid` with its key. After submit an open step needs ≥ 1 active signer, else `Invalid` with its key.

## One-time-code reopen (EditCode.gs, D37)

| fn | who | data in | result |
|---|---|---|---|
| `editCodeRequest` | the creator (VENDOR; other same-company VENDOR → `Forbidden`), status PENDING_* else `Conflict` | `{report_id, reason}` | `{sent_to: [full_name], ttl_s: 600}`; sent_to = people with at least one channel SENT |
| `editCodeUse` | same | `{report_id, code}` | Revise, then the full reportGet object |

- Recipients: every ACTIVE ADMIN + active picked signers of the current step, each with their own 6-digit code (unique within the request, leading zeros allowed).
- Stored in CacheService only, 600 s, key per report: request id, status, rev, reason, expiry, tries, and per person `HMAC(request id | user_id | code, SESSION_HMAC_SECRET)`. Expiry is checked by time, not only by the cache. A new request replaces the old one.
- Limits per report: 60 s between requests, 3 per hour → `Invalid` `too_soon`.
- Code: digits only after removing spaces. Wrong → `Invalid` `code`. The 5th wrong try cancels the request. No live request, expired, cancelled, or status / rev changed → `Invalid` `code_expired`. Checking, counting and using are one locked step, so a code works once.
- The owner of the matched code must still be an ACTIVE ADMIN or an active picked signer of the current step, else `code_expired`.
- EVENT_LOG: `edit_code_request` (reason, recipient ids), `edit_code_wrong`, `edit_code_use` (allowed_by, reason). Never a code or hash, also not in console.
- `notifyUser_` gains an optional 5th argument `{log_text, link}` (log_text goes to NOTIFY_LOG instead of the text; link replaces EXEC_URL) and returns true when any channel was SENT. NOTIFY_LOG event = `edit_code`; the Thu 10 retry trigger must skip that event. Sent outside the lock. The message names report no, vendor, requester, reason, code, "valid 10 minutes", and what giving it does: "The report goes back to the vendor and all signatures are cancelled."

## Client

New partial `ClientSign.html` (signature modal, submit, sign, edit code, reopen / void, QR, map), included after ClientDetail. Report detail **is** the review screen; no second one. Same rules as before: English, 320 px, `textContent`, no browser dialogs, buttons off while saving.

- **Home:** CONTRACTOR / OWNER get [To sign (n)] → Reports list with `to_sign`. n from one silent call.
- **QR landing:** when BOOT.pending.q exists and the user is ACTIVE (also after login, or after "Check again" turns PENDING into ACTIVE) → `reportByQr` → open detail, once; then forget it. NotFound → "This report was not found, or you cannot open it." on Home.
- **Submit:** draft editor sees [Submit and sign], disabled until the "Before submit" list is all done; photos queued on this phone count as not done. Opens the modal.
- **Signature modal:** name + position (from profile, editable), decision radios (signers only, none preselected), comment, checkbox "I have reviewed this report", canvas, [Clear] [Cancel] [Save]. An empty canvas cannot be saved. The pad is written by us (no library): pointer events with a touch fallback, page must not scroll while drawing, ink kept on rotate, PNG on white, long edge ≤ 800 px. One location try when the modal opens (5 s, optional; never blocks Save).
- Timeout / server error → the modal stays open with ink and text; Save retries with the same sig_id. `Conflict` → "This report was changed or already signed. Reload and review it again." + [Reload]. `Invalid` → text at the field or checklist item.
- **Signatures block:** three columns or rows by party: image, name, position, company, decision, time, comment. Earlier revisions under "History" with their comments. A DRAFT with rev > 0 that was rejected shows the last reject comment at the top.
- **Request edit** (`can.request_edit`): reason → "Code sent to: …" + code box (`inputmode=numeric`, `autocomplete=one-time-code`) + minutes left. sent_to empty → "No code could be sent. Contact the admin." [I have a code] also opens the code box, for a page that was reloaded.
- **ADMIN:** [Reopen] [Void] with a reason and a second tap.
- **Show QR:** full screen, report number and link text below. Rendered in the page by a CDN library, loaded on first use with a fixed version and `integrity`; load failure → the link text and [Copy link] still work.
- **Map:** [Show map] loads Leaflet (same loading rule) with one numbered pin per photo that has GPS; failure → "Map not available."
- **Full-size photo:** Previous / Next.
- Status in words everywhere: Draft, Revision n, Waiting for Sinopec, Waiting for PTT / WTL, Completed, Void.

## REV 02 clarifications (main, after T24)

- content_hash array: each `[file_id, caption]` pair is its own element after rfi_no (not one nested list); rev is a number.
- `editCodeUse` on a report that is no longer PENDING_* → `Conflict`. `code_expired` = still pending, but status / rev changed, or the request expired or was cancelled.
- Every wrong entry counts as a try, also one that is not 6 digits.
- The edit-code message links to the report (qr_url).
- Check order: reportSubmit = state, fields, photos / rfi / sinopec / ptt, content_hash. signSubmit = stored hash (logs `hash_mismatch`) before the client's hash.
- EVENT_LOG actions: `report_submit, report_sign, report_reject, report_reopen, report_void, edit_code_use`, all with from / to / rev.
- reportGet returns qr_url, so it holds the QR token and EXEC_URL by design (replaces the Day 3 "no QR token in replies" check for that one field).

## REV 03 decisions (main, from qa)

- a. `editCodeUse` on a report that is not PENDING_* → `Conflict` only (as REV 02).
- b. "Buttons from `can` only" also covers Edit, Take photos, photo edit / move / delete and Set RFI: they use `can.submit`.
- c. signSubmit with stored hash ≠ computed → `Invalid` `hash_mismatch` (was `Conflict`), still logged. Client: "This report no longer matches what was signed. Contact the admin." The way out is ADMIN reopen or an edit code. Needs back + front + qa.
- d. After any error or timeout on `editCodeUse`, `reportReopen` or `reportVoid`, except `Invalid` `code` / `reason`, the client reloads the report before showing the result, because the change may have worked.
- e. The reject comment shows at the top only while DRAFT and the REJECT row's rev = report rev − 1.
- f. The "Before submit" list counts active signers only.
- g. Labels: signer [Review and sign]; [Show QR] in every state except Void; [Send request], [Use code]; second tap "Tap again to reopen" / "Tap again to void".
- h. Folder lookup / create under the lock is allowed (same as photos/). File, mail and LINE work is not.

## REV 04: half-finished sign (main, from qa and back)

The SIGNATURES row is written before the status change, so a failed second write can leave a live row of the current rev while the report is still in that party's state (an **orphan**).
- Retry with the same sig_id, same report, same user, and the row is an orphan → run the normal checks, then finish the status change from the stored row (its decision, its file). No second row or file.
- Any other sign or submit for that party and rev → the orphan gets voided_at first, so a party never has two live signatures in one rev.
- The REVISE step gets the same care: a retry after a failure part-way must end in a correct state.

## REV 05 clarifications (main, after T24b)

- **Live signature = voided_at blank AND rev = the report's rev** (replaces "voided_at blank"). Applies to every reader of SIGNATURES, including the Thu 10 PDF.
- Revise writes the report row first (rev + 1, DRAFT), then stamps voided_at. If stamping fails the call still succeeds; the next sign or submit stamps the rows.
- The same-sig_id repair runs only while the row's content hash still matches. A retry whose row was already voided while the report still waits for that party → `Conflict`.
- `reportVoid` keeps all signature rows, an orphan included: the report is dead, and the row is part of the record.
