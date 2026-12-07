# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`). Current log: `docs/working-logs/2026-12-06-v04-line-registration.md` (status: active, live since session 03). Spec v0.4 (session 02) replaces Google login + invites with LINE login + registration + approval.

## Needs Implementation — team

- [ ] Mon 7 build, T10–T16 in `docs/plans/photorpt-build-plan-v0.6.md`, in progress since 7 Dec (status in tasks.md). Includes the REPORT_SIGNERS + WATCHERS + REPORT_NOS tabs (in the spec, missing from SheetConfig.gs and the live DB).

## tp setup (NO GCP since v0.4)

- [x] Live setup complete (session 03, 2026-12-06 22:07): LINE Login channel Published, Script Properties (7, incl. ROOT_FOLDER_ID), runSetup inside 5TP2C/PhotoRpt, tp = ADMIN via bootstrapAdmin, COMPANIES +1 VENDOR row `TestVendor`/TVD. Details in log v04-line-registration.
- GCP project "PhotoRpt" was created in session 02 before the redesign; it is unused now (tp may delete it).

## Needs Verification — after tp setup (main → qa)

- [x] qa: `tests/verify_day1.py` live run, session 03: 28/28 PASS, exit 0 (after a test-only fix: undefined `labels` in check_rpc).
- [ ] tp device gate, `docs/qa/day1-device-checklist.md`: LINE login inside LINE (auto) + from Safari + Chrome (Google login removed in v0.4); `me` correct; S1 camera or fallback + GPS fix; S7 persistence; Send results on each device
  - Results 2026-12-07, checked against EVENT_LOG / SESSIONS:
    - iPhone in LINE (UA confirmed), 07:52: LINE login PASS (`returning`, same user) · in-page camera FAIL (`NotAllowedError`) · native camera PASS (3024×4032, 5.5 MB) · GPS PASS (12–13 m).
    - iPhone, Safari view inside another app, 07:46, not logged in: in-page camera FAIL (same error) · native camera PASS · GPS PASS (2–3 m). Login from full Safari still to test.
    - Mac Chrome, 07:56: logged in on last night's session (login + persistence PASS) · in-page camera FAIL, **`policy: camera` = false** (the Apps Script page itself does not allow the camera; geolocation = true) · GPS no fix (position unavailable on the Mac; PC is not a capture device) · the "native camera" button opened a file picker and accepted an old image from Downloads.
    - iPhone in LINE: close with ✕ + reopen → still logged in, Home (tp). PASS on login persistence; S7 counter not read.
    - tp skipped Android (no device) and started the build. Still open, before the pilot: **Android** (does Capture open the camera directly or offer the gallery? GPS?), full Safari login, "Send results" for S7.
- [x] (live 22:00) second LINE login → same user_id, outcome `returning`, 1 USERS row.
- [ ] Live-only checks: runSetup + bootstrapAdmin refused for anonymous callers; a LINE name starting with `=` stays text; an `= + - @` string in an '@' column doesn't keep a visible apostrophe
- [x] (live) NOTIFY_LOG `user_pending` → `SKIPPED_NO_CONFIG` (Telegram props empty)
- [ ] Deferred by tp 2026-12-07 (no second LINE account for now): live register → approve / reject → LINE + email, and live report create / edit / renumber as a VENDOR. Until then these are tested offline only. Must be done before the pilot; the Wed 9 three-party run needs 3 accounts.
- [ ] Register → PENDING → Telegram admin notice; NEW/PENDING user calling a non-register RPC → `NotActive`

## Needs Decision — tp

- [ ] Q1–Q4 (OPEN_QUESTIONS): RFI sample, owner account D17, logos/project/contract no., pilot participants

- [ ] Masters (T12, 7 Dec), not blocking: is System/Package = "Pipeline" / "Station/Block Valve" (SiteLog work group) what the report header should show? Missing data, left blank: KP for BV, S and RA6MX sites, lat/lon for all sites, any station beyond H1–H5, BV5.8–BV5.20, RA6MX, S01–S19.

## Deferred (not acted on)

- qa LOWs (session 04): (1) with a contended lock, save + ensureFolder_ + its log can pass the client's 25 s timeout (Reports.gs:286); the report is saved, a create retry is safe, an update retry shows Conflict → Reload. (2) The "new number" warning also shows when the same station is typed differently ("BV 5.8"); the server keeps the number.

- Tooling: under Node v26, `node --check src/*.gs` fails with ERR_UNKNOWN_FILE_EXTENSION (a refusal over the file extension, not a syntax error). Session 03 checked syntax by copying to `.cjs`: all OK. Update the `done config` extra_steps/tools to do that (e.g. a `tools/nodecheck.sh`).

- SESSIONS.device_ua is always empty (qa, session 03: a gap, not design). createSession_ never writes it, and GAS exposes no request headers on the LINE callback. Decide: pass navigator.userAgent from the client (contract line + back), or document it as intentionally empty. Not blocking.
- Drive location (tp, 2026-12-06): project lives in `My Drive/5TP2C/PhotoRpt/` (Apps Script + Handoff folder + data via ROOT_FOLDER_ID). Relocation-ready: code opens folders/DB only by ID from Script Properties, so moving the folder within the same account needs no change. Moving to another account/Workspace (Q2) = copy + new IDs + new EXEC_URL, see Q2.
- Proposed hardening (not dispatched; needs tp go): Setup.gs refuses to create the Drive tree when `ROOT_FOLDER_ID` is unset, instead of falling back to My Drive root (self-enforcing; back + qa + redeploy).

- qa LOWs (session 02): cache `companyName_` lookups in `me()`; Setup COMPANIES seed uses bare setValues (re-seed only if the tab holds blank rows); server `Invalid` shows a generic field message; live check that `'`-guarded text shows no literal apostrophe (checklist V2/V3)

- Update `~/Downloads/gas-standard.md` with the 5 SiteLog resolutions (gas-spec v0.2 §8). Outside this project.
