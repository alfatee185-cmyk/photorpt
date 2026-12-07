# Day 2 device checklist (tp) — users, companies, reports

Contract `docs/contracts/day2-interface.md` REV 03. Do one step at a time. Write PASS or FAIL after each.
If a step fails, write what you saw and go on to the next step.

**Today's gate is Part A and Part D only.** Parts B, C and E need a second LINE account. They are
**deferred until before the pilot** (tp, 7 Dec; tracked in HANDOFF.md).

Date: ______  Server rev (from `?page=ping`): ______

## Before you start

0.1  Main has deployed and the ping is OK.
0.2  Apps Script editor: run `runSetup`. If Google asks for permission, allow it.
0.3  The run log shows `MASTER_LOC seeded` and `MASTER_PKG seeded`, and no `HEADER MISMATCH`.
0.4  Script Property `LINE_MSG_TOKEN` is set. (Without it, LINE messages are skipped.)

## Part A — iPhone, you as ADMIN

A1   Open the app. Home shows your card and **Users**, **Companies**, **Reports**. No "New report".
A2   **Device tests** is at the bottom of Home.
A3   Tap **Companies**. You see Sinopec, PTT, WTL, TestVendor. Nothing is cut off at the side.
A4   Tap **Add company**. Name `QA Vendor`, short code `qav`, party Vendor. Save. It is listed as `QAV`.
A5   Add another with short code `QAV`. It is refused, with a message at Short code. Go back.
A6   Edit `QA Vendor`: change the name to `QA Vendor 2`. Party cannot be changed. Save.
A7   Tap **Users**. Tap **Edit** on your own row. Role and status cannot be changed.
A8   Change your position, Save. It is saved. Change it back.

## Part B — approve a second person (DEFERRED until before the pilot)

You need a second LINE account (a colleague's phone, or a spare account).

B1   Second phone: open the app, log in with LINE, add the official account as a friend.
B2   Second phone: register as Vendor / Subcontractor, company `QA Vendor 2`. It shows "Waiting".
B3   Your iPhone: go to Home. **Users** shows the count 1.
B4   Tap **Users**. Tap **Reject** once. Nothing is rejected yet; the button asks for a second tap.
B5   Tap it again. The person moves out of Pending.
B6   Second phone: close and reopen the app. It shows "Not approved". A LINE message arrived too.
B7   Your iPhone: tap **Approve** on that rejected person.
B8   Second phone: reopen the app. Home shows **New report** and **My reports**.
B9   Second phone: a LINE message and an email "[PhotoRpt] …" arrived. The link in it opens the app.
B10  Sheet `NOTIFY_LOG`: one row per message, status SENT. No link and no token in any cell.

## Part C — reports (second phone, Vendor) (DEFERRED until before the pilot)

C1   Tap **New report**. Date and time already show now.
C2   Tap **Save** with an empty form. Messages appear at Station, Discipline and Title.
C3   Type `5.1` in Station. Suggestions appear. Tap `BV5.10`.
C4   Discipline `Civil`, title `QA test 1`. Save. The number is `PR-BV5.10-CIV-0001-dr`.
C5   Drive: `PhotoRpt/reports/BV5.10/2026-12/` has a folder with that number (without `-dr`).
C6   Tap **Edit**. Change only the title. No renumber warning. Save. Same number.
C7   Tap **Edit**. Change Station to `BV5.11`. "Saving will give this report a new number." Save.
C8   The number starts `PR-BV5.11-CIV-`. In Drive the same folder moved to `BV5.11` and was renamed.
C9   New report with Station `1-2`, title `=1+1`. Save. Both show exactly as typed, not a date or `2`.
C10  New report, fill it, turn on Airplane mode, tap **Save**. A message appears within 25 s.
C11  Turn Airplane mode off, tap **Save** again. Exactly ONE new report is in the list.
C12  **My reports**: search `QA`. Filter status Draft, then Completed (shows "No reports found.").
C13  Your iPhone (ADMIN): **Reports** shows these reports. Open one: there is no **Edit** button.

## Part D — Mac (Chrome)

D1   Open the app, log in with LINE (QR code). Home shows the ADMIN buttons.
D2   **Users**, **Companies**, **Reports** open and look right on a wide screen.
D3   **Companies**: set `QA Vendor 2` to Inactive. Then **Users** → **Edit** your own row: it is not in the Company list.
     Leave your company as it is.

## Part E — conflict check (DEFERRED until before the pilot; needs Part C, vendor on two devices or tabs)

E1   Open the same report in both. Tap **Edit** in both.
E2   Save a title change in the first. Then save in the second.
E3   The second shows "This was changed by someone else. Reload and try again." Tap **Reload**.
E4   The form now shows the first change.

## After

F1   `QA Vendor 2` stays in the pilot data, set to Inactive. Tell main if it must be tombstoned.

Notes: ______________________________________________
