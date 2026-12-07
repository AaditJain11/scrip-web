# Scrip Web Copy (`COPY.md`)

All user-visible strings for the guided setup wizard, error recovery, health strip, update banner, delivery-time card, and expired-key screen live in `js/copy.js` and are mirrored here for single-place owner review (PRD Section 8.5).

## Required Privacy Copy (Welcome Screen & README — Section 8.3)

> Your notes stay in your private GitHub repo. This website does not store them. To find topics in your notes, Scrip sends them to Google's Gemini. On Google's free tier, Google may use that text to improve its products, and people may review it. If that is not OK, turn on billing for your Gemini key; paid use is not used that way. [Read Google's terms](https://ai.google.dev/gemini-api/terms)
>
> The access key you give this website can read your private notes and post to your issues. Keep it private and let it expire.

## Welcome (`#start`)

- **Headline:** Your private daily finance reading agent.
- **Needs:** You need: a free GitHub account and a free Google account. About 10 minutes. Three short trips to GitHub.
- **Buttons:** `START`, `Already set up? Sign in`, `I know what I'm doing (README)`

## Wizard Steps (5 Steps)

1. **Step 1 of 5 — Make your private copy** (Open GitHub → create Private repo `scrip` → enter `username/name` → `I created it`)
2. **Step 2 of 5 — Add your free Gemini key** (`Get a free key`, `Copy GEMINI_API_KEY`, `Open the secrets page`; *"We'll check the key for you in step 4."*)
3. **Step 3 of 5 — Connect this website** (`Create access key` pre-filled 30-day PAT → `Save and check` running 5 live checks including mandatory Private check)
4. **Step 4 of 5 — Check everything** (Opens `[scrip-check]` issue, polls every 4s up to 3 min, shows live tick/cross checklist)
5. **Step 5 of 5 — Make it yours** (Preset cards: `India first`, `Global` [*"Fewer sources for now, so expect more research papers."*], `Start blank`; 13 topic chips [min 3], region mix, level, interests [max 200], timezone, up to 5 extra sources → `Start my Scrip` → progress screen → TODAY welcome banner + 3-card skippable tour)

## Error Recovery Table (Section 8.4 — Zero Emoji)

| Code | Message |
| --- | --- |
| `repo_not_found` | We can't find that repo. Check the spelling, or that you created it under your own account. |
| `repo_public` | Your repo is public, so anyone could read your notes. On GitHub open Settings, then General, then Danger Zone, then Change visibility, and choose Private. Then press Check again. |
| `repo_org_owned` | Scrip works with personal accounts only. Create the copy under your own username. |
| `wrong_user` | This key belongs to a different GitHub account. Create it while signed in as the repo owner. |
| `token_cannot_see_repo` | Your key can't see this repo. Make a new key and choose this repo under 'Only select repositories'. |
| `token_rejected` | GitHub rejected the key. It may have a typo or have expired. Make a new one. |
| `token_cannot_write_issues` | Your key can read but not write. Make a new key with Issues set to Read and write. |
| `gemini_secret_missing` | The secret `GEMINI_API_KEY` isn't set. Add it, then check again. |
| `gemini_key_invalid` | Your Gemini API key was rejected by Google AI Studio. |
| `gemini_model_unavailable` | A configured Gemini model is unavailable for your key. |
| `gemini_rate_limited` | Google is busy. Wait a minute and press Check again. |
| `sample_feed_failed` | One news source didn't answer. Scrip will retry daily. |
| `timed_out` | Your repo didn't answer in time. |
| `offline` | You're offline. We'll retry when you're back. |

## Returning Users (Section 9)

- **Health strip:** `"Scrip is running. Last run HH:MM today"` (teal), `"Last run failed. See why"` (pink), `"No run yet today"` (yellow, after 09:30 local).
- **Update banner:** `"Scrip <version> is available. What's new"` + `UPDATE` button.
- **Expired key screen (`#expired`):** `"Your access key has expired. Make a new one (30 seconds)"`.

## Delivery Time Note (T38)
- Times landing on `:00` or `:30` UTC automatically shift 3 minutes earlier (`:57` or `:27`) because GitHub is busy at `:00` and `:30` and picks can arrive hours late.

## Multi-Device Sign-In & Key Lifetime (S57–S62)
- **Card title:** `Use Scrip on another device`
- **Warning (S58):** Send the link and the code in different ways, for example the link in a message and the code read aloud. Anyone with both can use your key. Delete the message afterwards.
- **Honest scope (S59):** All devices share one key. "Sign out" removes the key from this device only. To cut off every device, delete the key in GitHub.
- **Key lifetime (S60):** 30, 90 (default), or 180 days — `You'll sign in again after N days. To avoid making a new key, use 'Use Scrip on another device'.`
- **Password manager hint (S62):** GitHub shows a key only once. To use Scrip on another device, use 'Use Scrip on another device' in Settings, or save the key in your password manager.
- **Wrong code (S57):** That code doesn't match. Check it and try again.
- **Expired link (S57):** This link expired. Make a new one on your other device.
