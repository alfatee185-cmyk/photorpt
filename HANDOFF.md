# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`). Current logs: `docs/working-logs/2026-12-12-day7-browser-app.md`, `docs/working-logs/2026-12-12-day6-outlook-fix-guide.md`, `2026-12-09-day5-build.md`, `2026-12-08-day4-build.md`, `2026-12-08-day4-backend.md`, and `2026-12-07-day3-device-gate.md` for the open phone tests. Live: @13, spec v0.7, plan v0.7. Pilot planned Mon 14 Dec; Fri 11 plan day (Android, rich menu, pilot users) not done.

## Needs Implementation — team

**@13 deployed 12 Dec 19:47 (test buttons hidden, list screens line up on a computer). @12 deployed 19:17 (session 10):** upload warning card (Thai + English, soft red), read retry, new PDF look. qa PASS offline, 28 / 28 live checks. Next:
- [ ] tp, iPhone on @13: I19, I20, and the new warning step in `docs/qa/day7-device-checklist.md` (Airplane mode: is the card at the top and clear? not under the notch? readable in sunlight?).
- [ ] tp + main: one real PDF made on @12: "COMPLETED" centred in its chip (T69 not seen in a real PDF yet).
- [ ] qa note, not blocking: on a 320 x 640 phone with photos waiting, **Capture** starts below the screen; it scrolls into view.

**Session 08 resumed to 95%: @10 deployed** (T46 admin alerts by LINE, T47 PDF polling, T50 new PDF layout; qa PASS offline).
- [ ] Main + tp: look at one real PDF in the new layout (next completion, e.g. A once it can be signed). qa LOWs: `pdf_contract_no` no longer printed (decide); footer "Page 1/3" spacing; 0 photos impossible.

Thu 10 build (contract `docs/contracts/day5-interface.md` REV 03) is done and **live @8** (9 Dec 11:14, + upload bar and test switch), qa PASS offline. Next for the team: Fri 11 (device matrix, Android first, fixes, quick guide, rich menu).
- [ ] **Before the pilot:** tp runs `testEnd()`, test reports voided, `TestTools.gs` and its test sections in `verify_day5_backend.js` removed.
- [ ] **After Monday's pilot starts: own web address (tp decided 12 Dec).** Step 1: a small test page on the chosen host that proves storage and login survive closing Safari and Chrome (needs tp: which host / domain). Step 2: spec v0.8 (changes D2): same screens on our address, Apps Script as the server through an API, login hand-over without a token in the URL, waiting photos kept, opening without signal. Step 3: contract + team. Not started.
- [ ] **Premium UX (tp, 12 Dec, on the My reports screen): planned, plan v0.7 phase 2b,** together with the move to our own web address, so each screen is rebuilt once. First step: mockups in 2 directions, tp picks. Not started.
- [ ] **Desktop look (tp, 12 Dec evening, 3 Mac screenshots: "light, premium"):** tp approved the direction (mockup v0.1). `docs/design/desktop-mockup-v0.2.html` = reports list, report, new report, to sign, review and sign, users; tp's comment 12 Dec: icons and clearer names ("+ Add new report"). `desktop-mockup-v0.3.html` = the same + icons + RFI closure dashboard + RFI page; waiting for tp. Then: design rules as a contract, build after the pilot starts (plan 2b). Not drawn yet: photo view, capture, companies, watchers, login, admin menu on a phone, loading / error states. The list needs photo thumbnails and "waiting for" from the server (check `reportList`). The "Spike" test buttons and the uneven filter width are fixed, live @13 (T72).
- [ ] main: spec v0.8 after the Day 7 phone run. v0.7 §(lines 77, 401) still lists the LINE in-app browser as an entry point; Day 7 made Safari / Chrome the place the app runs. Until then `docs/contracts/day7-interface.md` wins on this point.
- [ ] qa LOW: with the A4 file missing or not A4, every completion uses up 3 tries and tells people "PDF not ready" (ADMIN [Try again] fixes it).

## tp setup (NO GCP since v0.4)

- GCP project "PhotoRpt" was created in session 02 before the redesign; it is unused now (tp may delete it).

- [ ] **Before the pilot (tp, LINE Official Account Manager):** the greeting message of `5tp.photo-rpt` must contain the app link with `?openExternalBrowser=1` at the end. A new user has no notice yet, so guide v0.2 step 2 ("tap the PhotoRpt link in the LINE chat") depends on it. The rich menu, if made, uses the same link.

## Needs Verification — after tp setup (main → qa)

- [ ] **Android: deferred by tp 12 Dec (no Android phone). When one is available, lead tp step by step in Thai, one step at a time** (checklist day7 A1–A5). A borrowed phone with its owner's LINE account also covers register → approve and the banner inside Android LINE (I1–I3). Not tested = an Android user in the pilot is the first test. Details: **Android** (does Capture open the camera directly or offer the gallery? GPS? LINE login?), login from full Safari. (The S1 / S7 test buttons are gone since @13.) iPhone in LINE and Mac Chrome passed 7 Dec (log day2-spec-device-gate).
- [ ] Day 2 checklist (`docs/qa/day2-device-checklist.md`): A1–A3, A6–A8, D1–D3 not reported yet; A4, A5 passed 7 Dec. `QA Vendor` (QAV) is a test row: set it Inactive in D3. If a save on Companies fails again, get a screenshot (A4 first answered "no", cause not known).
- [ ] Live-only checks: runSetup + bootstrapAdmin refused for anonymous callers; a LINE name starting with `=` stays text; an `= + - @` string in an '@' column doesn't keep a visible apostrophe
- [ ] Deferred by tp 2026-12-07 (no second LINE account for now): live register → approve / reject → LINE + email, and live report create / edit / renumber as a VENDOR. Until then these are tested offline only. Must be done before the pilot; the Wed 9 three-party run needs 3 accounts.
- [ ] Register → PENDING → Telegram admin notice; NEW/PENDING user calling a non-register RPC → `NotActive`

### Day 7 phone run (log day7-browser-app) — run on @11; go on with @12

- [ ] tp: `docs/qa/day7-device-checklist.md`, iPhone then Android. Most important: I3 (the button leaves LINE), I4 (login returns to Safari), I13 (PDF: all pages, new layout), I16 + I18 (Safari closed: still logged in? waiting photo kept?). If I16 / I18 fail → decision "Fix for lost waiting photos".
  - Results so far (12 Dec, iPhone, @11): **I4, I12, I13, I14 PASS** (notice link opens Safari, login returns to it, all PDF pages show, Back works; this also closes 4.5). Report A signed by PTT 13:53, COMPLETED, PDF in 32 s. **I1-I3 PASS** (Open in browser leaves LINE). **I7, I8 PASS** (Safari capture: photo 14:11:20, on the server 14:11:32, GPS ±6 m; `PR-KP250+400-PIP-0001` "Day 7", DRAFT). **I16 FAIL: after closing Safari completely, tp had to log in again** (EVENT_LOG login 14:13:10), so the app's storage in Safari did not survive. **I18 FAIL: a photo taken in Airplane mode was gone after Safari was closed and reopened**; only the photo already uploaded was left. So both LINE and Safari lose waiting photos when fully closed (likely cause: the app runs inside Google's iframe, and Safari does not keep storage for embedded pages). Private tab not ruled out by tp's answer. Next: I19, I20, Android (A3, A4: Chrome may behave differently).
  - 14:15: "Something went wrong on the server (reportGet)" once after reopening; Try again worked. Cause unknown (same kind as the Day 3 one). Executions page at 14:15 not checked. T65 = automatic retry of read calls.
- [x] PDF look: new layout (mockup A) seen in a real PDF and accepted by tp 12 Dec 14:40; signature size stays. Live @12. Still to see: line breaks with real Thai captions.
- [ ] tp: read the Thai wording of `docs/guide/quick-guide-v0.3.md` (replaces v0.2).

### Day 6 checks (log day6-outlook-fix-guide) — @9 deployed 12 Dec

- [ ] During the run: an edit-code request arrives by LINE only (NOTIFY_LOG email row `SKIPPED_LINE_SENT`); reject / completed mails (4.2, 4.7) end with "If the link does not open…".
- [ ] Live: does company Outlook keep the backup edit-code mail (subject "Request to edit report …")? Needs a signer who is not a LINE friend. If it is still removed: show the code in the app, or ask IT.
- [ ] Phone: the vendor sees `Edit` after a Reject (qa LOW).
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


## Needs Decision — tp

- [ ] Day 5 defaults (log day5-build): ADMIN reopen / void tells the vendor; after COMPLETED it tells everyone who got the PDF.
- [ ] Day 4 defaults (log day4-build): reject needs a signature; any vendor of the company may submit, only the creator asks for an edit code; ADMIN may reopen / void. Built this way unless tp changes them.
- [x] Lost waiting photos (lost in LINE and Safari, tests 7 + 12 Dec): **tp decided 12 Dec: pilot only where there is signal (warning at the top, Thai + English = day7 G, T67), then move the app's pages to our own web address.**

- [ ] **RFI system interface (tp, 12 Dec evening): sync, traceability, management dashboard of RFI closure with the photo reports attached.** Concept in mockup v0.3 (sample data). Grows the read-only RFI list item below and changes "standalone" in the spec → spec v0.8 (RFI section + D-decision), then plan. Needs from tp first: (1) the RFI list itself (full address or export); (2) who closes an RFI and where: proposal = only in the RFI system, PhotoRpt reads the status and never writes back in the first version; (3) who sees the dashboard (proposal: PTT/WTL, Sinopec, ADMIN; a vendor sees only its own RFIs); (4) rule for "ready to close" (proposal: every linked report COMPLETED). To check: unique RFI numbers, spelling differences against the numbers typed in PhotoRpt. Not started.
- [ ] **RFI list as a read-only source (tp, 12 Dec; waiting for tp):** tp wants PhotoRpt to refer to the project's full RFI list (RFI number + status). The link tp sent was a `share.google` short link, which can't be opened on this network: the DNS sends it to the MDES blocked-site server (`illegal.mdes.go.th`, expired certificate). Content not seen. tp will send the full address (docs.google.com / drive.google.com / company site) or an exported Excel / CSV later. Then check, read-only: who can open it (the script runs as tp's account), columns (number, title, status, dates), unique numbers, how often it changes. Only after that: a spec change (pick from the list instead of typing, show the status). Not started.
- [ ] Q1–Q4 (OPEN_QUESTIONS): RFI sample, owner account D17, logos/project/contract no., pilot participants

- [ ] Masters (T12, 7 Dec), not blocking: is System/Package = "Pipeline" / "Station/Block Valve" (SiteLog work group) what the report header should show? Missing data, left blank: KP for BV, S and RA6MX sites, lat/lon for all sites, any station beyond H1–H5, BV5.8–BV5.20, RA6MX, S01–S19. MASTER_PKG comes from SiteLog's code; check it against SiteLog's live taxonomy sheet.

## Deferred (not acted on)

- qa LOWs (session 04): (1) with a contended lock, save + ensureFolder_ + its log can pass the client's 25 s timeout (Reports.gs:286); the report is saved, a create retry is safe, an update retry shows Conflict → Reload. (2) The "new number" warning also shows when the same station is typed differently ("BV 5.8"); the server keeps the number.

- qa LOWs (session 08): `sent_by` is keyed by full name (two recipients with the same name collide); `notifyUser_` returns the channel through `opt.by` on the caller's object.
- Tests (session 10): `verify_day4_client.py` crashed once in section "submit" (Caption field not found) in front's run, then passed 365/0 twice; qa's runs were clean. Probably timing (two runs at once), cause not confirmed. If it comes back, look at it properly.
- Tooling (session 08): no read-only way to pull the live sheet's logs into a session (Drive connector = 3-row sample). Consider a small editor-only export or a Playwright reader.

- Tooling: under Node v26, `node --check src/*.gs` fails with ERR_UNKNOWN_FILE_EXTENSION (a refusal over the file extension, not a syntax error). Session 03 checked syntax by copying to `.cjs`: all OK. Update the `done config` extra_steps/tools to do that (e.g. a `tools/nodecheck.sh`).

- SESSIONS.device_ua is always empty (qa, session 03: a gap, not design). createSession_ never writes it, and GAS exposes no request headers on the LINE callback. Decide: pass navigator.userAgent from the client (contract line + back), or document it as intentionally empty. Not blocking.
- Drive location (tp, 2026-12-06): project lives in `My Drive/5TP2C/PhotoRpt/` (Apps Script + Handoff folder + data via ROOT_FOLDER_ID). Relocation-ready: code opens folders/DB only by ID from Script Properties, so moving the folder within the same account needs no change. Moving to another account/Workspace (Q2) = copy + new IDs + new EXEC_URL, see Q2.
- Proposed hardening (not dispatched; needs tp go): Setup.gs refuses to create the Drive tree when `ROOT_FOLDER_ID` is unset, instead of falling back to My Drive root (self-enforcing; back + qa + redeploy).

- qa LOWs (session 02): cache `companyName_` lookups in `me()`; Setup COMPANIES seed uses bare setValues (re-seed only if the tab holds blank rows); server `Invalid` shows a generic field message; live check that `'`-guarded text shows no literal apostrophe (checklist V2/V3)

- Update `~/Downloads/gas-standard.md` with the 5 SiteLog resolutions (gas-spec v0.2 §8). Outside this project.
