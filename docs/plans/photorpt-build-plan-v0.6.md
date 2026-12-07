# PhotoRpt — Build Plan v0.6 (pilot sprint, Mon 7 → Fri 11)

Version: 0.6 — 7 Dec 2026 · Spec: `docs/specs/photorpt-spec-v0.7.md` · Conventions: `docs/specs/gas-spec-from-sitelog-v0.2.md`
supersedes: `photorpt-build-plan-v0.5.md`, and `photorpt-build-plan-v0.3.md` for Mon 7 onward. v0.3's "After pilot", "Risks" and "Definition of done" sections still apply, except Google-login items (void, D25).
Pilot-ready Fri 11 Dec, pilot from Mon 14 Dec.

**Mon 7 build started 7 Dec on tp's go.** iPhone and Mac were tested; Android was skipped (no device) and must be tested before the pilot: does Capture open the camera directly, and does GPS work?

| Day | Build | Verify (gate) | Needs from tp |
|---|---|---|---|
| **Mon 7** | Users screen (approve / reject / edit role + company) · Companies screen · `sendLine_` + `sendEmail_` with quota guard, used for "account approved" · REPORT_SIGNERS + WATCHERS + REPORT_NOS tabs · masters seed · New Report header + numbering with `-dr` and renumber (D36) · My Reports list | PENDING → approved → LINE + email received; VENDOR calling an admin fn → `Forbidden`; a VENDOR sees only its own company's drafts; two creates at once → two different numbers; changing Station/KP or Discipline → new number, old one retired in REPORT_NOS, folder moved; other edits keep the number | Run `runSetup` once (3 new tabs, masters) |
| **Tue 8** | Capture view (native camera, phone/tablet only, GPS, stamp, caption, 1280 px / q0.7) · IndexedDB queue · `photoUpload` idempotent + thumbs into the report folder · Report detail (grid, reorder, re-caption, delete) · RFI manual + pick existing · signer picking (D29) | 12 photos with data off for half → all uploaded in order with GPS/time/caption; flags correct; real photo size and print quality checked (D38) | — |
| **Wed 9** | Workflow state machine · `reportSubmit` + vendor signature · one-time-code reopen (D37) · QR + landing · Review screen · signature modal · reject → revision · `content_hash` | Full 3-party run on 3 devices; no submit without RFI and ≥ 1 signer per step; `-dr` gone after submit; wrong, expired or used code refused; good code → R(n+1) with signatures voided; QR made before a renumber still opens the report; not-picked user or wrong turn refused; concurrent sign → one wins | — |
| **Thu 10** | Slides A4 template + `pdfBuild` + sweep trigger · print view · report notifications LINE + email (D31) · watchers screen + matching (D32) · retry trigger | 24-photo PDF < 2 min, prints at 100%, paper QR scans; each event reaches only the right people, once each | Q3 logos, project name, contract no. |
| **Fri 11** | Device matrix pass, **Android first** · fixes · RFI OCR if Q1 has arrived · rich menu · 1-page quick guide · pilot users register and are approved | Clean run on iPhone, iPad, Android, PC, LINE in-app; `done` | Q4 pilot names; an Android phone |

If a day overruns, slip in this order: OCR, rich menu, watchers screen (rows can be typed in the sheet), one-time-code reopen (a signer can Reject to reopen instead).

## Mon 7 tasks

| ID | Owner | Task | After |
|---|---|---|---|
| T10 | main | `docs/contracts/day2-interface.md` | — |
| T11 | back | 3 new tabs in SheetConfig; admin RPCs; `sendLine_` / `sendEmail_` + quota guard | T10 |
| T12 | back | Masters seed + `masterList`; `reportCreate/Update/Get/List` + numbering / renumber (D36) | T11 (same files) |
| T13 | front | Users + Companies screens | T10 |
| T14 | front | New Report form + My Reports | T13 (same files) |
| T15 | qa | Tests written from the contract, in parallel; then review T11–T14 | T10 |
| T16 | main | Push, pinned deploy, ping, live checks with tp | T15 PASS |
