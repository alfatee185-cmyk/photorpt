# Day 7 interface contract (back ↔ front ↔ qa) — owned by main

REV 07 · 2026-12-12 (session 10; K = two small fixes before the pilot; J = softer red, replaces the red of I.3 and I.5; I = look of the warning card; G, H = upload warning at the top, Thai + English; F = automatic retry of read calls; E at the end replaces the PDF look of D). Adds to day1–day6 contracts, which still apply except where this one says otherwise. Change only through main.
Scope: (A) links sent in LINE open in the phone's own browser; (B) a banner for anyone still inside LINE; (C) wording; (D) PDF photo cell without the repeated date / GPS line.
Why: tp, 12 Dec: PhotoRpt is a web app in Safari / Chrome. LINE is only for login (OAuth) and notices. tp, 12 Dec, on the PDF: the photo already has date, GPS and vendor burned in, and the PDF prints them again.

## A. LINE links (back, Notify.gs)

- One helper `externalLink_(url)`: adds `openExternalBrowser=1` (`?` when the url has no query, else `&`); blank url → ''; a url that already has it is unchanged.
- Used for the link in **LINE push bodies only**: `notifyUser_` (EXEC_URL or opt.link) and outbox `deliver_` (QR url or EXEC_URL).
- Not used in: email bodies, Telegram, `qrUrl_` / `qr_url` / the QR picture (keep the QR small), OAuth `redirect_uri`, the `EXEC_URL` property.
- `notifyUser_` now builds a different body for LINE and for mail. NOTIFY_LOG still never holds a link.
- `doGet` ignores the extra parameter (check all 4 paths: ping, OAuth callback, QR landing, default). No change expected in Main.gs.

## B. Banner inside LINE (front, App.html + ClientApp.html + Css.html)

- Shown when `navigator.userAgent` contains ` Line/`, on every view (Login and Register too), above the page content. Not shown anywhere else. It can't be dismissed, and it blocks nothing: the app still works inside LINE.
- Text: "PhotoRpt works better in Safari or Chrome." (bold) + link button **Open in browser** + small text "If nothing happens: LINE menu → Open in default browser."
- The button is an `<a target="_top">` to `BOOT.exec_url` + `openExternalBrowser=1`. When `BOOT.pending` has r and q, they are kept (URL-encoded), so a scanned QR still lands on its report. Never put the session token in a URL.
- If photos are waiting in the queue, the banner also says "Wait until all photos are uploaded first." (waiting photos stay in LINE's storage and do not move to the other browser). Update it when the queue changes.
- Print view and its printed page do not show the banner.

## C. Wording

- front, ClientQueue.html: the upload bar always says "Don't close this page…", inside LINE too. Remove the LINE / this page switch.
- back, `mailFooter_()` becomes: `If the link does not open when you tap it: copy the link into Safari or Chrome, or open PhotoRpt there and tap To sign.`
- front, `docs/guide/quick-guide-v0.2.md` (new file, v0.1 stays): same content and size limit (one A4 page, ≤ 450 words, Thai, button names in English from `src/*.html`), rewritten for Safari / Chrome: open the link from the LINE chat → it opens in the browser → **Log in with LINE** once → keep a bookmark. Photo uploads: keep the **page** open. Don't promise that waiting photos survive closing the browser; that is not proven.

## D. PDF photo cell (back, Pdf.gs)

- Under each photo: only `#n Caption` (max 2 lines, as now). The grey "date · lat, lon ±acc" line is gone.
- Only when the photo has `flag_reason`: one 7 pt grey line under the caption with the flags in words, joined by ", ", using the same words as `FLAG_TEXT` in ClientDetail.html. Unknown flag → its raw name.
- The space goes to the photo: caption area ≈ 24 pt. Only a cell with a flag gives up the extra ≈ 10 pt.
- Remove `pdfGps_` if nothing uses it. Everything else in day6 G is unchanged.

## Tests (qa)

- `tests/verify_day7_backend.js`: externalLink_ cases; LINE body has the parameter, mail / Telegram / NOTIFY_LOG / QR / redirect_uri don't (notifyUser_ and outbox, with and without report); footer text; doGet's 4 paths with the extra parameter; PDF cells: no date / GPS line, flag line only with a flag, nothing overlaps, photo ratio kept.
- `tests/verify_day7_client.py`: banner with a LINE user agent and without; pending r / q kept in the link; no token in the link; waiting-photos text; not in print; upload bar wording.
- Older assertions that this contract changes are updated, not deleted. Re-run all suites + `node tools/es5check.js`.
- `docs/qa/day7-device-checklist.md`: short phone run (iPhone, then Android), listed in "Live only" below.

## Live only (phone, not provable offline)

1. A LINE notice link opens in Safari / Chrome, not in LINE.
2. The banner button leaves LINE. (Unknown: the app sits in Google's iframe.)
3. LINE login from Safari / Chrome returns to the same browser, logged in.
4. **Storage:** close Safari completely, reopen: still logged in? Then in Airplane mode with Wi-Fi off, 1 photo "Waiting", close Safari completely, go online, reopen: does the photo upload? Safari may clear storage of embedded pages when it quits, and the app runs in Google's iframe, so moving to Safari may **not** fix the Day 3 Part C loss.
5. Capture opens the camera; GPS works.
6. Download PDF shows all pages, and going back works.

## REV 02 (tp, 12 Dec 14:10: PDF "not premium" → mockup A chosen)

### E. PDF look = mockup A (back, Pdf.gs + TestTools.gs). Replaces the look of day6 G and section D; the rest of day6 G stays.

Model: `~/Downloads/PhotoRpt-mockup-A2.pdf` (on tp's Mac, not in git: real photos and a real signature). tp's rule: **photos are the same size on every page**; a last page with few photos is not enlarged or rebalanced.

Page: A4 portrait, margin 34 pt left / right. All sizes in pt. Colours: navy `#0F2742`, ink `#111827`, label grey `#64748B`, sub-text `#475569`, rule `#CBD5E1`, green `#0B7A4B` on `#E7F5EE`, amber `#92400E` on `#FEF3C7`, footer grey `#94A3B8`.

1. **Header** (every page), no colour bar:
   - Project name (`pdf_project`), upper case, 7.5, label grey, y 26. "Inspection Photo Report", 19 bold navy, y 37. Report no, 9.5 bold navy, then "Rev n", 8.5 label grey, y 64.
   - QR 72 × 72 at the top right, y 22 (quiet zone kept). Left of it a "COMPLETED" chip, 80 × 18, 7.5 bold green on the light green box.
   - Logos, when set: between the title and the chip, at most 22 high. Not set → nothing, no gap.
   - Navy rule 1.6 thick, y 100, full content width.
2. **Details**, 4 equal columns, label 6 grey upper case over value 9 bold ink, 27 per row:
   - Row 1: STATION / KP · DISCIPLINE · INSPECTION DATE · VENDOR / SUB
   - Row 2: INSPECTION ITEM (2 columns) · RFI NO · LOCATION
   - SYSTEM / PACKAGE and CONTRACT NO (`pdf_contract_no`) only when set: one more row. REMARKS: one line as now, full text on the last page as now.
   - Long values shrink, then clip with "…"; nothing overlaps the next column. Thin grey rule below.
3. **Photos**: 6 per page, in order, no grey cells, never cropped or stretched, 0.5 border `#CBD5E1` around the photo itself.
   - The grid is chosen **once per report**: half or more portrait → 3 columns × 2 rows (gutter 12); otherwise → 2 columns × 3 rows. Read each photo's shape from its picture (the thumbnail is enough). A shape that can't be read counts as portrait.
   - Cell size is worked out from a full page and is the same on every page. A photo of the other shape is fitted to the cell **width or height, aligned to the top** (centred left-right), and its number and caption sit **right under the photo**, not at the bottom of the cell (main, 12 Dec, after the landscape mockup `~/Downloads/PhotoRpt-mockup-landscape.pdf`). In the 2 × 3 landscape grid the caption area may shrink to about 28 to keep the photos large (about 190 × 143).
   - Below the cell: number "01" 8 bold navy, then the caption 8 ink, max 2 lines, clipped with "…".
   - Flags: amber chip inside the photo, top right, 6.5 bold, words as in `PDF_FLAG_TEXT`, joined by ", ". It must not cover the burned-in stamp at the bottom. The flag line under the caption (D) is gone.
4. **Sign-off strip** (every page): navy rule 1.6 on top, 3 equal columns, thin grey lines between them. In each: party 6.5 grey upper case on the left, decision 6.8 bold green on the right; signature at most 90 × 30, left aligned; name 8.5 bold; "Position, Company" 7; date and time 7. Missing → "—".
   - The stored signature picture has a lot of white around the ink. Keep it inside its area and as large as fits; cropping the empty white is allowed only if simple in Slides.
5. **Footer**: left "Report no  Rev n  Content ID <12 characters>" 6.5 footer grey; right "Page x of y" 7 bold `#475569`.
6. **Font**: `IBM Plex Sans Thai` (a Google font in Slides), regular and bold only, one constant `PDF_FONT`. The text measuring must fit this font, Thai included.
7. Comments / full remarks, file name, folder, JOBS, retry, QR target, content hash: unchanged.
8. **`testPdfLook()` in TestTools.gs**, editor only (same guard as testHashWhy): builds the PDF of the newest COMPLETED report with the current code and saves it as `LOOK_<report no>_<HHmm>.pdf` in the report's folder. It does not touch REPORTS, JOBS, the archived PDF or notices. Removed with TestTools.gs before the pilot. It logs the file name only.

PDFs already archived are not rebuilt.

### Tests for E (qa)

- Same photo size on every page (6 + 1, 24, 1 photo); grid choice (all portrait, all landscape, mixed, half / half, unreadable); ratio kept; nothing overlaps the strip, footer or next column with long Thai values; chip only with a flag and above the stamp; "COMPLETED" chip, QR 72, strip and footer on every page; contract no / system / logos only when set; page count unchanged (day6 G).
- `testPdfLook`: refused outside the editor; writes nothing to the sheet.
- Draw the layout items to a PNG from the fake Slides and look at it next to the mockup.

## REV 03 (tp, 12 Dec 14:15: "Something went wrong on the server (reportGet)"; Try again worked)

### F. Read calls try once more by themselves (front, ClientRpc.html)

- `rpc()`: when a **read-only** call fails with `ServerError` or `Offline` **from the failure handler or a throw** (no answer from our code), it is sent once more after 1.5 s. The banner and `cb` come only after the second failure. `cb` still runs exactly once.
- Read-only list, fixed in one constant: me, reportGet, reportList, photoThumbs, photoGet, signatureImages, reportByQr, pdfStatus, rfiSearch, plus other pure reads found in src (front lists them in its report). Never a call that writes, sends or signs.
- **Correction (main, 12 Dec):** a read-only call that is answered `{ok:false, err:'ServerError'}` is retried too (an exception inside our server code gives the same banner as tp saw, and a read is safe to repeat). Every other `{ok:false, err:...}` answer is never retried. `navigator.onLine === false` → no second try, the answer is Offline at once. The read-only list also has signerCandidates, pdfGet, masterList, companyList, companyAdminList, userList, watcherList. The time limit (`timeoutMs`) covers both tries together. If the token changed in between, there is no second try.
- The console log names the function and the raw message for both tries.

Tests (qa): first fails then works → no banner, cb once; both fail → one banner, cb once; a write call is never repeated; `{ok:false, err:'ServerError'}` is repeated once for reads only, other `{ok:false}` answers never; onLine false → no second try; timeout during the wait; token change.

## REV 04 (tp, 12 Dec: pilot only where there is signal; clearer warning, better placed, Thai + English)

Why: photos still waiting are lost when Safari or LINE is fully closed (phone tests 7 and 12 Dec). Until the app has its own web address, the warning is the only protection.

### G. Upload warning (front, ClientQueue.html, ClientCapture.html, App.html, Css.html)

Thai first and larger, English under it. Plain text only.

1. **The upload bar moves from the bottom to the top of the screen** and stays there while scrolling, on every view and on top of every overlay (Capture, signature, photo view), as today at the bottom. The room it takes (`--ub`) moves to the top too: it covers no title, Back button, Capture button or error banner. Respect the phone's safe area at the top. One bar only: nothing stays at the bottom.
2. **States** (colour + sign + text; colour is never the only signal):

| State | Look | Thai | English |
|---|---|---|---|
| photos uploading or waiting | strong amber, dark text, "!" sign | **อย่าปิดหน้านี้ ถ้าปิด ภาพที่ยังไม่อัปโหลดจะหาย** · กำลังอัปโหลด {done} จาก {total} ภาพ | Do not close this page. Photos not uploaded yet will be lost. Uploaded {done} of {total}. |
| no connection, photos waiting | red, white text | **ไม่มีสัญญาณ อย่าปิดหน้านี้** · เหลือ {n} ภาพที่ยังไม่อัปโหลด ถ้าปิดตอนนี้ภาพจะหาย | No connection. Do not close this page. {n} photo(s) not uploaded will be lost. |
| a photo failed (needs attention) | red, with the existing open button | **มี {n} ภาพอัปโหลดไม่ได้ อย่าปิดหน้านี้** · กรุณาตรวจสอบ | {n} photo(s) need attention. Do not close this page. |
| all uploaded | green, "✓", 5 s as now | **อัปโหลดครบแล้ว ปิดหน้านี้ได้** | All photos uploaded. You can close this page. |

   Waiting and failed together: show both lines. The progress line stays. In the waiting states the first Thai line is at least 1.1 rem bold.
3. **Capture view, before taking a photo:** a fixed notice directly above the **Capture** button, always there:
   - With connection: "ถ่ายภาพเฉพาะจุดที่มีสัญญาณ และรอให้อัปโหลดครบก่อนปิดหน้านี้" / "Take photos only where there is signal. Wait until all are uploaded before you close this page."
   - `navigator.onLine === false`: red, "ตอนนี้ไม่มีสัญญาณ ยังไม่ควรถ่ายภาพ" / "No connection now. It is better not to take photos yet." The Capture button still works. It updates on the `online` / `offline` events.
4. **Closing the tab with photos waiting:** a `beforeunload` handler asks the browser's own question where the browser supports it. Set only while photos are waiting, and not for our own login link. iPhone usually ignores this, so it is an extra, not the protection.
5. **LINE banner waiting line** (section B) gets Thai too: "รออัปโหลดภาพให้ครบก่อน" / "Wait until all photos are uploaded first."
6. Not in the print view and not on paper. The text is readable at 320 px with no sideways scroll; the bar is at most about a quarter of a 320 × 640 screen (waiting + failed together may take about 30%: accepted). `role="status"` stays; the progress count must not be read out on every change.

### H. Quick guide (front)

- `docs/guide/quick-guide-v0.3.md` (new file; v0.2 stays): add the rule near the top of the Vendor part in bold, "ถ่ายภาพเฉพาะจุดที่มีสัญญาณ อย่าปิดหน้าเว็บจนกว่าจะขึ้นว่าอัปโหลดครบแล้ว ภาพที่ยังไม่อัปโหลดจะหายถ้าปิดหน้า", and update the bar texts. Still one A4 page.

### Tests for G, H (qa)

Every state and its two languages; bar at the top on every view and overlay, covering nothing; on / offline switching; notice above Capture; `beforeunload` only while photos wait; print; 320 and 390 px screenshots of every state. Older assertions on the bar's place and text are updated. `docs/qa/day7-device-checklist.md`: the new texts, and one phone step "waiting state in Airplane mode: is the warning at the top and clear?".

## REV 05 (tp, 12 Dec 14:55: the flat bar is "too flat"; card mockup approved)

### I. Look of the upload warning (front; replaces the look in G, the texts' meaning and the behaviour of G stay)

Model: `docs/design/upload-warning-mockup-v0.1.html` (open in a browser; exact sizes, shadows, icons). Not started when this was written.

1. The full-width bar becomes a **floating card** at the top (12 px side margin, 18 px corners, soft two-layer shadow), over the navy header. It still stays at the top while scrolling, on every view and overlay, and the page still keeps room for it (`--ub`): it covers no title, button or error banner.
2. Card: icon tile 46 px with a gradient (inline SVG: upload, no signal, warning, check) · short bold Thai headline 18 px · Thai detail 14.5 px · English 12.5 px · large count "2/5" on the right (or the button **ตรวจสอบ / Open** when a photo failed) · 7 px progress line on the bottom edge.
3. Colours: uploading = white card, amber accents. All uploaded = white card, green. **No connection and failed = red gradient card (`#D32F3C` → `#A30D1D`), white text, light icon tile** (main's recommendation, accepted by tp's "go ahead"), because that is when photos are at risk, and it must be seen in sunlight.
4. Texts: uploading "อย่าปิดหน้านี้" + "ภาพที่ยังไม่อัปโหลดจะหาย"; no connection "ไม่มีสัญญาณ อย่าปิดหน้านี้" + "เหลือ {n} ภาพที่ยังไม่อัปโหลด ถ้าปิดตอนนี้ภาพจะหาย"; failed "มี {n} ภาพอัปโหลดไม่ได้" + "อย่าปิดหน้านี้ กรุณาตรวจสอบ"; done "อัปโหลดครบแล้ว" + "ปิดหน้านี้ได้". English as in G. Waiting + failed together: one red card with both, not two cards.
5. Capture notice: soft amber box with a camera icon, "ถ่ายภาพเฉพาะจุดที่มีสัญญาณ" + "รอให้อัปโหลดครบก่อนปิดหน้านี้" + English; without connection: red version as the card. The Capture button gets the navy gradient and shadow of the mockup.
6. Font IBM Plex Sans Thai from Google Fonts, with the system font as fallback: the page must never wait for it.
7. Contrast AA for all text, 320 px without sideways scroll, no Thai word cut in the middle (`กรุณาตรวจสอบ`, `ถ้าปิดตอนนี้`), motion only as a soft fade and off with `prefers-reduced-motion`. Nothing in print.

8. **Size limits (main, 12 Dec, after qa's measurements):** waiting + failed together may take up to 33% of a 640 px high screen (211 px), in place of G.6's "about 30%"; every other state stays at about 25%. Below 360 px width the side margin may be 10 px and the icon tile 36 px.

Tests (qa): the G tests on the new card, contrast per state, 320 / 390 px screenshots of every state.

## REV 06 (tp, 12 Dec, on the T70 screenshots: "the red alert is too hard")

### J. Softer red (front; replaces the red gradient cards of I.3 and the red notice of I.5, everything else of I stays)

1. **No connection, failed, waiting + failed, offline + failed:** white card as in the mockup: red gradient icon tile (`#EF4444` → `#A30D1D`) with white icon, headline `#A30D1D`, detail `#1F2937`, English `#526071`, count navy / grey, progress line red on `#E5EAF0`, **ตรวจสอบ / Open** button `#A30D1D` with white text. In the combined card the line between the two parts is light grey.
2. **Capture notice without connection:** pale red box `#FFF0F1`, border `#F2A9B0`, red icon tile, headline `#A30D1D`, English `#526071`, as in the mockup.
3. No large solid red area anywhere in the warning. Sizes, texts, behaviour and the uploading / done states do not change. Contrast AA stays.
4. Guide v0.3: the card is white with red (ขาว-แดง), not red.

Tests (qa): colours and contrast of these states updated; new screenshots at 320 / 390 px.

## REV 07 (tp, 12 Dec evening, Mac screenshots; "go")

### K. Two small fixes before the pilot (front). The new desktop look itself comes later (plan 2b).

1. **Test buttons hidden:** the "Device tests" block with "Spike S1" and "Spike S7" is shown to nobody, on any view (Login, Register, Waiting, Home). No empty line or heading is left behind. `ClientSpikes.html` stays in the project until `TestTools.gs` is removed; its views can't be opened from the screens.
2. **Wide views line up:** on My reports and the other `.view.wide` screens, the Back button, filters, search, notices and the list share the same left and right edges at every width. From 720 px up, status, search field and Search button sit on one row. **Correction (main, 12 Dec):** from 720 px up, single buttons on these screens (← Home, Add company, Add watcher, Reload, Try again, Save / Cancel) are as wide as their text (at least 120 px), start at the left edge and are never stretched; only the filter row, notices, cards and the list fill the width. Forms with fields under each other (Add watcher) keep today's 528 px limit, starting at the left edge. Below 720 px nothing changes.

Tests (qa): no visible test button on any view; edges equal at 390, 768, 1280, 1440 px; older assertions that expect the buttons are updated, `verify_day1.py` (live) too.
