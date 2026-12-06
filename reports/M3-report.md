# Milestone M3 Report — Scrip Web Multi-Track Wizard & Track UI

## Summary
Implemented the 6-step multi-track guided setup wizard (Steps 5a and 5b), `v: 2` setup payload builder validated against the regenerated core contracts, Track mix stat bar, Track badges on Today pick cards, nullable region handling for AI/ML picks, Track filter on Notes, and 375px responsive styles.

## Files Changed
- `fixtures/contracts/`: Synced all 19 regenerated wire contracts from `scrip-core` (`v1.2.1`), including `setup_issue_dual_track.json`, `pick_issue_ai_ml.json`, `onboard_v2_success_outcome.json`, `onboard_v2_failure_outcome.json`, and `split_reply_comment.md`.
- `js/copy.js`: Updated wizard copy to 6 steps (`total: 6`), added Step 5a (`What are you curious about?` with 3 track cards + `How much of each?` split presets) and Step 5b (`Make it yours` with per-track presets and interest placeholders).
- `js/wizard-state.js`: Added `AI_ML_TOPICS`, `TRACK_CATALOG`, `computeTrackMix`, `estimateWeeklyPicks`, `buildSetupIssuePayloadV2` (full Section 6 validation), 6-step `WIZARD_STEPS` (`step5a`, `step5b`) with legacy `"step5"` migration, and `UTC` default timezone (T17).
- `js/ui/wizard.js`: Implemented `renderStep5a` (3 cards, `50/50`, `70/30`, `30/70` presets, 10% slider with weekly picks readout) and `renderStep5b` (one section per active track, conditional finance region mix, per-track interests, track-aware extra sources), and `UTC` timezone fallback.
- `js/state.js`: Updated `normalizePickIssue` to extract `track` (from metadata, `track:<id>` label, or `**Track:**` header) and preserve nullable `region` (`null` for AI/ML).
- `js/stats.js`: Added 7-day `by_track` aggregation (`byTrack`, `trackTotal`, `trackShares`, `regionTotal`) to `computeWeeklyStats`.
- `js/ui/today.js`: Added Track badge chip on pick cards, omitted null region from pick meta line, added **Track mix** stat bar, and hid **Finance region mix** when `regionTotal === 0`.
- `js/notes-logic.js`, `js/ui/notes.js`: Added `track` filter parameter, Track filter pills (`all`, `ai-ml`, `finance`), and Track badges on note cards and detail view.
- `css/screens.css`: Updated progress bar to 6 segments and added 375px-safe styles for track cards, split controls, track sections, track badges, and Track mix bar.
- `tests/wizard-state.test.js`, `tests/tracks-m3.test.js`: Updated 6-step wizard tests and added 7 M3 contract/logic tests.

## Verification
- `node --test tests/*.test.js`: **57 passed, 0 failed**.
- `fixtures-privacy.test.js` & `security.test.js`: **PASS** (zero `innerHTML`, strict CSP intact, no denied strings).
- Live wizard test on a fresh private GitHub repo: **NOT TESTED LIVE** (ready for owner verification).
