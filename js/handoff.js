/** Multi-device encrypted token hand-off using WebCrypto only (Self-Host PRD Section 19, S53–S61). */

export const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const PBKDF2_ITERATIONS = 600_000;
export const HANDOFF_AAD = "scrip-link-v1";
export const HANDOFF_PREFIX = "scrip1";
export const HANDOFF_TTL_MS = 30 * 60 * 1000;
export const MAX_CODE_ATTEMPTS = 5;
export const HANDOFF_BASE_URL = "https://AaditJain11.github.io/scrip-web/";

const BLOB_RE = /^scrip1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/;
const _enc = new TextEncoder();
const _dec = new TextDecoder();

/**
 * Return true iff WebCrypto SubtleCrypto and getRandomValues are available (S54).
 * @param {Crypto | undefined} [cryptoObj]
 */
export function isWebCryptoAvailable(cryptoObj = globalThis.crypto) {
  return Boolean(cryptoObj && cryptoObj.subtle && typeof cryptoObj.getRandomValues === "function");
}

function _toBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof globalThis.btoa === "function"
      ? globalThis.btoa(bin)
      : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function _fromBase64Url(str) {
  const clean = String(str || "");
  if (!/^[A-Za-z0-9_-]+$/.test(clean)) {
    return null;
  }
  const padLen = (4 - (clean.length % 4)) % 4;
  const b64 = clean.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLen);
  try {
    if (typeof globalThis.atob === "function") {
      const bin = globalThis.atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        out[i] = bin.charCodeAt(i);
      }
      return out;
    }
    return new Uint8Array(Buffer.from(b64, "base64"));
  } catch {
    return null;
  }
}

/**
 * Generate a 10-character Crockford base32 code formatted as XXXXX-XXXXX (S55).
 * @param {Crypto} [cryptoObj]
 * @returns {string}
 */
export function generateCode(cryptoObj = globalThis.crypto) {
  if (!isWebCryptoAvailable(cryptoObj)) {
    throw new Error("WebCrypto is unavailable.");
  }
  // 32 symbols divides 256 evenly (256 / 32 = 8), so byte & 31 is perfectly unbiased.
  const buf = new Uint8Array(10);
  cryptoObj.getRandomValues(buf);
  let raw = "";
  for (let i = 0; i < 10; i += 1) {
    raw += CROCKFORD_ALPHABET[buf[i] & 31];
  }
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

/**
 * Normalize a user-entered Crockford code: strip spaces/hyphens, uppercase, map O->0, I/L->1 (S55).
 * Returns canonical 10-character code or null if invalid.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeCode(raw) {
  const stripped = String(raw || "")
    .replace(/[\s-]+/g, "")
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (stripped.length !== 10) {
    return null;
  }
  for (let i = 0; i < stripped.length; i += 1) {
    if (!CROCKFORD_ALPHABET.includes(stripped[i])) {
      return null;
    }
  }
  return stripped;
}

async function _deriveAesKey(normalizedCode, salt, iterations, cryptoObj) {
  const keyMaterial = await cryptoObj.subtle.importKey(
    "raw",
    _enc.encode(normalizedCode),
    { name: "PBKDF2" },
    false,
    ["deriveKey"],
  );
  return cryptoObj.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypt token payload using PBKDF2-SHA256 (600,000 iters) + AES-256-GCM + AAD "scrip-link-v1" (S54).
 * Returns blob formatted as `scrip1.<salt>.<iv>.<ciphertext>` in base64url.
 */
export async function encryptToken({
  token,
  repo,
  login,
  code,
  nowMs = Date.now(),
  ttlMs = HANDOFF_TTL_MS,
  iterations = PBKDF2_ITERATIONS,
  cryptoObj = globalThis.crypto,
}) {
  if (!isWebCryptoAvailable(cryptoObj)) {
    throw new Error("WebCrypto is unavailable.");
  }
  const normCode = normalizeCode(code);
  if (!normCode) {
    throw new Error("Invalid hand-off code.");
  }
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  cryptoObj.getRandomValues(salt);
  cryptoObj.getRandomValues(iv);

  const key = await _deriveAesKey(normCode, salt, iterations, cryptoObj);
  const payload = {
    v: 1,
    token: String(token || ""),
    repo: String(repo || ""),
    login: String(login || ""),
    created: new Date(nowMs).toISOString(),
    expires: new Date(nowMs + ttlMs).toISOString(),
  };
  const ctBuf = await cryptoObj.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: _enc.encode(HANDOFF_AAD),
    },
    key,
    _enc.encode(JSON.stringify(payload)),
  );
  const ctBytes = new Uint8Array(ctBuf);
  return `${HANDOFF_PREFIX}.${_toBase64Url(salt)}.${_toBase64Url(iv)}.${_toBase64Url(ctBytes)}`;
}

/**
 * Decrypt a `scrip1.<salt>.<iv>.<ciphertext>` blob and enforce 30-minute expiry (S54, S57).
 * Never includes the blob, code, or token in any returned error message.
 */
export async function decryptToken({
  blob,
  code,
  nowMs = Date.now(),
  iterations = PBKDF2_ITERATIONS,
  cryptoObj = globalThis.crypto,
}) {
  if (!isWebCryptoAvailable(cryptoObj)) {
    return {
      ok: false,
      errorCode: "crypto_unavailable",
      message: "WebCrypto is unavailable in this browser.",
    };
  }
  const m = BLOB_RE.exec(String(blob || "").trim());
  if (!m) {
    return {
      ok: false,
      errorCode: "invalid_blob",
      message: "This link is not valid. Make a new one on your other device.",
    };
  }
  const salt = _fromBase64Url(m[1]);
  const iv = _fromBase64Url(m[2]);
  const ct = _fromBase64Url(m[3]);
  if (!salt || salt.length !== 16 || !iv || iv.length !== 12 || !ct || ct.length < 16) {
    return {
      ok: false,
      errorCode: "invalid_blob",
      message: "This link is not valid. Make a new one on your other device.",
    };
  }

  const normCode = normalizeCode(code);
  if (!normCode) {
    return {
      ok: false,
      errorCode: "wrong_code",
      message: "That code doesn't match. Check it and try again.",
    };
  }

  let plaintext;
  try {
    const key = await _deriveAesKey(normCode, salt, iterations, cryptoObj);
    const plainBuf = await cryptoObj.subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: _enc.encode(HANDOFF_AAD),
      },
      key,
      ct,
    );
    plaintext = _dec.decode(plainBuf);
  } catch {
    return {
      ok: false,
      errorCode: "wrong_code",
      message: "That code doesn't match. Check it and try again.",
    };
  }

  let payload;
  try {
    payload = JSON.parse(plaintext);
  } catch {
    return {
      ok: false,
      errorCode: "invalid_blob",
      message: "This link is not valid. Make a new one on your other device.",
    };
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    payload.v !== 1 ||
    typeof payload.token !== "string" ||
    !payload.token ||
    typeof payload.repo !== "string" ||
    !payload.repo ||
    typeof payload.login !== "string" ||
    !payload.login ||
    typeof payload.expires !== "string"
  ) {
    return {
      ok: false,
      errorCode: "invalid_blob",
      message: "This link is not valid. Make a new one on your other device.",
    };
  }

  const expMs = Date.parse(payload.expires);
  if (!Number.isFinite(expMs) || nowMs > expMs) {
    return {
      ok: false,
      errorCode: "expired",
      message: "This link expired. Make a new one on your other device.",
    };
  }

  return { ok: true, payload };
}

/**
 * Build the hand-off URL containing the encrypted blob in the fragment (S56).
 * @param {string} blob
 * @param {string} [baseUrl]
 */
export function buildLink(blob, baseUrl = HANDOFF_BASE_URL) {
  const cleanBlob = String(blob || "").trim();
  if (!BLOB_RE.test(cleanBlob)) {
    throw new Error("Invalid hand-off blob.");
  }
  const base = String(baseUrl || HANDOFF_BASE_URL).split("#")[0];
  return `${base}#connect=${cleanBlob}`;
}

/**
 * Extract a valid `scrip1.<salt>.<iv>.<ct>` blob from a fragment, full URL, or raw blob (S56).
 * @param {unknown} input
 * @returns {string | null}
 */
export function parseFragment(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  let candidate = raw;
  const hashIdx = raw.indexOf("#connect=");
  if (hashIdx !== -1) {
    candidate = raw.slice(hashIdx + "#connect=".length).trim();
  } else if (raw.startsWith("connect=")) {
    candidate = raw.slice("connect=".length).trim();
  }
  return BLOB_RE.test(candidate) ? candidate : null;
}

/**
 * Read `#connect=<blob>` from window.location.hash and IMMEDIATELY remove it with
 * history.replaceState before rendering anything (S56). Keeps the blob in memory only.
 * @param {Window | any} [win]
 * @returns {string | null}
 */
export function consumeConnectFragment(win = globalThis.window) {
  const hash = win?.location?.hash;
  if (typeof hash !== "string" || !hash.startsWith("#connect=")) {
    return null;
  }
  const blob = parseFragment(hash);
  if (win?.history && typeof win.history.replaceState === "function") {
    const cleanPath = `${win.location.pathname || ""}${win.location.search || ""}`;
    win.history.replaceState(null, "", cleanPath);
  }
  return blob;
}

/**
 * Track wrong-code attempts for a single blob (max 5 attempts per S57).
 * @param {number} [maxAttempts]
 */
export function createAttemptTracker(maxAttempts = MAX_CODE_ATTEMPTS) {
  let failures = 0;
  return {
    recordFailure() {
      failures += 1;
      return failures;
    },
    attemptsUsed() {
      return failures;
    },
    remaining() {
      return Math.max(0, maxAttempts - failures);
    },
    isLocked() {
      return failures >= maxAttempts;
    },
  };
}
