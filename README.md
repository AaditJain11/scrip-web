# Scrip Web

A zero-backend, static web interface and 5-step guided setup wizard for **Scrip** — hosted on GitHub Pages at **[https://AaditJain11.github.io/scrip-web/](https://AaditJain11.github.io/scrip-web/)**.

- **Core Python package:** [`AaditJain11/scrip-core`](https://github.com/AaditJain11/scrip-core)
- **User template repository:** [`AaditJain11/scrip-template`](https://github.com/AaditJain11/scrip-template)

---

## Features

- **Guided 5-Step Setup Wizard (`#start`):** Walks any new GitHub user from zero to their first daily finance picks in ~10 minutes — enforcing a **Private** repository, verifying their 30-day fine-grained access key, triggering an automated repo self-check, applying their preset/topics/timezone, and welcoming them with a skippable 3-card tour. Resumable across tab reloads (`localStorage["scrip.wizard"]`).
- **TODAY (`#today`):** Day-by-day reading picks (`[deep]` and `[skim]`), inline Understood/Gaps reflection composer with draft autosave, `SKIP` / `NO GAPS` confirmations, `COPY PROMPT`, local-only `GLAD`/`MEH`/`NOISE` ratings, 7-day **Week Report** & **Copy Ratings JSON**, **Health Strip** (teal/pink/yellow), and one-tap **Update Banner** (`UPDATE` → `/update` confirmation).
- **NOTES (`#notes`):** Browse, filter, and search saved Markdown notes from `notes/`.
- **THREADS (`#threads`):** Track open, boosted, addressed, and dropped curiosity threads with one-click `/boost`, `/resolve`, and `/drop` actions.
- **SOURCES (`#sources`):** Read-only source health overview merged from `sources.yaml`, `source_state.json`, and recent `runs/*.log.json`.
- **SETUP (`#setup`) & EXPIRED (`#expired`):** Manual sign-in, **Change delivery time** UTC cron calculator (reads current schedule from `.github/workflows/daily.yml`), and a 30-second expired-key recovery screen.

---

## Security & Architecture

- **Zero backend, zero build step:** Plain HTML, CSS, and ES modules. The only vendored library is `js-yaml` `4.1.0` (`vendor/js-yaml.min.js`).
- **Strict Content Security Policy:** `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src https://api.github.com; base-uri 'none'; form-action 'none'`.
- **XSS-safe DOM rendering:** Zero `innerHTML`, zero inline `<script>`/`<style>`/`style=""`, and `https:`-only external links enforced by `tests/security.test.js`.
- **Dynamic owner verification:** Owner is resolved from `GET /user` and the repository must belong to `<login>/` (personal accounts only; organizations and public repos are blocked).
- **Token hygiene:** 30-day fine-grained PAT (`Issues: Read and write`, `Contents: Read-only`, `Metadata: Read-only`) stored locally; **Sign Out** wipes every `scrip.*` key from `localStorage` and `sessionStorage`. The Gemini API key never touches the website.

---

## Privacy & Data Notice

> Your notes stay in your private GitHub repo. This website does not store them. To find topics in your notes, Scrip sends them to Google's Gemini. On Google's free tier, Google may use that text to improve its products, and people may review it. If that is not OK, turn on billing for your Gemini key; paid use is not used that way. [Read Google's terms](https://ai.google.dev/gemini-api/terms)
>
> The access key you give this website can read your private notes and post to your issues. Keep it private and let it expire.

---

## Local Development & Tests

Requires Node.js 18+ (no `npm install` needed):

```bash
node --test
```

All user-visible copy lives in `js/copy.js` (mirrored in [`COPY.md`](COPY.md)), all external URLs live in `js/links.js`, and all wire-format tests run against real sanitized samples in `fixtures/contracts/`.

---

## Manual UX & Error-Row Checklist

### Screens & Accessibility
- [ ] `#start` Welcome → Steps 1–5 complete end-to-end on a fresh GitHub account in ≤ 12 minutes.
- [ ] Closing and reopening the tab resumes at the saved step (`localStorage["scrip.wizard"]`).
- [ ] Keyboard-only completion (Tab / Shift+Tab / Enter / Space) with visible `:focus-visible` outlines.
- [ ] `375px` mobile width has zero horizontal scroll across `#start`, `#setup`, `#expired`, `#today`, `#notes`, `#threads`, `#sources`.
- [ ] `prefers-reduced-motion: reduce` disables animations cleanly.
- [ ] Health Strip on `#today` shows teal (healthy), pink (open `scrip-error`), and yellow (no run after 09:30 local).
- [ ] Update Banner on `#today` opens `UPDATE` dialog with `"Action needed"`, posts `/update`, and polls confirmation.
- [ ] Delivery-time card on `#setup` reads current cron from `.github/workflows/daily.yml`, converts local time to UTC cron, and links to GitHub's web editor.
- [ ] `#expired` screen appears on 401 with the pre-filled 30-day token link.

### Error Recovery Rows (PRD Section 8.4)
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

---

## License

[MIT](LICENSE)
