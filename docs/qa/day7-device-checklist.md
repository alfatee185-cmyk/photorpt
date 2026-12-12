# Day 7 phone run (tp, one person): LINE only for login and notices, the app in Safari / Chrome

Contract `docs/contracts/day7-interface.md` REV 06. iPhone first, then Android. Write PASS or FAIL after each step.
A FAIL does not stop the run: write what you saw and go on. **Step I-end (`testEnd`) is required.**

Date: ______  iPhone / iOS: ______  Android: ______  Main says the new version is live: ______

Changing role: in the Apps Script editor run `testVendor` / `testSinopec` / `testPtt` / `testEnd`,
then close the app and open it again. Change role only when no upload card is waiting.

## iPhone, part 1: leave LINE

Run `testVendor` first.

| # | Do | Expect |
|---|---|---|
| I1 | In LINE, tap a PhotoRpt link in an **old** message (sent before this update) | The app opens inside LINE with the box on top: "PhotoRpt works better in Safari or Chrome." and **Open in browser** |
| I2 | Log in if asked. Look at Home and one report | The box is on both. It cannot be closed and it hides no button |
| I3 | Tap **Open in browser** | Safari (your default browser) opens PhotoRpt. LINE is left. If nothing happens: write FAIL, then use LINE menu, **Open in default browser** |
| I4 | In Safari, tap **Log in with LINE** | You end up in **the same Safari**, logged in. Write what you saw on the way (LINE app / email and password / nothing): ______ |
| I5 | Look at Home in Safari | **No** box |
| I6 | Keep a bookmark of this page (Safari share button, Add Bookmark) | Saved. Close the tab, open the bookmark: PhotoRpt opens, logged in |

## iPhone, part 2: camera, GPS, notice link, PDF (all in Safari)

| # | Do | Expect |
|---|---|---|
| I7 | New report `Day7 A`, **Take photos**, **Capture** | The camera opens. Allow location when asked |
| I8 | Take 2 photos, one with a caption | Both upload. The date, GPS and vendor are on the picture. Above **Capture** there is always the amber notice "ถ่ายภาพเฉพาะจุดที่มีสัญญาณ". A card at the top says "อย่าปิดหน้านี้" with a count such as 1/2, then a green card "อัปโหลดครบแล้ว / ปิดหน้านี้ได้" for about 5 seconds |
| I9 | Set RFI, **Choose signers** (TEST Sinopec signer, TEST PTT signer), **Submit and sign**, draw, **Save** | "Waiting for Sinopec" |
| I10 | `testSinopec`: in Safari open `Day7 A`, **Review and sign**, Accept, Save | "Waiting for PTT / WTL" |
| I11 | `testPtt`: the same | "Completed", then **Download PDF** appears (normally within 2 minutes) |
| I12 | Open LINE. Tap the link in the new "completed" message | **Safari** opens, not the LINE browser. `Day7 A` opens (log in if asked) |
| I13 | **Download PDF** | All pages show, new look: 6 photos a page, all the same size. Under each photo only the number and the caption: **no** grey date / GPS line. "COMPLETED" sits in the middle of its green box |
| I14 | Go back from the PDF | You are on the report again, still logged in |
| I15 | Open the "completed" email | It ends with "If the link does not open when you tap it: copy the link into Safari or Chrome, or open PhotoRpt there and tap To sign." |

## iPhone, part 3: does Safari keep things after it is closed?

This is a test of what happens. FAIL here is important information, not your mistake.
Run `testVendor`. New report `Day7 B`, **Take photos**, take 1 photo, wait until it is uploaded.

| # | Do | Expect |
|---|---|---|
| I16 | Swipe Safari away (close it completely). Open it again, open the bookmark | Still logged in |
| I17 | Open `Day7 B`, **Take photos**. Then **Airplane mode on, Wi-Fi off**. Take 1 photo, save | The photo says "Waiting". Waiting state in Airplane mode: is the warning at the top and clear? A white card with a **red** icon and headline: "ไม่มีสัญญาณ อย่าปิดหน้านี้ … เหลือ 1 ภาพที่ยังไม่อัปโหลด ถ้าปิดตอนนี้ภาพจะหาย", and the notice above Capture turns pale red: "ตอนนี้ไม่มีสัญญาณ ยังไม่ควรถ่ายภาพ". Read it outdoors in sunlight and scroll: the card stays at the top and hides no button |
| I18 | Swipe Safari away. Airplane mode **off**. Open Safari and the bookmark. Wait 1 minute | The photo uploads by itself and `Day7 B` has 2 photos. If the photo is gone: write FAIL |
| I19 | In LINE, open an old link again. **Airplane mode on**, take 1 more photo on `Day7 B` | The box also says "รออัปโหลดภาพให้ครบก่อน" / "Wait until all photos are uploaded first." |
| I20 | Airplane mode **off**, stay in LINE until the card is gone | The sentence goes away. The box stays |

## Android (Chrome)

LINE allows one phone per account, so the box inside Android LINE cannot be tested with your account alone.
Run `testVendor`. Copy the app link from the email into **Chrome**.

| # | Do | Expect |
|---|---|---|
| A1 | **Log in with LINE** (email and password, or QR code scanned with the iPhone) | Back in Chrome, logged in. **No** box. Keep a bookmark |
| A2 | New report `Day7 C`, **Take photos**, **Capture**, 1 photo | The camera opens (not only the gallery), GPS is on the picture, it uploads |
| A3 | Close Chrome completely, open it, open the bookmark | Still logged in |
| A4 | **Take photos**, Airplane mode on (Wi-Fi off), 1 photo, close Chrome completely, signal on, open again, wait 1 minute | The photo uploads by itself |
| A5 | Open `Day7 A`, **Download PDF**, then go back | All pages (look in Downloads if it saves a file). Back on the report |

## I-end: `testEnd` (required)

Wait 5 minutes after the last step. Run `testEnd`, close and open the app: Home shows **Users**.

Notes: ______________________________________________

If you have a second LINE account on an Android phone: open a PhotoRpt link inside LINE there and do I1 to I3.
