# Part 2 Report — Website Onboarding Poll & Copy Fix (`scrip-web`, T29, T30)

## Summary
Fixed immediate-first-check polling, added honest single-message setup progress with an **Open Actions tab** link at 60s and a *"Taking longer than usual"* notice at 4 minutes, handled all three onboarding outcomes (`success` with 60s confirmation poll, `nopicks` failing fast with saved-settings notice + Actions link, `failed` failing fast), updated setup timing copy to *"about 3 to 5 minutes"*, and synced all 20 contracts.

## Files Changed
- `fixtures/contracts/`: Synced all 20 regenerated contracts from `scrip-core` `v1.2.3` (including `onboard_nopicks_outcome.json` and updated 15-label `setup_check_comment_*.md`).
- `js/copy.js`, `COPY.md`: Replaced `"about 2 to 3 minutes"` with `"about 3 to 5 minutes"`, added `progressRunning`, `progressSlow`, and `progressConfirming`.
- `js/wizard-state.js`: Added `pollWithClock` (checks immediately before first sleep), `classifySetupOutcome`, and `runSetupPollingFlow` (60s Actions link, 4m slow message, 60s confirmation poll on success, immediate return on `nopicks` and `failed`).
- `js/ui/wizard.js`: Wired `pollWithClock` and `runSetupPollingFlow` into Step 4 and Step 5b with zero `innerHTML` and strict `textContent`.
- `tests/tracks-m3.test.js`: Added fake-clock tests (no network) covering immediate first check, 60s/4m UI flags, `success`, `nopicks` (validated against `onboard_nopicks_outcome.json`), `failed`, 60s confirmation degradation, and T30 copy.

## Tests & Verification
- `node --test tests/*.test.js`: **60 passed, 0 failed**.
- `security.test.js` (strict CSP, zero `innerHTML`) & `fixtures-privacy.test.js`: **PASS**.
- Live browser test: **NOT TESTED LIVE** (ready for owner verification).
