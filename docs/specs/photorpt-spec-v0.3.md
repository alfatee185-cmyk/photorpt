# PhotoRpt — Requirements & Architecture Spec

Version: 0.3 — 5 Dec 2026
Status: **BUILD BASELINE**. Implementation starts 2026-12-06, pilot the week after. The only open items are listed in §15 and none of them block the start.
Base conventions: `specs/gas-spec-from-sitelog.md` (ES5, header blocks, COL constants, Setup.gs contract, flag-don't-guess, tombstone deletes, verify-before-proceed, HtmlService gotchas).
Supersedes v0.2 / v0.1 (kept for history).

---

## Revision History

| Date | Ver | Change |
|---|---|---|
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
| F1 | Login with Gmail / LINE | §4 |
| F2 | Vendor/subcontractor login + authorization via LINE | §4.3 |
| F3 | Photo reports (photo + caption) | §6, §7 |
| F4 | Header: Station/KP, date-time, Vendor/Sub, System/Package, Discipline | §6.1 |
| F5 | Inspector scans QR to review + sign off | §9 |
| F6 | Photos one by one with an in-app button; coordinates, date/time, caption | §7 |
| F7 | PC, iPad, iPhone, Android | §3, §12 |
| F8 | Database in Google Drive; register + photo folders | §5 |
| F9 | A4 printable with 3-party sign-off | §10 |
| F10 | Sign-off on mobile via signature modal — final, no wet signature | §9.3 |
| F11 | Notifications on submit and after sign-off | §11 |
| F12 | Linked to RFI; OCR for RFI number | §8 |

---

## 2. Roles

| Role | Party | Login | Can do |
|---|---|---|---|
| `VENDOR` | Vendor / Subcontractor | LINE | Create/edit own company's reports, capture, link RFI, submit + sign the Vendor block |
| `CONTRACTOR` | Sinopec | LINE or Google | View all, review, sign/reject the Sinopec block |
| `OWNER` | PTT / WTL | LINE or Google | View all, review, sign/reject the PTT/WTL block |
| `ADMIN` | tp / document control | Google | Users, companies, masters, config, void/reopen, audit log, approve users |
| `VIEWER` | approved read-only | either | Register + PDFs |

- One role and one `company_id` per user. A VENDOR sees only its own company's reports.
- Signing authority is **per party**: any ACTIVE user with the matching role may sign that party's block. Named signers aren't needed for the pilot (can be added later).
- User approval is done by ADMIN only.

---

## 3. Architecture — pure GAS

```
Phone / iPad / PC browser  ·  LINE in-app browser (rich menu / Flex button)
   │  https://script.google.com/macros/s/{ID}/exec        (ONE deployment, pinned ID — never changes)
   ▼
GAS Web App "PhotoRpt"   Execute as: Me · Access: Anyone
   doGet(e) router:
       ?code=…&state=L_|G_…   → OAuth callback (LINE / Google)         §4
       ?r={report_no}&q={qr}  → QR landing → review/sign               §9
       ?page=join&c=&k=       → vendor invite                          §4.3
       (default)              → app shell (single-page, client-side views)
   google.script.run.<fn>(token, data) → {ok, data} | {ok:false, err}
   time-driven triggers: notify retry, stuck-PDF sweep, daily backup   (kept light — §16.3)
   ▼
Google Sheets "PhotoRpt-DB"  ·  Google Drive "PhotoRpt" folder tree
External (UrlFetchApp): LINE Login API · LINE Messaging API · Google OAuth · Gemini (OCR)
```

### 3.1 HtmlService rules (mandatory)

- `createTemplateFromFile('App').evaluate().setXFrameOptionsMode(ALLOWALL).addMetaTag('viewport','width=device-width, initial-scale=1')`.
- Inline JS is ES5-safe. Escape `//` in strings. Start RPCs on window `load`, with a 25 s timeout and an error banner. `*.html` partials are pulled in via `include()`.
- CDN libraries: `signature_pad`, `qrcode`, `html5-qrcode`, Leaflet.
- **Camera/GPS:** the sandbox iframe declares `allow="camera *; geolocation *; …"`. `getUserMedia` is primary; the fallback is `<input type=file accept="image/*" capture="environment">`.
- **Login navigation:** `<a target="_top">`, triggered by a user tap.

---

## 4. Authentication & Authorization

### 4.1 LINE Login — OAuth code flow, callback = `/exec`

```
[Login with LINE] = <a target="_top" href="https://access.line.me/oauth2/v2.1/authorize?response_type=code
   &client_id={LINE_LOGIN_CHANNEL_ID}&redirect_uri={enc(EXEC_URL)}&state=L_{rand}&nonce={rand}
   &scope=openid%20profile&bot_prompt=aggressive">
   (state → CacheService 10 min, carrying any pending r/q or invite c/k)
→ LINE (auto-login inside the LINE app) → EXEC_URL?code=…&state=L_…
→ doGet: check state → POST api.line.me/oauth2/v2.1/token → POST …/verify (id_token, nonce)
   → GET api.line.me/friendship/v1/status → upsert USERS → session → render app with the token
```

- The LINE Login channel's Callback URL is exactly `EXEC_URL`.
- The Login channel and the Messaging API channel sit under one **new provider "PhotoRpt"** with a **new OA**, so userIds match for push.
- No LIFF and no webhook.

### 4.2 Google login — same pattern

- GCP OAuth client (Web app), redirect URI = `EXEC_URL`, scope `openid email profile`, `state=G_…`.
- Token exchange at `oauth2.googleapis.com/token`, then tokeninfo checks `aud`, `email_verified` and `nonce`.
- Inside the LINE webview (Google refuses embedded login) the page shows LINE only, plus an "Open in browser" link (`EXEC_URL?openExternalBrowser=1`).

### 4.3 Vendor onboarding

```
ADMIN creates COMPANY → invite link/QR  EXEC_URL?page=join&c=<company_id>&k=<invite_key>
Vendor opens in LINE → LINE Login → USERS: role=VENDOR, company_id, status=PENDING
ADMIN approves → ACTIVE → LINE push "Account approved"
Sinopec / PTT-WTL users: same flow with a CONTRACTOR / OWNER invite link
```

### 4.4 Sessions

- Token = UUID + HMAC. SESSIONS sheet + CacheService. Kept in localStorage in the sandbox iframe. 30-day sliding TTL.
- If the token is lost (e.g. Safari ITP clears storage), the user does a one-tap LINE re-login.
- Every server function re-checks token, status, role and company scope.

---

## 5. Storage (F8)

### 5.1 Drive tree

```
PhotoRpt/
├── _system/   Slides A4 template · backups/
├── _rfi/      {YYYY-MM}/{rfi_id}.jpg
└── reports/{station_or_kp_code}/{YYYY-MM}/{report_no}/
      photos/{seq:02d}.jpg · thumbs/{seq:02d}.jpg · signatures/{party}_R{rev}.png · qr.png
      {report_no}_R{rev}.pdf     (never overwritten)
```

### 5.2 Numbering

`PR-{LOC}-{DISC}-{NNNN}` (e.g. `PR-BV5.8-MEC-0007`). The running number is per LOC+DISC, allocated under LockService (COUNTERS). The revision (R0, R1…) is a separate column.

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
USERS      user_id · auth_provider · google_sub · line_user_id · email · display_name · full_name
           position · phone · role · company_id · status · line_friend · notify_pref · created_at · approved_by
COMPANIES · SESSIONS · INVITES · MASTER_LOC · MASTER_PKG · COUNTERS
NOTIFY_LOG · EVENT_LOG · JOBS · API_USAGE · CONFIG
```

Masters:

- **MASTER_LOC** is seeded from pipebook-service (KP chainage, BV, S, H sites) plus a station list.
- **MASTER_PKG** Discipline/Subgroup/Activity is seeded from SiteLog's WORK_TAXONOMY. System/Package values come from the same taxonomy, and admin can edit both.

---

## 6. Photo Report

### 6.1 Header (F4)

| Field | Input | Rule |
|---|---|---|
| Report No. | auto | §5.2 |
| Station / KP | picker + free text | MASTER_LOC; SiteLog normalization (`KPnnn+mmm`, `BVx.y`, `Snn`, `Hnn`); unknown allowed + flagged |
| Inspection date-time | auto now, editable | entered + created both kept |
| Vendor / Subcontractor | auto from company | admin override |
| System / Package | dropdown | MASTER_PKG |
| Discipline | dropdown, filtered | MASTER_PKG |
| RFI No. | OCR or manual | §8, required before submit |
| Title / Inspection item | text | required |
| Remarks | text | optional |
| Location | auto | average of photo GPS points |

### 6.2 Lifecycle (fixed order)

```
DRAFT ─Vendor submits + signs─▶ PENDING_SINOPEC ─Sinopec signs─▶ PENDING_PTT ─PTT/WTL signs─▶ COMPLETED
  ▲                                   │ REJECT                       │ REJECT                    │
  └──── REVISION rev+1 (prior signatures voided, comments kept) ◀────┘        ADMIN reopen ◀────┘
VOID (ADMIN, reason required) from any state
```

- Content (header, photos, captions) is locked after submit.
- A reject needs a comment and goes back to the vendor as R(n+1). The vendor edits, resubmits and re-signs.
- A party can only sign when the report is in its state, so the order is enforced server-side.

---

## 7. Photo Capture (F6)

### 7.1 Capture

- Primary: in-page `getUserMedia` viewfinder + a large **Capture** button, one tap = one photo.
- Fallback: a **Capture** button triggering `<input capture="environment">` (native camera, single shot).
- **Gallery upload: not allowed.** No file picker is offered anywhere in the capture flow.

### 7.2 Metadata per photo

```
lat/lon/accuracy_m   watchPosition while capturing; latest fix attached at shutter
captured_at_device · received_at_server · clock_skew_s (|skew|>300 s → flag 'clock_skew')
accuracy_m > 50 → flag 'low_gps_accuracy' · no fix → flag 'no_gps' (flag, don't block)
caption              required, typed immediately after capture
```

### 7.3 Stamp overlay

A canvas footer band is burned in: report no · photo # · date-time (+07) · lat,lon ±m · Station/KP · vendor. Only the stamped JPEG is stored.

### 7.4 Upload & offline

- 1600 px long edge at q0.8 plus a 400 px thumbnail. One photo per `photoUpload(token, {photo_uuid, b64, thumb_b64, meta})` call, idempotent by `photo_uuid`.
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

- `qr_token` is random 128-bit. The QR encodes `EXEC_URL?r={report_no}&q={qr_token}` and is rendered client-side, saved as `qr.png`, shown full screen on the vendor's device and printed on PDF page 1.
- **The QR is a locator, not a credential.** The signer must be logged in with the right role. Without a session, login keeps `r/q` in `state` and returns to the report.

### 9.2 Review screen

Header, RFI, a Leaflet map with photo pins, a photo carousel (tap for full size; caption/time/GPS/flags), signatures so far, and action buttons for the current party only.

### 9.3 Signature modal — on-screen signature is final

- The signer's name and position come from the profile (editable).
- Decision: **Accept / Accept with comment / Reject**. A comment is required unless Accept.
- A checkbox "I have reviewed this report" is required.
- The `signature_pad` canvas works with finger, Pencil or mouse, with Clear, Cancel and Save.
- `signSubmit(token, {report_id, decision, comment, png_b64, lat, lon, content_hash})`, under LockService:
  1. check role = party for the current state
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

| Event | To | Message |
|---|---|---|
| Account approved | user | "Your PhotoRpt account is active" |
| Submitted → awaiting Sinopec | all ACTIVE CONTRACTOR users | Flex card: report no, location, RFI, vendor, [Review & Sign] |
| Sinopec signed → awaiting PTT/WTL | all ACTIVE OWNER users + vendor submitter | Flex card + [Review & Sign] |
| Rejected | vendor submitter (+ Sinopec signer if PTT rejected) | Flex card with the comment + [Open] |
| Completed | vendor submitter + Sinopec signer + PTT/WTL signer | Flex card + [Open PDF] |
| Pending > 24 h | the party whose turn it is | daily digest, one message per user listing all pending reports (post-pilot) |

- Individual LINE **push** messages (Messaging API) go to users who are friends of the OA (`line_friend`). Buttons open `EXEC_URL?r=…`.
- **Sending is inline inside `signSubmit`/`reportSubmit`** (one `UrlFetchApp` multicast call per event, ≤ 500 recipients). Failures go to NOTIFY_LOG and are retried by a 15-min trigger. Inline sending avoids a per-minute queue trigger eating the trigger quota.
- **Email is a fallback only**, for users with `line_friend=false` and a Google email, via MailApp. That keeps it well under the 100 recipients/day consumer limit.
- LINE Notify ended in 2025, so it isn't used.

---

## 12. Devices & UI (F7)

- One responsive HtmlService app, **English only**. Phone-first for capture/sign, tablet/PC layouts for review, register and admin.
- Test matrix: iOS Safari (iPhone/iPad), Android Chrome, LINE in-app browser (iOS/Android), desktop Chrome/Edge/Safari.
- Entry points: LINE OA rich menu (My Reports · New Report · Scan QR), Flex buttons, home-screen bookmark, the QR itself.
- Screens:
  - Login
  - My Reports (by status)
  - New Report
  - Capture
  - Report detail (submit / show QR)
  - Review & Sign
  - Register (search, filters, CSV)
  - Admin (users, companies, invites, masters, config)
  - Print view

---

## 13. Server functions (`google.script.run`)

All take `(token, data)` and return `{ok, data}` or `{ok:false, err:'ErrName'}`.

```
ping · me · logout
companyList · companySave · inviteCreate · userList · userApprove · userUpdate          (ADMIN)
masterList · masterSave(ADMIN)
reportCreate · reportUpdate · reportGet · reportList · reportSubmit · reportVoid · reportReopen
photoUpload · photoUpdate · photoReorder · photoDelete · photoGet
rfiOcr · rfiConfirm · rfiSearch
signSubmit · pdfBuild · pdfStatus · registerExport
```

Photos stay private in Drive. Thumbnails are returned as base64 in batched `reportGet` responses; full-size images come from `photoGet` on demand.

---

## 14. Decisions

| # | Decision | Status |
|---|---|---|
| D1 | Signing authority per party | ✅ |
| D2 | Pure GAS HtmlService + OAuth code flow to `/exec` | ✅ |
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

## 15. Open items (tp) — none block day 1

1. **RFI sample + number format.** Needed for OCR tuning and `rfi_no_regex`. Until then OCR is free-form and manual entry works.
2. **Owner Google account (D17).** Can start on tp's account. Must be decided before production; see §16.2 for why it matters at 200 reports/week. Changing the owner later changes `EXEC_URL`, so the LINE/Google callbacks need re-registering (≈30 min, no code change).
3. Logos (Sinopec, PTT/WTL, vendor?), project name and contract no. for the PDF header.
4. Pilot participants: 1 vendor company + names, and Sinopec/PTT-WTL signers.

## 16. Sizing & quotas (< 100 users, ~200 reports/week ≈ 870/month)

### 16.1 LINE messages

Per report: submit → Sinopec users (~3) + Sinopec signed → PTT/WTL users (~3) + vendor (1) + completed (3) ≈ **10 messages**. That's ≈ **8,700/month**, plus approvals and digests.
→ The Free plan (300/month) is not enough. **Basic plan: 1,280 THB/month for 15,000 messages** (+7% VAT). Fewer recipients per event (e.g. by package) lowers this.

### 16.2 Storage

Photo ~450 KB + thumb ~40 KB, avg ~12 photos/report → ~6 MB/report. Archived PDF ~4–6 MB/report. That's ≈ **10 MB/report, ~9 GB/month, ~110 GB/year**.
→ A free 15 GB account is full in ~6–7 weeks. **The owner account needs a 2 TB Google One plan or a Workspace account** (D17).

### 16.3 GAS quotas (consumer account)

| Quota | Use | Design response |
|---|---|---|
| Trigger runtime 90 min/day | retries/sweeps/backup only | PDF in a web-app execution, notifications inline |
| Execution 6 min | PDF ~1–2 min for 24 photos | one PDF per execution |
| UrlFetch 20,000/day | ~200–400/day | OK |
| MailApp 100 recipients/day | fallback only | OK |
| Simultaneous executions 30 | < 100 users | OK |

A Workspace owner account would raise these limits (6 h triggers, 1,500 emails) and fix storage, so it is the recommended answer to D17.

### 16.4 Sheets growth

~10k reports + ~120k photos per year: well under the 10M-cell limit. Register reads are cached (CacheService). Archive per year if needed.

## 17. Pilot MVP scope (week of 7 Dec)

| In pilot | After pilot |
|---|---|
| LINE + Google login, invites, admin approval | Pending-digest reminders |
| Report header with masters | Register CSV export |
| Capture: camera/fallback, GPS, stamp, caption, offline queue | Rich-menu polish, admin config editor |
| RFI: manual + pick existing (OCR if sample arrives) | OCR tuning with the real RFI format |
| Submit → QR → review → 3 signatures → reject/revision | Weekly backup, EVENT_LOG viewer |
| Print view + archived PDF (6/page) | Per-package notification targeting |
| LINE push on submit / sign / reject / complete | |

## 18. Non-functional

- **Performance:** photo upload < 5 s on 4G once warm; report list < 3 s.
- **Security:** secrets only in Script Properties (LINE Login secret, Messaging token, Google client secret, Gemini key, HMAC secret). Every mutation is checked server-side and goes to EVENT_LOG. Error type only.
- **Integrity:** append-only signatures, tombstones, PDFs never overwritten, content hash.
- **Backup:** daily DB copy to `_system/backups/` (keep 14).
