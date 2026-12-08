# Day 4 device checklist (tp): submit, sign, reject, edit code, reopen / void, QR

Contract `docs/contracts/day4-interface.md` REV 05. One step at a time. Write PASS or FAIL after each.
iPhone **inside LINE** unless the line says Mac. Parts A to F need **one** account. Part G needs **3 accounts**.
**Part Z is required, even if a step failed.**

Date: ______  Server rev (`?page=ping`): ______  iPhone / iOS: ______

## 0. Set up (Mac, once)

| # | Do | Expect |
|---|---|---|
| 0.1 | Ask main if Day 4 is deployed | Yes, ping OK |
| 0.2 | Apps Script editor: run `runSetup` | Log has no `HEADER MISMATCH` |
| 0.3 | Sheet `USERS`: write down your `user_id`. Your row is VENDOR / TestVendor today; your ADMIN values are role `ADMIN`, party `OWNER`, company_id `306e2aaa-b598-48df-9bde-085921659d0e` (PTT) | user_id: ______ |
| 0.4 | Sheet `COMPANIES`: write the `company_id` of TestVendor, Sinopec, PTT | Written: ______ |
| 0.5 | **Only if you agreed to the two test rows** (without them nobody can be picked, so nothing can be submitted). `USERS`, new row: user_id `qa-sinopec`, full_name `QA Sinopec`, position `QA`, party and role `CONTRACTOR`, company_id = Sinopec, **email = your own email**, status `ACTIVE`, line_friend `FALSE`, line_user_id empty | Row saved |
| 0.6 | `USERS`, new row: user_id `qa-ptt`, full_name `QA PTT`, position `QA`, party and role `OWNER`, company_id = PTT, email empty, status `ACTIVE`, line_friend `FALSE`, line_user_id empty | Row saved |

**"Be Vendor / Sinopec / PTT / Admin"** below means: change role, party and company_id in your own `USERS` row,
wait 1 minute, close and reopen the app. Vendor = `VENDOR` + TestVendor. Sinopec = `CONTRACTOR` + Sinopec.
PTT = `OWNER` + PTT. Admin = your values from 0.3.

## A. Submit (be Vendor)

| # | Do | Expect |
|---|---|---|
| A1 | New report `QA day4`, take 2 photos with GPS | 2 photos on the report |
| A2 | Look at **Submit and sign** | It is off |
| A3 | Set RFI; Choose signers: QA Sinopec and QA PTT; Save | "Before submit" is all done, the button is on |
| A4 | Tap **Submit and sign** | Your name and position are filled in; no Accept / Reject choice |
| A5 | Tick "I have reviewed this report", tap Save with the pad empty | Nothing is saved |
| A6 | Draw with your finger, up and down | The page does not move while you draw |
| A7 | Turn the phone sideways and back | The drawing is still there |
| A8 | Tap **Clear**, then sign again | Only the new drawing is there |
| A9 | Tap **Save** | Status "Waiting for Sinopec"; the number has no `-dr` |
| A10 | Look at the Signatures block | Your signature image, name, position, company, time |
| A11 | Look for Take photos, Edit, Set RFI | None of them is there |

## B. Edit code (still Vendor)

| # | Do | Expect |
|---|---|---|
| B1 | Tap **Request edit**, reason `wrong photo`, tap **Send request** | "Code sent to: QA Sinopec"; a code box and minutes left |
| B2 | Open your email | A 6-digit code with report number, your name, the reason, "valid 10 minutes" and "all signatures are cancelled" |
| B3 | Type a wrong code, tap **Use code** | Refused; the box stays |
| B4 | Close the app, reopen the report, tap **I have a code** | The code box opens |
| B5 | Type the code from the email, tap **Use code** | Status "Revision 1"; photos can be edited again |
| B6 | Look at Signatures | Your old signature is under History only |
| B7 | Change one caption, **Submit and sign** again | "Waiting for Sinopec" |
| B8 | Mac: look in sheets `EVENT_LOG` and `NOTIFY_LOG` for the code | The code is not there |

## C. Sinopec signs

| # | Do | Expect |
|---|---|---|
| C1 | Mac: `REPORTS`, copy the `report_id` of `QA day4` | Copied |
| C2 | Mac: `REPORT_SIGNERS`, add 2 rows (keep the old rows): rs_id `qa-1` / `qa-2`, report_id from C1, step `SINOPEC` / `PTT`, user_id and added_by = **your** user_id, added_at = today, deleted empty | Saved |
| C3 | Be Sinopec | Home shows **To sign (1)** |
| C4 | Tap it, open `QA day4`, tap **Review and sign** | Three choices, none selected. Tap **Cancel** |
| C4a | Mac: `REPORTS`, copy the title of `QA day4`, then add `x` to it | Saved |
| C4b | Reload the report, **Review and sign**, Accept, tick, draw, Save | "This report no longer matches what was signed. Contact the admin." |
| C4c | Mac: put the old title back. Reload the report, **Review and sign** | The choices again |
| C5 | Choose "Accept with comment", leave the comment empty, tick, draw, Save | Refused: comment needed |
| C6 | Type a comment, Save | "Waiting for PTT / WTL"; your comment is shown |

## D. Reject, resubmit, complete

| # | Do | Expect |
|---|---|---|
| D1 | Be PTT, open it from **To sign**, **Review and sign**, Reject with a comment, Save | "Revision 2" |
| D2 | Be Vendor, open the report | The reject comment is at the top |
| D3 | **Submit and sign** | "Waiting for Sinopec"; old signatures under History |
| D4 | Be Sinopec, **Review and sign**, Accept, Save | "Waiting for PTT / WTL" |
| D5 | Be PTT, **Review and sign**, Accept, Save | "Completed" |
| D6 | Mac: Drive, the report folder, `signatures/` | PNG files named VENDOR_R…, SINOPEC_R…, PTT_R… |
| D7 | Mac: open one PNG | Your signature, dark on white |

## E. Admin, signal off

| # | Do | Expect |
|---|---|---|
| E1 | Be Admin, open the completed `QA day4`, tap **Reopen**, type a reason | "Tap again to reopen"; nothing has changed yet |
| E2 | Tap **Tap again to reopen** | "Revision 3" |
| E3 | Be Vendor, make report `QA void` (1 photo, RFI, both QA signers) | Ready to submit |
| E4 | **Submit and sign**, draw, turn mobile data and Wi-Fi off, Save | An error; the window stays with your drawing |
| E5 | Turn data on, tap Save again | Saved once: one VENDOR signature |
| E6 | Be Admin, on `QA void` tap **Choose signers**, untick QA Sinopec, Save | Refused: a Sinopec signer is needed |
| E7 | Tap **Void**, type a reason, tap **Tap again to void** | "Void"; no sign, edit, reopen or Show QR buttons |

## F. QR, map, photos

| # | Do | Expect |
|---|---|---|
| F1 | Mac: open `QA day4`, tap **Show QR** | A large QR, the report number and the link |
| F2 | Scan it with the iPhone camera, log in with LINE if asked | `QA day4` opens |
| F3 | Mac: new draft report, **Copy link** (in Show QR), then change its Station/KP and save | New report number |
| F4 | Open the copied link | The same report opens |
| F5 | iPhone: open a report, tap **Show map** | One numbered pin per photo with GPS, in the right place |
| F6 | Tap a photo, then **Next** and **Previous** | The other photos, with their captions |

## G. Needs 3 accounts (Vendor, Sinopec, PTT/WTL phones, and an Admin)

| # | Do | Expect |
|---|---|---|
| G1 | Vendor picks the real Sinopec and PTT signers and submits | "Waiting for Sinopec" |
| G2 | Vendor shows the QR; Sinopec scans it in LINE | The report opens with a sign button |
| G3 | PTT opens the same report now | No sign button |
| G4 | Sinopec accepts; PTT opens **To sign** | The report is there |
| G5 | Sinopec and PTT have the report open; PTT signs | "Completed" on both after reload |
| G6 | New report, submit; Vendor taps Request edit | Sinopec signer and Admin each get **their own** code by LINE and email |
| G7 | Sinopec tells the Vendor the code; Vendor types it | Revision; sheet `EVENT_LOG` `edit_code_use` shows who allowed it |
| G8 | Two Sinopec signers (needs a 4th account) tap Save at the same moment | One is accepted; the other is told to reload |
| G9 | Android phone: A4 to A9 | Same results |

## Z. LAST STEP (required)

| # | Do | Expect |
|---|---|---|
| Z1 | `USERS`: put your own row back to the values from 0.3 | Saved |
| Z2 | `USERS`: rows `qa-sinopec` and `qa-ptt`: set `deleted` = `TRUE` (do not delete the rows) | Saved |
| Z3 | Wait 1 minute, reopen the app | Home shows **Users** |
| Z4 | Void the QA reports you no longer need | They show "Void" |

Notes: ______________________________________________
