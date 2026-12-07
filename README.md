# Scrip Web

Thin, zero-backend, static web interface and **6-step guided setup wizard** for **Scrip** (AI & Machine Learning, Finance & Markets, or Both), hosted on GitHub Pages at `https://AaditJain11.github.io/scrip-web/`.

## Documentation & Security
- [Security Model & Hand-Off Cryptography](docs/SECURITY.md) — token handling, strict CSP, zero `innerHTML`, and WebCrypto `PBKDF2-SHA256` / `AES-256-GCM` hand-off
- [Usability Test Kit](docs/USABILITY.md) — silent-observation protocol, consent line, S18 targets, stuck-point log, and facilitator reset checklist
- [User-Visible Copy](COPY.md) — centralized strings mirrored in `js/copy.js`

## Screens & Features
- **6-step guided setup (`#start`):** Create private repo, add `GEMINI_API_KEY`, connect fine-grained access key (**30, 90 [default], or 180 days**), run 10-point self-check, choose tracks & split (10% slider), customize presets/topics/interests, and poll setup with 3 honest outcomes (`success`, `nopicks`, `failed`). Re-verifies `private === true` (`cache: no-store`) before check and setup issues (T35).
- **Multi-device sign-in (`#setup` & `#connect`):** Signed-in **Use Scrip on another device** card encrypts the token in-browser (`scrip1.<salt>.<iv>.<ct>`) with a 10-char Crockford code (`XXXXX-XXXXX`, 30-min expiry, no copy button on code) and strips `#connect=` from the address bar via `history.replaceState` before rendering.
- **Today, Notes, Threads, Sources (`#today`, `#notes`, `#threads`, `#sources`):** Track badges (`AI & ML` / `Finance`), nullable AI/ML region, 7-day Track mix bar, Notes track filter, Health strip, Update banner, and Delivery Time card (shifting `:00`/`:30` UTC 3 minutes earlier).

## Development, Links & Contract Sync
- Plain HTML, CSS, and ES modules; only vendored dependency is `vendor/js-yaml.min.js` (`4.1.0`).
- All external URLs live in `js/links.js` and are covered by exact-string unit tests (`tests/links.test.js`).
- Wire contracts (`20` files) are synced from `scrip-core/contracts/` into `fixtures/contracts/`.
- Run all unit tests (including link & privacy checks) offline:
  ```bash
  node --test tests/*.test.js
  ```
- Deploys automatically to GitHub Pages from `main`.

## Manual UX Checklist — Multi-Device Hand-Off (S53–S62)
- [ ] **Laptop to phone:** Sign in on laptop → Setup → **Use Scrip on another device** → **Create link** → copy link, send code separately → open link on phone, confirm `#connect=` disappears from address bar before render, enter code, confirm **Today** loads.
- [ ] **Wrong code:** Enter an incorrect code → confirm `"That code doesn't match. Check it and try again."` and 5th wrong attempt locks the blob.
- [ ] **Expired link:** Attempt to decrypt a link older than 30 minutes → confirm `"This link expired. Make a new one on your other device."`
- [ ] **Tampered link:** Modify one character of the `#connect=` blob → confirm decryption fails without leaking any secret.
- [ ] **Sign out on one device:** Click **Sign Out** on the phone → confirm phone is signed out while laptop remains signed in.
- [ ] **Key lifetime (180 days):** Choose `180 days` in Step 3 and `#expired` → confirm link contains `expires_in=180`.

## Privacy Notice

> Your notes stay in your private GitHub repo. This website does not store them. To find topics in your notes, Scrip sends them to Google's Gemini. On Google's free tier, Google may use that text to improve its products, and people may review it. If that is not OK, turn on billing for your Gemini key; paid use is not used that way. [Read Google's terms](https://ai.google.dev/gemini-api/terms)
>
> The access key you give this website can read your private notes and post to your issues. Keep it private and let it expire.
