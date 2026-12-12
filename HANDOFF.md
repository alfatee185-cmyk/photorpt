# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`). Current logs: `docs/working-logs/2026-12-12-day6-outlook-fix-guide.md`, `2026-12-09-day5-build.md`, `2026-12-08-day4-build.md`, `2026-12-08-day4-backend.md`, and `2026-12-07-day3-device-gate.md` for the open phone tests. Live: @10, spec v0.7, plan v0.6. Pilot planned Mon 14 Dec; Fri 11 plan day (Android, rich menu, pilot users) not done.

## Needs Implementation — team

**Session 08 resumed to 95%: @10 deployed** (T46 admin alerts by LINE, T47 PDF polling, T50 new PDF layout; qa PASS offline).
- [ ] **PDF duplicate text (tp, 12 Dec, screenshot of C's old-layout PDF):** each photo already has the capture stamp burned in (date time, lat, lon ±m, vendor), and the PDF repeats date + lat, lon ±m below it, with large gaps. The new layout (T50) still prints the grey "date · lat, lon ±acc" line → contract day6 G change: drop it, keep only "#n Caption" (plus a small "No GPS" / flag note only when the photo has a flag). back + qa, then redeploy.
- [ ] Main + tp: look at one real PDF in the new layout (next completion, e.g. A once it can be signed). qa LOWs: `pdf_contract_no` no longer printed (decide); footer "Page 1/3" spacing; 0 photos impossible.
- [ ] tp: run `testHashWhy` in the editor, paste the Execution log → find A's hash_mismatch cause.

Thu 10 build (contract `docs/contracts/day5-interface.md` REV 03) is done and **live @8** (9 Dec 11:14, + upload bar and test switch), qa PASS offline. Next for the team: Fri 11 (device matrix, Android first, fixes, quick guide, rich menu).
- [ ] **Before the pilot:** tp runs `testEnd()`, test reports voided, `TestTools.gs` and its test sections in `verify_day5_backend.js` removed.
- [ ] qa LOW: with the A4 file missing or not A4, every completion uses up 3 tries and tells people "PDF not ready" (ADMIN [Try again] fixes it).

## tp setup (NO GCP since v0.4)

- GCP project "PhotoRpt" was created in session 02 before the redesign; it is unused now (tp may delete it).

## Needs Verification — after tp setup (main → qa)

- [ ] Before the pilot: **Android** (does Capture open the camera directly or offer the gallery? GPS? LINE login?), login from full Safari, S7 "Send results". iPhone in LINE and Mac Chrome passed 7 Dec (log day2-spec-device-gate).
- [ ] Day 2 checklist (`docs/qa/day2-device-checklist.md`): A1–A3, A6–A8, D1–D3 not reported yet; A4, A5 passed 7 Dec. `QA Vendor` (QAV) is a test row: set it Inactive in D3. If a save on Companies fails again, get a screenshot (A4 first answered "no", cause not known).
- [ ] Live-only checks: runSetup + bootstrapAdmin refused for anonymous callers; a LINE name starting with `=` stays text; an `= + - @` string in an '@' column doesn't keep a visible apostrophe
- [ ] Deferred by tp 2026-12-07 (no second LINE account for now): live register → approve / reject → LINE + email, and live report create / edit / renumber as a VENDOR. Until then these are tested offline only. Must be done before the pilot; the Wed 9 three-party run needs 3 accounts.
- [ ] Register → PENDING → Telegram admin notice; NEW/PENDING user calling a non-register RPC → `NotActive`

### Day 6 checks (log day6-outlook-fix-guide) — @9 deployed 12 Dec

- [ ] During the run: an edit-code request arrives by LINE only (NOTIFY_LOG email row `SKIPPED_LINE_SENT`); reject / completed mails (4.2, 4.7) end with "If the link does not open…".
- [ ] Live: does company Outlook keep the backup edit-code mail (subject "Request to edit report …")? Needs a signer who is not a LINE friend. If it is still removed: show the code in the app, or ask IT.
- [ ] Phone: the vendor sees `Edit` after a Reject (qa LOW).
- [ ] tp: read the Thai wording of `docs/guide/quick-guide-v0.1.md`.
- [ ] Next session: read EVENT_LOG / NOTIFY_LOG rows after 9 Dec 14:41 (tp tested more on 11 Dec, not yet read). The Drive connector shows only 3 rows per tab; use the Chrome extension or a paste.

### Day 5 device gate (log day5-build) — runSetup done 9 Dec 10:35

- [ ] **One-person run: 4.1 PASS 12 Dec 11:21; 4.3 done on C (not A) 11:26, server PDF in 44 s; 4.4 client FAIL (stuck on "Preparing PDF…", fix = T47).** 4.5 PARTIAL on @10 (C, iPhone in LINE): Download PDF opened only page 1 (photos are on pages 2–3 in the old layout, so pages 2+ did not show), then the page hung on Back; tp needed Back twice. Reopening C: buttons showed at once (T47 OK), 4.6 Email me the PDF PASS. To fix: how the PDF opens inside LINE (all pages, clean Back), e.g. open the Drive file / a full-page viewer instead of an in-page blob. Next: 4.7, 4.14–4.20 on C; then B through Vendor → Sinopec → PTT for a new-layout PDF (4.8–4.13). Run `testPtt` first, then close and reopen the app. S1–3.8 passed on 9 Dec. The edit-code steps used report C `PR-BV5.9-TEL-0001`; void C in Run 6 along with A, B and `QA draft`. A has Rev 0, so its PDF is `_R0`, not `_R1`. Run 7 `testEnd` is required.
- [ ] tp: `docs/qa/day5-device-checklist.md` = one ordered one-person run of Day 4 + Day 5 with the test switch (copy in ~/Downloads). Also: the upload bar inside LINE with the keyboard open. Live only: real PDF look (Thai text, photo shape), 24 photos under 2 min, QR scan from paper, LINE + email with the PDF attached, saving the PDF on PC and in LINE, print from the Apps Script page, the trigger running.

### Day 4 device gate (log day4-build)

- [ ] `docs/qa/day4-device-checklist.md`, iPhone in LINE: finger drawing, keyboard, location prompt, QR scan (the QR picture was never decoded by a test), Copy link, map tiles, LINE / email code. Parts A to E with one account need the placeholder rows (Needs Decision); part G needs 3 accounts.

### Day 3 device gate (log day3-device-gate) — start here next session

- [ ] **tp's USERS row is still VENDOR / TestVendor (as of 7 Dec 17:46), so the app has no ADMIN.** tp keeps it as VENDOR for the next test (decided 7 Dec), then switches back: role `ADMIN`, party `OWNER`, company_id = PTT's from COMPANIES (`306e2aaa-b598-48df-9bde-085921659d0e`). Remind tp after the tests.
- [ ] **Part C FAIL:** 2 waiting photos were lost when LINE was fully closed; the saved login was gone too (new login 17:45:15), so the page's storage was probably cleared. Two tests, in Airplane mode with Wi-Fi off, 1 photo showing "Waiting": (1) close only the page with ×, LINE still running; (2) Safari, swipe it away. For each: did the photo arrive, was a new login needed?
- [ ] Redo Part B in Airplane mode with Wi-Fi off (on 7 Dec the phone was really online). Then Parts D, E, F, H (H = print quality, D38).
- [ ] Live: only one photos/ and one thumbs/ folder per report; two uploads at once; speed of a full reportGet and of 6 thumbs. Upload itself is about 3 s.
- [ ] One "server error" seen by tp between Parts A and C, cause unknown. If it comes back: what was tapped, was the phone online, any Failed row in Executions?
- [ ] Before the pilot: real signer picking (E5), Android (Part G).

- [ ] **Real user waiting since 11 Dec 08:57:** a WTL E&I Inspector registered (PENDING). No admin was told (Telegram not set up → SKIPPED_NO_CONFIG). Their email ends in `gmail.con` (typo?). tp: `testAdmin` → Users → fix the email → approve or reject. Consider setting the Telegram props, or another admin notice, before the pilot.

- [ ] **HIGH — report A can't be signed (hash_mismatch), cause not found.** `PR-BV5.10-CIV-0001` Rev 0 PENDING_PTT; PTT sign refused 12 Dec 11:38 / 11:39. Facts (12 Dec):
  - `testHashWhy` (tp ran it 12:45): every hashed field is a **string** (no Date / number conversion; spreadsheet and script TZ both Asia/Bangkok). `inspection_at` and `vendor_name` cells have the General format, not `@`, but still hold text. stored `7b93a2e96ac0`, computed now `a8aa88df87d2`. The browser (gviz) recompute gives the same `a8aa…`, so the current values are known exactly.
  - At Sinopec ACCEPT (9 Dec 14:35:57) the computed hash equalled the stored `7b93…` (the check passed). So between 9 Dec 14:35:57 and 12 Dec 11:38 a hashed value of A changed, **with no EVENT_LOG row about A**. tp did not edit the sheet.
  - Ruled out: a photo added later or deleted (all 7 uploaded 13:54–13:58, none deleted; no subset of photos reproduces 7b93), title + "x" variants, Date conversion.
  - Note: the checklist's 3.4 title test (hash_mismatch 14:39 9 Dec) was on **C**, not A.
  - Next: list every write path that rewrites a whole REPORTS / PHOTOS row by index (`writeRow_` in saveStatus_, updatePhotoTotals_, writeSeq_, caption setValue) and check that it cannot write another row's values or re-write a text with changed content (e.g. a value read before the lock, `cellSafe_` adding/removing an apostrophe, a trimmed or normalised Thai caption). Check the Drive version history of PhotoRpt-DB (File → Version history) for A's row between 9 Dec 14:36 and 12 Dec 11:38: that shows exactly which cell changed.


## Needs Decision — tp

- [ ] **Direction (tp, 12 Dec, end of session 08): PhotoRpt must be a real web app in the phone's own browser (Safari / Chrome). LINE is used only for login (OAuth) and notices, not as the place the app runs.** The current flow opens the app inside LINE's in-app browser, which is uncomfortable for tp and users. Plan for next session (spec change → contract → team):
  - Every link PhotoRpt sends in LINE (notices, rich menu, OA greeting) gets `openExternalBrowser=1`, so LINE hands it to Safari / Chrome. Check that the GAS 302 redirect keeps it.
  - LINE Login from Safari / Chrome (the OAuth callback = EXEC_URL is unchanged); first test it from full Safari (already an open item).
  - Users open the app from a Home-screen bookmark; the quick guide changes ("open PhotoRpt in Safari", not "in LINE").
  - Side effects to check: waiting photos survive in Safari's storage (may fix the Day 3 Part C loss); Download PDF opens in the browser's PDF viewer (fixes 4.5); `<input capture>` camera and GPS in Safari / Chrome; the "Don't close LINE" text in the upload bar becomes "Don't close this page".


- [ ] Day 5 defaults (log day5-build): ADMIN reopen / void tells the vendor; after COMPLETED it tells everyone who got the PDF.
- [ ] Day 4 defaults (log day4-build): reject needs a signature; any vendor of the company may submit, only the creator asks for an edit code; ADMIN may reopen / void. Built this way unless tp changes them.
- [ ] **Fix for lost waiting photos** (after the two tests): always-on warning "Don't close LINE until all photos are uploaded" (small; main suggests doing it first), and / or a capture page on our own web address (changes D2, risks Fri 11). Depends on how often vendors work with no signal.

- [ ] Q1–Q4 (OPEN_QUESTIONS): RFI sample, owner account D17, logos/project/contract no., pilot participants

- [ ] Masters (T12, 7 Dec), not blocking: is System/Package = "Pipeline" / "Station/Block Valve" (SiteLog work group) what the report header should show? Missing data, left blank: KP for BV, S and RA6MX sites, lat/lon for all sites, any station beyond H1–H5, BV5.8–BV5.20, RA6MX, S01–S19. MASTER_PKG comes from SiteLog's code; check it against SiteLog's live taxonomy sheet.

## Deferred (not acted on)

- qa LOWs (session 04): (1) with a contended lock, save + ensureFolder_ + its log can pass the client's 25 s timeout (Reports.gs:286); the report is saved, a create retry is safe, an update retry shows Conflict → Reload. (2) The "new number" warning also shows when the same station is typed differently ("BV 5.8"); the server keeps the number.

- qa LOWs (session 08): `sent_by` is keyed by full name (two recipients with the same name collide); `notifyUser_` returns the channel through `opt.by` on the caller's object.
- Tooling (session 08): no read-only way to pull the live sheet's logs into a session (Drive connector = 3-row sample). Consider a small editor-only export or a Playwright reader.

- Tooling: under Node v26, `node --check src/*.gs` fails with ERR_UNKNOWN_FILE_EXTENSION (a refusal over the file extension, not a syntax error). Session 03 checked syntax by copying to `.cjs`: all OK. Update the `done config` extra_steps/tools to do that (e.g. a `tools/nodecheck.sh`).

- SESSIONS.device_ua is always empty (qa, session 03: a gap, not design). createSession_ never writes it, and GAS exposes no request headers on the LINE callback. Decide: pass navigator.userAgent from the client (contract line + back), or document it as intentionally empty. Not blocking.
- Drive location (tp, 2026-12-06): project lives in `My Drive/5TP2C/PhotoRpt/` (Apps Script + Handoff folder + data via ROOT_FOLDER_ID). Relocation-ready: code opens folders/DB only by ID from Script Properties, so moving the folder within the same account needs no change. Moving to another account/Workspace (Q2) = copy + new IDs + new EXEC_URL, see Q2.
- Proposed hardening (not dispatched; needs tp go): Setup.gs refuses to create the Drive tree when `ROOT_FOLDER_ID` is unset, instead of falling back to My Drive root (self-enforcing; back + qa + redeploy).

- qa LOWs (session 02): cache `companyName_` lookups in `me()`; Setup COMPANIES seed uses bare setValues (re-seed only if the tab holds blank rows); server `Invalid` shows a generic field message; live check that `'`-guarded text shows no literal apostrophe (checklist V2/V3)

- Update `~/Downloads/gas-standard.md` with the 5 SiteLog resolutions (gas-spec v0.2 §8). Outside this project.
