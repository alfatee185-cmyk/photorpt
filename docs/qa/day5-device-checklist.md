# Day 5 device checklist (tp): PDF, print, notices, watchers

Contract `docs/contracts/day5-interface.md` REV 03. One step at a time. Write PASS or FAIL after each.
iPhone **inside LINE** unless the line says PC. Parts A to E need **one** account. Part F needs **3 accounts**.
**Part Z is required, even if a step failed.**

Date: ______  Server rev (`?page=ping`): ______  iPhone / iOS: ______  PC browser: ______

## 0. Set up (PC, once)

| # | Do | Expect |
|---|---|---|
| 0.1 | Ask main if Day 5 is deployed | Yes, ping OK |
| 0.2 | Apps Script editor: run `runSetup`. Allow the new permission if asked | No `HEADER MISMATCH`, no `WARN` about `PhotoRpt-A4` |
| 0.3 | Apps Script editor, **Triggers** page | One trigger: `sweep`, every 5 minutes |
| 0.4 | Optional: sheet `CONFIG`, fill `pdf_project` and `pdf_contract_no` | Saved |
| 0.5 | Do steps 0.3 to 0.6 of the **Day 4** checklist (your own row, and the two test users `qa-sinopec` with your email and `qa-ptt`). Only if you agreed to the test rows | Done |

"Be Vendor / Sinopec / PTT / Admin" works as in the Day 4 checklist.
A report can only be completed with the two extra `REPORT_SIGNERS` rows (Day 4 step C2).

## A. Notices (one account)

| # | Do | Expect |
|---|---|---|
| A1 | Be Vendor. Make report `QA day5`: **7 photos** (one with a long Thai caption, one with location off), Remarks in Thai, RFI, signers QA Sinopec and QA PTT | "Before submit" all done |
| A2 | **Submit and sign** | Saved at once, no waiting for mail |
| A3 | Open your email (within 1 minute) | "[PhotoRpt] Report … Rev 0 …" with Vendor, Station / KP, RFI, Title, and a link |
| A4 | Tap the link in the mail | The report `QA day5` opens (log in if asked) |
| A5 | Add the two signer rows (Day 4 C2). Be Sinopec, **Review and sign**, Accept with comment (write Thai), Save | "Waiting for PTT / WTL" |
| A6 | PC: sheet `NOTIFY_LOG`, last rows | Status `SENT`, `SKIPPED_NOT_FRIEND` or `SKIPPED_STALE`. No row stays `PENDING` or `SENDING`. No link in any cell |

## B. PDF (one account)

| # | Do | Expect |
|---|---|---|
| B1 | Be PTT, **Review and sign**, Accept, Save | "Completed", then "Preparing PDF…" |
| B2 | Wait. Do not close. Note the time: ______ | **Download PDF** and **Email me the PDF** appear (normally within 2 minutes) |
| B3 | Tap **Download PDF**, then **Save file** | The PDF opens or is saved. If nothing happens in LINE, write FAIL and go on |
| B4 | Tap **Email me the PDF** | "Sent"; the mail arrives with the PDF attached |
| B5 | Tap **Email me the PDF** again at once | Asks you to wait |
| B6 | Look for the "Completed" mail and LINE message | Mail has the PDF attached; LINE has a link |

## C. Read the PDF (PC)

| # | Do | Expect |
|---|---|---|
| C1 | Open the PDF from the mail | A4. **3 pages** (header page + 2 photo pages) |
| C2 | Page 1 | Report No, Rev, QR, header fields, 7 photos, three signatures with name, position, company, time, decision |
| C3 | Thai text (remarks, comment, captions) | Readable. No empty boxes, no marks in the wrong place |
| C4 | Anything cut off or overlapping? | No. All of the long caption is there |
| C5 | Photos | Not stretched, not cropped. 6 on page 2, 1 on page 3. "No GPS" on the right one |
| C6 | Footer of every page | Report No · Rev · Page x/3 · 12 letters and numbers |
| C7 | Drive, the report folder | One file `…_R0.pdf`. Drive `_system`: no `tmp_pdf_…` file left |

## D. Print and QR from paper (PC + iPhone)

| # | Do | Expect |
|---|---|---|
| D1 | Print the **PDF** on A4, scale **100% / Actual size** | 3 sheets, nothing cut at the edges |
| D2 | Measure the QR with a ruler | At least 2.5 cm: ______ cm |
| D3 | Scan the paper QR with the **iPhone camera** | `QA day5` opens |
| D4 | Scan the same paper QR with the **LINE** scanner | `QA day5` opens |
| D5 | PC: open `QA day5` in the app, tap **Print** | Photos load with a count, then **Print now**. No DRAFT mark |
| D6 | **Print now**: A4, scale 100% | Same page order as the PDF, 3 sheets, no empty extra sheet |
| D7 | Scan the QR on this printed sheet | `QA day5` opens |
| D8 | **Close** | The report page is as before |
| D9 | Open a draft report, **Print** (print or preview) | DRAFT on every sheet; number ends in `-dr` |
| D10 | iPhone: open a report | There is **no** Print button |

## E. Watchers, reopen, no signal (one account)

| # | Do | Expect |
|---|---|---|
| E1 | Be Admin. Home, **Watchers**, **Add watcher**: user `QA Sinopec`, All reports, Save | In the list |
| E2 | Add the same one again | Still only one row |
| E3 | **Reopen** `QA day5`, reason `test`, tap twice | "Revision 1"; the PDF buttons are gone |
| E4 | Open your email | Says the report was reopened and the old PDF is **no longer valid** |
| E5 | **Watchers**: **Remove**, then tap again | Gone |
| E6 | Turn on Airplane mode, Wi-Fi off. Open **Reports** | "No connection. Check your signal and try again." |
| E7 | Turn the signal on, try again | It works |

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
| F8 | Sinopec phone: close the app right after the last signature of another report. Wait 10 minutes | The PDF mail still arrives |
| F9 | Android phone: B2 to B4 | Same results |

## Z. LAST STEP (required)

| # | Do | Expect |
|---|---|---|
| Z1 | Do Part Z of the Day 4 checklist (your row back to Admin, test users `deleted` = `TRUE`) | Done |
| Z2 | **Watchers**: remove any test watcher | List as you want it |
| Z3 | Void the QA reports you no longer need | They show "Void" |

Notes: ______________________________________________
