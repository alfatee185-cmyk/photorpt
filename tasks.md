# tasks.md — PhotoRpt (main owns this file)

## Day 1 — Sun 6 Dec 2026

| ID | Owner | Task | Files | Status |
|---|---|---|---|---|
| T0 | main | Scaffold docs, clasp project, pinned deploy, backend core (Setup/SheetConfig/Config/Utils/EventLog/Auth) | docs/*, src/{appsscript.json,Setup,SheetConfig,Config,Utils,EventLog,Auth,Main@01}.gs, tools/ | [x] written · commit pending |
| T1 | back | Notify.gs (adminTelegram_), Api.gs (ping/me/logout/spikeReport), Main.gs full router + include | src/Notify.gs, src/Api.gs, src/Main.gs | [ ] |
| T2 | front | App shell + RPC wrapper + Login/Pending/Home views + Spike S1 (camera/GPS) + Spike S7 (localStorage) | src/App.html, src/Css.html, src/ClientRpc.html, src/ClientApp.html, src/ClientSpikes.html | [ ] |
| T3 | qa | Review T0 backend; Playwright verify script; tp device checklist for the Day 1 gate | tests/*, docs/qa/* | [ ] |
| T4 | main | push + deploy (pinned) + ping after T1+T2 pass qa | — | [ ] |
| T5 | tp | Day 1 gate on iPhone / Android / PC / LINE | — | [ ] |
