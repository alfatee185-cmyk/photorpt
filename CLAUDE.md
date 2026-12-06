# CLAUDE.md — PhotoRpt

Inspection photo-report web app for the 5TP2 gas pipeline project. Pure GAS (HtmlService) + Sheets + Drive, LINE login + self-registration + admin approval (no Google/GCP since spec v0.4), 3-party on-screen sign-off (Vendor/Sub → Sinopec → PTT/WTL), A4 PDF archive. Standalone: no link to SiteLog.

Read `RULE.md` first, every session.

## Navigation

| What | Where |
|---|---|
| Requirements & architecture (**source of truth**) | `docs/specs/photorpt-spec-v0.4.md` (v0.3 kept for history) |
| Day plan (pilot sprint Sun 6 → Fri 11 Dec 2026) | `docs/plans/photorpt-build-plan-v0.3.md` |
| GAS conventions (current) | `docs/specs/gas-spec-from-sitelog-v0.2.md` (v0.1 kept for history) |
| Pending work | `HANDOFF.md` |
| Questions waiting on tp | `docs/OPEN_QUESTIONS.md` |
| Session history | `docs/working-logs/index.md` |
| Session-start contract | `RULE.md` |
| GAS source (clasp rootDir) | `src/` (not yet created) |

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
drive_handoff_folder: none   # not set yet; ask tp for the PhotoRpt Drive handoff folder ID
snapshot_section:     Status snapshot
branch:               push current branch (main) to origin (GitHub photorpt repo)
extra_steps:          node --check on src/*.gs before commit
```

## Status snapshot

_Overwritten in place at each `done`._

- **Date:** 2026-12-06 (Day 1, Sun 6), session 01
- **Phase:** Day 1 code complete; live **blocked** on tp's manual setup (runSetup/owner authorization not done; `/exec` returns 403).
- **Apps Script:** project "PhotoRpt" (tp's account, D17 pilot). One pinned deployment, now at **@2** ("Day1 e17cf85"). ID/URL only in `.env`. `.clasp.json` has no projectId yet, so `clasp logs` doesn't work.
- **Code:** 15 files in `src/`: Main/Api/Auth/Notify/Setup/SheetConfig/Config/Utils/EventLog .gs + App/Css/ClientRpc/ClientApp/ClientSpikes .html. LINE + Google OAuth, sessions, guard_, Telegram admin notice, spikes S1/S7.
- **Tests:** `node tools/es5check.js`, `node tests/verify_backend.js` (30/30), `tests/verify_client.py` (49/49), `tests/verify_day1.py` (live; not run yet).
- **Contracts:** `docs/contracts/day1-interface.md` REV 03.
- **Day 1 gate:** not started (needs live).
