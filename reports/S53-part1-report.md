# Part 1 Report — Multi-Device Sign-In & Key Lifetime (`scrip-web`, S53–S62)

## Summary
Implemented zero-dependency WebCrypto encrypted token hand-off (`PBKDF2-HMAC-SHA256` 600,000 iterations, `AES-256-GCM`, AAD `scrip-link-v1`, 10-char Crockford base32 code `XXXXX-XXXXX`, 30-minute expiry), immediate `#connect=` fragment stripping via `history.replaceState` before render, signed-in `"Use Scrip on another device"` card, new-device code entry screen with 5-attempt cap and private-repo verification, 30/90/180-day key lifetime selector (default 90), and S62 password-manager hint.

## Files Changed
- `js/handoff.js`: Pure WebCrypto hand-off module (`generateCode`, `normalizeCode`, `encryptToken`, `decryptToken`, `buildLink`, `parseFragment`, `consumeConnectFragment`, `createAttemptTracker`, `isWebCryptoAvailable`).
- `js/links.js`: Added `TOKEN_SETTINGS_URL`, `VALID_KEY_LIFETIMES` (`[30, 90, 180]`), `DEFAULT_KEY_LIFETIME` (`90`), and `expires_in` parameter on `buildPreFilledTokenUrl`.
- `js/copy.js`, `COPY.md`: Added verbatim S57–S62 copy (warning, honest scope, wrong code, expired, locked, lifetime note, password-manager hint, WebCrypto unavailable fallback).
- `js/ui/setup.js`: Added `"Use Scrip on another device"` card (Copy link button, large code with **no** copy button, 30-minute countdown, S58 warning, S59 honest scope + token settings link, Done button clearing memory), `"Have a link from another device?"` paste field, `renderConnectScreen` (memory-only blob, decrypt, expiry, `GET /user` login match, private-repo check, 5-attempt limit), and 30/90/180 lifetime selector on `#expired`. Removed raw token pre-fill (S61).
- `js/ui/wizard.js`: Added 30/90/180 key lifetime selector in Step 3, S62 hint toast after saving, and removed raw token pre-fill.
- `js/main.js`: Calls `consumeConnectFragment()` immediately before rendering anything, keeping the blob in memory only.
- `css/screens.css`: Added 375px-safe styles for `.handoff-code-display`, `.handoff-countdown`, and `.handoff-paste-row`.
- `tests/handoff.test.js`, `tests/links.test.js`: Added WebCrypto round-trip (600,000 iters), GCM wrong-code/tamper rejection, fake-clock expiry, fragment stripping, Crockford normalization, 5-attempt cap, and exact-string lifetime URL tests.

## Verification
- `node --test tests/*.test.js`: **66 passed, 0 failed**.
- `security.test.js` (strict CSP, zero `innerHTML`) & `fixtures-privacy.test.js`: **PASS**.
- Live laptop-to-phone browser check: **NOT TESTED LIVE** (ready for owner verification).
