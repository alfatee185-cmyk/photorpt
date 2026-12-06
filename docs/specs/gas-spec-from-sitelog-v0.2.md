---
supersedes: gas-spec-from-sitelog.md (v0.1, kept verbatim for history)
---

# PhotoRpt — GAS Spec Carried Over from SiteLog

Version: 0.2 — 6 Dec 2026
Status: **conventions baseline for the build.** Where this file and `photorpt-spec-v0.3.md` disagree on PhotoRpt design, the v0.3 spec wins (tp, 2026-12-06: "source of truth"). Each disagreement is listed in §11 so none of them gets resolved silently.

## Revision History

| Date | Ver | Change |
|---|---|---|
| 2026-12-06 | 0.2 | Checked v0.1 against spec v0.3, the global CLAUDE.md and the live `sitelog/src`. Fixed: the .html header needs `<!-- -->` and a REV-line format that matches SiteLog; web-app access must be `Anyone` (LINE users have no Google account); explicit `oauthScopes`; load-order gotcha; OAuth-callback URL hygiene. Retired: SiteLog's URL-is-auth/passcode model, the 1-min processor pattern, and §9 open questions (all answered by spec v0.3). Added the conflicts table (§11). |
| 2026-12-05 | 0.1 | Initial carry-over from SiteLog (claude.ai) |

Sources checked: v0.1 (pasted by tp 2026-12-06), `~/.claude/CLAUDE.md` GAS/clasp Standard, `sitelog/src/*` (`Main.gs`, `SheetConfig.gs`, `Dashboard.html`, `appsscript.json`), `~/Downloads/gas-standard.md` (2026-05-07, the generic doPost standard).

---

## 1. Coding rules (mandatory)

```
ES5 syntax       ALL code, .gs AND inline <script> in .html (spec v0.3 §3.1):
                 var, function(){}, string concat; no const/let, arrow,
                 template literals, for...of, class, async/await, spread,
                 default params. Promises/.then, IndexedDB, getUserMedia are
                 APIs, not syntax: OK in the client, feature-detected.
                 Server: UrlFetchApp, never fetch(). Runtime stays V8.
Header block     every .gs AND .html file (template §1.1). Bump REV every edit
Sheet I/O        read once with getDataRange().getValues(); write with batch
                 setValues(). Never loop getValue()/appendRow() per row.
                 Single-row appends under LockService use
                 sheet.getRange(lastRow+1,1,1,n).setValues([row])
Columns          never guess indices; COL constants from SheetConfig.gs
IDs              never hardcoded; runSetup() stores them in Script Properties
Deletes          tombstone only (deleted=TRUE), never delete rows
Errors           return {ok:false, err:'ErrName'} only; full detail goes to
                 EVENT_LOG / console.error, never to the client
Return shape     {ok:true, data} / {ok:false, err}
Concurrency      every read-modify-write of shared state (COUNTERS, status
                 transitions, SIGNATURES, USERS upsert) runs under
                 LockService.getScriptLock(), waitLock ≤ 10 s, try/finally release
Time             Script timezone Asia/Bangkok; store ISO-8601 with offset
                 (+07:00); never rely on Sheets' implicit date parsing
```

### 1.1 Header templates

`.gs`:

```javascript
// ═══════════════════════════════════════════════════════
// FILE    : Auth.gs
// PROJECT : PhotoRpt — GAS Backend
// REV     : 01
// DATE    : 06/12/2026 09:00
// AUTHOR  : tp
// SUMMARY : what this file does / what changed
// ───────────────────────────────────────────────────────
// REVISION HISTORY:
// Rev 01 | 06/12/2026 09:00 | Initial creation
// ═══════════════════════════════════════════════════════
```

`.html`: same fields inside an HTML comment as the **first thing in the file**, outside any `<script>`. Never put `//` comment lines in a `.html` file, not even in the header: outside a script they render as text, inside one they hit the `//` stripping bug (§5.3).

```html
<!--
  FILE    : App.html
  PROJECT : PhotoRpt — HtmlService client
  REV     : 01
  DATE    : 06/12/2026 09:00
  AUTHOR  : tp
  SUMMARY : ...
  REVISION HISTORY:
  Rev 01 | 06/12/2026 09:00 | Initial creation
-->
```

Inside `<script>` use only `/* ... */` comments.

## 2. Project structure (PhotoRpt)

```
appsscript.json    timeZone Asia/Bangkok · V8 · webapp {executeAs USER_DEPLOYING,
                   access ANYONE_ANONYMOUS} · explicit oauthScopes (§5.7)
Main.gs            doGet router (spec §3) · include() · render helpers
Setup.gs           runSetup(): idempotent bootstrap (§3)
SheetConfig.gs     SHEETS names, HEADERS, COL constants (0-based), getOrCreateSheet_()
Config.gs          Script Properties + CONFIG-sheet reader, memoized per execution
Utils.gs           uuid, ISO time, sha256Hex, hmac, ok_()/fail_(), withLock_()
EventLog.gs        logEvent_(actor, action, entity, entity_id, detail)
Auth.gs            LINE + Google code flow, sessions, guard_(token, roles)
Api.gs             public google.script.run endpoints: thin, always guard_ first
<Domain>.gs        Workflow.gs, Photos.gs, Pdf.gs, Notify.gs … (later days)
App.html           shell; partials pulled in with include('Name')
Client*.html       client JS partials (ClientRpc.html, ClientCamera.html …)
Css.html           styles
```

- Public server functions (callable from `google.script.run`) have **no trailing underscore**. Private helpers **end with `_`**, which hides them from `google.script.run`. Every public function's first line is `guard_(token, roles)`, except `ping`.
- A `.gs` file and an `.html` file cannot share a base name (`Pdf.gs` + `PdfView.html`, never `Pdf.html`).
- **Load order:** GAS evaluates files in an unspecified order. A top-level `var X = OTHER_FILE_CONST…` can be `undefined`. Top-level code holds only literals; anything derived goes inside a lazily called function (`function cols_(){…}`).

## 3. Setup.gs contract

`runSetup()` is idempotent and safe to re-run, and is run by tp from the editor (it needs interactive scope grants):

1. Create the spreadsheet `PhotoRpt-DB` if `DB_ID` is missing. Create every tab from `SHEETS`/`HEADERS`; if a tab exists, **verify the header row matches `HEADERS` exactly and report a mismatch, never rewrite it**.
2. Seed CONFIG defaults by key. A key already present is left alone. Seed reference tables only when they have zero data rows.
3. Create the Drive tree (spec §5.1) if a folder-ID property is missing.
4. Store every ID in Script Properties (`DB_ID`, `ROOT_FOLDER_ID`, `SYSTEM_FOLDER_ID`, `RFI_FOLDER_ID`, `REPORTS_FOLDER_ID`, …).
5. Create time-driven triggers if missing, matched by handler name, never duplicated.
6. Log a summary plus the list of **MANUAL Script Properties still empty** (spec/plan secrets: `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET`, `LINE_MSG_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY`, `SESSION_HMAC_SECRET`, `EXEC_URL`). It never prints the values.

## 4. Data patterns

Patterns carried over:

- **Audit layer.** Every mutation writes EVENT_LOG (actor, action, entity, id, ts, short detail). SIGNATURES is append-only. PDFs are never overwritten.
- **Flag, don't guess.** Uncertain values are stored and flagged, never dropped or forced. PhotoRpt uses `flag_reason` (PHOTOS: `clock_skew`, `low_gps_accuracy`, `no_gps`) and the unknown-location flag (spec §6.1).
- **Version tagging.** OCR rows record `ocr_engine`; add the prompt version to `ocr_raw` metadata.
- **CONFIG sheet** for tunables (`rfi_no_regex`, GPS accuracy threshold, skew threshold, Gemini daily ceiling, max photos).
- **API_USAGE** with a daily spend ceiling for Gemini.
- **Location normalization** (`KPnnn+mmm`, `BVx.y`, `Snn`, `Hnn`, un-anchored regex). Masters come from pipebook-service (spec §5.3). The recorded value is always the user's own text plus the normalized code.

Patterns **not** used in PhotoRpt (spec v0.3 decides otherwise, see §11):

- A 1-min trigger processor. PhotoRpt does heavy work inline or in a web-app execution, and keeps triggers for sweeps/retries only (spec §10.2, §11, §16.3).
- URL-is-auth / passcode gating (replaced by OAuth sessions, §7).
- Report-id-keyed photo folders (spec §5.1 keys by station/KP).
- `manual_override` / EDIT_LOG field diffs. Content is locked after submit, and EVENT_LOG covers DRAFT edits. Revisit if admin edits after submit are ever allowed.

## 5. Platform limitations (don't try to "fix" these in code)

1. **doPost can't read HTTP headers.** Not relevant: PhotoRpt has no webhook (spec §4.1).
2. **/exec answers with a 302 first.** Not relevant to inbound (no webhook). Still matters for curl: always `-L`.
3. **Inline `<script>` strips `//`** even inside strings. Write `"https:\/\/..."`, and never use `//` comments in `.html`.
4. **`.setXFrameOptionsMode(ALLOWALL)`** on every HtmlOutput, or `google.script.run` silently breaks. Content runs in a sandboxed iframe (`*.googleusercontent.com`, URL contains `/blank`). Top-level navigation needs `target="_top"` from a user tap.
5. **The `google.script.run` bridge may not be ready on first run.** Start RPCs on window `load`, with a 25 s client timeout and an error banner. Never chain on `Promise.allSettled` over raw RPCs.
6. **Link a GCP project on day 1** (plan pre-step 2) so `clasp logs` works. Debug routes, if ever needed, are temporary, guarded by `guard_(…, ['ADMIN'])`, and listed in HANDOFF until removed.
7. **Scopes:** declare `oauthScopes` explicitly in `appsscript.json` and authorize once by running `runSetup()` in the editor. Expected set: `spreadsheets`, `drive`, `script.external_request`, `script.scriptapp`, `presentations` (Day 4 PDF), `script.send_mail` (email fallback). A newly added scope needs a re-run in the editor before deploy, otherwise the web app throws an authorization error for every user.
8. **6-minute execution cap.** One PDF per execution (spec §16.3).
9. **Web-app URL query on return.** After the OAuth callback, the top window keeps `?code=…&state=…`. The client must clear it with `google.script.history.replace(null, {})`. Otherwise a refresh replays a spent code, and the server must answer that replay with "session expired, log in again", not a crash.
10. **CacheService:** values ≤ 100 KB, TTL ≤ 6 h, best-effort (it can evict early). A cache miss on OAuth `state` = login failed, so restart login cleanly. Sessions: the cache is a speed layer only, and the SESSIONS sheet is the truth.
11. **`allow="camera; geolocation"` on the sandbox iframe is set by Google, not by us.** Spec v0.3 §3.1 assumes it is there. Spike S1 verifies it per platform, and the `<input capture>` fallback is the guaranteed path.

## 6. Deploy & verify

```
clasp push        must print "Pushed N files". "Skipping push." = silent no-op
                  → clasp push --force. Never assume.
node --check      on every .gs before push (copy to *.js in a scratch dir)
clasp deploy --deploymentId <PINNED_ID> --description "..."
                  ONLY form allowed. A bare deploy mints a new /exec URL and
                  breaks both OAuth callbacks. Check `clasp deployments`
                  against .env's EXEC_URL before trusting any deploy.
Web app           Execute as: Me · Access: Anyone (ANYONE_ANONYMOUS)
                  NOT "Anyone with Google account": LINE-only users have none.
curl              always -L;  ?page=ping → {"ok":true,...}
After deploy      ping + a change-specific check; a bumped REV proves nothing
.env (gitignored) PHOTORPT_DEPLOYMENT_ID, PHOTORPT_EXEC_URL. Never cat/echo;
                  read via shell substitution
```

## 7. Security (PhotoRpt model, replaces SiteLog's URL-auth)

- Secrets only in Script Properties: the LINE Login secret, Messaging token, Google client secret, Gemini key and HMAC secret.
- Identity = LINE / Google OAuth code flow → server session token `uuid.hmac` (spec §4.4). The token lives in sandbox-iframe `localStorage` (S7 verifies), is sent as the first argument of every RPC, and is re-checked server-side (token + status + role + company scope) by `guard_` on every call.
- `state` and `nonce` are single-use. They live in CacheService for 10 min, are deleted when consumed, and their `L_`/`G_` prefix must match the provider.
- The QR is a locator, never a credential (spec §9.1).
- Error responses carry the error name only.

## 8. Conflicts in v0.1 between gas-standard.md and SiteLog

Unchanged from v0.1 (follow SiteLog on all five). Updating `gas-standard.md` itself stays outside this project and is deferred to tp.

| Topic | gas-standard.md | SiteLog (followed) |
|---|---|---|
| Execution limit | "30 seconds" | 6-minute cap |
| appendRow | "OK for normal use" | batch setValues |
| Error output | `err.message` | name/type only |
| Return shape | `{ok, error}` | `{ok, data}` / `{ok:false, err}` |
| Header scope | .gs only | .gs and .html |

## 9. v0.1 §9 open questions — all answered by spec v0.3

| v0.1 question | Answer (spec v0.3) |
|---|---|
| Ingestion: LINE group vs web form | In-app camera capture only, no gallery, no webhook (§7.1, §4.1) |
| Caption free vs LLM | Free text, required (§7.2). The LLM is used only for RFI OCR (§8) |
| Taxonomy | SiteLog WORK_TAXONOMY → MASTER_PKG (§5.3) |
| Location | pipebook-service KP/BV/S/H + device GPS (§5.3, §7.2) |
| Output | A4 PDF + print view (§10) |
| Separate project | Yes, no SiteLog link (§1, D19) |

## 10. Working rules carried over

- **RULE.md:** a file's claim about another file (supersedes / FINAL / RESOLVED) is not evidence. Open it and verify; report disagreements.
- **Docs model:** CLAUDE.md = navigation + living snapshot; history in `docs/working-logs/`; pending work only in `HANDOFF.md`; questions for tp in `docs/OPEN_QUESTIONS.md`; `done` per the global skill.
- Never overwrite files in `~/Downloads` or in Drive handoff folders (create-only).

## 11. Disagreements found (2026-12-06), with the resolution applied

| # | Topic | Source A | Source B | Applied |
|---|---|---|---|---|
| C1 | Client JS syntax | SiteLog `Dashboard.html` header: "modern syntax is fine client-side" | Spec v0.3 §3.1 + global CLAUDE.md: ES5 | ES5 (the spec wins; also safer for older LINE webviews) |
| C2 | Heavy work | v0.1 §4: 1-min trigger processor | Spec v0.3 §10.2/§11/§16.3: inline + web-app execution | Spec |
| C3 | Photo folder key | v0.1 §4: `{YYYY-MM}/{report_id}` (not location) | Spec v0.3 §5.1: `reports/{station_or_kp}/{YYYY-MM}/{report_no}` | Spec. Side effect logged as OPEN_QUESTIONS Q5 (Station/KP edited in DRAFT after the folder/number were allocated) |
| C4 | Auth model | v0.1 §7: URL = auth, passcode in sessionStorage | Spec v0.3 §4: OAuth + session token in localStorage | Spec |
| C5 | Web-app access | v0.1 §6: "Anyone (or Anyone with Google account)" | LINE-only vendors have no Google account | `Anyone` only |
| C6 | Doc paths | Spec/plan cite `specs/…` | tp's instruction: `docs/specs/…` | `docs/specs/`, `docs/plans/` |
