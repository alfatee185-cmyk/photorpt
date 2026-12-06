# PhotoRpt — GAS Spec Carried Over from SiteLog
 
Version: 0.1 — 5 Dec 2026
Purpose: GAS conventions, platform constraints and reusable patterns from **SiteLog (Site Activity Log)**, gathered so PhotoRpt starts on the same base. PhotoRpt-specific design is NOT decided here; see §9 for open questions.
 
Sources (Google Drive, read 2026-12-05):
- `sitelog-CLAUDE-final.md` (2026-09-05, sitelog @259)
- `site-activity-log-spec.md` v0.17 (2026-08-01)
- `gas-standard.md` (Yamane, generalized 2026-05-26), the cross-project base standard
- `RULE.md` (sitelog, 2026-07-21)
 
---
 
## 1. Coding rules (mandatory)
 
```
ES5 only         var, function(){}, string concat; no const/let, arrow
                 functions, template literals, for...of, async/await.
                 Use UrlFetchApp, not fetch()
Header block     every .gs AND .html file: FILE / PROJECT / REV / DATE /
                 AUTHOR / SUMMARY + REVISION HISTORY. Bump REV on every edit
Sheet I/O        read once with getDataRange().getValues(); write with batch
                 setValues(). Never loop getValue()/appendRow() per row
Columns          never guess indices; use COL constants from SheetConfig.gs
IDs              never hardcoded; runSetup() stores them in Script Properties
Deletes          tombstone only (deleted=TRUE), never delete rows
Errors           return error name/type only; no raw stack or str(e)
Return shape     {ok:true, data} / {ok:false, err}  (see §8 conflict)
```
 
Header template:
 
```javascript
// ═══════════════════════════════════════════════════════
// FILE    : {filename}.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : DD/MM/YYYY HH:MM
// AUTHOR  : tp
// SUMMARY : {what this file does / what changed}
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | DD/MM/YYYY HH:MM | Initial creation
// ═══════════════════════════════════════════════════════
```
 
## 2. Project structure (SiteLog pattern → PhotoRpt candidate)
 
```
Main.gs            doGet router (?page=...), doPost, jsonOut, admin dispatcher
                   (?action=admin&sub=<name>)
Setup.gs           runSetup(): idempotent bootstrap (§3)
SheetConfig.gs     sheet names, COL constants, HEADERS, getOrCreateSheet()
Config.gs          CONFIG sheet reader, memoized per execution
Utils.gs           shared helpers (date normalization etc.)
DriveStore.gs      photo storage to Drive (SiteLog: LINE Content API → Drive)
<Domain>Data.gs    read-only page queries + doGet render for <Page>.html
<Domain>Actions.gs passcode-gated mutating actions + EDIT_LOG writes
*.html             served pages (Leaflet/CDN allowed in served pages)
```
 
Naming gotcha: a .gs file and an .html file cannot share a base name (hence `DashboardData.gs` + `Dashboard.html`, not `Dashboard.gs`).
 
## 3. Setup.gs contract
 
`runSetup()` is idempotent and safe to re-run:
 
1. Create the spreadsheet if its ID property is missing; create/verify every tab and header.
2. Seed CONFIG defaults. Seed reference tables only if they have zero data rows, so a human-edited live table is never overwritten.
3. Create Drive folders if their properties are missing.
4. Store all IDs in Script Properties.
5. Create time-driven triggers if missing.
6. Log a summary plus the list of MANUAL properties still required.
 
## 4. Data patterns worth reusing
 
- **Raw/audit layer first.** Store every inbound item verbatim before any processing. Processing is re-runnable from it.
- **Fast ack, heavy work in a trigger.** Webhook/doPost writes raw and returns; a 1-min time-driven processor does the rest, guarded by LockService, with a per-run time budget and attempt cap.
- **Parent/child model.** Report (parent) → items (children) → location links. One report can link many locations.
- **Photo storage:** `/{root}/{YYYY-MM}/{report_id}/{seq}.jpg`. Key by report_id, not location. Photo and video URLs live in separate JSON-array columns.
- **"Flag it, don't guess."** Uncertain values are stored and flagged via `needs_review` + `review_reason`; never discarded or silently forced.
- **Manual lock.** Any human edit sets `manual_override=TRUE`; backfills skip those rows.
- **EDIT_LOG audit trail:** report_id, field, old, new, edited_by, ts.
- **Version tagging:** each derived row records which logic/prompt version produced it (SiteLog: `extraction_version`, `extraction_engine`).
- **CONFIG sheet** for anything tunable without redeploying (status colors, windows, ceilings).
- **Caption extraction (if PhotoRpt uses an LLM):** engine set in CONFIG (gemini primary / haiku fallback), daily spend ceiling, API_USAGE_LOG. Bilingual TH/EN prompt that returns JSON only, validated server-side, with an EXTRACTION_TESTS regression tab.
- **Photo GPS-overlay fallback:** a vision pass that reads date, DMS coordinates and Thai address burned into GPS-camera photos. Stored as `location_type='gps_photo'`, always review-flagged.
- **Location normalization** (5TP2 shorthand): `KPnnn+mmm`, `BVx.y`, `Snn` sales tap, `Hnn` hydro-test site. Un-anchored regex. Coordinates come from **pipebook-service** over HTTP (`action=api&sub=resolve`). Recorded `location_ref` is always the inspector's own text; Pipe Book only supplies lat/lon.
 
## 5. Platform limitations (don't try to "fix" these in code)
 
1. **doPost can't read HTTP headers.** Webhook signature checks (e.g. X-Line-Signature) are impossible in pure GAS.
2. **/exec always responds with a 302 first.** Webhook senders like LINE treat this as failure, so a **Cloudflare Worker proxy** that follows the redirect is required.
3. **Inline `<script>` strips `//`** even inside strings. Write URLs as `"https:\/\/..."` in HtmlService JS.
4. **HtmlService pages need `.setXFrameOptionsMode(ALLOWALL)`**, or `google.script.run` silently breaks while the page still paints. Real content sits in a nested iframe whose URL contains `/blank`.
5. **The `google.script.run` bridge may not be ready on first script run.** Start RPCs on window `load`, with a hard client timeout (SiteLog: 25s) that shows an error banner. `Promise.allSettled` never settles if one RPC hangs.
6. **No GCP project linked = no `clasp logs` / `clasp run`.** Diagnose with temporary passcode-gated debug routes, then remove them. (Better: link a GCP project for PhotoRpt on day 1.)
7. **Scopes:** each Google service needs its own grant. DriveApp.createFile 403'd until the separate `drive` scope was authorized by running a function that actually touches DriveApp.
8. **LINE's group "Album" feature produces no webhook events and has no API.** Only photos sent directly into the chat reach a bot. (Relevant if PhotoRpt ingests from LINE.)
9. **Execution cap:** bulk jobs must be batched under GAS's 6-minute limit.
 
## 6. Deploy & verify
 
```
clasp push        must print "Pushed N files". "Skipping push." = silent no-op;
                  re-run with: clasp push --force
clasp deploy --deploymentId <pinned-id> --description "..."
                  always reuse the SAME deployment ID; a bare deploy makes a new /exec URL
Web app           Execute as: Me · Access: Anyone (or Anyone with Google account)
curl              always -L;  ping → {"ok":true}
After deploy      ping + a change-specific check (a new field is really present);
                  a bumped version number alone proves nothing
.env              <PROJECT>_GAS_URL, passcode. Never cat/echo it
```
 
## 7. Security
 
- Secrets live only in Script Properties (API keys, passcodes, service URLs).
- Viewing pages: the URL is the auth. Edit/admin is passcode-gated and **re-validated server-side on every mutating call**, not just hidden in the UI.
- Passcode is cached in `sessionStorage`, so one prompt covers the whole tab.
- No commercial or contract data in a URL-auth system.
 
## 8. Conflicts between sources (decide before building)
 
| Topic | gas-standard.md | SiteLog (newer, battle-tested) |
|---|---|---|
| Execution limit | "30 seconds" | 6-minute cap (actual GAS limit) |
| appendRow | "OK for normal use" | never loop appendRow; batch setValues |
| Error output | returns `err.message` | error name/type only |
| Return shape | `{ok, error}` | tp's convention `{ok, data, err}` |
| Header scope | .gs only | .gs and .html |
 
Recommendation: follow SiteLog on all five, and update gas-standard.md after confirming.
 
## 9. Open questions for PhotoRpt
 
- [ ] Ingestion: LINE group (reuse proxy + webhook), a web upload form, or both?
- [ ] Caption: free text only, or LLM-structured (date / location / activity)?
- [ ] Classification: reuse the 5TP2 WORK_TAXONOMY (Phase › WorkGroup › Discipline › SubGroup › Activity)?
- [ ] Location: link to pipebook-service KP/BV/S/H, GPS-overlay only, or none?
- [ ] Output: gallery page, printable photo report (PDF/PNG capture like the DOEB dashboard), or both?
- [ ] Separate Sheet/Drive/GAS project (SiteLog's standalone rule), or read SiteLog's existing SiteActivityLog-Photos?
 
## 10. Working rules carried over
 
- **RULE.md:** a file's claim about another file (supersedes / FINAL / RESOLVED) is not evidence. Open it and verify; report disagreements.
- **Docs model:** CLAUDE.md is a living snapshot overwritten in place; history goes in `docs/working-logs/`; pending work only in `HANDOFF.md`; user questions in `docs/OPEN_QUESTIONS.md`; `done` = log → index → handoff → snapshot → git → Drive push.
- **Drive handoff folders are create-only;** never overwrite files in `~/Downloads`.
