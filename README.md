# Scrip Web

Thin, zero-backend, static web interface for the **Scrip** one-week test, hosted on GitHub Pages at `https://AaditJain11.github.io/scrip-web/`.

## Milestone W0 Scope
- Strict CSP (`index.html`), relative paths, `.nojekyll` for GitHub Pages.
- Bunkk-inspired neo-brutalist design tokens (`css/tokens.css`, `css/base.css`, `css/components.css`).
- Self-hosted font rules (`fonts/README.md`) with system fallback stack (W10).
- Hash router (`#setup`, `#today`, `#notes`, `#threads`, `#sources`).
- `SETUP` with `TEST CONNECTION` (4 read-only checks), `SAVE & CONTINUE`, and `SIGN OUT` clearing every `scrip.*` key.
- GitHub REST API client (`js/api.js`) with `X-GitHub-Api-Version: 2026-03-10`, ETag caching, and token redaction.
- Vendored `js-yaml` `4.1.0` (`vendor/README.md`).

## Running Tests

```bash
node --test
```
