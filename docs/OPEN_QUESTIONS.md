# PhotoRpt — Open Questions (tp)

Questions waiting on tp. Remove an item once it's answered and record the answer in the relevant spec/log.

| # | Question | Source | Blocks | Status |
|---|---|---|---|---|
| Q1 | RFI sample + RFI number format (for OCR tuning + `CONFIG.rfi_no_regex`). Until answered: OCR free-form, manual entry works | spec v0.3 §15.1, §8 | OCR tuning only (post-pilot OK) | open |
| Q2 | Owner Google account for script + Drive (D17). Pilot runs on tp's account. Changing it later changes EXEC_URL, so the LINE/Google callbacks + rich menu must be re-registered. Production needs 2 TB Google One or Workspace (§16.2). **v0.4: email now goes on every event (~550 recipients/day at full volume) vs 100/day on consumer Gmail → Workspace needed for production (§16.1.1)** | spec v0.4 §15.2, §16 | Production | open |
| Q3 | Logos (Sinopec, PTT/WTL, vendor?), project name, contract no. for the PDF header | spec v0.3 §15.3 | Day 4 (Thu 10) PDF template | open |
| Q4 | Pilot participants: 1 vendor company + names; Sinopec and PTT/WTL signers; who should be watchers (v0.4) | spec v0.4 §15.4 | Fri 11 pilot onboarding | open |
| Q5 | Report No. `PR-{LOC}-{DISC}-{NNNN}` and the Drive folder `reports/{station_or_kp}/…` are fixed at create time, but Station/KP and Discipline stay editable in DRAFT. If either changes: re-number + move the folder, lock the fields after create, or allocate the number at submit? | found 2026-12-06 (gas-spec v0.2 §11 C3) | Mon 7 numbering | open |
