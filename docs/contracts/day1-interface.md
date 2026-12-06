# Day 1 interface contract (back ↔ front) — owned by main

REV 03 · 2026-12-06. (REV 03: spikes reachable from Login/Pending; getUserMedia ideal 1920×1080; Open-in-browser keeps pending params. REV 02: invite URL param `c`→`co` because Apps Script reserves `c`/`sid`; `include`→`include_`.) Change only through main; both sides build against this.

## Server render (Main.gs → App.html)

`doGet(e)` routes (spec §3):

| Condition | Result |
|---|---|
| `page=ping` | ContentService JSON `{"ok":true,"data":{"app":"PhotoRpt","ts":iso,"rev":"Main.gs@NN"}}` |
| `state` present (with `code` or `error`) | `handleOAuthCallback_(e.parameter)` (Auth.gs, exists) → render App with `boot.token`, `boot.user`, `boot.pending`; on a thrown error render App with `boot.login_error = e.name` (LoginExpired / LoginCancelled / LoginFailed / ServerError) |
| `r` + `q` | render App with `boot.pending = {r, q}` |
| `page=join` + `co` + `k` | render App with `boot.pending = {c: co, k}` (URL uses `co` because GAS reserves `c` and `sid`; internal name stays `c`) |
| anything else (incl. `openExternalBrowser=1`) | render App, empty pending |

Render: `HtmlService.createTemplateFromFile('App')`, set `t.bootJson = scriptJson_(boot)` (Utils.gs; escapes `<` and `/`), `.evaluate().setTitle('PhotoRpt').setXFrameOptionsMode(ALLOWALL).addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover')`.
`include_(name)` → `HtmlService.createHtmlOutputFromFile(name).getContent()`.

`boot` object (always present keys):
```
{ exec_url: String,            // Script Property EXEC_URL ('' if unset)
  token: String|'',            // only right after an OAuth callback
  user: Object|null,           // publicUser_ shape (below), only after callback
  pending: {r,q,c,k subset},
  login_error: String|'' }
```

App.html: `<script>var BOOT = <?!= bootJson ?>;</script>` then the client partials via `<?!= include_('ClientRpc') ?>` etc.

## RPC endpoints (google.script.run)

All return `{ok:true,data}` or `{ok:false,err:'Name'}`. Token is ALWAYS the first arg, except `authStart`.

| fn | args | guard | data |
|---|---|---|---|
| `ping(token, data)` | token may be '' | none | `{ts}` |
| `authStart(data)` | `{provider:'L'|'G', pending:{r,q,c,k}}` | none (exists in Auth.gs) | `{url, ttl_s}` |
| `me(token, data)` | — | `'ANY'` | publicUser_: `{user_id, auth_provider, display_name, full_name, position, email, role, company_id, status, line_friend:bool}` |
| `logout(token, data)` | — | `'ANY'` | `null` (session revoked) |
| `spikeReport(token, data)` | `{spike:'S1'|'S7', ua, results:{...}}` | token optional: valid → actor=user_id, else actor='anon' | `null`; writes EVENT_LOG action `spike_S1`/`spike_S7`, detail JSON ≤2000 chars |

Error names the client must handle: `NoSession`, `SessionExpired` → clear stored token, show Login. `NotActive` → Pending view. `Timeout` (client-side, 25 s) / `ServerError` / others → error banner.

## Client behaviour

- ES5 syntax only, `/* */` comments only, never a literal `//` anywhere in .html (`node tools/es5check.js` must pass).
- Start everything on `window.addEventListener('load', …)`.
- Token storage key `photorpt.token` in `localStorage`; if localStorage throws, fall back to in-memory and show it in the S7 diagnostics.
- If `BOOT.token`: store it, then `google.script.history.replace(null, {}, '')` to drop `?code=&state=` from the top URL.
- Views: **Login** (LINE button; Google button hidden inside the LINE in-app browser (UA contains ` Line/`), replaced by an "Open in browser" link to `BOOT.exec_url + '?openExternalBrowser=1'`, `target="_top"`); **Pending** ("waiting for admin approval", shows display_name, role or "no invite"); **Home** (me card, Logout, links to Spike S1 / Spike S7); **Spike S1**; **Spike S7**; global error banner.
- Login button = `<a target="_top">` whose href is fetched with `authStart` on load and refreshed every 8 min (state TTL 10 min). The tap navigates; never navigate programmatically.
- `BOOT.login_error` → show a message on Login (LoginExpired: "Login link expired, try again"; LoginCancelled; LoginFailed).
- English only.

## REV 03 additions

- Spike S1 / S7 buttons are reachable from **Login, Pending and Home**. The device gate must run before anyone is approved, including inside LINE where Google is hidden. `spikeReport` already accepts anon.
- getUserMedia constraints: `{facingMode:{ideal:'environment'}, width:{ideal:1920}, height:{ideal:1080}}`. Capture only downscales to the 1600 px long edge, never upscales. S1 reports the actual track resolution.
- "Open in browser" link = `BOOT.exec_url + '?openExternalBrowser=1'` + the pending params re-encoded: `&page=join&co=<c>&k=<k>` or `&r=<r>&q=<q>`.
- spikeReport returns `ServerError` when the EVENT_LOG row could not be written (approved T1c). appendRows_ inserts rows past the sheet grid end.
