# PhotoRpt — Build Plan v0.7 (pilot + after pilot)

Version: 0.7 — 12 Dec 2026 · Spec: `docs/specs/photorpt-spec-v0.7.md` · Contract in work: `docs/contracts/day7-interface.md`
supersedes: the Fri 11 row and the "After pilot" part of `photorpt-build-plan-v0.6.md`. The rest of v0.6 is history.

## Phase 1: pilot, Mon 14 Dec (Apps Script page in Safari / Chrome)

Rule (tp, 12 Dec): **photos only where there is signal**; don't close the page before "All photos uploaded".

Before the pilot:
1. Upload warning at the top, Thai + English (day7 G) · new PDF look (day7 E) · read calls retry once (day7 F) → deploy @12
2. Phone run: Android; rest of `docs/qa/day7-device-checklist.md`
3. tp: LINE greeting message with the app link; pilot names (Q4); tell the vendors the signal rule in person
4. `testEnd`, void the test reports, remove `TestTools.gs`

## Phase 2: own web address + premium UX (after the pilot starts)

Done together, so that every screen is rebuilt once.

### 2a. Own web address (tp, 12 Dec)

Why: Safari and LINE clear the app's storage when fully closed, so waiting photos and the login are lost (tests 7 + 12 Dec).
1. **Proof first:** a small test page on the chosen host: do storage and login survive closing Safari / Chrome? Does it open without signal? Stop here if not. Needs tp: host / domain.
2. Spec v0.8: changes D2. Screens on our address, Apps Script as the server through an API, login hand-over with no token in the URL, waiting photos kept.

### 2b. Premium UX (tp, 12 Dec, on the My reports screen)

What makes today's screens look basic (from tp's iPhone screenshot):

| Seen | Direction |
|---|---|
| Home, Status, Search box and Search button fill the first half of the screen; only 2–3 reports are visible | Compact header with a small back arrow; one search field with an icon that searches while typing; status as chips in one row (All · Draft · Waiting · Completed, with counts). Goal: 5 or more reports on the first screen |
| Every button is the same wide white box, "Home" as strong as "Search" | Clear levels: one main action per screen (navy), secondary as text or icon |
| Report cards are loose lines of text; the status is at the bottom, small and pale | Compact card: number + status on the top line, title, then station · date · photo count; a small first photo on the left; a colour edge per status |
| No sign of what to do next | "Waiting for you" first; on each card who it waits for ("Waiting for Sinopec") |
| Plain system look, not related to the PDF | One design system shared with the PDF (mockup A): navy `#0F2742`, the same greys, green / amber / red for status only, IBM Plex Sans Thai, fixed spacing and text sizes |
| Full-page waits, "Try again" on an empty page | Grey placeholder cards while loading; the old list stays visible when a refresh fails |

Screens, in this order: My reports / To sign → Report detail → Capture → New report → Review and sign → Home → admin screens.

Rules: readable outdoors (contrast AA or better, main text at least 16 px, touch targets at least 44 px), works with one hand, Thai and English at the same quality, fast on a weak signal.

Steps: (1) clickable mockup of My reports, Report detail and Capture, 2 directions, tp picks; (2) design rules as a contract; (3) build screen by screen, qa with phone screenshots; (4) tp and 1–2 pilot users try it.

Open for tp at step 1: should the app's language be Thai, English or a switch? (Today: English, with Thai only in warnings.)

Pilot feedback about screens is collected for 2b, not fixed one by one, unless it blocks work.

## Phase 3: later

RFI list as a source with number + status (waiting for tp's link), RFI OCR (Q1), rich menu, production account / storage / email (Q2).
