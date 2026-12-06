# ASSUMPTIONS.md — Scrip Web (S3a, S3b, S3c)

1. **Section 18 (S43 setup issue labels):** `[scrip-setup]` issues carry `["scrip", "scrip-setup"]` matching `fixtures/contracts/setup_issue.json` and S32.
2. **Section 18 (S48 `daily.yml` cron regex):** Accepts both single- and double-quoted cron lines (`cron: 'M H * * *'` and `cron: "M H * * *"`) since `scrip-template/.github/workflows/daily.yml` uses single quotes.
3. **Section 9 (Health Strip waiting state):** Before 09:30 local time when no run log exists for today and no `scrip-error` issue is open, Health Strip hides the yellow "No run yet today" warning (returns `state: "waiting"`).
