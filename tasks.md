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
