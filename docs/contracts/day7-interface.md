# Day 7 interface contract (back ↔ front ↔ qa) — owned by main

REV 01 · 2026-12-12 (session 09). Adds to day1–day6 contracts, which still apply except where this one says otherwise. Change only through main.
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
