# Day 4 device checklist (tp): the 3-account part

Contract `docs/contracts/day4-interface.md` REV 05. Write PASS or FAIL after each.

**Everything one person can test (submit, sign, reject, edit code, reopen / void, QR, map) is now in
`day5-device-checklist.md`**, as one ordered run with `testVendor` / `testSinopec` / `testPtt` / `testAdmin` / `testEnd`.
Do not edit the `USERS` sheet by hand to change your role.

Date: ______  Server rev (`?page=ping`): ______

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
| G9 | Android phone: steps 2.8 to 2.12 of `day5-device-checklist.md` | Same results |

Notes: ______________________________________________
