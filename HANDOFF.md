# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`). Current logs: `docs/working-logs/2026-12-09-day5-build.md`, `2026-12-08-day4-build.md`, `2026-12-08-day4-backend.md`, and `2026-12-07-day3-device-gate.md` for the open phone tests. Live: @8, spec v0.7, plan v0.6.

## Needs Implementation — team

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

### Day 5 device gate (log day5-build) — runSetup done 9 Dec 10:35

- [ ] **Resume tomorrow at step 4.1**. Run `testPtt` first, then close and reopen the app. S1–3.8 passed on 9 Dec. The edit-code steps used report C `PR-BV5.9-TEL-0001`; void C in Run 6 along with A, B and `QA draft`. A has Rev 0, so its PDF is `_R0`, not `_R1`. Run 7 `testEnd` is required.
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

## Needs Decision — tp

- [ ] **Edit-code mail removed by company Outlook** (one-person run, 9 Dec 14:18 and 14:21; tp said "fix later"). Both mails were `SENT` and arrived, then moved by themselves to **Deleted Items**. Only the edit-code mails were moved; await_sign mails stayed. There is no Outlook rule on tp's side, so it is probably a company mail rule against OTP-like mail from outside. Real signers use company mail, so they may never see a code. Options: send the code by LINE first, with mail as backup; show the code inside the app to the chosen signer instead of mailing it; or reword the mail (no "code" / 6 digits / "10 minutes" together). Ask IT, or test which wording survives.
- [ ] **Links in company Outlook mail do not open on tap** (step 2.14, 9 Dec): Outlook shows "We can't check the safety of this website right now". Copying the link into Safari works. This is probably Safe Links failing to check the script.google.com redirect. Options: LINE as the main channel; add a line to the mail: "If the link does not open, open PhotoRpt in LINE → To sign".

- [ ] Day 5 defaults (log day5-build): ADMIN reopen / void tells the vendor; after COMPLETED it tells everyone who got the PDF.
- [ ] Day 4 defaults (log day4-build): reject needs a signature; any vendor of the company may submit, only the creator asks for an edit code; ADMIN may reopen / void. Built this way unless tp changes them.
- [ ] **Fix for lost waiting photos** (after the two tests): always-on warning "Don't close LINE until all photos are uploaded" (small; main suggests doing it first), and / or a capture page on our own web address (changes D2, risks Fri 11). Depends on how often vendors work with no signal.

- [ ] Q1–Q4 (OPEN_QUESTIONS): RFI sample, owner account D17, logos/project/contract no., pilot participants

- [ ] Masters (T12, 7 Dec), not blocking: is System/Package = "Pipeline" / "Station/Block Valve" (SiteLog work group) what the report header should show? Missing data, left blank: KP for BV, S and RA6MX sites, lat/lon for all sites, any station beyond H1–H5, BV5.8–BV5.20, RA6MX, S01–S19. MASTER_PKG comes from SiteLog's code; check it against SiteLog's live taxonomy sheet.

## Deferred (not acted on)

- qa LOWs (session 04): (1) with a contended lock, save + ensureFolder_ + its log can pass the client's 25 s timeout (Reports.gs:286); the report is saved, a create retry is safe, an update retry shows Conflict → Reload. (2) The "new number" warning also shows when the same station is typed differently ("BV 5.8"); the server keeps the number.

- Tooling: under Node v26, `node --check src/*.gs` fails with ERR_UNKNOWN_FILE_EXTENSION (a refusal over the file extension, not a syntax error). Session 03 checked syntax by copying to `.cjs`: all OK. Update the `done config` extra_steps/tools to do that (e.g. a `tools/nodecheck.sh`).

- SESSIONS.device_ua is always empty (qa, session 03: a gap, not design). createSession_ never writes it, and GAS exposes no request headers on the LINE callback. Decide: pass navigator.userAgent from the client (contract line + back), or document it as intentionally empty. Not blocking.
- Drive location (tp, 2026-12-06): project lives in `My Drive/5TP2C/PhotoRpt/` (Apps Script + Handoff folder + data via ROOT_FOLDER_ID). Relocation-ready: code opens folders/DB only by ID from Script Properties, so moving the folder within the same account needs no change. Moving to another account/Workspace (Q2) = copy + new IDs + new EXEC_URL, see Q2.
- Proposed hardening (not dispatched; needs tp go): Setup.gs refuses to create the Drive tree when `ROOT_FOLDER_ID` is unset, instead of falling back to My Drive root (self-enforcing; back + qa + redeploy).

- qa LOWs (session 02): cache `companyName_` lookups in `me()`; Setup COMPANIES seed uses bare setValues (re-seed only if the tab holds blank rows); server `Invalid` shows a generic field message; live check that `'`-guarded text shows no literal apostrophe (checklist V2/V3)

- Update `~/Downloads/gas-standard.md` with the 5 SiteLog resolutions (gas-spec v0.2 §8). Outside this project.
