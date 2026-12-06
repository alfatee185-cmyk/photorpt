# Day 1 interface contract (back ↔ front) — owned by main

REV 04 · 2026-12-06. Change only through main; both sides build against this.
- **REV 04 (spec v0.4, D25–D33):** LINE login only (Google removed); invites removed (`page=join`, `co`/`k`, INVITES); new status `NEW` → **Register** view → `userRegister`; `companyList`; editor-only `bootstrapAdmin()`. Everything else from REV 03 stays.
- REV 03: spikes reachable from Login/Pending; getUserMedia ideal 1920×1080; Open-in-browser keeps pending params. REV 02: invite param `c`→`co`; `include`→`include_`.

## Server render (Main.gs → App.html)

`doGet(e)` routes (spec v0.4 §3):

| Condition | Result |
|---|---|
| `page=ping` | ContentService JSON `{"ok":true,"data":{"app":"PhotoRpt","ts":iso,"rev":"Main.gs@NN"}}` |
| `state` present (with `code` or `error`) | `handleOAuthCallback_(e.parameter)` (LINE only; a `state` not starting `L_` → `LoginFailed`) → render App with `boot.token`, `boot.user`, `boot.pending`; on a thrown error render App with `boot.login_error = e.name` (LoginExpired / LoginCancelled / LoginFailed / ServerError) |
| `r` + `q` | render App with `boot.pending = {r, q}` |
| anything else (incl. `openExternalBrowser=1`, and a stale `page=join` link) | render App, empty pending |

Render unchanged from REV 03: `createTemplateFromFile('App')`, `t.bootJson = scriptJson_(boot)`, `setXFrameOptionsMode(ALLOWALL)`, viewport meta. `include_(name)` unchanged.

`boot` object (always present keys):
```
{ exec_url: String,            // Script Property EXEC_URL ('' if unset)
  token: String|'',            // only right after an OAuth callback
  user: Object|null,           // publicUser_ shape (below), only after callback
  pending: {r,q subset},
  login_error: String|'' }
```

## USERS / status (spec v0.4 §4.3, §5.3)

USERS columns: `user_id · line_user_id · display_name · full_name · position · party · role · company_id · email · phone · status · line_friend · notify_pref · created_at · registered_at · approved_at · approved_by · deleted`. Removed: `auth_provider`, `google_sub`. INVITES sheet removed. COMPANIES columns unchanged. The pilot DB is not created yet → no migration; Setup builds the new schema.

| status | set by | client view |
|---|---|---|
| `NEW` | first LINE login (role '') | **Register** |
| `PENDING` | `userRegister` | **Waiting** (shows the submitted details + Edit → Register prefilled) |
| `ACTIVE` | ADMIN approve / `bootstrapAdmin()` | Home |
| `REJECTED`, `DISABLED` | ADMIN | **Not approved** (Logout only) |

Party → role: `VENDOR`→`VENDOR`, `SINOPEC`→`CONTRACTOR`, `PTT_WTL`→`OWNER`. COMPANIES.party uses the role names (VENDOR / CONTRACTOR / OWNER).

Setup seeds COMPANIES once (if empty): `Sinopec` (CONTRACTOR), `PTT` (OWNER), `WTL` (OWNER), status ACTIVE, created_by `setup`.

## RPC endpoints (google.script.run)

All return `{ok:true,data}` or `{ok:false,err:'Name'}`. Token is ALWAYS the first arg, except `authStart`.

| fn | args | guard | data |
|---|---|---|---|
| `ping(token, data)` | token may be '' | none | `{ts}` |
| `authStart(data)` | `{pending:{r,q}}` (provider removed; `provider` other than absent/'L' → `BadRequest`) | none | `{url, ttl_s}` |
| `me(token, data)` | — | any valid session, any status | publicUser_: `{user_id, display_name, full_name, position, party, role, company_id, company_name, email, phone, status, line_friend:bool}` |
| `logout(token, data)` | — | any valid session | `null` |
| `companyList(token, data)` | `{party?: 'VENDOR'|'SINOPEC'|'PTT_WTL'}` | any valid session, any status | `[{company_id, company_name, party}]` ACTIVE, not deleted, sorted by name; filtered when `party` given |
| `userRegister(token, data)` | `{full_name, position, party, company_id, email, phone}` | session with status `NEW` or `PENDING` (else `Forbidden`) | publicUser_ after save; status → `PENDING`, `registered_at` set |
| `spikeReport(token, data)` | unchanged from REV 03 | token optional | `null` |

`userRegister` validation (server is the authority; client mirrors it) → `err:'Invalid'` with `detail` = first bad field name:
- every field required; trimmed; `full_name`, `position` ≤ 100 chars
- `party` ∈ VENDOR / SINOPEC / PTT_WTL; `company_id` ACTIVE in COMPANIES and its party = the mapped role
- `email` matches `^[^\s@]+@[^\s@]+\.[^\s@]+$`, stored lower-case
- `phone`: strip spaces/dashes; `^0\d{9}$` or `^\+66\d{9}$`; stored as text
- all strings go through the formula-injection guard (`cellSafe_`)
- first transition NEW→PENDING sends the admin notice (Telegram `user_pending`: full_name, position, party, company_name, email). An edit while PENDING does not re-notify; it writes EVENT_LOG `user_register_edit`.

`bootstrapAdmin()` — Apps Script **editor only** (`isEditorCall_()`, same as `runSetup`); not an RPC. Under lock: if any ACTIVE ADMIN exists → throw `AdminExists`. Candidates = users with status NEW/PENDING and `email` in `ADMIN_EMAILS`. Exactly one → role ADMIN, status ACTIVE, approved_by `bootstrapAdmin`, approved_at now, EVENT_LOG `admin_bootstrap`, `Logger.log` its display_name + full_name. Zero or more than one → throw, change nothing. The old Google-email auto-ADMIN path is removed.

**REV 04 clarifications (main, after T6):**
- Envelope: `Invalid` is the only error that carries a field: `{ok:false, err:'Invalid', detail:'<field>'}`.
- A tombstoned user (`deleted=TRUE`) → `LoginFailed` at login; an existing session → `NoSession`.
- `companyList` with an unknown `party` → `BadRequest`. `bootstrapAdmin` errors: `AdminExists`, `NoCandidate`, `MultipleCandidates`.
- SESSIONS keeps its `auth_provider` column (always 'LINE').
- USERS.party and `me().party` hold the **role name** (VENDOR / CONTRACTOR / OWNER); the form values SINOPEC / PTT_WTL exist only in the `userRegister` input. Client maps both.
- Phone is stored normalized as `0XXXXXXXXX` (`+66XXXXXXXXX` → `0XXXXXXXXX`), so it never starts with `+` and never picks up the formula-guard apostrophe.

Error names the client must handle: `NoSession`, `SessionExpired` → clear stored token, show Login. `NotActive` → route by `me().status` (Register / Waiting / Not approved). `Invalid` → field message on the Register form. `Timeout` (client 25 s) / `ServerError` / others → error banner.

## Client behaviour

- ES5 only, `/* */` comments only, never a literal `//` anywhere in .html (`node tools/es5check.js` must pass). Start on `window` `load`.
- Token key `photorpt.token` in `localStorage` (in-memory fallback). If `BOOT.token`: store, then `google.script.history.replace(null, {}, '')`.
- After login/boot: call `me` and route on `status` (table above).
- **Login view:** the LINE button only. No Google button, no "Open in browser" link (LINE Login works in every browser). Button = `<a target="_top">`, href from `authStart` on load, refreshed every 8 min; the tap navigates.
- **Register view:** heading "Register"; fields Full name, Position, Party (3 radio buttons: Vendor / Subcontractor · Sinopec · PTT / WTL), Company (select, reloaded via `companyList({party})` when Party changes; empty list → "Company not listed? Contact admin."), Email (`type=email`), Phone (`type=tel`). Submit disabled while saving; field errors inline. Success → Waiting view.
- **Waiting view:** "Waiting for admin approval" + the submitted details + [Edit] (Register prefilled) + Logout.
- **Not approved view:** message + Logout.
- **Home:** me card (full name, position, party, company) + Logout + spike links.
- Spike S1/S7 buttons reachable from Login, Register, Waiting and Home (REV 03 rule kept).
- `BOOT.login_error` messages unchanged. English only.
