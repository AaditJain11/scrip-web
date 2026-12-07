# Scrip Web Security Model

Scrip Web is a zero-backend static application hosted on GitHub Pages. It never sends user tokens, notes, or secrets to any server other than `https://api.github.com`.

## 1. Content Security Policy & DOM Safety
- Strict `<meta http-equiv="Content-Security-Policy">` in `index.html`: `default-src 'self'`, `connect-src https://api.github.com`, zero inline scripts, zero `<style>` tags, zero `style=""` attributes.
- Zero `innerHTML` usage anywhere under `js/` (enforced by `tests/security.test.js`); all dynamic text renders via `textContent`.
- External URLs are validated with `safeHttpsUrl` (`https:` only; blocks `javascript:`, `data:`, `http:`).

## 2. Token Handling & Public-Repo Protection
- Fine-grained Personal Access Tokens are scoped to the user's single private `example-user/scrip` repo (`Issues: read/write`, `Contents: read-only`, `Metadata: read-only`), with a user-selected lifetime of **30, 90 (default), or 180 days** (S60).
- Stored in `localStorage` (when *Remember on this device* is checked) or `sessionStorage` (otherwise). Clicking **Sign Out** clears every `scrip.*` key from both storages.
- The stored raw token is never displayed, pre-filled back into inputs, logged, or offered for copying (S61).
- `GET /repos/{repo}` uses `cache: no-store` in Step 3 and is re-verified immediately before creating `[scrip-check]` (Step 4) and `Scrip setup` (Step 6) (T35).

## 3. Multi-Device Hand-Off Cryptography (`js/handoff.js`, S53–S59)
- **Zero dependencies:** Uses browser WebCrypto (`crypto.subtle` + `crypto.getRandomValues`) only. If `crypto.subtle` is unavailable, the feature is hidden with an explanation.
- **Code:** 10 characters from the Crockford base32 alphabet (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`, 50 bits of entropy), formatted `XXXXX-XXXXX`, displayed large with **no Copy button** and never stored or placed in the link.
- **Key derivation:** `PBKDF2-HMAC-SHA256`, **600,000 iterations**, random 16-byte salt.
- **Encryption:** `AES-256-GCM`, random 12-byte IV, AAD `"scrip-link-v1"`.
- **Blob format:** `scrip1.<salt>.<iv>.<ciphertext>` in base64url, embedded in `#connect=<blob>`.
- **Expiry & attempt cap:** Encrypted payload contains `expires` (30 minutes from creation); wrong codes fail GCM authentication and lock the blob after **5 failed attempts**.
- **Fragment hygiene:** On load, `consumeConnectFragment()` reads `#connect=` and immediately strips it from the address bar via `history.replaceState` before rendering anything. The blob lives strictly in memory and is never written to storage.

### Honest Limits
- Anyone who obtains **both** the encrypted link and the 10-character code within 30 minutes can decrypt the token — always send them over separate channels and delete the message afterward.
- All connected devices share the same GitHub token; signing out removes it from that device only. To revoke every device at once, delete the token at [GitHub Personal access tokens](https://github.com/settings/personal-access-tokens).
