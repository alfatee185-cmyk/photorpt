# Day 2 interface contract (back ↔ front ↔ qa) — owned by main

REV 03 · 2026-12-07 (REV 02, 03 = clarifications at the end; they win over the text above). Spec: `docs/specs/photorpt-spec-v0.7.md`. Adds to `day1-interface.md` REV 04, which still applies (envelope, guards, `Invalid` + field, ES5, REV headers). Change only through main.

## Sheets (SheetConfig.gs)

New tabs, columns as spec §5.3: `REPORT_SIGNERS`, `WATCHERS`, `REPORT_NOS`. Id and number columns go in TEXT_COLS. Also add REPORTS `station_kp, system_package, discipline, title, remarks` to TEXT_COLS (a free-text location like `1-2` must not become a date). Do not change the columns of existing tabs. New CONFIG defaults: `photo_max_px` 1280, `photo_jpeg_q` 0.7.

## Admin RPCs (role ADMIN, else `Forbidden`)

| fn | data in | result / rules |
|---|---|---|
| `userList` | `{}` | `[publicUser_ + registered_at, approved_at]`; not deleted, not NEW; PENDING first, then by full_name |
| `userApprove` | `{user_id, role?, company_id?}` | PENDING or REJECTED → ACTIVE, sets approved_at/by; else `Conflict`. Defaults = the registered party and company. Returns the user |
| `userReject` | `{user_id}` | PENDING → REJECTED; else `Conflict`. Returns the user |
| `userUpdate` | `{user_id, full_name, position, role, company_id, email, phone, status}` | ACTIVE or DISABLED users only, else `Conflict`; status ∈ ACTIVE / DISABLED; field rules as `userRegister`. Returns the user |
| `companyAdminList` | `{}` | `[{company_id, company_name, short_code, party, status}]`, not deleted, by name |
| `companySave` | `{company_id?, company_name, short_code, party, status}` | no id → create. Name ≤ 100; short_code `^[A-Z0-9]{2,10}$` (upper-cased); both unique, case-insensitive; party cannot change on edit (`Invalid` party). Returns the company |

- Assignable roles: VENDOR, CONTRACTOR, OWNER, VIEWER. ADMIN is not assignable (D39) → `Invalid` role. For the first three the company's party must equal the role, and USERS.party is set to it; VIEWER may have any ACTIVE company.
- A row whose role is ADMIN: role and status cannot change (`Forbidden`); other fields can.
- Every change: under `withLock_`, re-read the row, clear the `U_` cache, write EVENT_LOG. Unknown id → `NotFound`.

## Notifications (Notify.gs, server only)

`notifyUser_(user, event, subject, text)`: LINE push when `line_friend`, and email when there is an address. One NOTIFY_LOG row per channel. Never throws. Called outside the lock, after the change is saved.
- LINE: `POST https://api.line.me/v2/bot/message/push` with LINE_MSG_TOKEN. Email: MailApp, subject `[PhotoRpt] …`. Both end with EXEC_URL; do not store that URL in NOTIFY_LOG.
- Status: SENT / FAILED / SKIPPED_NO_CONFIG / SKIPPED_NOT_FRIEND / QUOTA_DEFERRED (`MailApp.getRemainingDailyQuota()` < 1). last_error = HTTP status or error name only.
- Used today by `userApprove` ("Your PhotoRpt account is active") and `userReject` ("Your PhotoRpt account was not approved").

## Masters

`masterList` (any ACTIVE user) → `{locs:[{loc_code, loc_type, kp_m, name}], pkgs:[{system_package, discipline}]}`; active rows, pkgs unique.
- Seed data is code in `Masters.gs`, read by hand from the local repos `~/dev/active/pipebook-service` and `~/dev/active/sitelog` (read only; never edit them or call their services). `runSetup` seeds a master tab only when it has no data rows. Seed only what those repos state; list gaps in the report instead of guessing.
- Discipline → number code: a map in Masters.gs (e.g. Mechanical → MEC). Unknown discipline → its first 3 letters, upper-case.

## Reports

Report object: `{report_id, report_no, display_no, rev, status, company_id, vendor_name, station_kp, loc_type, system_package, discipline, title, remarks, inspection_at, photo_count, created_by, created_by_name, created_at, submitted_at, updated_at}`. `display_no` = report_no + `-dr` while `submitted_at` is blank.

| fn | roles | data in | result / rules |
|---|---|---|---|
| `reportCreate` | VENDOR | `{report_id, station_kp, discipline, title, system_package, inspection_at, remarks}` | `report_id` = UUID made by the client. Same id again from the same user → returns the existing report (safe retry after a timeout); same id, other user → `Conflict`. Status DRAFT, rev 0, qr_token = randHex_(16) |
| `reportUpdate` | VENDOR, same company | same fields + `updated_at` as last read | DRAFT only, else `Conflict`; a different `updated_at` → `Conflict` |
| `reportGet` | any ACTIVE | `{report_id}` | VENDOR: own company only, else `NotFound` |
| `reportList` | any ACTIVE | `{status?, text?}` | VENDOR: own company only. text matches number, title, station. Newest first, max 200 |

- Required: station_kp, discipline, title (≤ 200). Optional: system_package, remarks (≤ 1000), inspection_at (blank → now; must parse). discipline must exist in MASTER_PKG.
- `normLoc_(text)` → `{code, loc_type}`: KP `KPnnn+mmm` (accept `KP12+345`, `12+345`), BV `BVx.y`, `Snn`, `Hnn`, following `normalizeLocationRef_` in sitelog/src/LocationResolver.gs; a MASTER_LOC code is accepted as is. Anything else → loc_type `OTHER`, upper-case, spaces → `-`, only `A–Z 0–9 . + -`, max 20; nothing left → `Invalid` station_kp. station_kp stores the code.
- Numbering (D36): `allocNo_(report_id, loc, disc, user_id)` under the lock: COUNTERS key `{LOC}|{DISC}` + 1, REPORT_NOS row. A changed LOC or DISC code in `reportUpdate` → new number, `retired_at` on the old row, EVENT_LOG `report_renumber` {from, to}. Unchanged codes never renumber. Numbers are never reused.
- Folder: `ensureFolder_(report_id)` runs after the lock is released. It creates the folder, or moves/renames it to match the current number, and stores folder_id. Safe to repeat; two calls at once must not make two folders. A Drive error is logged and never fails the save (the next call repairs it).

## Client

New partials `ClientAdmin.html`, `ClientReports.html`; `App.html` includes them. English only, phone-first, usable at 320 px. All server text goes in through `textContent`. Buttons are disabled while saving.

- **Home:** me card; VENDOR: [New report] [My reports]; CONTRACTOR / OWNER / VIEWER: [Reports]; ADMIN: [Users] (with the PENDING count) [Companies] [Reports]. Spike buttons move to a "Device tests" block at the bottom.
- **Users:** Pending section with Approve / Reject (role and company editable before Approve; Reject asks for a second tap, no browser dialog), then all other users with Edit and Approve for REJECTED.
- **Companies:** list, Add, Edit.
- **New / Edit report:** Station/KP input with suggestions from `masterList` + free text; Discipline select; System/Package select; inspection date-time (default now); title; remarks. In Edit, when Station/KP or Discipline is changed: "Saving will give this report a new number."
- **Reports:** status filter + search; card = display_no, title, station, status, date. Tap → Detail (read-only header; [Edit] for the vendor while DRAFT). Photos, RFI and signers come Tue 8.
- `Conflict` on save → "This was changed by someone else. Reload and try again." with a Reload button.

## REV 02 clarifications (main, after T11)

- `companySave` duplicate name or short_code → `Invalid` with detail `company_name` / `short_code`.
- `userUpdate` on an ADMIN row: role may be `ADMIN`, blank or omitted, status unchanged or omitted; anything else `Forbidden`. Its company may be any ACTIVE company.
- Setting a user to VIEWER leaves USERS.party as it was.
- `notifyUser_`: no email address → no email row. NOTIFY_LOG.recipient = user_id. Not-a-friend is checked before a missing token.
- QUOTA_DEFERRED rows are only logged for now; the retry trigger comes Thu 10.

## REV 03 clarifications (main, from qa)

- `normLoc_`: the KP / BV / S / H patterns must match the **whole** trimmed input (case and inner spaces ignored), else `OTHER`. "Trench 5" is not H5. Do not copy SiteLog's unanchored matching.
- One site = one code. BV codes are stored as `BV5.8`; `BV.5.8`, `BV 5.8` and `bv5.8` all give `BV5.8`. Seeded MASTER_LOC codes use these same forms, and each one passes through `normLoc_` unchanged.
- `OTHER` longer than 20 characters is cut to 20.
- REPORTS.updated_at must be different after every save: ISO +07:00 with milliseconds, later than the old value even within the same millisecond. Add it to TEXT_COLS so Sheets does not turn it into a date. Clients send it back unchanged as a string.
- `reportCreate` with a report_id that is not a UUID → `BadRequest`.
