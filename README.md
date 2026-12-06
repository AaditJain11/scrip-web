# Scrip Web

Thin, zero-backend, static web interface and **6-step guided setup wizard** for **Scrip** (AI & Machine Learning, Finance & Markets, or Both), hosted on GitHub Pages at `https://AaditJain11.github.io/scrip-web/`.

## Architecture & Security
- Plain HTML, CSS, and ES modules — no framework, bundler, CDN, analytics, or third-party requests.
- Strict `<meta http-equiv="Content-Security-Policy">` in `index.html`: zero inline scripts, zero `<style>` tags, zero `style=""` attributes, zero `innerHTML`, and `https:`-only external links.
- Only vendored dependency: `vendor/js-yaml.min.js` (`4.1.0`, see `vendor/README.md`).
- Self-hosted font setup: see `fonts/README.md` (renders cleanly with system fallback stack when `.ttf` files are absent).
- Talks directly to the GitHub REST API (`api.github.com`, `X-GitHub-Api-Version: 2026-03-10`) using the user's own 30-day fine-grained Personal Access Token scoped only to their private `yourname/scrip` repository.

## Multi-Track Features
- **6-step guided setup (`#start`):**
  - Steps 1–4: Create private repo, add `GEMINI_API_KEY`, connect 30-day access key, run 10-point self-check.
  - Step 5 (*What are you curious about?*): Choose **AI and Machine Learning**, **Finance and Markets**, or **Both**, with `50/50`, `70/30`, `30/70` presets and a 10% slider showing estimated picks per week.
  - Step 6 (*Make it yours*): Per-track preset cards (AI/ML `default` with 8 live-verified feeds + arXiv — noting most blogs post rarely so AI/ML leans on arXiv — and `research-only`; Finance `india`, `global`, `blank`), topic chips (min 3 per track), finance-only region mix, per-track interests, reading level, timezone (`UTC` fallback), and track-aware extra sources. Emits setup payload `v: 2`.
- **Honest setup polling & 3 outcomes:** Checks immediately on poll start, shows one honest status message (*about 3 to 5 minutes*), adds an **Open Actions tab** link at 60 seconds and a *"Taking longer than usual"* notice at 4 minutes, and handles `success` (60s pick confirmation poll), `nopicks` (`scrip-setup-nopicks`: shows saved-settings message + Actions link immediately), and `failed` (`scrip-setup-failed`: shows validation/save errors immediately).
- **Dashboard Track UI:** Track badges (`AI & ML` / `Finance`) on Today picks (with nullable region for AI/ML), 7-day **Track mix** stat bar beside conditional Finance region mix, and a **Track** filter on Notes. Rebalance tracks anytime with `/split`.

## Token Setup
Create a **30-day fine-grained Personal Access Token** scoped only to your private `yourname/scrip` repository with:
- **Issues:** Read and write
- **Contents:** Read-only
- **Metadata:** Read-only

Paste it only on the live **Start** (`#start`) or **Sign In** (`#setup`) screen. Never commit or share it.

## Running Unit Tests

```bash
node --test tests/*.test.js
```

All 60 tests run offline against the 20 wire contracts synced in `fixtures/contracts/` (including fake-clock polling tests for `success`, `nopicks`, and `failed`).

## Usability Testing
See [`docs/USABILITY.md`](docs/USABILITY.md) for the silent-observation protocol, consent line, S18 targets, stuck-point log template, and facilitator checklist.

## Privacy Notice

> Your notes stay in your private GitHub repo. This website does not store them. To find topics in your notes, Scrip sends them to Google's Gemini. On Google's free tier, Google may use that text to improve its products, and people may review it. If that is not OK, turn on billing for your Gemini key; paid use is not used that way. [Read Google's terms](https://ai.google.dev/gemini-api/terms)
>
> The access key you give this website can read your private notes and post to your issues. Keep it private and let it expire.
