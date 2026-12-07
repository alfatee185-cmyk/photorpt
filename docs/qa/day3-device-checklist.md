# Day 3 device checklist (tp) — camera, upload queue, photos, RFI, signers

Contract `docs/contracts/day3-interface.md` REV 01. One step at a time. Write PASS or FAIL after each.
If a step fails, write what you saw (a screenshot helps) and go on.

**Gate:** Parts A, B, C, D, E on the iPhone **inside LINE**. Part F on the Mac.
Part G (Android) is **before the pilot**.

Parts A–E: you must be **logged in as a Vendor**. Steps 0.6–0.10 switch your own account; the **last step puts it back**.

Date: ______  Server rev (from `?page=ping`): ______  iPhone / iOS: ______

## 0. Before you start

0.1  Main has deployed and the ping is OK.
0.2  Apps Script editor: run `runSetup`. Allow any permission Google asks for.
0.3  The run log has no `HEADER MISMATCH`.
0.4  iPhone: Settings → Privacy → Location Services is ON for LINE, with Precise Location ON.
0.5  Stand outdoors or at a window, so GPS can get a fix.

0.6  Sheet `USERS`, your row. Write the old values: role ______  party ______  company_id ______
0.7  Sheet `COMPANIES`: copy the `company_id` of **TestVendor**.
0.8  Your `USERS` row: set role = `VENDOR`, party = `VENDOR`, company_id = the TestVendor id.
0.9  Wait 1 minute (the server remembers the old role for 60 seconds).
0.10 Close and reopen the app. Home shows **New report**.

## A. First photo (iPhone, in LINE)

A1   Open the app from a chat in LINE. Log in if asked.
A2   Tap **New report**, fill station, discipline and title `QA day3`, then **Save**.
A3   Tap **Take photos**. If asked for location, tap **Allow**.
A4   Within a minute the screen shows `GPS ±… m`.
A5   Tap **Capture**. The **camera** opens directly, with no photo library choice.
A6   Take a picture with the phone upright.
A7   A preview appears, with the keyboard ready in **Caption**.
A8   Tap **Save** with the caption empty. It is refused.
A9   Type `A9 upright` and tap **Save**. It returns to **Capture** and shows `1 of 24`.
A10  Tap **Capture**, take one with the phone sideways, caption `A10 sideways`, **Save**.
A11  Tap **Capture**, take one, tap **Retake**, take another, caption `A11 retake`, **Save**. It shows `3 of 24`.
A12  Go back to the report. Three photos, `#1` to `#3`, in the order taken.
A13  Tap photo `#1`. The picture is the right way up.
A14  Its stamp shows date and time (+07), lat, lon ±m and the vendor name, all readable and none cut off.
A15  The stamp time matches your watch and the position matches where you stand.
A16  Check `#2` (sideways) the same way.

## B. 12 photos, data off for half

B1   New report, title `QA 12`. Tap **Take photos** and wait for `GPS ±… m`.
B2   Take photos with captions `01` to `06`.
B3   Turn **Mobile Data and Wi-Fi off** (not Airplane mode). Keep the app open.
B4   Take photos with captions `07` to `12`. Each one saves without an error.
B5   The screen shows `12 of 24`.
B6   Go back to **Home**. It shows how many photos are waiting.
B7   Turn data on again. Do not tap anything else.
B8   Within about 2 minutes the waiting message disappears.
B9   Open `QA 12`. There are exactly 12 photos, captions `01`–`12` in that order, none twice.
B10  Photos `07`–`12` show the time they were **taken**, not the time they were uploaded.
B11  Note any flag words under any photo: ______

## C. Close the app with photos waiting

C1   New report, title `QA close`. Tap **Take photos**.
C2   Turn data off. Take 2 photos, captions `C1` and `C2`.
C3   Close the LINE browser page (the × button).
C4   Swipe LINE away from the app switcher, so it is fully closed.
C5   Turn data on. Open the app in LINE again.
C6   Within about 2 minutes `QA close` has both photos, `C1` then `C2`, once each.
C7   Repeat C2–C5 with one photo, but wait 10 minutes before C5. It still arrives.
C8   Was a "Keep this page open" message shown at any time? Write yes or no: ______

## D. Edit photos, GPS off (report `QA day3`)

D1   Edit the caption of `#1`. It changes and stays after leaving and reopening the report.
D2   Tap **Move down** on `#1`. The order changes and stays after reopening.
D3   Tap **Delete** once. Nothing is deleted yet.
D4   Tap again. The photo goes and the rest are numbered from `#1`.
D5   iPhone Settings: turn location for LINE **off**. Open **Take photos**. It shows `No GPS`.
D6   Take a photo and save. Its stamp says `No GPS` and the report shows "No GPS" under it.
D7   Turn location for LINE back **on**.

## E. RFI and signers

E1   On `QA day3` tap **Set RFI**. Type number `RFI-TEST-001`, title `Test`, save. Both are shown.
E2   On `QA 12` tap **Set RFI**, search `TEST`. `RFI-TEST-001` is listed. Tap it.
E3   On the same report tap **Set RFI** and type `rfi-test-001`. No second RFI is created (sheet `RFI`: one row).
E4   Tap **Choose signers**. It says "No approved Sinopec users yet. Contact admin." and the same for PTT / WTL.
E5   **Before the pilot** (needs approved Sinopec and PTT/WTL accounts): tick one in each list and save.
     The names appear on the report.
E6   "Before submit" matches the report: photos, uploads, RFI, signers.
E7   Edit the report title and save while a photo is still uploading (data slow or just after B7). The save succeeds.

## F. Mac (Chrome)

F1   Open the app and open `QA 12`. Photos show, a click opens full size.
F2   As Vendor: tap **Take photos**. It says "Use a phone to take photos." and no file chooser opens.
F3   (After the last step, as ADMIN again) Open a Draft report: no photo edit or delete buttons, but **Choose signers** is offered.

## H. Photo quality and size (D38) — Mac

H1   Drive: open `PhotoRpt/reports/…/<report no of QA 12>/photos/`. There are 12 files.
H2   Write the file sizes: smallest ______ KB, largest ______ KB.
H3   The `thumbs/` folder next to it has 12 files.
H4   Download one outdoor photo with fine detail. Put it in a document at **9 cm wide** and print on A4.
H5   On paper the stamp is readable without a magnifier.
H6   On paper the detail you need for inspection (weld, tag, gauge) is clear enough. If not, say what is lost: ______
H7   Sheet `PHOTOS`: each of the 12 rows has lat, lon, captured time, caption.

## Z. LAST STEP — REQUIRED, even if a step above failed

Z1   Sheet `USERS`, your row: put back the three old values from step 0.6.
Z2   Wait 1 minute.
Z3   Close and reopen the app. Home shows **Users**.
Z4   Then do step F3.

## G. Android — before the pilot (not today; repeat 0.6–0.10 first and Z after)

G1   Open the app in LINE on an Android phone, logged in as a Vendor.
G2   Do A3–A16. Note the phone model: ______
G3   Do B1–B9.
G4   Do C1–C6.
G5   After taking a photo the app does not restart or return to Home.

Notes: ______________________________________________
