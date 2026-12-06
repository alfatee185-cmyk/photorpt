# PhotoRpt — Build Plan v0.3 (pilot sprint)

Version: 0.3 — 5 Dec 2026 · Spec: `specs/photorpt-spec-v0.3.md` · Conventions: `specs/gas-spec-from-sitelog.md`
Target: **start Sun 6 Dec → pilot-ready Fri 11 Dec → pilot from Mon 14 Dec** (1–2 weeks), then production.

Repo: `~/dev/active/photorpt` — single GAS project (clasp; ES5 `.gs` + HtmlService `.html` partials).

---

## Before day 1 — tp manual setup (~1 h)

```
1. Google account that will own the script + Drive (D17; tp's own account is OK for the pilot)
2. script.google.com → new project "PhotoRpt" → clasp clone into ~/dev/active/photorpt
   → link a GCP project (Project Settings → GCP project) so clasp logs/run work from day 1
3. First deploy → note the pinned deployment ID + EXEC_URL (never deploy without --deploymentId afterwards)
4. GCP → APIs & Services → OAuth consent screen (External, scopes openid/email/profile)
   → Credentials → OAuth client "Web application" → Authorized redirect URI = EXEC_URL
5. LINE Developers → new provider "PhotoRpt"
   a. Messaging API channel (creates the new OA) → channel access token
   b. LINE Login channel → Callback URL = EXEC_URL; link the OA as "Linked OA" (for bot_prompt)
6. Gemini API key
7. Script Properties: LINE_LOGIN_CHANNEL_ID, LINE_LOGIN_CHANNEL_SECRET, LINE_MSG_TOKEN,
   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GEMINI_API_KEY, SESSION_HMAC_SECRET, EXEC_URL
```

---

## Day plan

| Day | Build | Verify (gate) |
|---|---|---|
| **Sun 6** | Setup.gs (DB tabs, Drive tree, CONFIG, triggers) · Main.gs router · Auth.gs (LINE + Google code flows, state/nonce, sessions, `guard_`) · App shell + RPC wrapper. **Spikes S1** (camera/GPS on iOS Safari, Android, LINE in-app) **+ S7** (iframe localStorage) | Login with LINE inside LINE (auto) and from Safari; Google from Chrome; `me` correct; camera works or the fallback opens the camera, GPS fix returned |
| **Mon 7** | Companies, invites (link + QR), user approval, LINE push "approved" · Masters seed (pipebook-service locations, SiteLog taxonomy) · New Report header + numbering | Invite → PENDING → approved → push received; VENDOR calling an admin fn → `Forbidden`; report no allocated under lock |
| **Tue 8** | Capture view (viewfinder/fallback, watchPosition, stamp overlay, caption) · IndexedDB queue · `photoUpload` idempotent + thumbs · Report detail (grid, reorder, re-caption, delete) · RFI manual + pick existing | 12 photos with data off for half → all uploaded in order with GPS/time/caption; flags correct; Drive folders + rows correct |
| **Wed 9** | Workflow.gs state machine · Submit + vendor signature · Show QR · QR landing (login keeps r/q) · Review screen · Signature modal (signature_pad) · Reject → revision · content_hash | Full Vendor → Sinopec → PTT/WTL on 3 devices; wrong role/turn refused; forwarded QR + unapproved user refused; concurrent sign → one wins; reject → R1 with signatures voided |
| **Thu 10** | Slides A4 template (cover + sign-off, 2×3 photo page) · Pdf.gs `pdfBuild` (web-app execution) + sweep trigger · Print view · Notify.gs (Flex multicast inline, email fallback, NOTIFY_LOG retry) | 24-photo PDF < 2 min, printed at 100% correct, QR on paper scans; each event reaches only the right people |
| **Fri 11** | Full device matrix pass · fixes · RFI OCR if the sample has arrived · rich menu · 1-page English quick guide (capture → submit → show QR → sign) · pilot user invites | Clean run on iPhone, iPad, Android, PC, LINE in-app; `done` + HANDOFF.md |
| **Mon 14 →** | **Pilot** (1 vendor + Sinopec + PTT/WTL signers), daily triage of feedback into HANDOFF.md | — |

Each day is 1–2 Claude Code sessions, with a working-log and `done` at the end.

---

## After pilot (production hardening)

- Daily pending digest
- Register CSV export
- Admin config editor
- EVENT_LOG viewer
- Daily backup
- Per-package notification targeting
- OCR tuned to the real RFI format
- **Move to the production owner account if D17 changes:** new EXEC_URL → update the LINE callback + Google redirect URI + rich-menu links; transfer Drive folder ownership
- Upgrade the LINE OA to the Basic plan before volume ramps (> 300 messages/month)

---

## Risks

| Risk | Mitigation |
|---|---|
| iOS Safari blocks `getUserMedia` in the sandbox iframe | S1 on day 1; the `<input capture>` fallback always works |
| `/exec` URL changes → both logins break | Pinned deployment ID only |
| 6-day build is tight | MVP scope in spec §17; OCR, digest and CSV can slip to after the pilot without blocking it |
| Free 15 GB fills in ~6–7 weeks at full volume | D17 before production (2 TB Google One or Workspace) |
| LINE Free plan (300/month) exhausted in the pilot | ~10 messages/report → fine for pilot volume; Basic plan before rollout |
| Consumer trigger quota | PDF in a web-app execution; notifications inline; triggers only for sweeps |
| Weak site signal | IndexedDB queue + idempotent upload; submit disabled while uploads are pending |

## Definition of done (daily)

`clasp push` printed "Pushed N files" → `clasp deploy --deploymentId <pinned>` → ping + a change-specific check → device test of that day's feature → working-log + HANDOFF.md + `done`.
