# Day 1 device checklist — login + spikes S1 / S7

Gate (build plan, Sun 6): login with LINE inside LINE (auto) and from Safari; Google from Chrome;
`me` correct; camera works or the fallback opens the camera; GPS fix returned.

Tester: ______  Date: ______  Server rev (from `?page=ping`): ______

## 0. Before you start (once)

1. Main has deployed, and `tests/verify_day1.py` shows 0 FAIL.
2. `runSetup` has been run in the Apps Script editor and its log shows no empty property needed today
   (EXEC_URL, SESSION_HMAC_SECRET, ADMIN_EMAILS, LINE_LOGIN_*, GOOGLE_CLIENT_*).
3. The LINE Login channel is **Published**, or your LINE account is listed as a tester.
4. The Google OAuth consent screen is published, or your Google account is a test user.
5. Open the app link (the `/exec` link). Send it to yourself in a LINE chat so you can tap it inside LINE.
   Do not paste the link into this file.

## 1. Devices

| Code | Device / browser |
|---|---|
| IOS-S | iPhone, Safari |
| AND-C | Android, Chrome |
| PC-C | PC / Mac, Chrome (use a Chrome profile signed in to only ONE Google account) |
| IOS-L | iPhone, inside LINE |
| AND-L | Android, inside LINE |

## 2. Spikes do not need approval

The buttons **Spike S1** and **Spike S7** are on the Login, Pending and Home screens. A new LINE login shows
**Waiting for admin approval**; that is correct. You do not need to edit the spreadsheet.
Run P1 / P2 while logged in (Pending is fine).

## 3. Steps

**L1 — Login screen.** Open the link. IOS-S, AND-C, PC-C: you see **Log in with LINE** and
**Log in with Google**. IOS-L, AND-L: you see **Log in with LINE** and **Open in browser**, and no Google button.
Buttons must change from grey to active within a few seconds.

**L2 — Log in.**
- IOS-L, AND-L: tap **Log in with LINE**. It should sign in without asking for a LINE password.
- IOS-S, AND-C: tap **Log in with LINE**, enter or confirm your LINE account. Note if you end up in a
  different browser than the one you started in.
- PC-C: tap **Log in with Google** and choose the admin account.
- The first LINE login also offers to add the PhotoRpt official account as a friend. Add it.

**L3 — `me` is correct.**
- LINE, not yet approved: Pending screen shows your LINE name and role `no invite`.
- Google admin: Home shows your name, email, Role `ADMIN`, Login via `GOOGLE`, Status `ACTIVE`.
- Admin notice: see check N1.

**N1 — Telegram admin notice.** Do this at the first login of a NEW account (LINE: Pending) and at the
first admin Google login. PASS: within 1 minute the admin Telegram chat gets a message
(`new user waiting for approval` or `ADMIN signed in for the first time`) and tab `NOTIFY_LOG` has a row
with `status` = `SENT`. If the two TELEGRAM Script Properties are not set: PASS when `NOTIFY_LOG` has a row with
`status` = `SKIPPED_NO_CONFIG`. Logging in again with the same account must not send a second message.

**L4 — Reload.** Reload the page (or close and tap the link again). You stay logged in.
No error and no "Login link expired" message.

**L5 — Log in again with the same account.** Tap **Log out**, then log in again with the same method.
You must get the **same** role and status as before (not Pending again).
In tab `USERS` there is still only ONE row for that account.

**V1 — Live-only: Google identity is stable (PC-C).** After the first Google login, note `user_id` and `google_sub`
of your row in tab `USERS`. Log out, log in with Google again.
PASS: same `user_id`, no second row, and `google_sub` is unchanged and shown as plain digits
(about 21 digits; NOT like `1.03E+20`, not ending in a run of zeros).

**V2 — Live-only: a name starting with `=` stays text.** With a spare LINE account, set the LINE display name to
`=1+1` before its first login to the app, then log in. PASS: in tab `USERS` the `display_name` cell shows `=1+1`
(not `2`, not an error) and the Pending screen shows `=1+1`. Restore the LINE name afterwards.

**C1 — In-page camera.** Home / Pending / Login → **Spike S1: camera + GPS** → **Start camera** → allow → **Capture**.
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

**O1 — Open in browser (IOS-L, AND-L only).** Log out. On the Login screen tap **Open in browser**.
PASS: the app opens in Safari / Chrome (outside LINE) and shows the Google button.

**I1 — Invite link opens.** Open the app link with `?page=join&co=TESTCO&k=TESTKEY` added at the end.
PASS: the app and its Login screen load (no Google error page).

**X1 — Cancel login.** Log out. Tap **Log in with LINE** (or Google), then press Cancel.
PASS: you return to the Login screen with a readable message, not a blank or error page.

## 4. Results

Write `PASS`, `FAIL` or `N/A`. Put the exact error text and a screenshot name in Notes.

| Check | IOS-S | AND-C | PC-C | IOS-L | AND-L | Notes |
|---|---|---|---|---|---|---|
| L1 Login screen | | | | | | |
| L2 Log in (LINE; PC: Google) | | | | | | |
| L3 `me` correct (role/status) | | | | | | |
| V1 Google: same user_id on 2nd login, google_sub exact | N/A | N/A | | N/A | N/A | |
| V2 LINE name `=1+1` stays text (any one phone) | | | N/A | | | |
| N1 Telegram notice / NOTIFY_LOG row | | | | | | SENT or SKIPPED_NO_CONFIG |
| L4 Reload stays logged in | | | | | | |
| L5 Re-login: same user, one row | | | | | | |
| C1 In-page camera | | | | | | |
| C2 Fallback opens camera | | | N/A | | | |
| G1 GPS fix | | | | | | accuracy: |
| S1 Send results (camera/GPS) | | | | | | |
| P1 Close/reopen: logged in, counter up | | | | | | counter before → after: |
| P2 Full app close: logged in, counter up | | | | | | |
| P3 Send results (storage) | | | | | | |
| O1 Open in browser | N/A | N/A | N/A | | | |
| I1 Invite link opens | | | | | | |
| X1 Cancel login | | | | | | |

## 5. Gate summary

| Gate item | Result |
|---|---|
| LINE login inside LINE (auto) — L2 on IOS-L and AND-L | |
| LINE login from Safari — L2 on IOS-S | |
| Google login from Chrome — L2 on PC-C | |
| `me` correct — L3 and L5 on all | |
| Camera works or fallback opens the camera — C1 or C2 on all phones | |
| GPS fix returned — G1 on all phones | |
| S7 persistence — P1 on all | |
| "Send results" pressed on every device — S1 and P3 | |

## 6. After testing (main / qa)

Check tab `EVENT_LOG` has one `spike_S1` and one `spike_S7` row per device, with your user id (`anon` if you sent it before logging in).
