# CLAUDE.md — PhotoRpt

Inspection photo-report web app for the 5TP2 gas pipeline project. Pure GAS (HtmlService) + Sheets + Drive, LINE login + self-registration + admin approval (no Google/GCP since spec v0.4), 3-party on-screen sign-off (Vendor/Sub → Sinopec → PTT/WTL), A4 PDF archive. Standalone: no link to SiteLog.

Read `RULE.md` first, every session.

## Navigation

| What | Where |
|---|---|
| Requirements & architecture (**source of truth**) | `docs/specs/photorpt-spec-v0.7.md` (older versions kept for history) |
| Day plan (pilot sprint Sun 6 → Fri 11 Dec 2026) | `docs/plans/photorpt-build-plan-v0.6.md` (older versions kept for history) |
| GAS conventions (current) | `docs/specs/gas-spec-from-sitelog-v0.2.md` (v0.1 kept for history) |
| Pending work | `HANDOFF.md` |
| Questions waiting on tp | `docs/OPEN_QUESTIONS.md` |
| Session history | `docs/working-logs/index.md` |
| Session-start contract | `RULE.md` |
| GAS source (clasp rootDir) | `src/` |

## Hard rules (project)

```
ES5 syntax in .gs AND inline <script>        gas-spec v0.2 §1
REV header on every .gs/.html; bump each edit gas-spec v0.2 §1.1
COL constants only (SheetConfig.gs)           tombstone deletes only
node --check before every push
clasp push → must print "Pushed N files", else clasp push --force
clasp deploy --deploymentId <PINNED_ID>       ONLY form. EXEC_URL = LINE OAuth
                                              callback; must never change
curl -L; ping after every deploy + change-specific check
Secrets: Script Properties / gitignored .env only; never cat/echo
Public RPC fns: guard_(token, roles) first line; private helpers end in _
```

## team config

Agent team is the standing rule for this project (tp, 2026-12-06). Roster: `back`, `front`, `qa`, `git` (global). Main = dispatcher, owns `tasks.md`, `HANDOFF.md`, `docs/working-logs/index.md`, `CLAUDE.md`, `docs/contracts/*`, `docs/specs/*`, `docs/OPEN_QUESTIONS.md`.

```
back    src/*.gs, src/appsscript.json
front   src/*.html
qa      tests/*, docs/qa/*   (reviews everything, fixes nothing)
git     all git write commands; one commit per task; push once a remote exists
```

- **Deploy slot: main only.** `clasp push` ships ALL of `src/`, so teammates never push/deploy. Main pushes after qa PASS, when no teammate has a half-done edit in `src/`.
- Cross-role interfaces live in `docs/contracts/`; a change goes through main.
- QA checklist: `docs/qa/` (device gate per day) + `tests/verify_*.py` (headless Playwright, `/Users/tp/miniconda3/bin/python3`).
- Hard rules: ES5 + no `//` in .html (`node tools/es5check.js` must pass); REV header bump on every edit; COL_ constants only; never print EXEC_URL / deployment id / secrets (read `.env` via shell substitution).

## done config

```
drive_handoff_folder: 1jIf0bay3txaiziLd1ksXSh5y4HjGNg2Z   # My Drive / 5TP2C / PhotoRpt / "5TP2C PhotoRpt - Handoff" (created 2026-12-06; moved there with the Apps Script 2026-12-06). Upload raw .md (no Google Doc conversion), name <file>_<YYYY-MM-DD>.md; same-day re-upload → _vN + supersedes: note
snapshot_section:     Status snapshot
branch:               push current branch (main) to origin (GitHub photorpt repo)
extra_steps:          node --check on src/*.gs before commit
```

## Status snapshot

_Overwritten in place at each `done`._

- **Date:** 2026-12-12 (Sat 12), session 08 (resumed to 95%: **@10** live = admin alerts by LINE, PDF poll fix, new PDF layout; A hash_mismatch HIGH open, `testHashWhy` ready)
- **Phase:** Spec **v0.7**, plan **v0.6** (pilot planned Mon 14 Dec; Fri 11 day not done: Android, rich menu, pilot users). Live = **@9**: everything up to @8 + edit code by LINE first (mail only as backup), "If the link does not open…" line on every email, channel per name in the code-sent panel (contract `day6-interface.md` REV 01, qa PASS offline, not tried on a phone). 1-page Thai quick guide `docs/guide/quick-guide-v0.1.md`. `TestTools.gs` still in (removed before the pilot). One-person run `docs/qa/day5-device-checklist.md`: S1–3.8 PASS 9 Dec, resume at 4.1 (`testPtt`); tp's 11 Dec testing not yet read from the sheet. Device gate open: photos waiting to upload are lost when LINE is fully closed. tp = the only user, now Sinopec role via the test switch; `testEnd()` makes tp ADMIN again. Before the pilot: Android test + more LINE accounts.
- **Drive:** everything under `My Drive/5TP2C/PhotoRpt/` (Apps Script, Handoff folder, `_system/PhotoRpt-DB`, `_system/PhotoRpt-A4` = blank page for the PDF, `reports`, `_rfi`). Script Property `ROOT_FOLDER_ID` points there; code uses IDs only, so moving the folder needs no change.
- **Apps Script:** project "PhotoRpt" (tp's account, D17 pilot). One pinned deployment at **@10** ("Admin alerts by LINE, PDF poll fix, new PDF layout"). ID/URL only in `.env` (`PHOTORPT_DEPLOYMENT_ID`, `PHOTORPT_EXEC_URL`). `clasp logs` unavailable (use the editor's Executions page).
- **LINE:** provider `PhotoRpt`; OA `5tp.photo-rpt` (Messaging API, no webhook, Chat off); Login channel `PhotoRpt Login` Published, callback = EXEC_URL.
- **DB:** 18 tabs. MASTER_LOC 38, MASTER_PKG 283. COMPANIES = Sinopec, PTT, WTL, `TestVendor`, `QA Vendor` (test). Telegram/Gemini props empty (Telegram notices → SKIPPED_NO_CONFIG).
- **Camera:** the Apps Script page blocks `getUserMedia`; use `<input capture>` on phone/tablet only (D40). Works on iPhone in LINE.
- **Code:** 35 files in `src/`.
- **Tests:** `node tools/es5check.js`; `tests/verify_backend.js` (159), `verify_day2_backend.js` (366), `verify_day3_backend.js` (329), `verify_day4_backend.js` (505), `verify_day5_backend.js` (321), `verify_client.py` (114), `verify_day2_client.py` (197), `verify_day3_client.py` (283), `verify_day4_client.py` (365), `verify_day5_client.py` (341), `verify_day6_backend.js` (56), `verify_day6_client.py` (27); live: `verify_day1.py` (28).
- **Contracts:** `docs/contracts/day1-interface.md` REV 04 + `day2-interface.md` REV 03 + `day3-interface.md` REV 02 + `day4-interface.md` REV 05 + `day5-interface.md` REV 05 + `day6-interface.md` REV 01.
