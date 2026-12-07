# PhotoRpt — Requirements & Architecture Spec

Version: 0.7 — 7 Dec 2026
Status: **BUILD BASELINE**. Pilot sprint Sun 6 → Fri 11 Dec 2026. Open items in §15.
Base conventions: `specs/gas-spec-from-sitelog.md` (ES5, header blocks, COL constants, Setup.gs contract, flag-don't-guess, tombstone deletes, verify-before-proceed, HtmlService gotchas).
supersedes: `photorpt-spec-v0.6.md` (kept for history, as are v0.1–v0.5).

**v0.7 in one paragraph:** the Day 1 device test showed that the Apps Script page does not allow in-page camera access (Chrome: `policy: camera` = false; iPhone fails the same way). Capture therefore uses the phone's own camera only, on phones and tablets only, and there is no in-app QR scanner (D40).

**v0.6 in one paragraph:** a report gets its number at **create**, shown with `-dr` until the first submit (D36, replaces D34). Changing Station/KP or Discipline gives it a **new number**; old QR codes and links still open it. After submit, the Vendor can reopen a report with a **one-time code** from the ADMIN or a signer of the current step (D37). Photos are shrunk to 1280 px before upload (D38). One ADMIN for now, not pickable as a signer (D39).

**v0.4 in one paragraph:** login is **LINE only** (Google login and the GCP project are dropped, so no domain or consent-screen publishing is needed). Anyone can open the app; a first login shows a **registration form**, and every new user waits for **ADMIN approval**. Invite links are dropped. The Vendor picks the **Sinopec and PTT/WTL signers per report** (any one of the picked users signs that step). Notifications go by **LINE + email** to the picked signers of the next step, and ADMIN-managed **watchers** (many-to-many scopes) get copies.

---

## Revision History

| Date | Ver | Change |
|---|---|---|
| 2026-12-07 | 0.7 | Device test result: native camera only, phone/tablet only, `old_file` flag, no in-app QR scanner (D40); §3.1, §7.1, §7.2, §12 |
| 2026-12-07 | 0.6 | tp: number at create with `-dr`, renumber on LOC/DISC change (D36, replaces D34); one-time-code reopen (D37); smaller photos (D38); one ADMIN (D39); REPORT_NOS tab; §5–§7, §9.1, §11, §13, §16 |
| 2026-12-07 | 0.5 | Q5 answered: Report No. at first submit (D34); stamp content (D35, default); §5.1, §5.2, §6.1, §6.2, §7.3 |
| 2026-12-06 | 0.4 | tp redesign (session 02):<br>• LINE login only; Google login + GCP dropped (D25)<br>• registration form at first login: full name, position, party, company (from list), email, phone (D26)<br>• every new user waits for ADMIN approval; invites dropped (D27, supersedes D22/D24)<br>• Vendor/Sub alone creates reports + captures; Sinopec and PTT/WTL only review and sign (D28)<br>• Vendor picks named signers per step per report, any one of them signs (D29, replaces D1)<br>• Sinopec/PTT/WTL see every report read-only, sign only where picked (D30)<br>• notifications LINE + email, step by step; reject → vendor; completed → everyone involved with the PDF (D31)<br>• ADMIN watchers, many-to-many scopes STEP / COMPANY / ALL (D32)<br>• ADMIN bootstrap by an editor-only function (D33, replaces D21)<br>Folded in from session 01: D20 (Telegram admin notify), D23 (agent team). |
| 2026-12-05 | 0.3 | tp's answers applied:<br>• on-screen e-signature is FINAL (no wet signature)<br>• sign order fixed Vendor/Sub → Sinopec → PTT/WTL<br>• many reports per RFI<br>• masters from pipebook-service + SiteLog taxonomy<br>• no checklist or measurements (recorded elsewhere)<br>• new LINE OA; individual push<br>• **6 photos per A4 page (2×3)**<br>• separate from SiteLog<br>• **English only** (UI + PDF)<br>• scale < 100 users, ~200 reports/week<br><br>Sizing added (§16): LINE Basic plan, storage ~110 GB/yr, email kept minimal, PDF built in a web-app execution instead of a trigger to protect the 90 min/day trigger quota. Pilot MVP scope defined (§17). |
| 2026-12-05 | 0.2 | Pure GAS architecture; LINE/Google OAuth code flow with callback = `/exec`; camera/GPS in HtmlService |
| 2026-12-05 | 0.1 | Initial draft from tp's feature list |

---

## 1. Purpose

An inspection photo-report system for the gas pipeline project. A vendor/subcontractor captures photos in the app, one at a time. Each photo carries GPS coordinates, date/time and a caption. Photos are grouped into a report with a standard header and linked to an RFI. The report is signed on screen by three parties in a fixed order: Vendor/Subcontractor → Sinopec → PTT/WTL. The inspector reaches the report by scanning its QR code. The finished report is an A4 PDF archived in Google Drive, with a systematic register.

**Out of scope (confirmed):** inspection checklists, measurements and pass/fail items, which are recorded in other systems. No link to SiteLog.

### 1.1 Feature list → spec section

| # | Requirement | Section |
|---|---|---|
| F1 | Login with LINE (Google dropped in v0.4) | §4 |
| F2 | Self-registration + ADMIN approval | §4.3 |
| F3 | Photo reports (photo + caption) | §6, §7 |
| F4 | Header: Station/KP, date-time, Vendor/Sub, System/Package, Discipline | §6.1 |
| F5 | Inspector scans QR to review + sign off (picked signers only) | §9 |
| F6 | Photos one by one with an in-app button; coordinates, date/time, caption | §7 |
| F7 | PC, iPad, iPhone, Android | §3, §12 |
| F8 | Database in Google Drive; register + photo folders | §5 |
| F9 | A4 printable with 3-party sign-off | §10 |
| F10 | Sign-off on mobile via signature modal — final, no wet signature | §9.3 |
| F11 | Notifications on submit and after sign-off (LINE + email, watchers) | §11 |
| F12 | Linked to RFI; OCR for RFI number | §8 |

---

## 2. Roles

All users log in with LINE.

| Role | Party | Can do |
|---|---|---|
| `VENDOR` | Vendor / Subcontractor | **The only role that creates reports and captures photos.** Own company's reports only: create/edit, capture, link RFI, **pick the Sinopec + PTT/WTL signers**, submit + sign the Vendor block |
| `CONTRACTOR` | Sinopec | View every report (read-only); review + sign/reject the Sinopec block **only on reports where they are a picked signer** |
| `OWNER` | PTT / WTL | Same as CONTRACTOR, for the PTT/WTL block |
| `ADMIN` | tp / document control | Users (approve, edit role/company), companies, masters, config, **watchers**, signer reassignment, void/reopen, audit log |
| `VIEWER` | approved read-only | Register + PDFs (assigned by ADMIN only; not offered on the registration form) |

- One role and one `company_id` per user. A VENDOR sees only its own company's reports.
- **Signing authority is per report (D29):** the Vendor picks one or more ACTIVE users for the Sinopec step (role CONTRACTOR) and one or more for the PTT/WTL step (role OWNER). **Any one** picked user signs that step. At least one per step is required before submit. The Vendor block is signed by the submitting Vendor.
- Changing picked signers after submit (e.g. someone is on leave): the report's creator or ADMIN may edit the list of a step that is not yet signed. Each change goes to EVENT_LOG and notifies newly added signers. (default, v0.4)
- User approval is done by ADMIN only. ADMIN may correct role/company at approval.

---

## 3. Architecture — pure GAS

```
Phone / iPad / PC browser  ·  LINE in-app browser (rich menu / Flex button)
   │  https://script.google.com/macros/s/{ID}/exec        (ONE deployment, pinned ID — never changes)
   ▼
GAS Web App "PhotoRpt"   Execute as: Me · Access: Anyone (anonymous)
   doGet(e) router:
       ?code=…&state=L_…      → LINE OAuth callback                    §4
       ?r={report_no}&q={qr}  → QR landing → review/sign               §9
       (default)              → app shell (single-page, client-side views)
   google.script.run.<fn>(token, data) → {ok, data} | {ok:false, err}
   time-driven triggers: notify retry, stuck-PDF sweep, daily backup   (kept light — §16.3)
   ▼
Google Sheets "PhotoRpt-DB"  ·  Google Drive "PhotoRpt" folder tree
External (UrlFetchApp): LINE Login API · LINE Messaging API · Gemini (OCR) · Telegram (admin notice)
MailApp: email notifications (§11)
```

### 3.1 HtmlService rules (mandatory)

- `createTemplateFromFile('App').evaluate().setXFrameOptionsMode(ALLOWALL).addMetaTag('viewport','width=device-width, initial-scale=1')`.
- Inline JS is ES5-safe. Escape `//` in strings. Start RPCs on window `load`, with a 25 s timeout and an error banner. `*.html` partials are pulled in via `include()`.
- CDN libraries: `signature_pad`, `qrcode`, Leaflet.
- **Camera:** `getUserMedia` is blocked by the page's permissions policy (tested 7 Dec). Use `<input type=file accept="image/*" capture="environment">`. **GPS** (`navigator.geolocation`) works.
- **Login navigation:** `<a target="_top">`, triggered by a user tap.

---

## 4. Authentication & Authorization

### 4.1 LINE Login — OAuth code flow, callback = `/exec`

```
[Login with LINE] = <a target="_top" href="https://access.line.me/oauth2/v2.1/authorize?response_type=code
   &client_id={LINE_LOGIN_CHANNEL_ID}&redirect_uri={enc(EXEC_URL)}&state=L_{rand}&nonce={rand}
   &scope=openid%20profile&bot_prompt=aggressive">
   (state → CacheService 10 min, carrying any pending r/q)
→ LINE (auto-login inside the LINE app) → EXEC_URL?code=…&state=L_…
→ doGet: check state → POST api.line.me/oauth2/v2.1/token → POST …/verify (id_token, nonce)
   → GET api.line.me/friendship/v1/status → upsert USERS (new → status NEW) → session → render app with the token
```

- The LINE Login channel's Callback URL is exactly `EXEC_URL`.
- The Login channel and the Messaging API channel sit under one **new provider "PhotoRpt"** with a **new OA**, so userIds match for push.
- No LIFF and no webhook.
- LINE Login also works outside the LINE app (desktop/mobile browsers: LINE QR or email/password login on LINE's page), so one provider covers every device.

### 4.2 Google login — removed in v0.4 (D25)

No GCP OAuth client, no consent screen, no domain. The web app still runs in tp's (later the D17 owner's) Apps Script default project. `clasp logs` needs a standard GCP project ID and is therefore optional; the Apps Script editor's Executions page is the log viewer.

### 4.3 Registration + approval (D26, D27)

```
anyone opens EXEC_URL → [Login with LINE]
→ first login: USERS row status=NEW (line_user_id, display_name, line_friend)
→ Register view (required): full_name · position · party (Vendor/Sub | Sinopec | PTT/WTL)
     · company (dropdown from COMPANIES filtered by party) · email · phone
→ userRegister(token, data) → role from party (VENDOR | CONTRACTOR | OWNER), status=PENDING
→ ADMIN notice: Telegram + LINE push to ADMINs who are OA friends
→ user sees "Waiting for approval" (can still edit the registration while PENDING)
→ ADMIN approves (may correct role/company) → ACTIVE → LINE push + email "Account approved"
   or rejects → status=REJECTED (row kept, tombstone rule), user sees "Not approved"
```

- Validation: email format, phone digits (Thai mobile 10 digits or +66…), all fields required, company must be ACTIVE in COMPANIES and match the party.
- Company list: ADMIN maintains COMPANIES (§5.3). Setup seeds Sinopec (CONTRACTOR), PTT and WTL (OWNER). Vendor/Sub companies are added by ADMIN (admin screen Mon 7; directly in the sheet until then).
- If a vendor's company is missing, the form says "Company not listed? Contact admin" (no free text, D26).
- No invite links (D27). `page=join` is removed from the router.

### 4.3.1 ADMIN bootstrap (D33)

`bootstrapAdmin()` is an **editor-only** function (same guard as `runSetup`). tp registers through the app first, then runs it in the editor. It promotes to ADMIN/ACTIVE the single NEW/PENDING user whose registered email is in Script Property `ADMIN_EMAILS`, and only while no ACTIVE ADMIN exists. More than one match, or none, → it throws and changes nothing. The editor log prints the promoted user's display_name for tp to check. Later ADMINs are made by an ADMIN in the Users screen.

### 4.4 Sessions

- Token = UUID + HMAC. SESSIONS sheet + CacheService. Kept in localStorage in the sandbox iframe. 30-day sliding TTL.
- If the token is lost (e.g. Safari ITP clears storage), the user does a one-tap LINE re-login.
- Status gates: `NEW` → Register view only · `PENDING` → Waiting view · `REJECTED`/`DISABLED` → Not-approved view · `ACTIVE` → app.
- Every server function re-checks token, status, role and company scope.

---

## 5. Storage (F8)

### 5.1 Drive tree

```
PhotoRpt/
├── _system/   Slides A4 template · backups/
├── _rfi/      {YYYY-MM}/{rfi_id}.jpg
└── reports/{station_or_kp_code}/{YYYY-MM}/{report_no}/      YYYY-MM = created
      photos/{seq:02d}.jpg · thumbs/{seq:02d}.jpg · signatures/{party}_R{rev}.png · qr.png
      {report_no}_R{rev}.pdf     (never overwritten)
```

### 5.2 Numbering

`PR-{LOC}-{DISC}-{NNNN}` (e.g. `PR-BV5.8-MEC-0007`). The running number is per LOC+DISC, allocated under LockService (COUNTERS). The revision (R0, R1…) is a separate column.

**Number life cycle (D36, tp 7 Dec):**

- `reportCreate` allocates the number, so Station/KP and Discipline are required at create. REPORTS.report_no holds it **without** a suffix. The app and print view add `-dr` until the first submit (`PR-BV5.8-MEC-0007-dr`), so submit only stops showing it. A revision after a reject has no `-dr`.
- Changing Station/KP or Discipline (in DRAFT or in a revision) allocates a new number under the lock, e.g. `PR-BV5.8-MEC-0007` → `PR-BV6.1-MEC-0003`, then moves + renames the folder (`folder_id` and all file IDs stay the same). Saving with both unchanged never renumbers.
- A number is never reused. Abandoned drafts and renumbering leave gaps; REPORT_NOS explains every one.
- Server calls use `report_id`, never the number.
- `{LOC}` is the normalized Station/KP. Free text is reduced to `A–Z 0–9 . + -` for the number and folder name.

### 5.3 Sheets "PhotoRpt-DB"

```
REPORTS    report_id · report_no · rev · status · company_id · vendor_name · station_kp · loc_type
           lat · lon · system_package · discipline · subgroup · activity · title · remarks
           inspection_at · rfi_id · rfi_no · folder_id · pdf_file_id · qr_token · photo_count
           created_by · created_at · submitted_at · completed_at · updated_at · content_hash · deleted
PHOTOS     photo_id · report_id · seq · file_id · thumb_file_id · caption · lat · lon · accuracy_m
           captured_at_device · received_at_server · clock_skew_s · device_ua · bytes
           source (camera|capture_input) · flag_reason · deleted
SIGNATURES sig_id · report_id · rev · party · user_id · signer_name · signer_position · company
           decision · comment · sig_file_id · signed_at · lat · lon · content_hash_at_sign · voided_at
RFI        rfi_id · rfi_no · rfi_title · image_file_id · ocr_raw · ocr_engine · source (OCR|MANUAL)
           confirmed_by · created_at · deleted
USERS      user_id · line_user_id · display_name · full_name · position · party · role · company_id
           email · phone · status (NEW|PENDING|ACTIVE|REJECTED|DISABLED) · line_friend · notify_pref
           created_at · registered_at · approved_at · approved_by · deleted
REPORT_SIGNERS  rs_id · report_id · step (SINOPEC|PTT) · user_id · added_by · added_at · deleted
WATCHERS   watch_id · user_id · scope_type (STEP|COMPANY|ALL) · scope_value · created_by · created_at · deleted
COMPANIES  company_id · company_name · short_code · party (VENDOR|CONTRACTOR|OWNER) · status (ACTIVE|INACTIVE) · created_by · created_at · deleted
REPORT_NOS report_no · report_id · issued_at · issued_by · retired_at      (one row per number ever issued)
SESSIONS · MASTER_LOC · MASTER_PKG · COUNTERS
NOTIFY_LOG · EVENT_LOG · JOBS · API_USAGE · CONFIG
```

- v0.4 removes `auth_provider`, `google_sub` and the INVITES sheet. The pilot DB is empty, so Setup simply builds the new columns (no migration).
- REPORT_SIGNERS keeps one row per picked user. It carries over unchanged to a revision R(n+1); the Vendor may edit it while DRAFT.
- WATCHERS: one row per (user, scope). `scope_value` = `VENDOR|SINOPEC|PTT` for STEP, a company_id for COMPANY, blank for ALL. Many-to-many: a user may have many rows; a scope may have many users (D32).

Masters:

- **MASTER_LOC** is seeded from pipebook-service (KP chainage, BV, S, H sites) plus a station list.
- **MASTER_PKG** Discipline/Subgroup/Activity is seeded from SiteLog's WORK_TAXONOMY. System/Package values come from the same taxonomy, and admin can edit both.

---

## 6. Photo Report

### 6.1 Header (F4)

| Field | Input | Rule |
|---|---|---|
| Report No. | auto at create | §5.2; `-dr` until the first submit; follows Station/KP + Discipline |
| Station / KP | picker + free text | MASTER_LOC; SiteLog normalization (`KPnnn+mmm`, `BVx.y`, `Snn`, `Hnn`); unknown allowed + flagged |
| Inspection date-time | auto now, editable | entered + created both kept |
| Vendor / Subcontractor | auto from company | admin override |
| System / Package | dropdown | MASTER_PKG |
| Discipline | dropdown, filtered | MASTER_PKG |
| RFI No. | OCR or manual | §8, required before submit |
| Title / Inspection item | text | required |
| Remarks | text | optional |
| Sinopec signer(s) | multi-pick from ACTIVE CONTRACTOR users | ≥ 1 required before submit (D29) |
| PTT/WTL signer(s) | multi-pick from ACTIVE OWNER users | ≥ 1 required before submit (D29) |
| Location | auto | average of photo GPS points |

### 6.2 Lifecycle (fixed order)

```
DRAFT ─Vendor submits + signs─▶ PENDING_SINOPEC ─Sinopec signs─▶ PENDING_PTT ─PTT/WTL signs─▶ COMPLETED
  ▲                                   │ REJECT                       │ REJECT                    │
  └──── REVISION rev+1 (prior signatures voided, comments kept) ◀────┘        ADMIN reopen ◀────┘
VOID (ADMIN, reason required) from any state
```

- Content (header, photos, captions) is locked after submit. In a revision all of it opens again, including Station/KP and Discipline.
- **Reopen with a one-time code (D37)**, from PENDING_SINOPEC or PENDING_PTT only. COMPLETED still needs an ADMIN reopen.
  1. The report's creator taps [Request edit] and gives a reason (`editCodeRequest`).
  2. The ADMIN and each picked signer of the current step get **their own** 6-digit code by LINE + email, with the reason. One code per person, so the log shows who allowed the edit.
  3. Any one of them tells the Vendor their code; the Vendor enters it (`editCodeUse`).
  4. The report becomes revision R(n+1), prior signatures are voided, and the Vendor edits, resubmits and re-signs.
  - Codes last 10 minutes and work once; using one, a new request or a status change cancels the rest. 5 wrong tries cancel the request. Only hashes are stored. NOTIFY_LOG never holds a code, and a failed send is not retried (request again instead).
- A reject needs a comment and goes back to the vendor as R(n+1). The vendor edits, resubmits and re-signs.
- A party can only sign when the report is in its state, so the order is enforced server-side.
- **Only a picked signer of the current step may sign it** (REPORT_SIGNERS, not deleted). The first picked signer to sign completes the step; the others are told it's done (D29).

---

## 7. Photo Capture (F6)

### 7.1 Capture

- A large **Capture** button opens the phone's own camera (`<input capture="environment">`), one shot at a time.
- **Phones and tablets only.** On a PC the same input is a file picker, so the PC shows "Use a phone to take photos". Detect by touch, not by user agent (an iPad reports a Mac user agent).
- **Gallery upload: not allowed.** No file picker is offered anywhere in the capture flow.

### 7.2 Metadata per photo

```
lat/lon/accuracy_m   watchPosition while capturing; latest fix attached at shutter
captured_at_device · received_at_server · clock_skew_s (|skew|>300 s → flag 'clock_skew')
accuracy_m > 50 → flag 'low_gps_accuracy' · no fix → flag 'no_gps' (flag, don't block)
file lastModified > 2 min before it was picked → flag 'old_file' (flag, don't block)
caption              required, typed immediately after capture
```

### 7.3 Stamp overlay

A canvas footer band is burned in: date-time (+07) · lat,lon ±m · vendor. Only the stamped JPEG is stored.

Report no, photo # and Station/KP are **not** burned in (D35): all three can still change after the shot, which would leave a wrong value in the only stored copy. The app and the PDF print them beside the photo.

### 7.4 Upload & offline

- Shrunk on the device before upload: **1280 px long edge at JPEG q0.7** (D38; CONFIG `photo_max_px`, `photo_jpeg_q`) plus a 400 px thumbnail. No original is kept. On A4 at ~9 cm wide that is ~360 dpi. Check the real size and print quality on Tue 8. One photo per `photoUpload(token, {photo_uuid, b64, thumb_b64, meta})` call, idempotent by `photo_uuid`.
- IndexedDB queue → background upload with retry and backoff, shown with a "pending" badge.
- Reorder, re-caption and tombstone delete are allowed while DRAFT. **Max 24 photos per report** (= 4 photo pages at 6/page). Submit is disabled while any upload is pending.

---

## 8. RFI Link + OCR (F12)

- **One RFI → many reports.** Each report links to exactly one RFI, required before submit.
- Flow:

  ```
  [Scan RFI] → capture → rfiOcr(token, b64) → image saved to _rfi/
  → Gemini Flash vision: return JSON {rfi_no, title, date}
  → if CONFIG.rfi_no_regex set: validate (mismatch = highlighted, not blocked)
  → user confirms/edits → existing RFI row matched by rfi_no, or new RFI row (OCR|MANUAL)
  ```

- [Pick existing RFI] searches RFI rows already created (handy for the 2nd+ report under the same RFI). Manual entry is always available.
- **RFI number format: pending from tp (Q1).** Until then `rfi_no_regex` stays blank (accept any) and OCR is free-form.
- Cost is logged in API_USAGE against a daily ceiling.

---

## 9. Review, QR & Sign-off (F5, F10)

### 9.1 QR

- `qr_token` is random 128-bit. The QR encodes `EXEC_URL?r={report_no}&q={qr_token}` (looked up by `q`, so a QR or link made before a renumber still opens the report) and is rendered client-side, saved as `qr.png`, shown full screen on the vendor's device and printed on PDF page 1.
- **The QR is a locator, not a credential.** The viewer must be logged in and ACTIVE. CONTRACTOR/OWNER/ADMIN/VIEWER may view any report; a VENDOR only its own company's. Sign buttons appear only for a picked signer of the current step (D30). Without a session, login keeps `r/q` in `state` and returns to the report.

### 9.2 Review screen

Header, RFI, a Leaflet map with photo pins, a photo carousel (tap for full size; caption/time/GPS/flags), picked signers per step, signatures so far, and action buttons for a picked signer of the current step only.

### 9.3 Signature modal — on-screen signature is final

- The signer's name and position come from the profile (editable).
- Decision: **Accept / Accept with comment / Reject**. A comment is required unless Accept.
- A checkbox "I have reviewed this report" is required.
- The `signature_pad` canvas works with finger, Pencil or mouse, with Clear, Cancel and Save.
- `signSubmit(token, {report_id, decision, comment, png_b64, lat, lon, content_hash})`, under LockService:
  1. check role = party for the current state **and** the user is a picked signer of that step
  2. compare hashes
  3. save the PNG
  4. append a SIGNATURES row
  5. advance the status
  6. send notifications (§11)
  7. write EVENT_LOG
  8. if this was the final signature, return `pdf_job_id` (§10.2)
- **No wet signature.** The electronic signature + audit record (who, when, where, content hash) is the record.

### 9.4 Tamper evidence

`content_hash` = SHA-256 of the canonical header + the ordered (file_id, caption) list. It's stored per signature and printed in the PDF footer.

---

## 10. A4 Report (F9) — English only

### 10.1 Layout (A4 portrait, Slides template 21×29.7 cm)

```
Page 1  Header: logos · "INSPECTION PHOTO REPORT" · Report No · Rev · QR
        Project · Contract No · RFI No · Station/KP · Inspection date/time · Vendor/Sub
        System/Package · Discipline · Inspection item · Location · Photo count · Remarks
        SIGN-OFF table (3 columns): Vendor/Subcontractor | Sinopec | PTT/WTL
          signature · name · position · date/time · decision (Accept / Accept w/ comment / Reject)
        Comments
Pages 2..5  Photos 2 columns × 3 rows = 6 per page:
          [photo] · "#n caption" · date-time · lat,lon ±m
Footer  Report No · Rev · Page x/y · content hash (12 chars)
```

24 photos → 1 + 4 = 5 pages maximum.

### 10.2 Outputs

| Output | When | How |
|---|---|---|
| Print view | any state | HtmlService view with `@page{size:A4;margin:12mm}` → browser print; DRAFT watermark until COMPLETED |
| Archived PDF | on COMPLETED | After the final `signSubmit` returns, the client immediately calls `pdfBuild(token, job_id)`. That runs as a **web-app execution** (not counted in trigger quota) and continues server-side even if the page is closed. It copies the template → fills it → `replaceAllShapesWithImage` → exports PDF → saves `{report_no}_R{rev}.pdf` → sends the completion notice. A 30-min trigger sweeps any job still PENDING/FAILED (max 3 tries). |

---

## 11. Notifications (F11)

Every event goes on **two channels (D31): LINE push + email**. Email is the official record channel ("incoming work"), so it is sent whether or not the user is an OA friend.

| Event | To (picked signers + matching watchers) | Message |
|---|---|---|
| New registration | ADMINs (Telegram + LINE) | name, party, company, [Open Users] |
| Account approved / rejected | the user | "Your PhotoRpt account is active" / "not approved" |
| Submitted → awaiting Sinopec | **picked Sinopec signers** | report no, location, RFI, vendor, [Review & Sign] |
| Sinopec signed → awaiting PTT/WTL | **picked PTT/WTL signers** (+ vendor submitter, FYI) | + [Review & Sign] |
| Rejected (either step) | vendor submitter (+ the Sinopec signer if PTT/WTL rejected) | comment + [Open] |
| Completed | **everyone involved**: vendor submitter, every picked signer of both steps, every signer | [Open PDF]; email attaches the PDF |
| Edit requested (D37) | ADMIN + picked signers of the current step; **no watchers** | report no, vendor, reason, personal one-time code |
| Signer added after submit | the newly added signer | + [Review & Sign] |
| Pending > 24 h | picked signers of the current step | daily digest (post-pilot) |

**Watchers (D32):** for each event, also send to every ACTIVE user with a WATCHERS row matching the report: `ALL`; or `STEP` = the step the event belongs to (submit/sign events → the step now awaiting or just signed; completed/rejected → every STEP watcher of the report's steps); or `COMPANY` = the report's vendor company_id. Recipients are de-duplicated per event; a watcher message is marked "FYI (watcher)".

- LINE: individual **push** (Messaging API, multicast ≤ 500) to users who are OA friends (`line_friend`). Buttons open `EXEC_URL?r=…&q=…`.
- Email: MailApp from the script owner, plain HTML, subject `[PhotoRpt] {event} {report_no}`, the same button link.
- **Sending is inline inside `userRegister`/`reportSubmit`/`signSubmit`/`pdfBuild`.** Every send writes NOTIFY_LOG (channel, recipient, event, status). Failures are retried by a 15-min trigger (max 3).
- **Email quota guard:** before sending, check `MailApp.getRemainingDailyQuota()`. If too low, log NOTIFY_LOG `QUOTA_DEFERRED` and let the retry trigger send it the next day; LINE still goes out. ADMIN gets one Telegram notice per day when this happens.
- LINE Notify ended in 2025, so it isn't used.

---

## 12. Devices & UI (F7)

- One responsive HtmlService app, **English only**. Phone-first for capture/sign, tablet/PC layouts for review, register and admin.
- Test matrix: iOS Safari (iPhone/iPad), Android Chrome, LINE in-app browser (iOS/Android), desktop Chrome/Edge/Safari.
- Entry points: LINE OA rich menu (My Reports · New Report), Flex buttons, home-screen bookmark, the QR itself (scanned with the phone camera or the LINE scanner; no in-app scanner).
- Screens:
  - Login
  - My Reports (by status)
  - New Report
  - Capture
  - Report detail (submit / show QR)
  - Review & Sign
  - Register (search, filters, CSV)
  - Register (first login) · Waiting for approval · Not approved
  - Admin (users + approval, companies, watchers, masters, config)
  - Print view

---

## 13. Server functions (`google.script.run`)

All take `(token, data)` and return `{ok, data}` or `{ok:false, err:'ErrName'}`.

```
ping · me · logout
userRegister (status NEW|PENDING) · companyList (any session, for the Register form)
companySave · userList · userApprove · userReject · userUpdate · watcherList · watcherSave · watcherDelete   (ADMIN)
signerCandidates (VENDOR, ADMIN) · reportSignersSet (report creator while DRAFT or for an unsigned step; ADMIN)
masterList · masterSave(ADMIN)
reportCreate · reportUpdate · reportGet · reportList · reportSubmit · reportVoid · reportReopen
editCodeRequest · editCodeUse (report creator, §6.2)
photoUpload · photoUpdate · photoReorder · photoDelete · photoGet
rfiOcr · rfiConfirm · rfiSearch
signSubmit · pdfBuild · pdfStatus · registerExport
```

Photos stay private in Drive. Thumbnails are returned as base64 in batched `reportGet` responses; full-size images come from `photoGet` on demand.

---

## 14. Decisions

| # | Decision | Status |
|---|---|---|
| D1 | ~~Signing authority per party~~ → replaced by D29 | superseded |
| D2 | Pure GAS HtmlService + LINE OAuth code flow to `/exec` | ✅ |
| D3 | New LINE provider + new OA (Login + Messaging API channels) | ✅ |
| D4 | User approval by ADMIN only | ✅ |
| D5 | Session 30 days sliding | ✅ (default) |
| D6 | `PR-{LOC}-{DISC}-{NNNN}` + separate rev | ✅ (default) |
| D7 | Masters from pipebook-service + SiteLog taxonomy | ✅ |
| D8 | Sequential Vendor/Sub → Sinopec → PTT/WTL | ✅ |
| D9 | Stamped photo only, no original | ✅ |
| D10 | Max 24 photos/report, no gallery | ✅ |
| D11 | 1 RFI : many reports | ✅ |
| D12 | Slides A4 template, PDF built in a web-app execution | ✅ |
| D13 | **6 photos per page (2×3)** | ✅ |
| D14 | Daily pending digest | ✅ (post-pilot) |
| D15 | **English only** (UI + PDF) | ✅ |
| D16 | Photos private, served via server functions | ✅ |
| D17 | Drive/script owner account | ⏳ tp — see Q2 + §16 |
| D18 | E-signature on screen is final; no wet signature | ✅ |
| D19 | No checklist/measurement; no SiteLog link | ✅ |
| D20 | Admin notices via Telegram (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`), plus LINE in v0.4 | ✅ |
| D21 | ~~ADMIN = verified Google email in ADMIN_EMAILS~~ → replaced by D33 | superseded |
| D22 | ~~Login without invite → PENDING~~ → replaced by D27 | superseded |
| D23 | Built by an agent team (back/front/qa/git; main dispatches + deploys) | ✅ |
| D24 | ~~Invite URL `?page=join&co=&k=`~~ → invites removed (D27) | superseded |
| D25 | LINE login only; Google login + GCP project dropped | ✅ (tp, 6 Dec) |
| D26 | Registration form: full name, position, party, company from ADMIN list, email, phone | ✅ (tp, 6 Dec) |
| D27 | Every new user waits for ADMIN approval; no invite links | ✅ (tp, 6 Dec) |
| D28 | Only VENDOR creates reports/captures; Sinopec + PTT/WTL review and sign only | ✅ (tp, 6 Dec) |
| D29 | Vendor picks ≥1 named signer per step per report; any one of them signs | ✅ (tp, 6 Dec) |
| D30 | Sinopec/PTT/WTL view every report; sign only where picked | ✅ (tp, 6 Dec) |
| D31 | Notifications LINE + email, step by step; reject → vendor; completed → all involved + PDF | ✅ (tp, 6 Dec) |
| D32 | ADMIN watchers, many-to-many scopes STEP / COMPANY / ALL | ✅ (tp, 6 Dec) |
| D33 | ADMIN bootstrap = editor-only `bootstrapAdmin()` matching ADMIN_EMAILS, only while no ADMIN exists | ✅ (default, 6 Dec) |
| D34 | ~~Report No. at first submit; Station/KP + Discipline locked after~~ → replaced by D36 | superseded |
| D35 | Burned stamp = date-time, GPS, vendor only (no report no, #, Station/KP) | ✅ (tp, 7 Dec) |
| D36 | Report No. at create, shown with `-dr` until the first submit; a Station/KP or Discipline change gives a new number; old QR/links still work | ✅ (tp, 7 Dec) |
| D37 | Reopen after submit with a one-time code from the ADMIN or a current-step signer (tp, 7 Dec) | ✅ (personal codes, 10 min, new revision + re-sign = default) |
| D38 | Photos shrunk before upload, no original (tp, 7 Dec) | ✅ (1280 px / q0.7 = default, check Tue 8) |
| D40 | Native camera only, phone/tablet only; no in-app QR scanner (page blocks camera access) | ✅ (device test, 7 Dec) |
| D39 | One ADMIN (tp) for now | ✅ (tp, 7 Dec; not pickable as a signer = default) |

## 15. Open items (tp) — tracked in `docs/OPEN_QUESTIONS.md`

1. **RFI sample + number format.** Needed for OCR tuning and `rfi_no_regex`. Until then OCR is free-form and manual entry works.
2. **Owner Google account (D17).** Can start on tp's account. Must be decided before production: storage (§16.2) **and the email quota (§16.1.1)** both need Workspace / 2 TB. Changing the owner later changes `EXEC_URL`, so the LINE callback + rich menu need re-registering (≈30 min, no code change).
3. Logos (Sinopec, PTT/WTL, vendor?), project name and contract no. for the PDF header.
4. Pilot participants: 1 vendor company + names, and Sinopec/PTT-WTL signers.
5. ~~Q5~~ answered 7 Dec → D36.
6. ~~Q6~~ confirmed 7 Dec → D35.
7. ~~Q7~~ → D39.

## 16. Sizing & quotas (< 100 users, ~200 reports/week ≈ 870/month)

### 16.1 LINE messages

Per report (v0.4, named signers): submit → ~2 Sinopec signers + Sinopec signed → ~2 PTT/WTL signers + vendor (1) + completed (~5) ≈ **10 messages**, plus watchers (~2 per event × 3 events ≈ 6) ≈ **16 messages**. That's ≈ **14,000/month** at 870 reports.
→ The Free plan (300/month) is fine for the pilot only. **Basic plan: 1,280 THB/month for 15,000 messages** (+7% VAT) is borderline at full volume; keep watcher scopes narrow or move up a tier.

### 16.1.1 Email (new in v0.4)

The same ≈ **16 recipients/report** by email ≈ **550 recipients/day** at 200 reports/week (5 working days, ~35/day).
→ A consumer Gmail owner (**100 recipients/day**) covers the pilot only. **Production needs a Workspace owner (1,500/day)**, which is the same answer as D17/Q2. The quota guard (§11) defers, never drops.

### 16.2 Storage

Estimate at 1280 px / q0.7: photo ~225 KB + thumb ~40 KB, avg ~12 photos/report → ~3.2 MB/report. Archived PDF ~2.5–3 MB/report. That's ≈ **6 MB/report, ~5 GB/month, ~60 GB/year** (was ~110 GB at 1600 px).
→ A free 15 GB account is full in ~3 months. **The owner account needs a 2 TB Google One plan or a Workspace account** (D17).

### 16.3 GAS quotas (consumer account)

| Quota | Use | Design response |
|---|---|---|
| Trigger runtime 90 min/day | retries/sweeps/backup only | PDF in a web-app execution, notifications inline |
| Execution 6 min | PDF ~1–2 min for 24 photos | one PDF per execution |
| UrlFetch 20,000/day | ~200–400/day | OK |
| MailApp 100 recipients/day | **every event (v0.4)** | pilot OK; production needs Workspace (§16.1.1) |
| Simultaneous executions 30 | < 100 users | OK |

A Workspace owner account would raise these limits (6 h triggers, 1,500 emails) and fix storage, so it is the recommended answer to D17.

### 16.4 Sheets growth

~10k reports + ~120k photos per year: well under the 10M-cell limit. Register reads are cached (CacheService). Archive per year if needed.

## 17. Pilot MVP scope (week of 7 Dec)

| In pilot | After pilot |
|---|---|
| LINE login, registration form, admin approval, companies | Pending-digest reminders |
| Signer picking per report, watchers (ADMIN) | Watcher self-service |
| LINE + email notifications with quota guard | |
| Report header with masters | Register CSV export |
| Capture: camera/fallback, GPS, stamp, caption, offline queue | Rich-menu polish, admin config editor |
| RFI: manual + pick existing (OCR if sample arrives) | OCR tuning with the real RFI format |
| Submit → QR → review → 3 signatures → reject/revision | Weekly backup, EVENT_LOG viewer |
| Print view + archived PDF (6/page) | Per-package notification targeting |
| LINE push on submit / sign / reject / complete | |

## 18. Non-functional

- **Performance:** photo upload < 5 s on 4G once warm; report list < 3 s.
- **Security:** secrets only in Script Properties (LINE Login secret, Messaging token, Gemini key, HMAC secret, Telegram token). Every mutation is checked server-side and goes to EVENT_LOG. Error type only.
- **Integrity:** append-only signatures, tombstones, PDFs never overwritten, content hash.
- **Backup:** daily DB copy to `_system/backups/` (keep 14).
