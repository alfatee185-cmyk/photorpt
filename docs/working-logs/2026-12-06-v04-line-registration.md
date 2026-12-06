---
tags:
  - working-log
date: 2026-12-06
session: 02
topic: v04-line-registration
system: claude-code
status: draft
linked: [2026-12-06-day1-foundation]
impl-ref: git:pending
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

- T6 (back): Google OAuth + invites removed; USERS v0.4; status NEW; `companyList`, `userRegister`, `bootstrapAdmin`; COMPANIES seed; phone normalized 0XXXXXXXXX. qa PASS (verify_backend ~160 checks). Commit: `git:pending`
- T7 (front): Login LINE-only; Register / Waiting / Not-approved views; routing by me().status; Invalid inline (ClientRpc). qa PASS (verify_client 107/107). Commit: `git:pending`
- T8 (qa): verify_backend (~160), verify_client (107), verify_day1 (live, LINE-only) + device checklist rewritten for REV 04; PASS T6 + T7. LOW: server Invalid shows a generic field message. Commit: `git:pending`

---

## Result

> [!check] Result
> In progress.

---

## Next Steps

- [ ] T7 qa PASS → main push + deploy pinned (T9) → ping
- [ ] tp LINE setup (one step at a time) → Script Properties → runSetup → register → bootstrapAdmin → add one vendor COMPANIES row by hand (admin screen comes Mon 7)
- [ ] Plan v0.4 for Mon 7 → Fri 11 (invites void; add approval screen, companies, watchers, signer picking, email)
- [ ] qa LOWs (deferred): cache `companyName_` lookups; Setup seed uses bare setValues (re-seed risk only with blank rows); live check that `'`-guarded text shows no literal apostrophe (checklist V2/V3)

---

## Lessons Learned

- #process — when tp asks for "ทีละขั้น", send exactly one action per message, not a numbered batch.
- #design — check what a platform step requires (e.g. consent publishing → domain) before committing a design to it; LINE Login covers every device without GCP.

---

## Revision History

| Date | Change |
|------|--------|
| 2026-12-06 | Initial (session 02) |
