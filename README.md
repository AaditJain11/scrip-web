# Scrip Web

Thin, zero-backend, static web interface for the **Scrip** one-week test, hosted on GitHub Pages at `https://AaditJain11.github.io/scrip-web/`.

## Architecture & Security
- Plain HTML, CSS, and ES modules — no framework, bundler, CDN, analytics, or third-party requests.
- Strict `<meta http-equiv="Content-Security-Policy">` in `index.html`: zero inline scripts, zero `<style>` tags, zero `style=""` attributes, zero `innerHTML`, and `https:`-only external links.
- Only vendored dependency: `vendor/js-yaml.min.js` (`4.1.0`, see `vendor/README.md`).
- Self-hosted font setup: see `fonts/README.md` (renders cleanly with system fallback stack when `.ttf` files are absent).
- Reads `AaditJain11/Scrip` via the GitHub REST API (`X-GitHub-Api-Version: 2026-03-10`) with ETag caching in `sessionStorage`, and writes exclusively via `POST /repos/{repo}/issues/{n}/comments`.

## Token Setup (W3)
Create a **30-day fine-grained Personal Access Token** scoped only to `AaditJain11/Scrip` with:
- **Issues:** Read and write
- **Contents:** Read-only
- **Metadata:** Read-only

Paste it only on the live **SETUP** screen (`#setup`). Never commit or share it.

## Running Unit Tests

```bash
node --test
```

## Manual UI Checklist (Criteria 1–14)
- [ ] **1. Clean load:** Open `https://AaditJain11.github.io/scrip-web/` with DevTools open; confirm zero console errors and network requests only to `AaditJain11.github.io` and `api.github.com`.
- [ ] **2. CSP & no inline code:** Inspect `index.html`; confirm exact Section 4 CSP and zero inline scripts/styles.
- [ ] **3. SETUP & TEST CONNECTION:** Verify 4/4 PASS for owner token, FAIL on wrong-owner token, and FAIL on token missing `Issues` permission; `SAVE & CONTINUE` enables only after all 4 pass.
- [ ] **4. TODAY read-only:** Confirm live picks appear with W13 kind tints, status chips (`OPEN`/`NOTED`/`SKIPPED`/`EXPIRED`), 7-day strip with arrows, teal `NO PICKS` empty state, and yellow `THIS WEEK` stat card.
- [ ] **5. COPY PROMPT:** Open a pick's prompt drawer, switch between the 3 stances, and copy to clipboard.
- [ ] **6. WRITE NOTE & polling:** Submit an Understood/Gaps note, watch the progress bar, and confirm the bot's `Saved note:` confirmation appears and marks the pick `NOTED`.
- [ ] **7. SKIP & NO GAPS:** Confirm in-page confirmation dialogs appear (no `window.confirm`) and post exact `skip` / `no gaps`.
- [ ] **8 & 9. XSS & URL safety:** Verified in `tests/state.test.js` (`<img src=x onerror=alert(1)>` as plain text, `javascript:alert(1)` produces no link).
- [ ] **10. NOTES, THREADS, SOURCES:** Verify Notes filters + detail view, Threads groups + `/boost`/`/drop`/`/resolve` commands, and Sources read-only health table (failing rows tinted pink).
- [ ] **11. Week Report:** Click **Week Report** below `THIS WEEK`, verify 7-day metrics, ratings breakdowns, threads, missing run-log days, and per-day `trigger` values; test **Copy Week Report** and **Copy Ratings JSON**.
- [ ] **12. SIGN OUT:** Click **Sign Out** and verify every `scrip.*` key is removed from both `localStorage` and `sessionStorage`.
- [ ] **13. Mobile 375px:** Test in DevTools mobile view (`375px` width); confirm zero horizontal page scroll (only nav row, day strip, and sources table scroll horizontally).
- [ ] **14. CI:** Confirm **Actions → Scrip Web CI** (`node --test`) is green on `main`.

## Privacy Notice

> Your notes stay in your private GitHub repo. This website does not store them. To find topics in your notes, Scrip sends them to Google's Gemini. On Google's free tier, Google may use that text to improve its products, and people may review it. If that is not OK, turn on billing for your Gemini key; paid use is not used that way. [Read Google's terms](https://ai.google.dev/gemini-api/terms)
>
> The access key you give this website can read your private notes and post to your issues. Keep it private and let it expire.

## S3 Manual UX & Error-Row Checklist

### Screens & Accessibility
- [ ] `#start` Welcome → Steps 1–5 complete end-to-end on a fresh second GitHub account in ≤ 12 minutes.
- [ ] Closing and reopening the tab resumes at the saved step (`localStorage["scrip.wizard"]`).
- [ ] Keyboard-only completion (Tab / Shift+Tab / Enter / Space) with visible focus rings on every control.
- [ ] `375px` mobile width has zero horizontal scroll across `#start`, `#setup`, `#expired`, `#today`, `#notes`, `#threads`, `#sources`.
- [ ] `prefers-reduced-motion: reduce` disables transitions cleanly.
- [ ] Health Strip on `#today` shows teal (healthy), pink (open `scrip-error`), and yellow (no run after 09:30 local).
- [ ] Update Banner on `#today` opens `UPDATE` confirmation dialog with `"Action needed"`, posts `/update`, and polls confirmation.
- [ ] Delivery-time card on `#setup` reads current schedule from `.github/workflows/daily.yml`, converts local time to UTC cron, and links to GitHub's web editor.
- [ ] `#expired` screen appears on 401 with the pre-filled 30-day token link.

### Section 8.4 Error Rows
- [ ] Repo not found (404)
- [ ] Repo is public (blocked in Step 3 + Settings link)
- [ ] Repo owned by an organization
- [ ] Key belongs to another user
- [ ] Key cannot see the repo (missing "Only select repositories")
- [ ] Key rejected (401)
- [ ] Key cannot write issues (403 on Step 4)
- [ ] Gemini secret missing
- [ ] Gemini key invalid (distinct from model unavailable)
- [ ] Gemini model unavailable
- [ ] Gemini rate limited (429)
- [ ] Sample feed fetch failed (non-blocking warning)
- [ ] Check or setup issue timed out (Actions link)
- [ ] Network offline
