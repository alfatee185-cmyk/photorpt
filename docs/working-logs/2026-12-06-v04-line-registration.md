---
tags:
  - working-log
date: 2026-12-06
session: 02-03
topic: v04-line-registration
system: claude-code
status: active
linked: [2026-12-06-day1-foundation]
impl-ref: git:3cb5911..pending
---

# Spec v0.4: LINE-only login, self-registration, named signers, watchers

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

---

## Context

Session 02 started with the live app still blocked (`?page=ping` → 403, runSetup not run). While tp was walking through the GCP setup one step at a time, publishing the OAuth consent screen to "In production" demanded an authorized domain that tp doesn't have.

---

## Problem / Question

Google login needs a GCP OAuth client, and publishing its consent screen needs a domain. Is Google login worth that? And how should identity, signer choice and notifications work instead?

---

## Options / Analysis

| Option | Pros | Cons |
|--------|------|------|
| Keep Google, leave consent in Testing (≤100 test users) | no code change | "unverified app" warning; production still needs a domain |
| GAS built-in identity (Execute as user accessing) | no OAuth | every user needs DB edit rights + must authorize scopes; no LINE users |
| **LINE login only + registration form + ADMIN approval** | no GCP/domain; everyone on site has LINE | code rework of Day 1 auth + client views |

---

## Decision & Rationale

> [!success] Decision (tp, 2026-12-06, grilled in Thai one question at a time)
> D25 LINE only · D26 registration form (full name, position, party, company from list, email, phone) · D27 everyone waits for ADMIN approval, no invites · D28 only Vendor creates/captures · D29 Vendor picks ≥1 signer per step per report, any one signs · D30 Sinopec/PTT see all, sign only where picked · D31 LINE + email step by step; reject → vendor; completed → all involved + PDF · D32 watchers, many-to-many STEP/COMPANY/ALL · D33 editor-only `bootstrapAdmin()` (default)

**Why:** login identity is still required for a meaningful 3-party sign-off; LINE gives it without GCP. Email is the official "incoming work" record channel, not a login.

Spec: `docs/specs/photorpt-spec-v0.4.md` (supersedes v0.3). Contract: `docs/contracts/day1-interface.md` REV 04.

---

## Implementation

- T6 (back): Google OAuth + invites removed; USERS v0.4; status NEW; `companyList`, `userRegister`, `bootstrapAdmin`; COMPANIES seed; phone normalized 0XXXXXXXXX. qa PASS (verify_backend ~160 checks). Commit: `git:56d5b9e`
- T7 (front): Login LINE-only; Register / Waiting / Not-approved views; routing by me().status; Invalid inline (ClientRpc). qa PASS (verify_client 107/107). Commit: `git:41facff`
- T8 (qa): verify_backend (~160), verify_client (107), verify_day1 (live, LINE-only) + device checklist rewritten for REV 04; PASS T6 + T7. LOW: server Invalid shows a generic field message. Commit: `git:4301258`
- Docs (main): spec v0.4, contract REV 04, CLAUDE/RULE/HANDOFF/OPEN_QUESTIONS. Commit: `git:3cb5911`. `.gitignore` `__pycache__/`: `git:0fe5d1c`
- T9 (main): clasp push (15 files) → `clasp deploy --deploymentId <pinned>` → **@3** "v0.4 LINE-only 0fe5d1c"; still one pinned deployment (EXEC_URL unchanged)
- Session 03 (main, with tp one step at a time, no code change, no redeploy):
  - Drive: project moved out of My Drive root → `My Drive/5TP2C/PhotoRpt/` (Apps Script moved by tp; Handoff folder moved by main, same folder ID). Code opens Drive only by IDs from Script Properties → relocation within the account needs no change.
  - LINE Login channel `PhotoRpt Login` (Thailand, Web app, Callback URL = EXEC_URL, linked OA `5tp.photo-rpt`, Published).
  - Script Properties: EXEC_URL, SESSION_HMAC_SECRET (openssl rand -hex 32 → clipboard), ADMIN_EMAILS, LINE_LOGIN_CHANNEL_ID/SECRET, LINE_MSG_TOKEN, ROOT_FOLDER_ID (= 5TP2C/PhotoRpt). Telegram/Gemini left empty. Values only ever went through pbcopy, never printed.
  - runSetup → `_system`/`reports`/`_rfi` + `PhotoRpt-DB` (15 tabs, COMPANIES seed 3, CONFIG 6) inside 5TP2C/PhotoRpt.
  - tp LINE login → Register (party PTT_WTL / PTT) → PENDING → ADMIN_EMAILS corrected to the registered email → `bootstrapAdmin()` → ADMIN/ACTIVE.
  - COMPANIES row 5 by hand: `TestVendor` / TVD / VENDOR / ACTIVE.
  - qa: `tests/verify_day1.py` test-only fix (undefined `labels` in `check_rpc`, latent until live). Commit: `git:pending`

---

## Result

> [!check] Result
> - Code: v0.4 Day 1 rework complete, qa PASS offline (backend ~160, client 107), deployed @3.
> - Live: **BLOCKED** — `?page=ping` → HTTP 403 (runSetup / owner authorization not done yet).
> - tp LINE setup progress (one step at a time): ✅ provider `PhotoRpt` · ✅ OA `5tp.photo-rpt` created · ✅ Messaging API enabled under provider PhotoRpt · ✅ webhook left off/blank · ✅ long-lived channel access token issued (kept by tp) · ⏸ stopped at step 7: create the LINE Login channel.
> - **Session 03: LIVE.** ping 200 `ok:true` (Main.gs@04). DB verified by reading the sheet: USERS 1 row ADMIN/ACTIVE; second login → same user_id (`returning`); NOTIFY_LOG `user_pending` → `SKIPPED_NO_CONFIG`.
> - qa live `verify_day1.py`: **28/28 PASS**, exit 0 (after the test-only fix). No product bugs. Finding: SESSIONS.device_ua always empty — a gap (createSession_ never writes it; GAS has no request headers on the callback).
> - Git commits by the `git` teammate 3cb5911/56d5b9e/41facff/4301258 carry a Haiku 5.5 Co-Authored-By trailer (its own session attribution); left as is, no rewrite. 0fe5d1c onward uses Opus 5.5.

---

## Next Steps

- [ ] tp device gate, `docs/qa/day1-device-checklist.md` (LINE login in LINE / Safari / Chrome; S1 camera + GPS; S7 storage)
- [ ] Plan v0.4 for Mon 7 → Fri 11 (invites void; add approval screen, companies, watchers, signer picking, email); needs Q5 first
- [ ] Decide: ADMIN role replaces OWNER — can an ADMIN be picked as a PTT/WTL signer (D29)?
- [ ] Decide: SESSIONS.device_ua — pass navigator.userAgent from the client, or document it as intentionally empty
- [ ] Proposed hardening (needs tp go): Setup refuses to create the Drive tree when ROOT_FOLDER_ID is unset
- [ ] qa LOWs (deferred): cache `companyName_` lookups; Setup seed uses bare setValues (re-seed risk only with blank rows); live check that `'`-guarded text shows no literal apostrophe (checklist V2/V3)

---

## Lessons Learned

- #process — the `git` teammate signs commits with its own session's attribution; give it the exact Co-Authored-By line in the spawn prompt *and* confirm on its first report.
- #process — when tp asks for "ทีละขั้น", send exactly one action per message, not a numbered batch.
- #process — `bootstrapAdmin` matches the email typed in the Register form, not the Google account; a setup guide must say "the email you will register with", not "your Gmail".
- #process — a test path that only runs once the system is live (RPC probes) can hide bugs until the first live run; run new live tests against a stub path offline where possible.
- #design — check what a platform step requires (e.g. consent publishing → domain) before committing a design to it; LINE Login covers every device without GCP.

---

## Revision History

| Date | Change |
|------|--------|
| 2026-12-06 | Initial (session 02) |
| 2026-12-06 | Session 02 close: T6–T8 PASS, deployed @3, LINE setup paused at step 7 |
| 2026-12-06 | Session 03: live setup complete (Drive → 5TP2C/PhotoRpt, LINE Login, props, runSetup, ADMIN, vendor row); qa live 28/28 PASS |
