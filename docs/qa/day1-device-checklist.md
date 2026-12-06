# Day 1 device checklist — LINE login + register + spikes S1 / S7

Contract REV 04 (spec v0.4): LINE login only, no Google, no invites. Every new user registers, then waits for
ADMIN approval. Gate (build plan, Sun 6): LINE login inside LINE (auto), from a phone browser, and from a
desktop browser via QR; register form works; `me` correct; camera works or the fallback opens the camera; GPS fix returned.

Tester: ______  Date: ______  Server rev (from `?page=ping`): ______

## 0. Before you start (once)

1. Main has deployed, and `tests/verify_day1.py` shows 0 FAIL.
2. `runSetup` has been run in the Apps Script editor. Its log shows no empty property needed today
   (EXEC_URL, SESSION_HMAC_SECRET, ADMIN_EMAILS, LINE_LOGIN_*). Tab `COMPANIES` has exactly 3 rows:
   Sinopec (CONTRACTOR), PTT (OWNER), WTL (OWNER). Add at least one VENDOR company by hand (Vendor Alpha).
3. The LINE Login channel is **Published**, or your LINE account is listed as a tester.
4. Open the app link (the `/exec` link). Send it to yourself in a LINE chat so you can tap it inside LINE.
   Do not paste the link into this file.

## 1. Devices

| Code | Device / browser |
|---|---|
| IOS-S | iPhone, Safari |
| AND-C | Android, Chrome |
| PC-C | PC / Mac, Chrome (LINE login by QR code) |
| IOS-L | iPhone, inside LINE |
| AND-L | Android, inside LINE |

## 2. Spikes do not need approval

The buttons **Spike S1** and **Spike S7** are on the Login, Register, Waiting and Home screens. A new LINE login
shows **Register**; after you submit, **Waiting for admin approval**. Both are correct. You do not need to edit the
spreadsheet to run the spikes (run P1 / P2 / C1 / G1 from Register or Waiting). Do not approve yourself by hand
except in step B1.

## 3. Steps

**L1 — Login screen.** Open the link on every device. You see ONLY **Log in with LINE** (plus the two spike
buttons). No Google button, no "Open in browser" link, in any browser including inside LINE.
The button changes from grey to active within a few seconds.

**L2 — Log in.**
- IOS-L, AND-L: tap **Log in with LINE**. It should sign in without asking for a LINE password.
- IOS-S, AND-C: tap **Log in with LINE**, enter or confirm your LINE account. Note if you end up in a
  different browser than the one you started in.
- **PC-C (QR):** tap **Log in with LINE**. The LINE web login page opens. Choose "Log in with QR code", scan the QR with
  the LINE app on your phone, approve on the phone. The desktop returns to the app. (Email + password login is also fine.)
  PASS: you are back in the app, not on a LINE error page; the URL has no `?code=` / `state=` left after load.
- The first LINE login also offers to add the PhotoRpt official account as a friend. Add it.

**R1 — First login shows Register.** After L2 with a LINE account never seen before: the **Register** screen shows,
heading "Register", fields Full name / Position / Party (3 radio buttons) / Company / Email / Phone, all empty.
Tab `USERS`: ONE new row, `status` = `NEW`, `role` empty. No Telegram notice yet (N1 happens on submit).

**R2 — Form checks (phone, 320 px wide is fine).**
- Tap **Submit** with nothing filled: an inline error under each of the 6 fields; nothing is sent.
- Choose Party **Vendor / Subcontractor**: the Company list fills with the vendor companies. Switch to **Sinopec**:
  list shows only Sinopec, previous company choice cleared. **PTT / WTL**: PTT and WTL.
- A party with no companies shows "Company not listed? Contact admin."
- Email `a@b` → error. Phone `12345` → error. Phone `081 234-5678` and `+66812345678` → accepted.
- The email field brings up the email keyboard, the phone field the number pad.

**R3 — Submit.** Fill everything validly, **Submit**. Button shows "Saving…" and cannot be tapped twice.
PASS: **Waiting for admin approval** shows with your details. Tab `USERS`: same row, `status` = `PENDING`,
`registered_at` set, `email` lower-case, `phone` shows `0812345678` as text (see V3).

**R4 — Edit while waiting.** On Waiting tap **Edit**: Register opens with everything prefilled and the company selected.
Change Position, Submit. PASS: Waiting shows the new position; `USERS` row updated, still `PENDING`; **no second Telegram
notice** (N1); tab `EVENT_LOG` has a `user_register_edit` row.

**R5 — Not approved.** (Main/admin sets `status` to `REJECTED` in the sheet for a spare account, 60 s cache applies.)
On that account tap **Check again** (or reload, wait up to 60 s): screen "Not approved" with only **Log out**; no form, no spikes.
Repeat with `DISABLED`.

**B1 — bootstrapAdmin (once, tp, in the Apps Script editor).** Prerequisite: tp has registered through the app
(R3) with an email listed in Script Property `ADMIN_EMAILS`.
1. Editor → function `bootstrapAdmin` → Run. Execution log prints the promoted display_name and full_name: they must be tp's.
2. `USERS`: that row `role` = ADMIN, `status` = ACTIVE, `approved_by` = `bootstrapAdmin`, `approved_at` set; `EVENT_LOG` has `admin_bootstrap`.
3. In the app (within 60 s): **Check again** → Home with role ADMIN.
4. Run `bootstrapAdmin` again: it throws `AdminExists`; nothing changes.
5. Negative (only if a second spare registered account whose email is also in ADMIN_EMAILS exists, before step 1): the run throws and changes nothing.
6. Web check: opening the app as an anonymous visitor cannot trigger it (it is not an RPC).

**L3 — `me` is correct.**
- Pending: Waiting card shows your full name, position, company, email, phone.
- Approved account (or admin after B1): Home shows full name, position, party, company.

**N1 — Telegram admin notice.** At **Submit** of a NEW account (R3), not at login. PASS: within 1 minute the admin
Telegram chat gets `user_pending` with full name, position, party, company, email, and tab `NOTIFY_LOG` has a row with `status` = `SENT`.
If the two TELEGRAM Script Properties are not set: PASS when `NOTIFY_LOG` has a row with `status` = `SKIPPED_NO_CONFIG`.
Editing while PENDING (R4) and logging in again must NOT send a second message.

**L4 — Reload.** Reload the page (or close and tap the link again). You stay logged in on the same view
(Waiting/Home). No error and no "Login link expired" message.

**L5 — Log in again with the same account.** Tap **Log out**, then log in again.
You get the **same** status as before (Waiting, not Register again). In tab `USERS` there is still only ONE row for that account.

**V2 — Live-only: a name starting with `=` stays text.** With a spare LINE account, set the LINE display name to
`=1+1` before its first login, then log in. In Register, also type Full name `=1+1` and Position `@x`. PASS: in tab `USERS`
the `display_name`, `full_name` and `position` cells show the literal text (not `2`, not an error, no visible
leading apostrophe), and the Waiting card shows `=1+1`. Restore the LINE name afterwards.

**V3 — Live-only: phone stays text.** Register with phone `0812345678` and (second account) `+66812345678`.
PASS: the `phone` cell shows `0812345678` with the leading 0 kept, both rows (the app stores `+66…` as `0…`), no visible
leading apostrophe, cell not right-aligned as a number.

**C1 — In-page camera.** Register / Waiting / Home / Login → **Spike S1: camera + GPS** → **Start camera** → allow → **Capture**.
PASS: live picture from the back camera and a captured picture appears.
If it does not work, write the message shown, mark FAIL, and continue with C2.
(The Day 1 gate passes if C1 **or** C2 passes.)

**C2 — Camera fallback.** Tap **Capture (native camera)**.
PASS: the camera app opens directly (not only a gallery / file list) and the photo appears with its size.
On PC-C a file dialog is normal: write `N/A`.

**G1 — GPS.** Tap **Start GPS** → allow. Wait up to 20 s, best near a window or outside.
PASS: latitude, longitude and accuracy (m) appear. Write the accuracy in Notes.

**S1 — Send camera/GPS results.** Do this **after** C1, C2 and G1. Tap **Send results**.
PASS: the screen shows `Sent.`. `Not sent: BadRequest` before login can mean the anonymous limit (60 per minute): wait and retry.

**P1 — Storage persistence (spike S7).**
1. While logged in: **Spike S7: storage**. Write the `load counter` value in Notes.
2. Check: `token present` = true, `in-memory fallback` = false.
3. Close the tab (LINE: close the in-app browser with ✕). Open the link again the same way.
4. You must still be logged in. Open **Spike S7** again.
PASS: still logged in AND the counter is higher than in step 1.

**P2 — Persistence after fully closing the app.** Swipe the browser / LINE away from the app switcher
(PC: quit Chrome). Reopen. Same pass rule as P1.

**P3 — Send storage results.** On the S7 screen tap **Send results**. PASS: `Sent.`

**I1 — Stale invite link.** Open the app link with `?page=join&co=TESTCO&k=TESTKEY` added at the end.
PASS: the normal app and Login screen load (no error page, no invite wording).

**X1 — Cancel login.** Log out. Tap **Log in with LINE**, then press Cancel / back on the LINE page.
PASS: you return to the Login screen with a readable message, not a blank or error page.

## 4. Results

Write `PASS`, `FAIL` or `N/A`. Put the exact error text and a screenshot name in Notes.

| Check | IOS-S | AND-C | PC-C | IOS-L | AND-L | Notes |
|---|---|---|---|---|---|---|
| L1 Login screen: LINE only | | | | | | |
| L2 Log in (PC-C by QR) | | | | | | |
| R1 First login -> Register, row `NEW` | | | | | | |
| R2 Form checks | | | | | | |
| R3 Submit -> Waiting, row `PENDING` | | | | | | |
| R4 Edit while waiting, no 2nd notice | | | | | | |
| R5 REJECTED / DISABLED -> Not approved (one spare account) | | | | | | |
| B1 bootstrapAdmin (tp, once, editor) | N/A | N/A | N/A | N/A | N/A | result: |
| L3 `me` correct | | | | | | |
| N1 Telegram notice at Submit / NOTIFY_LOG | | | | | | SENT or SKIPPED_NO_CONFIG |
| L4 Reload stays logged in | | | | | | |
| L5 Re-login: same user, one row | | | | | | |
| V2 `=1+1` stays text (any one phone) | | | N/A | | | |
| V3 phone text, leading 0 kept (any one phone) | | | N/A | | | |
| C1 In-page camera | | | | | | |
| C2 Fallback opens camera | | | N/A | | | |
| G1 GPS fix | | | | | | accuracy: |
| S1 Send results (camera/GPS) | | | | | | |
| P1 Close/reopen: logged in, counter up | | | | | | counter before → after: |
| P2 Full app close: logged in, counter up | | | | | | |
| P3 Send results (storage) | | | | | | |
| I1 Stale invite link opens plain app | | | | | | |
| X1 Cancel login | | | | | | |

## 5. Gate summary

| Gate item | Result |
|---|---|
| LINE login inside LINE (auto) — L2 on IOS-L and AND-L | |
| LINE login from a phone browser — L2 on IOS-S, AND-C | |
| LINE login from desktop by QR — L2 on PC-C | |
| Register works: R1–R4 on at least one phone and PC-C | |
| bootstrapAdmin promotes tp, repeat refuses — B1 | |
| `me` correct — L3 and L5 on all | |
| Camera works or fallback opens the camera — C1 or C2 on all phones | |
| GPS fix returned — G1 on all phones | |
| S7 persistence — P1 on all | |
| "Send results" pressed on every device — S1 and P3 | |

## 6. After testing (main / qa)

Check tab `EVENT_LOG` has one `spike_S1` and one `spike_S7` row per device, with your user id (`anon` if you sent it before logging in),
and `user_register_edit` / `admin_bootstrap` rows from R4 / B1. Check `NOTIFY_LOG` has exactly one `user_pending` row per registered account.
