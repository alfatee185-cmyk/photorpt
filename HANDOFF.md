# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`). Current log: `docs/working-logs/2026-12-07-day2-spec-device-gate.md`. Live: @5, spec v0.7, plan v0.6.

## Needs Implementation — team

- [ ] Wed 9 build (plan v0.6): submit, signatures, one-time-code reopen, QR, review. Main writes the Day 4 contract first. Tue 8 build is done and live @5 (7 Dec).
- [ ] Thu 10: retry trigger for `QUOTA_DEFERRED` / failed notices.

## tp setup (NO GCP since v0.4)

- GCP project "PhotoRpt" was created in session 02 before the redesign; it is unused now (tp may delete it).

## Needs Verification — after tp setup (main → qa)

- [ ] Before the pilot: **Android** (does Capture open the camera directly or offer the gallery? GPS? LINE login?), login from full Safari, S7 "Send results". iPhone in LINE and Mac Chrome passed 7 Dec (log day2-spec-device-gate).
- [ ] Day 2 checklist (`docs/qa/day2-device-checklist.md`): A1–A3, A6–A8, D1–D3 not reported yet; A4, A5 passed 7 Dec. `QA Vendor` (QAV) is a test row: set it Inactive in D3. If a save on Companies fails again, get a screenshot (A4 first answered "no", cause not known).
- [ ] Live-only checks: runSetup + bootstrapAdmin refused for anonymous callers; a LINE name starting with `=` stays text; an `= + - @` string in an '@' column doesn't keep a visible apostrophe
- [ ] Deferred by tp 2026-12-07 (no second LINE account for now): live register → approve / reject → LINE + email, and live report create / edit / renumber as a VENDOR. Until then these are tested offline only. Must be done before the pilot; the Wed 9 three-party run needs 3 accounts.
- [ ] Register → PENDING → Telegram admin notice; NEW/PENDING user calling a non-register RPC → `NotActive`

- [ ] @5: tp runs `runSetup` BEFORE the first photo (text format for PHOTOS / RFI columns). Then `docs/qa/day3-device-checklist.md`. Live-only: upload time, one photos/ and one thumbs/ folder per report, waiting photos surviving a closed LINE (Part C), real size and print quality (D38). Real signer picking (E5) and Android (G) before the pilot.
- [ ] Day 3 device test (tp, 7 Dec): tp uses their own account. In USERS, set tp's row to role `VENDOR`, party `VENDOR`, company_id = TestVendor's, and **change all three back after the test** (note the old values first; no ADMIN exists meanwhile).

## Needs Decision — tp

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
