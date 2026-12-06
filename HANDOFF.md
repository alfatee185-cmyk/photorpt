# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`). Current log: `docs/working-logs/2026-12-06-day1-foundation.md` (status: blocked). Spec v0.4 (session 02) replaces Google login + invites with LINE login + registration + approval.

## Needs Implementation — team (spec v0.4 rework, tasks T6–T9)

- [ ] Plan v0.4 (Mon 7 → Fri 11): invites void; add admin approval screen, companies, watchers, signer picking (D29), email notifications + quota guard (D31). Main writes it before Mon 7 work starts.

## Needs Implementation — tp (blocks everything live; NO GCP since v0.4)

- [ ] **Setup, one step at a time with main** (code v0.4 already deployed @3). Done 6 Dec: provider `PhotoRpt`, OA `5tp.photo-rpt`, Messaging API enabled, webhook off, long-lived token issued (kept by tp). **Resume at:**
  2. LINE Login channel under provider PhotoRpt (Region Thailand, name `PhotoRpt Login`, App type Web app) → Callback URL = EXEC_URL → Linked OA `5tp.photo-rpt` → **Published**
  3. Apps Script → Script Properties: `EXEC_URL, ADMIN_EMAILS, LINE_LOGIN_CHANNEL_ID/SECRET, LINE_MSG_TOKEN, SESSION_HMAC_SECRET` (+ optional `TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID`)
  4. After T9 deploy: run `runSetup` in the editor → accept all scopes → log says "spreadsheet created PhotoRpt-DB"
  5. Open the app, log in with LINE, register (email = one listed in ADMIN_EMAILS) → run `bootstrapAdmin()` in the editor
  6. Add one vendor company row in COMPANIES by hand (party VENDOR, status ACTIVE) until the admin screen exists
- [ ] Give the Drive handoff folder ID for `done` (`drive_handoff_folder` is `none`)
- GCP project "PhotoRpt" was created in session 02 before the redesign; it is unused now (tp may delete it).

## Needs Verification — after tp setup (main → qa)

- [ ] `?page=ping` → JSON `ok:true` (no redeploy is needed if it's only authorization; deploy @2 already holds e17cf85)
- [ ] qa: `tests/verify_day1.py` live run
- [ ] tp device gate, `docs/qa/day1-device-checklist.md`: LINE login inside LINE (auto) + from Safari; Google from Chrome; `me` correct; S1 camera or fallback + GPS fix; S7 persistence; Send results on each device
- [ ] Live-only checks: second LINE login → same user_id (no duplicate USERS row); runSetup + bootstrapAdmin refused for anonymous callers; a LINE name starting with `=` stays text; an `= + - @` string in an '@' column doesn't keep a visible apostrophe
- [ ] Telegram admin notice on a new user (or NOTIFY_LOG `SKIPPED_NO_CONFIG`)
- [ ] Register → PENDING → Telegram admin notice; NEW/PENDING user calling a non-register RPC → `NotActive`

## Needs Decision — tp

- [ ] Q5 (docs/OPEN_QUESTIONS.md): Station/KP or Discipline edited in DRAFT after the Report No./folder are allocated. Needed before Mon 7 numbering.
- [ ] Q1–Q4 (OPEN_QUESTIONS): RFI sample, owner account D17, logos/project/contract no., pilot participants

## Deferred (not acted on)

- qa LOWs (session 02): cache `companyName_` lookups in `me()`; Setup COMPANIES seed uses bare setValues (re-seed only if the tab holds blank rows); server `Invalid` shows a generic field message; live check that `'`-guarded text shows no literal apostrophe (checklist V2/V3)

- Update `~/Downloads/gas-standard.md` with the 5 SiteLog resolutions (gas-spec v0.2 §8). Outside this project.
- Day 2 (Mon 7) scope per plan v0.3 starts only after the Day 1 gate passes. Plan v0.3 Mon 7 items "invites (link + QR)" are void (D27); add: admin approval screen, companies, watchers; Tue/Wed: signer picking (D29), email notifications (D31). Plan v0.4 to be written by main before Mon 7.
