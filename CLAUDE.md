# CLAUDE.md — PhotoRpt

Inspection photo-report web app for the 5TP2 gas pipeline project. Pure GAS (HtmlService) + Sheets + Drive, LINE login + self-registration + admin approval (no Google/GCP since spec v0.4), 3-party on-screen sign-off (Vendor/Sub → Sinopec → PTT/WTL), A4 PDF archive. Standalone: no link to SiteLog.

Read `RULE.md` first, every session.

## Navigation

| What | Where |
|---|---|
| Requirements & architecture (**source of truth**) | `docs/specs/photorpt-spec-v0.7.md` (older versions kept for history) |
| Plan (pilot + after pilot) | `docs/plans/photorpt-build-plan-v0.7.md` (older versions kept for history) |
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

- **Date:** 2026-12-12 (Sat 12), session 10 (@13 deployed 19:47)
- **Phase:** Spec **v0.7**, plan **v0.7**, contract day7 REV 07. Pilot Mon 14 Dec **only where there is signal** (waiting photos are lost when Safari / LINE is fully closed); after that our own web address + premium UX. Live = **@13**: LINE links open Safari / Chrome, banner inside LINE, new PDF look (accepted by tp), read retry, upload warning card (approved by tp), test buttons hidden, list screens line up on a computer. New desktop look + RFI closure dashboard = mockup `docs/design/desktop-mockup-v0.3.html`, with tp. iPhone run: I1–I4, I7, I8, I12–I14 PASS, I16 + I18 FAIL. Android not tested (no phone). `TestTools.gs` still in (removed before the pilot); `testEnd()` makes tp ADMIN again.
- **Drive:** everything under `My Drive/5TP2C/PhotoRpt/` (Apps Script, Handoff folder, `_system/PhotoRpt-DB`, `_system/PhotoRpt-A4` = blank page for the PDF, `reports`, `_rfi`). Script Property `ROOT_FOLDER_ID` points there; code uses IDs only, so moving the folder needs no change.
- **Apps Script:** project "PhotoRpt" (tp's account, D17 pilot). One pinned deployment at **@13** ("Day 7c: test buttons hidden, list screens line up on a computer"). ID/URL only in `.env` (`PHOTORPT_DEPLOYMENT_ID`, `PHOTORPT_EXEC_URL`). `clasp logs` unavailable (use the editor's Executions page).
- **LINE:** provider `PhotoRpt`; OA `5tp.photo-rpt` (Messaging API, no webhook, Chat off); Login channel `PhotoRpt Login` Published, callback = EXEC_URL.
- **DB:** 18 tabs. MASTER_LOC 38, MASTER_PKG 283. COMPANIES = Sinopec, PTT, WTL, `TestVendor`, `QA Vendor` (test). Telegram/Gemini props empty (Telegram notices → SKIPPED_NO_CONFIG).
- **Camera:** the Apps Script page blocks `getUserMedia`; use `<input capture>` on phone/tablet only (D40). Works on iPhone in LINE.
- **Code:** 35 files in `src/`.
- **Tests:** `node tools/es5check.js`; backend `tests/verify_backend.js` (159), `verify_day2_backend.js` (366), `day3` (329), `day4` (505), `day5` (340), `day6` (83), `day7` (59), `verify_day7_pdf.js` (177) + `verify_day7_pdf_png.py`; client `verify_client.py` (115), `verify_day2_client.py` (197), `day3` (283), `day4` (365), `day5` (339), `day6` (69), `day7` (123), `verify_day7_retry.py` (39), `verify_day7_warning.py` (297), `verify_day7_edges.py` (253); live: `verify_day1.py` (28).
- **Contracts:** `docs/contracts/day1-interface.md` REV 04 + `day2-interface.md` REV 03 + `day3-interface.md` REV 02 + `day4-interface.md` REV 05 + `day5-interface.md` REV 05 + `day6-interface.md` REV 03 + `day7-interface.md` REV 07.
