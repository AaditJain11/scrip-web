# Scrip Usability Test Protocol (T25 / S18)

Use this protocol to run silent-observation onboarding tests with 3 participants before tagging `v1.3.0`. Do not record any personal data, API keys, or tokens in this file or in any committed log.

## S18 Acceptance Targets
- **Completion rate:** At least **80%** of participants finish setup unaided (at least 3 of 3, or 4 of 5 if expanded).
- **Time to finish:** Median completion time **≤ 12 minutes** (excluding GitHub Actions wait time if noted separately, and tracked both ways).
- **Zero public repos created:** **0** participants leave their Scrip repo public.
- **Zero secrets exposed:** **0** participants paste `GEMINI_API_KEY` or a GitHub token into an issue, commit, or public page.

## Consent Line (Read Aloud Before Starting)
> "We are testing the Scrip setup website, not you. Please think out loud as you go. I will stay quiet and take notes on where the instructions or website are unclear. Please do not share or read aloud your API key or GitHub token, and you can stop at any time. Is it okay if I time this session and note where you pause?"

## Silent-Observation Script (No Hints)
1. Open `https://AaditJain11.github.io/scrip-web/#start` in a clean browser window.
2. Give the participant one task prompt:
   > "Set up your own private Scrip reading agent using this page. Pick whatever interests and split you want, and stop once your first picks appear (or once setup tells you what happened)."
3. Start the timer.
4. **Stay silent.** Do not point to buttons, explain GitHub terms, or correct mistakes unless:
   - The participant is about to expose a secret publicly or leave a repo public past Step 3 (intervene immediately and log as a critical failure), OR
   - The participant is completely blocked for more than **3 minutes** on the same step (mark the step as *assisted* — counts as not unaided — and give the smallest hint needed to continue).
5. Stop the timer when the participant reaches Today with picks (or the `nopicks` screen).
6. Ask two short debrief questions:
   - "Which step felt most confusing or slowest?"
   - "Did you understand where your notes and API key live?"

## Observation Sheet

| Field | Value |
| --- | --- |
| Participant ID (anonymous, e.g. P1) | |
| Date | |
| Browser & viewport (desktop / 375px mobile) | |
| Track choice (`ai-ml` / `finance` / `both` + split) | |
| Total time (mm:ss) / Actions wait time (mm:ss) | |
| Finished unaided? (`yes` / `no`) | |
| Final outcome (`success` / `nopicks` / `failed`) | |
| Repo verified Private? (`yes` / `no`) | |
| Any secret exposed? (`no` / `yes — details`) | |

## Stuck-Point Log Template

| Step (1–6) | Timestamp (mm:ss) | What the participant tried | What happened / error shown | Assisted? (Y/N) | Proposed fix |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

## Facilitator Checklist

### Before the Session
- [ ] Confirm `scrip-core` latest release, `scrip-template` (`SCRIP_VERSION`), and `scrip-web` GitHub Pages are deployed and green.
- [ ] Have a clean browser profile (or Incognito window) ready so old `localStorage` (`scrip.wizard`, `scrip.ratings`) does not leak between sessions.
- [ ] Confirm the participant has a personal GitHub account (not an org) and a Google account for Google AI Studio.
- [ ] Have a timer and blank copy of the Observation Sheet + Stuck-Point Log ready.

### Resetting a Test Account Between Runs
1. Delete the temporary private test repo on GitHub (**Settings → General → Danger Zone → Delete this repository**).
2. Revoke the temporary 30-day fine-grained PAT under **GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
3. Clear browser storage for `AaditJain11.github.io` (or click **Sign Out** in Scrip Web and clear `localStorage["scrip.wizard"]`).
4. Optionally delete or rotate the temporary test Gemini API key in Google AI Studio.
