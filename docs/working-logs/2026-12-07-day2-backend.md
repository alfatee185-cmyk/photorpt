---
tags:
  - working-log
date: 2026-12-07
session: 04
topic: day2-backend
system: claude-code
status: done
linked: []
impl-ref: git:a93e09f
---

# Day 2 backend: admin, masters, reports (T11, T12)

> [!info] Quick Links
> [[index]] | [[../../HANDOFF]] | [[../../CLAUDE]]

---

## Context

Day 2 of the pilot sprint, tasks T11 and T12. Contract `docs/contracts/day2-interface.md` REV 03, spec v0.7. Owner: back.

---

## Problem / Question

The app needed admin approval of users, company maintenance, user notices, location and discipline masters, and report create / edit / list with numbering and Drive folders.

---

## Options / Analysis

| Option | Pros | Cons |
|--------|------|------|
| Station/KP matching as in SiteLog (code found anywhere in the text) | Picks codes out of chat-style text | In a form field it mangles free text ("Trench 5" would become H5) |
| Match the whole entry only | Free text stays free text | "near BV5.8 gate" is not recognized |
| `ensureFolder_` under the script lock | Two calls can never make two folders | Holds the lock during Drive calls |
| Create outside the lock, then discard a duplicate | Shorter lock | Can leave duplicate station / month folders |

---

## Decision & Rationale

> [!success] Decision
> - Whole-entry matching, one code per site (`BV5.8`), anything else `OTHER` (contract REV 03).
> - `ensureFolder_` runs after the save lock and takes the lock itself.
> - `system_package` = SiteLog work group (`Pipeline`, `Station/Block Valve`). Assumed; not named in the spec.
> - Master seed holds only what the two source repos state. Unknown values stay blank.
> - `REPORTS.updated_at` is the edit version: milliseconds, text column, always later than the old value.

**Why:** a wrong location code ends up in the report number and folder name, so recognizing less is safer than guessing.

---

## Implementation

- [x] T11: `SheetConfig.gs@06` (REPORT_SIGNERS, WATCHERS, REPORT_NOS, TEXT_COLS), `Config.gs@03` (photo_max_px, photo_jpeg_q), `Admin.gs@02` (user and company RPCs), `Notify.gs@02` (`notifyUser_`), `Auth.gs@05` (shared field rules), `Utils.gs@05` (`isoStr_`)
- [x] T12: `Masters.gs@01` (seed, `masterList`, `discCode_`), `Reports.gs@02` (report RPCs, `normLoc_`, numbering, folders), `Setup.gs@05` (seeds masters)
- [x] Fix before deploy (qa LOW, ordered by main): COMPANIES `company_name` / `short_code` added to TEXT_COLS in `SheetConfig.gs@06`
- `appsscript.json` unchanged
- Commit: `git:a93e09f`

Seed: MASTER_LOC 38 rows (H1–H5, BV5.8–BV5.20, RA6MX, S01–S19); MASTER_PKG 283 rows, 10 package + discipline pairs, from SiteLog `WORK_TAXONOMY_SEED_ROWS` with phases merged.

Number codes: Pipeline PIP, CP/AC CPA, Civil CIV, Mechanical & Piping MEC, Electrical ELE, Telecom TEL, Instrumentation INS, HSE HSE.

---

## Result

> [!check] Result
> qa PASS for T11 and T12, **offline only**. `verify_day2_backend.js` 366/0, `verify_backend.js` 159/0, `es5check` OK, syntax check of `.cjs` copies OK. qa compared the seed with both source repos.
> Not pushed or deployed by this task. Real Sheets, Drive, Mail and LINE behaviour is not yet verified.

---

## Next Steps

- [x] After the push, tp runs `runSetup` (new tabs, CONFIG keys, master seed), done 7 Dec @4; live report checks wait for a second LINE account (HANDOFF)
- [ ] tp: confirm `system_package` = SiteLog work group
- [ ] tp: fill `kp_m` for BV, S and RA6MX, and lat/lon, in MASTER_LOC (not stated in the source repo files)
- [ ] tp: check MASTER_PKG against SiteLog's live taxonomy sheet (seeded from its code)
- [ ] Retry trigger for `QUOTA_DEFERRED` notices (Thu 10)
- [ ] Deferred, LOW (qa): under lock contention a report save can pass the client's 25 s timeout; the report is still saved

---

## Lessons Learned

- #gas — a Station/KP form field needs anchored patterns; chat-text extractors are unanchored on purpose and must not be copied as they are.

---

## Revision History

| Date | Change |
|------|--------|
| 2026-12-07 | Initial |
