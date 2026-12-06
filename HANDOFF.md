# HANDOFF.md — PhotoRpt pending work

Items are removed once resolved (history lives in `docs/working-logs/`). Current log: `docs/working-logs/2026-12-06-day1-foundation.md` (status: blocked).

## Needs Implementation — tp (blocks everything live)

- [ ] **Day 1 manual setup isn't finished.** The live `/exec` returns 403, and Drive has no PhotoRpt-DB / PhotoRpt folder. In order:
  1. GCP project "PhotoRpt": OAuth consent External + **In production**; OAuth client (Web app) with redirect URI = EXEC_URL; note the project number + **project ID**
  2. LINE: new OA + provider "PhotoRpt"; Messaging API long-lived token; LINE Login channel (Callback = EXEC_URL, Linked OA, **Published**)
  3. Apps Script editor: set the GCP project; Script Properties `EXEC_URL, ADMIN_EMAILS, GOOGLE_CLIENT_ID/SECRET, LINE_LOGIN_CHANNEL_ID/SECRET, LINE_MSG_TOKEN, SESSION_HMAC_SECRET` (+ optional `TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID`)
  4. **Run `runSetup` in the editor → accept all scopes (incl. userinfo.email)**; the log must say "spreadsheet created PhotoRpt-DB"
  5. Give Claude the GCP **project ID** → add `projectId` to `.clasp.json` so `clasp logs` works
- [ ] Give the Drive handoff folder ID for `done` (`drive_handoff_folder` is `none`)

## Needs Verification — after tp setup (main → qa)

- [ ] `?page=ping` → JSON `ok:true` (no redeploy is needed if it's only authorization; deploy @2 already holds e17cf85)
- [ ] qa: `tests/verify_day1.py` live run
- [ ] tp device gate, `docs/qa/day1-device-checklist.md`: LINE login inside LINE (auto) + from Safari; Google from Chrome; `me` correct; S1 camera or fallback + GPS fix; S7 persistence; Send results on each device
- [ ] Live-only checks: second Google login → same user_id, google_sub exact (no duplicate USERS row); runSetup refused for anonymous callers; a LINE name starting with `=` stays text; an `= + - @` string in an '@' column doesn't keep a visible apostrophe
- [ ] Telegram admin notice on a new user (or NOTIFY_LOG `SKIPPED_NO_CONFIG`)
- [ ] Invite URL `?page=join&co=…&k=…` loads the shell (not 405)

## Needs Decision — tp

- [ ] Q5 (docs/OPEN_QUESTIONS.md): Station/KP or Discipline edited in DRAFT after the Report No./folder are allocated. Needed before Mon 7 numbering.
- [ ] Q1–Q4 (OPEN_QUESTIONS): RFI sample, owner account D17, logos/project/contract no., pilot participants

## Deferred (not acted on)

- Spec v0.4: fold in D20 (Telegram admin notify), D21 (ADMIN_EMAILS), D22 (no-invite → PENDING), D24 (invite param `co`), auth state/session details
- Update `~/Downloads/gas-standard.md` with the 5 SiteLog resolutions (gas-spec v0.2 §8). Outside this project.
- Day 2 (Mon 7) scope per plan v0.3 starts only after the Day 1 gate passes
