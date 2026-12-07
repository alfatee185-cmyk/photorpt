# PhotoRpt — Build Plan v0.4 (pilot sprint, Mon 7 → Fri 11)

Version: 0.4 — 7 Dec 2026 · Spec: `docs/specs/photorpt-spec-v0.5.md` · Conventions: `docs/specs/gas-spec-from-sitelog-v0.2.md`
supersedes: `photorpt-build-plan-v0.3.md` for Mon 7 onward. Its "After pilot", "Risks" and "Definition of done" sections still apply, except Google-login items (void, D25).
Pilot-ready Fri 11 Dec, pilot from Mon 14 Dec.

**Start condition for Mon 7 build:** Day 1 device gate passed (`docs/qa/day1-device-checklist.md` §5).

| Day | Build | Verify (gate) | Needs from tp |
|---|---|---|---|
| **Mon 7** | Users screen (approve / reject / edit role + company) · Companies screen · `sendLine_` + `sendEmail_` with quota guard, used for "account approved" · REPORT_SIGNERS + WATCHERS tabs · masters seed · New Report header as a numberless draft (D34) · My Reports list | PENDING → approved → LINE + email received; VENDOR calling an admin fn → `Forbidden`; a VENDOR sees only its own company's drafts; draft has blank `report_no` and Station/KP + Discipline editable | Run `runSetup` once (2 new tabs, masters) |
| **Tue 8** | Capture view (viewfinder/fallback, GPS, stamp, caption) · IndexedDB queue · `photoUpload` idempotent + thumbs into `_drafts/{report_id}` · Report detail (grid, reorder, re-caption, delete) · RFI manual + pick existing · signer picking (D29) | 12 photos with data off for half → all uploaded in order with GPS/time/caption; flags correct; no submit without RFI and ≥ 1 signer per step | Q6 stamp, Q7 ADMIN as signer |
| **Wed 9** | Workflow state machine · `reportSubmit`: allocate number, move folder, vendor signature · QR + landing · Review screen · signature modal · reject → revision · `content_hash` | Full 3-party run on 3 devices; two submits at once → two different numbers; a repeated submit keeps its number; abandoned draft leaves no gap; R1 keeps the number with LOC/DISC locked; not-picked user or wrong turn refused; concurrent sign → one wins | — |
| **Thu 10** | Slides A4 template + `pdfBuild` + sweep trigger · print view · report notifications LINE + email (D31) · watchers screen + matching (D32) · retry trigger | 24-photo PDF < 2 min, prints at 100%, paper QR scans; each event reaches only the right people, once each | Q3 logos, project name, contract no. |
| **Fri 11** | Device matrix pass · fixes · RFI OCR if Q1 has arrived · rich menu · 1-page quick guide · pilot users register and are approved | Clean run on iPhone, iPad, Android, PC, LINE in-app; `done` | Q4 pilot names |

If a day overruns, slip in this order: OCR, rich menu, watchers screen (rows can be typed in the sheet).

## Mon 7 tasks

| ID | Owner | Task | After |
|---|---|---|---|
| T10 | main | `docs/contracts/day2-interface.md` | Day 1 gate |
| T11 | back | 2 new tabs in SheetConfig; admin RPCs; `sendLine_` / `sendEmail_` + quota guard | T10 |
| T12 | back | Masters seed + `masterList`; `reportCreate/Update/Get/List` (draft, no number) | T11 (same files) |
| T13 | front | Users + Companies screens | T10 |
| T14 | front | New Report form + My Reports | T13 (same files) |
| T15 | qa | Tests written from the contract, in parallel; then review T11–T14 | T10 |
| T16 | main | Push, pinned deploy, ping, live checks with tp | T15 PASS |
