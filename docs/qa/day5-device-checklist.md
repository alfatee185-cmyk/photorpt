# One-person device run (tp): Day 4 + Day 5, everything one account can test

Contracts `day4-interface.md` REV 05 and `day5-interface.md` REV 05. Do the steps **in order**.
Write PASS or FAIL after each. iPhone **inside LINE** unless the line says PC.
The 3-account tests are in Part F below and Part G of `day4-device-checklist.md`.
**The last part (Run 7, `testEnd`) is required, even if a step failed.**

Date: ______  Server rev (`?page=ping`): ______  iPhone / iOS: ______  PC browser: ______

## How to change your role

In the Apps Script editor, choose the function in the list, press **Run**, read the log.
Then **close the app and open it again**.

| Run | You become |
|---|---|
| `testVendor` | Vendor (TestVendor) |
| `testSinopec` | Sinopec signer |
| `testPtt` | PTT / WTL signer |
| `testAdmin` | Admin |
| `testEnd` | Admin again, test signers switched off |

Two test signers, **TEST Sinopec signer** and **TEST PTT signer**, use your email. All their mail comes to you.
Before every role change: no upload bar, or it says **All photos uploaded** (photos still waiting would fail).

## Start (PC)

| # | Do | Expect |
|---|---|---|
| S1 | Ask main if the test switch is deployed | Yes, ping OK |
| S2 | Editor, **Triggers** page | One trigger: `sweep`, every 5 minutes |
| S3 | Sheet `USERS`: if you once added rows `qa-sinopec` / `qa-ptt` by hand, set `deleted` = `TRUE` | Done, or no such rows |
| S4 | Optional: sheet `CONFIG`, fill `pdf_project` and `pdf_contract_no` | Saved |
| S5 | iPhone: you are a friend of the PhotoRpt LINE account | Yes |

## Run 1: `testAdmin`

| # | Do | Expect |
|---|---|---|
| 1.1 | Log of the run | "... is now ADMIN (PTT)" |
| 1.2 | App: Home, **Watchers**, **Add watcher**: TEST Sinopec signer, All reports, **Save watcher** | In the list |
| 1.3 | Add the same one again | Still only one row |

## Run 2: `testVendor`

### Photos and the upload bar

| # | Do | Expect |
|---|---|---|
| 2.1 | New report `QA run A`. Take **7 photos**: one with a long Thai caption, one with location off | A bar: "Uploading photos: n of m", and "Don't close this page until all photos are uploaded." |
| 2.2 | While it uploads, go to Home and back | The bar stays. It does not hide any button |
| 2.3 | Wait | "All photos uploaded. You can close this page.", then the bar goes away |
| 2.4 | Airplane mode on, Wi-Fi off. Take 1 more photo, save it | "No connection. 0 of 1 uploaded, the rest will continue by itself." |
| 2.5 | Signal on, wait up to 1 minute | The photo uploads by itself. Then delete that photo, so A has 7 again |
| 2.6 | Tap a photo, then **Next** and **Previous**. Then **Show map** | Captions right; one numbered pin per photo with GPS, in the right place |
| 2.7 | New report `QA run B`, 1 photo | Uploaded |

### Submit

| # | Do | Expect |
|---|---|---|
| 2.8 | On A, look at **Submit and sign** before RFI and signers | It is off |
| 2.9 | A: Remarks in Thai, set RFI, **Choose signers**: TEST Sinopec signer and TEST PTT signer | "Before submit" all done |
| 2.10 | **Submit and sign**, tick, tap Save with the pad empty | Nothing is saved |
| 2.11 | Draw with your finger up and down; turn the phone sideways and back | The page does not move; the drawing stays |
| 2.12 | **Clear**, sign again, **Save** | Saved at once. "Waiting for Sinopec"; the number has no `-dr`. No Take photos, Edit, Set RFI |
| 2.13 | Email (within 1 minute) | "[PhotoRpt] Report … Rev 0 is waiting for your signature": Vendor, Station / KP, RFI, Title, a link |
| 2.14 | Tap the link in the mail | `QA run A` opens (log in if asked) |
| 2.15 | B: set RFI, same two signers, **Submit and sign**, draw, then **Airplane mode on**, Save | "No connection…"; the window and your drawing stay |
| 2.16 | Signal on, Save again | Saved once: one Vendor signature on B |

### Edit code (on A)

| # | Do | Expect |
|---|---|---|
| 2.17 | **Request edit**, reason `wrong photo`, **Send request** | "Code sent to: TEST Sinopec signer", a code box, minutes left |
| 2.18 | Email | "Edit code for …": 6 digits, report, your name, reason, 10 minutes, "all signatures are cancelled" |
| 2.19 | Type a wrong code, **Use code** | Refused; the box stays |
| 2.20 | Close the app, open A, **I have a code**, type the right code, **Use code** | "Revision 1"; photos can be edited; old signature under History only |
| 2.21 | Change one caption, **Submit and sign** | "Waiting for Sinopec"; a new mail with "Rev 1" |
| 2.22 | PC: sheets `EVENT_LOG` and `NOTIFY_LOG`, search for the code | It is not there |

## Run 3: `testSinopec`

| # | Do | Expect |
|---|---|---|
| 3.1 | Log of the run | "... picked as SINOPEC signer on 2 waiting report(s)" (more if you have older ones) |
| 3.2 | Home | **To sign (2)** or more |
| 3.3 | Open A, **Review and sign** | Three choices, none selected. **Cancel** |
| 3.4 | PC: sheet `REPORTS`, find A. **First write down its title exactly**: ______________ . Then add `x` to the title. Reload A, **Review and sign**, Accept, tick, draw, Save | "This report no longer matches what was signed. Contact the admin." |
| 3.5 | PC: put the old title back. **Before you go on, check that the title cell in `REPORTS` is exactly what you wrote down in 3.4** (no `x`, no extra space). If not, A cannot be signed at all. Then reload A, **Review and sign**, "Accept with comment", no comment, Save | Refused: comment needed |
| 3.6 | Write a Thai comment, Save | "Waiting for PTT / WTL"; your comment is shown |
| 3.7 | Open B, **Review and sign**, Accept, Save | "Waiting for PTT / WTL" |
| 3.8 | Email | For each report: "waiting for your signature" and "was accepted by Sinopec" |

## Run 4: `testPtt`

### Reject B

| # | Do | Expect |
|---|---|---|
| 4.1 | Home, **To sign**, open B, **Review and sign**, Reject with a comment, Save | "Revision 1" |
| 4.2 | Email | "was rejected by PTT / WTL", marked "FYI (watcher)", with your comment |

### Complete A: PDF

| # | Do | Expect |
|---|---|---|
| 4.3 | Open A, **Review and sign**, Accept, Save | "Completed", then "Preparing PDF…" |
| 4.4 | Wait, do not close. Time taken: ______ | **Download PDF** and **Email me the PDF** (normally within 2 minutes) |
| 4.5 | **Download PDF**, then **Save file** | The PDF opens or is saved. If nothing happens in LINE, write FAIL and go on |
| 4.6 | **Email me the PDF**, then tap it again at once | Sent; the second time asks you to wait |
| 4.7 | Email and LINE | "is completed" with the PDF attached (3 copies is right: you and both test signers). One LINE message with a link |

### Read the PDF (PC)

| # | Do | Expect |
|---|---|---|
| 4.8 | Open the PDF | A4, **3 pages** |
| 4.9 | Page 1 | Report No, Rev, QR, header fields, photo count 7, three signatures with name, position, company, time, decision |
| 4.10 | Thai text (remarks, comment, captions) | Readable: no empty boxes, no marks in the wrong place, nothing cut or overlapping |
| 4.11 | Photo pages | 6 + 1, not stretched, not cropped; "No GPS" on the right one |
| 4.12 | Footer of every page | Report No · Rev · Page x/3 · 12 letters and numbers |
| 4.13 | Drive, the report folder | One `…_R1.pdf`; `signatures/` has PNG files, dark on white. No `tmp_pdf_…` in `_system` |

### Paper and QR

| # | Do | Expect |
|---|---|---|
| 4.14 | Print the **PDF** on A4 at **100% / Actual size** | 3 sheets, nothing cut at the edges. QR is at least 2.5 cm: ______ cm |
| 4.15 | Scan the paper QR with the **iPhone camera**, then with the **LINE** scanner | `QA run A` opens both times |
| 4.16 | PC: open A in the app, **Print** | Photos load with a count, then **Print now**. No DRAFT mark |
| 4.17 | **Print now**, A4, 100% | Same page order as the PDF, no empty extra sheet. The QR on this sheet also opens A |
| 4.18 | **Close** | The report page is as before. On the iPhone there is **no** Print button |
| 4.19 | PC: on A tap **Show QR** | Large QR, report number, link. Scan it with the iPhone: A opens |
| 4.20 | PC: sheet `NOTIFY_LOG`, last rows | `SENT`, `SKIPPED_NOT_FRIEND` or `SKIPPED_STALE`; none stays `PENDING` / `SENDING`; no link in any cell |

## Run 5: `testVendor`

| # | Do | Expect |
|---|---|---|
| 5.1 | Open B | The reject comment is at the top; old signatures under History |
| 5.2 | **Submit and sign** | "Waiting for Sinopec"; a "waiting for your signature" mail |
| 5.3 | New draft `QA draft` (1 photo). **Show QR**, **Copy link**. Change its Station / KP and save. Open the copied link | New number; the link still opens the same report |
| 5.4 | PC: on `QA draft`, **Print** (preview is enough) | DRAFT on every sheet; number ends in `-dr`. **Close** |

## Run 6: `testAdmin`

| # | Do | Expect |
|---|---|---|
| 6.1 | B: **Choose signers**, untick TEST Sinopec signer, Save | Refused: a Sinopec signer is needed. Cancel |
| 6.2 | B: **Void**, reason, **Tap again to void** | "Void"; no sign, edit, reopen or Show QR. No mail (you are the vendor and the admin) |
| 6.3 | A: **Reopen**, reason `test` | "Tap again to reopen"; nothing changed yet |
| 6.4 | **Tap again to reopen** | "Revision 2"; the PDF buttons are gone |
| 6.5 | Email | "was reopened by the admin" and "The PDF of this report is no longer valid." |
| 6.6 | **Watchers**: **Remove**, tap again | Gone |
| 6.7 | Airplane mode on. Open **Reports** | "No connection. Check your signal and try again." Signal on: it works |
| 6.8 | Void A and `QA draft` | "Void" |

## Run 7: `testEnd` (required)

Wait 5 minutes after the last step, so all mail has gone out.

| # | Do | Expect |
|---|---|---|
| 7.1 | Run `testEnd`, close and open the app | Log "... is now ADMIN (PTT); test users off, …". Home shows **Users** |
| 7.2 | Home, **Users** | The two TEST signers are gone |
| 7.3 | Home, **Watchers** | No test watcher left |

## What one person cannot see

- Your own actions send you nothing (only "completed"). Part F shows who gets which message.
- LINE messages to signers: the test signers have no LINE.

## F. Needs 3 accounts (Vendor, Sinopec, PTT/WTL phones, and an Admin)

| # | Do | Expect |
|---|---|---|
| F1 | Vendor submits to the real signers | Sinopec gets LINE **and** mail within 1 minute; the vendor gets nothing |
| F2 | Sinopec taps the link in LINE | The report opens with **Review and sign** |
| F3 | Sinopec accepts | PTT is told it is their turn; the vendor is told Sinopec signed |
| F4 | PTT rejects with a comment | Vendor and the Sinopec signer get the comment |
| F5 | Vendor submits again, both accept | All three get "Completed" with the PDF |
| F6 | Admin voids it | All three are told the PDF is no longer valid |
| F7 | New report, submit, then add a second Sinopec signer (4th account) | Only the new signer gets a message |
| F8 | PTT closes the app right after the last signature. Wait 10 minutes | The PDF mail still arrives |
| F9 | Android phone: 2.1 to 2.5 and 4.4 to 4.6 | Same results |

Notes: ______________________________________________
