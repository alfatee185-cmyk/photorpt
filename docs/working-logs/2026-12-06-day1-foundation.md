---
tags:
  - working-log
date: 2026-12-06
session: 01
topic: day1-foundation
system: claude-code
status: blocked
linked: [docs/specs/photorpt-spec-v0.3.md, docs/plans/photorpt-build-plan-v0.3.md, docs/specs/gas-spec-from-sitelog-v0.2.md]
impl-ref: git:a8be7eb..e17cf85
---

# Day 1 — Foundation (setup, auth, app shell, spikes S1/S7)

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

---

## Context

Day 1 (Sun 6 Dec 2026) of the pilot sprint (plan v0.3). The repo was empty (`.git` only). The spec and plan v0.3 were in `~/Downloads`. `gas-spec-from-sitelog.md` existed only in claude.ai and was pasted by tp.

## Problem / Question

1. The source docs were not in the repo, and the GAS spec could not be found locally or on Drive.
2. There was no clasp project or pinned deployment (the plan's "Before day 1" steps 2–3 hadn't been done).
3. There was no way for the first ADMIN to get approved.

## Options / Analysis

| Question | Options | Chosen |
|---|---|---|
| GAS spec | wait / rewrite / use global CLAUDE.md | tp pasted v0.1 → kept verbatim + wrote v0.2 (tp: "read in detail then improve") |
| clasp project | tp creates / Claude creates | Claude created it (tp: ข) |
| First ADMIN | ADMIN_EMAILS property / first login wins / hand-edit sheet | ADMIN_EMAILS + Telegram notice to admin (tp: ก + telegram) |

## Decision & Rationale

> [!success] Decisions (2026-12-06, tp)
> - **D20** Admin notifications go via **Telegram** (Script Properties `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`). Day 1 events: `user_pending` (new user / invite applied) and `admin_first_login`. Not in spec v0.3; record it in the next spec revision.
> - **D21** ADMIN bootstrap: a Google login with a verified email listed in Script Property `ADMIN_EMAILS` → ADMIN/ACTIVE.
> - **D22** A login without an invite → USERS row `PENDING` with an empty role; the client shows a waiting page (default applied, tp didn't object).
> - **D23** The project runs as an **agent team** (back/front/qa/git, main = dispatcher, deploy slot = main). Recorded in CLAUDE.md `## team config`.
> - **D24** Invite URL is `?page=join&co=<company_id>&k=<key>`, not `c=` as in spec §3/§4.3. Apps Script reserves the `c` and `sid` query params, which can return 405 (found by back). Carry into the next spec revision.
> - Spec v0.3 wins on PhotoRpt design; conflicts with SiteLog/v0.1 are listed in gas-spec v0.2 §11 (C1–C6).

## Implementation

- Docs: CLAUDE.md, HANDOFF.md, RULE.md, tasks.md, docs/OPEN_QUESTIONS.md (Q1–Q5), docs/contracts/day1-interface.md, gas-spec v0.2
- clasp: `clasp create-script --type standalone` (`--type webapp` fails in clasp 3.3.0 with "Invalid container file type"). First `clasp push` printed "Skipping push." → `--force` → "Pushed 2 files". One deploy `@1` is the pinned one; ID/URL are in `.env` only.
- `tools/es5check.js`: an acorn ES5 parse gate for .gs + inline scripts, and a ban on `//` in .html. It already caught one real bug: the Write tool turned ` ` inside a regex into a raw U+2028 line terminator in `scriptJson_` → replaced with `String.fromCharCode`.
- Backend core (main): SheetConfig (21 tabs, lazy COL_), Config, Utils (api_/err_/lock/hash/batch I/O), EventLog, Setup (idempotent, header-mismatch report only), Auth (LINE + Google code flow, sessions, guard_).
- Team: T1 back (Notify/Api/Main router), T2 front (App shell + spikes), T3 qa (review + Playwright + device checklist).
- T1/T1b/T1c (back): Notify.gs (Telegram admin, NOTIFY_LOG), Api.gs (ping/me/logout/spikeReport), Main.gs router + include_; invite param `co`; reentrant withLock_ + self-locking appendRows_; formula-injection guard; TEXT_COLS '@' format (google_sub precision); runSetup editor-only + throws instead of recreating; session revoke marker + 5-min sheet recheck; invite fail-closed; TTL fallback; anon spikeReport cap. New scope `userinfo.email`.
- T2/T2b (front): App/Css/ClientRpc/ClientApp/ClientSpikes; spikes reachable from Login/Pending/Home; getUserMedia ideal 1920×1080; Open-in-browser keeps pending params.
- T3 (qa): review found 3 HIGH issues in main's core (all fixed in T1c); tests/verify_backend.js 30/30, tests/verify_client.py 40/40, tests/verify_day1.py (live, pending deploy); docs/qa/day1-device-checklist.md.
- qa LOWs: runSetup lock wait 30 s → fixed (Setup.gs Rev 03, 10 s); S1 stale gps err_code → fixed (ClientSpikes Rev 03). Open: any `= + - @` string written to an '@' text column may keep a literal apostrophe → live check (Day 2 phones too).
- Also in T1c: appendRows_ inserts rows past the grid end; logEvent_ returns true/false (EventLog Rev 02) so spikeReport returns ServerError when the row isn't written.
- `clasp push --force` → "Pushed 15 files" 08:17 (the first try printed "Skipping push.").
- Commits: T0 `a8be7eb` · T1 `64cc635` · T2 `68fe7be` · T3 `5696b6c` · T1d `e17cf85` (+ session `done` commit)
- Deploy: `clasp deploy --deploymentId <pinned>` → `@2` "Day1 e17cf85" 08:19; the pinned ID is unchanged (verified against `.env`).

## Result

> [!check] Result
> - Offline: qa PASS on every task. verify_backend.js 30/30, verify_client.py 49/49, es5check OK, node --check OK.
> - Live: **BLOCKED.** `?page=ping` → HTTP 403 with no redirect (Google "access denied" page), both before and after deploy @2. Evidence that owner authorization never happened: Drive has the "PhotoRpt" script but no `PhotoRpt-DB` spreadsheet and no `PhotoRpt` folder, both of which `runSetup` creates. `clasp logs` → "GCP project ID is not set" (no projectId in `.clasp.json`).
> - verify_day1.py (live) and the device gate were not run.

## Next Steps

- [ ] tp manual steps (GCP, LINE, Script Properties) then **run runSetup in the editor and accept the new `userinfo.email` scope BEFORE deploying this code** → then `clasp deploy --deploymentId <pinned>` → ping must return JSON
- [ ] Live checks: second Google login → same user_id, google_sub exact (no duplicate USERS row); runSetup accepted from the editor and refused for anonymous callers; `=`-prefixed LINE name stays text
- [ ] Day 1 gate on devices

## Lessons Learned

- Check for setup artifacts (DB spreadsheet / Drive folder) before deploying. A missing PhotoRpt-DB is a cheap, certain sign that runSetup and owner authorization never happened.
- The agent team found 3 HIGH bugs in main's own core before any deploy: google_sub precision, unguarded runSetup, revoke race. Reviewing before deploy is worth it.
- GAS reserves the `c` and `sid` query params. Never use them in routes.

- In clasp 3.3.0 `create-script --type webapp` is broken; use `standalone`. A web app is just a deployment config.
- The Write tool can turn `\uXXXX` escapes into raw characters; never write U+2028/2029 escapes literally, build them with `String.fromCharCode`.
