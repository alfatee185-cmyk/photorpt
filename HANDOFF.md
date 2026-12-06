# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`). Current log: `docs/working-logs/2026-12-06-v04-line-registration.md` (status: active, live since session 03). Spec v0.4 (session 02) replaces Google login + invites with LINE login + registration + approval.

## Needs Implementation — team (spec v0.4 rework, tasks T6–T9)

- [ ] Plan v0.4 (Mon 7 → Fri 11): invites void; add admin approval screen, companies, watchers, signer picking (D29), email notifications + quota guard (D31). Main writes it before Mon 7 work starts.

## tp setup (NO GCP since v0.4)

- [x] Live setup complete (session 03, 2026-12-06 22:07): LINE Login channel Published, Script Properties (7, incl. ROOT_FOLDER_ID), runSetup inside 5TP2C/PhotoRpt, tp = ADMIN via bootstrapAdmin, COMPANIES +1 VENDOR row `TestVendor`/TVD. Details in log v04-line-registration.
- GCP project "PhotoRpt" was created in session 02 before the redesign; it is unused now (tp may delete it).

## Needs Verification — after tp setup (main → qa)

- [x] qa: `tests/verify_day1.py` live run, session 03: 28/28 PASS, exit 0 (after a test-only fix: undefined `labels` in check_rpc).
- [ ] tp device gate, `docs/qa/day1-device-checklist.md`: LINE login inside LINE (auto) + from Safari + Chrome (Google login removed in v0.4); `me` correct; S1 camera or fallback + GPS fix; S7 persistence; Send results on each device
- [x] (live 22:00) second LINE login → same user_id, outcome `returning`, 1 USERS row.
- [ ] Live-only checks: runSetup + bootstrapAdmin refused for anonymous callers; a LINE name starting with `=` stays text; an `= + - @` string in an '@' column doesn't keep a visible apostrophe
- [x] (live) NOTIFY_LOG `user_pending` → `SKIPPED_NO_CONFIG` (Telegram props empty)
- [ ] Register → PENDING → Telegram admin notice; NEW/PENDING user calling a non-register RPC → `NotActive`

## Needs Decision — tp

- [ ] Q5 (docs/OPEN_QUESTIONS.md): Station/KP or Discipline edited in DRAFT after the Report No./folder are allocated. Needed before Mon 7 numbering.
- [ ] Q1–Q4 (OPEN_QUESTIONS): RFI sample, owner account D17, logos/project/contract no., pilot participants

## Deferred (not acted on)

- Tooling: under Node v26, `node --check src/*.gs` fails with ERR_UNKNOWN_FILE_EXTENSION (a refusal over the file extension, not a syntax error). Session 03 checked syntax by copying to `.cjs`: all OK. Update the `done config` extra_steps/tools to do that (e.g. a `tools/nodecheck.sh`).

- SESSIONS.device_ua is always empty (qa, session 03: a gap, not design). createSession_ never writes it, and GAS exposes no request headers on the LINE callback. Decide: pass navigator.userAgent from the client (contract line + back), or document it as intentionally empty. Not blocking.
- Question for plan v0.4: bootstrapAdmin sets role ADMIN, replacing OWNER (tp registered as PTT_WTL/PTT). Can an ADMIN also be picked as a PTT/WTL signer? Needs a decision before signer picking (D29).

- Drive location (tp, 2026-12-06): project lives in `My Drive/5TP2C/PhotoRpt/` (Apps Script + Handoff folder + data via ROOT_FOLDER_ID). Relocation-ready: code opens folders/DB only by ID from Script Properties, so moving the folder within the same account needs no change. Moving to another account/Workspace (Q2) = copy + new IDs + new EXEC_URL, see Q2.
- Proposed hardening (not dispatched; needs tp go): Setup.gs refuses to create the Drive tree when `ROOT_FOLDER_ID` is unset, instead of falling back to My Drive root (self-enforcing; back + qa + redeploy).

- qa LOWs (session 02): cache `companyName_` lookups in `me()`; Setup COMPANIES seed uses bare setValues (re-seed only if the tab holds blank rows); server `Invalid` shows a generic field message; live check that `'`-guarded text shows no literal apostrophe (checklist V2/V3)

- Update `~/Downloads/gas-standard.md` with the 5 SiteLog resolutions (gas-spec v0.2 §8). Outside this project.
- Day 2 (Mon 7) scope per plan v0.3 starts only after the Day 1 gate passes. Plan v0.3 Mon 7 items "invites (link + QR)" are void (D27); add: admin approval screen, companies, watchers; Tue/Wed: signer picking (D29), email notifications (D31). Plan v0.4 to be written by main before Mon 7.
