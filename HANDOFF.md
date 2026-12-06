# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`).

## Day 1 (Sun 6) — in progress

- [ ] clasp project linked into the repo (`.clasp.json`, rootDir `src/`) + pinned deployment ID + EXEC_URL recorded in `.env`
- [ ] Setup.gs · Main.gs router · SheetConfig.gs · Config.gs · Utils.gs · EventLog.gs
- [ ] Auth.gs: LINE + Google code flow (callback = EXEC_URL), state/nonce in CacheService, LINE friendship, sessions (UUID+HMAC), guard_
- [ ] App.html shell + RPC wrapper (token, 25 s timeout, error banner, start on load)
- [ ] Spike S1: camera (getUserMedia + `<input capture>` fallback) + watchPosition
- [ ] Spike S7: localStorage session persistence in the sandbox iframe
- [ ] Gate (tp device tests): LINE login inside LINE (auto) + from Safari; Google from Chrome; `me` correct; camera or fallback works; GPS fix returned

## Deferred (not acted on)

- Update `~/Downloads/gas-standard.md` with the 5 SiteLog resolutions (gas-spec v0.2 §8). Outside this project; tp's call.
- `done` config: Drive handoff folder ID not set.
