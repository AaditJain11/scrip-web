import assert from "node:assert/strict";
import test from "node:test";
import { getRepo, getToken, isSignedIn, saveCredentials, signOut } from "../js/auth.js";

function makeMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(idx) {
      return Array.from(map.keys())[idx] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

test("saveCredentials stores in localStorage when remember=true and sessionStorage when false", () => {
  const stores = { local: makeMemoryStorage(), session: makeMemoryStorage() };
  assert.equal(isSignedIn(stores), false);

  saveCredentials({ repo: "AaditJain11/Scrip", token: "pat_local_123", remember: true }, stores);
  assert.equal(stores.local.getItem("scrip.pat"), "pat_local_123");
  assert.equal(stores.session.getItem("scrip.pat"), null);
  assert.equal(getToken(stores), "pat_local_123");
  assert.equal(getRepo(stores), "AaditJain11/Scrip");
  assert.equal(isSignedIn(stores), true);

  saveCredentials({ repo: "AaditJain11/Scrip", token: "pat_sess_456", remember: false }, stores);
  assert.equal(stores.local.getItem("scrip.pat"), null);
  assert.equal(stores.session.getItem("scrip.pat"), "pat_sess_456");
  assert.equal(getToken(stores), "pat_sess_456");
});

test("signOut removes every scrip.* key from both storages and preserves unrelated keys", () => {
  const stores = { local: makeMemoryStorage(), session: makeMemoryStorage() };
  stores.local.setItem("scrip.pat", "pat_secret");
  stores.local.setItem("scrip.ratings", "{}");
  stores.local.setItem("other.key", "keep-me");
  stores.session.setItem("scrip.etag.foo", "bar");
  stores.session.setItem("unrelated", "stay");

  signOut(stores);

  assert.equal(stores.local.getItem("scrip.pat"), null);
  assert.equal(stores.local.getItem("scrip.ratings"), null);
  assert.equal(stores.session.getItem("scrip.etag.foo"), null);
  assert.equal(stores.local.getItem("other.key"), "keep-me");
  assert.equal(stores.session.getItem("unrelated"), "stay");
  assert.equal(isSignedIn(stores), false);
});
