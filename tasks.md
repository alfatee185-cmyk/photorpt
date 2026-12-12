# tasks.md — PhotoRpt (main owns this file)

## Day 1 — Sun 6 Dec 2026

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T0 | main | Scaffold docs, clasp project, pinned deploy, backend core (Setup/SheetConfig/Config/Utils/EventLog/Auth) | docs/*, src/{appsscript.json,Setup,SheetConfig,Config,Utils,EventLog,Auth,Main@01}.gs, tools/ | [x] a8be7eb |
| T1 | back | Notify.gs (adminTelegram_), Api.gs (ping/me/logout/spikeReport), Main.gs full router + include_ (+T1b: co param, reentrant lock, formula guard) | src/Notify.gs, src/Api.gs, src/Main.gs, src/Utils.gs | [x] qa PASS (offline) |
| T2 | front | App shell + RPC wrapper + Login/Pending/Home views + Spike S1 (camera/GPS) + Spike S7 (localStorage) | src/App.html, src/Css.html, src/ClientRpc.html, src/ClientApp.html, src/ClientSpikes.html | [ ] |
| T3 | qa | Review T0 backend; Playwright verify script; tp device checklist for the Day 1 gate | tests/verify_day1.py, docs/qa/day1-device-checklist.md | [x] delivered; PASS verdicts on T1/T1b/T1c/T2/T2b |
| T1c | back | qa findings: TEXT_COLS for ID columns, runSetup editor-only + throw-not-recreate + lock, session revoke marker + 5-min sheet recheck, LOW fixes | src/*.gs | [ ] |
| T2b | front | Spikes on Login/Pending, getUserMedia 1920×1080 ideal, Open-in-browser keeps pending params (contract REV 03) | src/*.html | [x] qa PASS (offline) |
| T4 | main | push + deploy (pinned) + ping after T1+T2 pass qa | — | [~] deployed @2 (e17cf85) 08:19 · ping 403: tp runSetup/authorization not done |
| T5 | tp | Day 1 gate on iPhone / Android / PC / LINE | docs/qa/day1-device-checklist.md | [ ] blocked on T4 |

## Day 1 rework — spec v0.4 (LINE only + registration) · session 02

Contract: `docs/contracts/day1-interface.md` REV 04. Spec: `docs/specs/photorpt-spec-v0.4.md` §4.3, §5.3.

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T6 | back | Remove Google OAuth + invites + ADMIN_EMAILS auto-promote; USERS schema v0.4 (drop auth_provider/google_sub, add party/registered_at/approved_at/deleted), drop INVITES; status NEW; `companyList`, `userRegister`, editor-only `bootstrapAdmin()`; Setup seeds Sinopec/PTT/WTL; authStart LINE only; router drops page=join; drop `userinfo.email` scope only if `isEditorCall_` still works without it (else keep + note) | src/*.gs, src/appsscript.json | [x] qa PASS |
| T7 | front | Login LINE-only (no Google, no Open-in-browser); Register / Waiting / Not-approved views; route on me().status; Home me card shows party + company | src/*.html | [x] qa PASS |
| T8 | qa | Update verify_backend.js / verify_client.py / verify_day1.py + day1 device checklist to REV 04; review T6 + T7 | tests/*, docs/qa/* | [x] delivered; PASS T6+T7 |
| T9 | main | push + deploy pinned after T6–T8 PASS; ping | — | [~] deployed @3 (0fe5d1c) · ping 403: awaits tp runSetup |
| T5' | tp | LINE setup + Script Properties + runSetup → register in app → `bootstrapAdmin()` in editor → Day 1 gate | — | [ ] |

## Day 2 — Mon 7 Dec 2026 · session 04

Contract: `docs/contracts/day2-interface.md` REV 03. Spec v0.7, plan v0.6.

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T10 | main | Spec v0.5–v0.7, plan v0.4–v0.6, Day 2 contract | docs/*, CLAUDE.md, RULE.md, HANDOFF.md | [x] |
| T11 | back | 3 new tabs, CONFIG defaults, admin RPCs, notifyUser_ | src/*.gs | [x] qa PASS (offline), live @4 |
| T12 | back | Masters seed + masterList, reports, numbering, folders | src/*.gs | [x] qa PASS (offline), live @4 |
| T13 | front | Home by role, Users, Companies | src/*.html | [x] qa PASS (offline), live @4 |
| T14 | front | New/Edit report, Reports list, Detail | src/*.html | [x] qa PASS (offline), live @4 |
| T15 | qa | Tests from the contract; review T11–T14 | tests/*, docs/qa/* | [x] 366 + 159 backend, 182 + 109 client, 0 FAIL |
| T16 | main | Push, pinned deploy, ping; tp runs `runSetup`; live checks | — | [x] deployed @4, runSetup done, A4 + A5 PASS; rest of the checklist in HANDOFF |

## Day 3 — Tue 8 Dec 2026 build (started Mon 7 Dec, session 05)

Contract: `docs/contracts/day3-interface.md` REV 02. Spec v0.7, plan v0.6.

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T17 | main | Day 3 contract | docs/contracts/day3-interface.md, tasks.md | [x] |
| T18 | back | Photos, RFI, signers RPCs; reportGet extras | src/*.gs | [x] qa PASS (offline), live @5 |
| T19 | front | Upload queue + capture view; rpc options | src/*.html | [x] qa PASS (offline), live @5 |
| T20 | front | Report detail: photo grid, RFI, signers | src/*.html | [x] main review + 277 client tests PASS (offline), live @5 |
| T21 | qa | Tests from the contract; Day 3 device checklist; review T18–T20 | tests/*, docs/qa/* | [x] 329 backend + 277 client; T18, T19 PASS by qa, T20 reviewed by main |
| T22 | main | Push, pinned deploy, ping; tp runs `runSetup`; device gate | — | [~] deployed @5, runSetup done; device gate: A PASS, B to redo, C FAIL, D–H open |


## Day 4 — Wed 9 Dec 2026 build (started Tue 8 Dec, session 06)

Contract: `docs/contracts/day4-interface.md` REV 05. Spec v0.7, plan v0.6.

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T23 | main | Day 4 contract | docs/contracts/day4-interface.md, tasks.md | [x] |
| T24 | back | Workflow.gs, EditCode.gs, content hash, reportGet / reportList / signers / notifyUser_ changes | src/*.gs | [x] qa PASS (offline), live @6 |
| T24b | back | Contract REV 03 c (`hash_mismatch`) + REV 04 (half-finished sign) | src/*.gs | [x] qa PASS (offline), live @6 |
| T25 | front | Signature modal, submit / sign, signatures block, status words, To sign | src/*.html | [x] qa PASS (offline), live @6 |
| T26 | front | QR + landing, edit code, ADMIN reopen / void, map, photo prev / next; contract REV 03 b, c, d, g | src/*.html | [x] qa PASS (offline), live @6 |
| T27 | qa | Tests from the contract; Day 4 device checklist; review T24–T26 | tests/*, docs/qa/* | [x] 505 backend + 362 client; PASS T24, T24b, T25, T26 |
| T28 | main | Push, pinned deploy, ping; tp runs `runSetup`; 3-party device gate | — | [~] deployed @6, ping + 28 live checks OK; runSetup + device gate open |


## Day 5 — Thu 10 Dec 2026 build (started Wed 9 Dec, session 07)

Contract: `docs/contracts/day5-interface.md`. Spec v0.7, plan v0.6.

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T29 | main | Day 5 contract; blank A4 Slides file `PhotoRpt-A4` in `_system/` | docs/contracts/day5-interface.md, tasks.md | [x] |
| T30 | back | Outbox, notices, watchers, sweep trigger | src/*.gs | [x] qa PASS (offline), live @7 |
| T31 | back | PDF build, JOBS, QR on the server | src/*.gs | [x] qa PASS (offline), live @7 |
| T32 | front | PDF buttons, print view, Watchers screen, "no connection" text | src/*.html | [x] qa PASS (offline), live @7 |
| T33 | qa | Tests from the contract; Day 5 device checklist; review T30–T32 | tests/*, docs/qa/* | [x] 278 backend + 291 client; PASS T30, T31, T32 |
| T34 | main | Push, pinned deploy, ping; tp runs `runSetup`; live PDF check | — | [x] deployed @7; runSetup done 9 Dec 10:35, log clean |
| T35 | front | Upload bar with the "Don't close LINE" warning (contract REV 04) | src/*.html | [x] qa PASS (offline), live @8 |
| T36 | back | TestTools.gs: one account plays every role (contract REV 04) | src/*.gs | [x] qa PASS (offline), live @8 |
| T37 | qa | Tests + review T35, T36; one-account steps in the Day 4 + Day 5 checklists | tests/*, docs/qa/* | [x] 321 backend + 341 client; PASS T35, T36; checklist = one-person run |
| T38 | main | Push, pinned deploy, ping | — | [x] deployed @8, ping + 28 live checks OK |

## Day 6 — Sat 12 Dec 2026 (session 08)

Contract: `docs/contracts/day6-interface.md` REV 01.

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T39 | main | Day 6 contract | docs/contracts/day6-interface.md, tasks.md | [x] |
| T40 | back | Edit code LINE first + backup-mail subject + `sent_by`; `mailFooter_` on every email (contract A, B) | src/*.gs | [x] qa PASS (offline), live @9 |
| T41 | front | Code-sent panel with channel per name (contract C) | src/ClientSign.html | [x] qa PASS (offline), live @9 |
| T42 | front | 1-page quick guide, Thai (contract D) | docs/guide/quick-guide-v0.1.md | [x] qa PASS (Thai not read by a native reader yet) |
| T43 | qa | Tests from the contract; review T40–T42 | tests/*, docs/qa/* | [x] 56 backend + 27 client; PASS T40, T41, T42 |
| T44 | main | Push, pinned deploy @9, ping | — | [x] deployed @9, ping + 28 live checks OK |
| T45 | main | Contract REV 02 (E admin alerts to ADMIN users, F PDF poll) | docs/contracts/day6-interface.md, tasks.md | [x] |
| T46 | back | E: adminTelegram_ also notifies ADMIN users (LINE first) | src/*.gs | [x] qa PASS (offline), live @10 |
| T47 | front | F: PDF state polled while building, after reopen and on return | src/ClientPrint.html | [x] qa PASS (offline) after MED fix, live @10 |
| T48 | qa | Tests for E, F; review T46, T47 | tests/* | [x] day6 backend 83, client 69 (1 FAIL = T47 MED) |
| T49 | main | Push, pinned deploy @10, ping | — | [x] deployed @10, ping + 28 live checks OK |
| T50 | back | G: PDF redesign — header + sign-off strip on every page, 6 photos per page, no cover page | src/Pdf.gs | [x] qa PASS (offline), live @10; real PDF not seen yet |
| T51 | qa | Tests for G; review T50 | tests/* | [x] 34 layout checks; PASS T50 (3 LOW) |
| T52 | back | testHashWhy() editor-only diagnostic | src/TestTools.gs | [x] pushed @10; tp to run |

## Day 7 — Sat 12 Dec 2026 (session 09)

Contract: `docs/contracts/day7-interface.md` REV 07.

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T53 | main | A hash_mismatch cause (title `Hhgjn` → `Hhgjnx` in the sheet, not a bug); Day 7 contract | HANDOFF.md, docs/contracts/day7-interface.md, tasks.md | [x] |
| T54 | back | A, C: LINE links open the phone's browser; mail footer | src/Notify.gs | [x] qa PASS (offline), live @11 |
| T55 | back | D: PDF photo cell without date / GPS line | src/Pdf.gs | [x] qa PASS (offline), live @11 |
| T56 | front | B, C: banner inside LINE; upload bar wording | src/*.html | [x] qa PASS (offline), live @11 |
| T57 | front | C: quick guide v0.2 | docs/guide/quick-guide-v0.2.md | [x] qa PASS (offline), live @11 |
| T58 | qa | Tests + review T54–T57; Day 7 device checklist | tests/*, docs/qa/* | [x] 70 backend + 122 client; PASS T54–T57 |
| T59 | main | Push, pinned deploy, ping | — | [x] deployed @11, ping OK, 28 live checks OK |
| T60 | main | Mockups; tp chose A, same photo size on every page; contract REV 02 E | docs/contracts/day7-interface.md | [x] |
| T61 | back | E: PDF look = mockup A; `testPdfLook()` | src/Pdf.gs, src/TestTools.gs | [x] qa PASS (offline), live @12 |
| T62 | qa | Tests for E, rendered comparison with the mockup; review T61 | tests/* | [x] 151 PDF checks; PASS T61 |
| T63 | main | Push, pinned deploy @12, ping; tp runs `testPdfLook` | — | [x] deployed @12 19:17, ping OK, 28 live checks OK; PDF look accepted by tp 14:40 |
| T64 | back | Line breaks at Thai word boundaries (Intl.Segmenter if Apps Script has it) | src/Pdf.gs, src/TestTools.gs | [x] qa PASS, live @12 |
| T65 | front | F: read calls retry once (contract REV 03) | src/ClientRpc.html | [x] qa PASS (offline), live @12 |
| T66 | qa | Tests + review T64, T65 | tests/* | [x] PASS T64, T65 |
| T67 | front | G, H: upload warning at the top, Thai + English; capture notice; guide v0.3 | src/ClientQueue, ClientCapture, App, Css .html, docs/guide/quick-guide-v0.3.md | [x] qa PASS (offline), live @12 (look = T70, T71) |
| T68 | qa | Tests + review T67 | tests/*, docs/qa/* | [x] PASS T65, T67, T69, T70, T71; new verify_day7_warning.py 297; all suites 0 FAIL |
| T69 | main | COMPLETED text centred in its chip (1.8 pt lower) | src/Pdf.gs | [x] qa PASS (offline), live @12; fixed version not seen in a real PDF yet |
| T70 | front | I: warning card, capture notice and button (mockup approved by tp) | src/*.html | [x] qa PASS (offline), live @12 |
| T71 | front | J: softer red, white card with red accents (contract REV 06) | src/*.html, docs/guide/quick-guide-v0.3.md | [x] look approved by tp, qa PASS (offline), live @12 |
| T72 | front | K: test buttons hidden, wide views line up (contract REV 07) | src/*.html | [x] qa PASS (offline), live @13 |
| T73 | qa | Tests + review T72; new verify_day7_edges.py | tests/* | [x] PASS T72, 253 edge checks; @13 deployed 19:47, 28 live checks OK |
| T74 | main | Desktop look: mockup v0.1 approved by tp; v0.2 with the `interface-design` skill: 6 screens, 3 roles | docs/design/* | [~] v0.3 made (icons, RFI dashboard), with tp; build after the pilot starts |
