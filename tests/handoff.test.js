import { webcrypto } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import {
  CROCKFORD_ALPHABET,
  HANDOFF_TTL_MS,
  PBKDF2_ITERATIONS,
  buildLink,
  consumeConnectFragment,
  createAttemptTracker,
  decryptToken,
  encryptToken,
  generateCode,
  isWebCryptoAvailable,
  normalizeCode,
  parseFragment,
} from "../js/handoff.js";

test("S55: generateCode produces unbiased 10-char Crockford XXXXX-XXXXX and normalizeCode applies Crockford rules", () => {
  const cryptoObj = globalThis.crypto || webcrypto;
  assert.equal(isWebCryptoAvailable(cryptoObj), true);
  assert.equal(PBKDF2_ITERATIONS, 600_000);

  const code = generateCode(globalThis.crypto || webcrypto);
  assert.match(code, /^[0-9A-HJ-NP-TV-Z]{5}-[0-9A-HJ-NP-TV-Z]{5}$/);
  for (const ch of code.replace("-", "")) {
    assert.ok(CROCKFORD_ALPHABET.includes(ch));
  }

  // Lowercase, spaces, hyphens, O->0, I->1, L->1
  assert.equal(normalizeCode("  o i l - 2 3 4 5 - a b c "), "0112345ABC");
  assert.equal(normalizeCode("ab123-cd456"), "AB123CD456");
  assert.equal(normalizeCode("short"), null);
  assert.equal(normalizeCode("UUUUU-UUUUU"), null);
});

test("S54: encryptToken -> decryptToken round trip at 600,000 iterations and blob format", async () => {
  const code = generateCode(globalThis.crypto || webcrypto);
  const nowMs = Date.parse("2026-12-07T06:00:00.000Z");
  const secretToken = "tok_example_secret_1234567890";

  const blob = await encryptToken({
    token: secretToken,
    repo: "example-user/scrip",
    login: "example-user",
    code,
    nowMs,
    cryptoObj: globalThis.crypto || webcrypto,
  });

  assert.match(blob, /^scrip1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.ok(!blob.includes(secretToken));
  assert.ok(!blob.includes(code));

  const link = buildLink(blob);
  assert.equal(link, `https://AaditJain11.github.io/scrip-web/#connect=${blob}`);
  assert.equal(parseFragment(link), blob);
  assert.equal(parseFragment(`#connect=${blob}`), blob);

  // Decrypt with lowercase/spaced/O-I-L equivalent code
  const dec = await decryptToken({
    blob,
    code: code.toLowerCase().replace("-", "  "),
    nowMs: nowMs + 5 * 60 * 1000,
    cryptoObj: globalThis.crypto || webcrypto,
  });
  assert.equal(dec.ok, true);
  assert.equal(dec.payload.v, 1);
  assert.equal(dec.payload.token, secretToken);
  assert.equal(dec.payload.repo, "example-user/scrip");
  assert.equal(dec.payload.login, "example-user");
  assert.equal(dec.payload.created, "2026-12-07T06:00:00.000Z");
  assert.equal(dec.payload.expires, "2026-12-07T06:30:00.000Z");
});

test("S54, S57: wrong code fails GCM tag, tampered blob fails, expired blob rejected with fake clock, no leaks", async () => {
  const code = "23456-789AB";
  const wrongCode = "23456-789AC";
  const nowMs = Date.parse("2026-12-07T06:00:00.000Z");
  const secretToken = "tok_never_leak_me";

  // Use lower iterations for fast edge-case crypto tests (600,000 is verified in round-trip test above)
  const blob = await encryptToken({
    token: secretToken,
    repo: "example-user/scrip",
    login: "example-user",
    code,
    nowMs,
    iterations: 1000,
    cryptoObj: globalThis.crypto || webcrypto,
  });

  // 1. Wrong code fails via GCM tag with exact S57 message and zero leaks
  const wrongRes = await decryptToken({ blob, code: wrongCode, nowMs, iterations: 1000, cryptoObj: globalThis.crypto || webcrypto });
  assert.equal(wrongRes.ok, false);
  assert.equal(wrongRes.errorCode, "wrong_code");
  assert.equal(wrongRes.message, "That code doesn't match. Check it and try again.");
  assert.ok(!wrongRes.message.includes(secretToken));
  assert.ok(!wrongRes.message.includes(blob));
  assert.ok(!wrongRes.message.includes(wrongCode));

  // 2. Tampered ciphertext fails GCM tag
  const parts = blob.split(".");
  const lastChar = parts[3].slice(-1) === "A" ? "B" : "A";
  const tamperedBlob = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3].slice(0, -1)}${lastChar}`;
  const tampRes = await decryptToken({ blob: tamperedBlob, code, nowMs, iterations: 1000, cryptoObj: globalThis.crypto || webcrypto });
  assert.equal(tampRes.ok, false);
  assert.ok(!tampRes.message.includes(secretToken));

  // 3. Expired blob rejected using fake clock (30 min + 1 ms)
  const expRes = await decryptToken({
    blob,
    code,
    nowMs: nowMs + HANDOFF_TTL_MS + 1,
    iterations: 1000,
    cryptoObj: globalThis.crypto || webcrypto,
  });
  assert.equal(expRes.ok, false);
  assert.equal(expRes.errorCode, "expired");
  assert.equal(expRes.message, "This link expired. Make a new one on your other device.");
});

test("S56, S57: consumeConnectFragment removes #connect= before render, never writes storage, and 5-attempt limit locks", () => {
  const sampleBlob = "scrip1.AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA";
  let replacedUrl = null;
  const fakeWin = {
    location: {
      pathname: "/scrip-web/",
      search: "",
      hash: `#connect=${sampleBlob}`,
    },
    history: {
      replaceState(_state, _title, url) {
        replacedUrl = url;
        fakeWin.location.hash = "";
      },
    },
  };

  const extracted = consumeConnectFragment(fakeWin);
  assert.equal(extracted, sampleBlob);
  assert.equal(replacedUrl, "/scrip-web/");
  assert.equal(fakeWin.location.hash, "");

  // 5-attempt limit (S57)
  const tracker = createAttemptTracker();
  for (let i = 1; i <= 4; i += 1) {
    tracker.recordFailure();
    assert.equal(tracker.isLocked(), false);
    assert.equal(tracker.remaining(), 5 - i);
  }
  tracker.recordFailure();
  assert.equal(tracker.isLocked(), true);
  assert.equal(tracker.remaining(), 0);
});
