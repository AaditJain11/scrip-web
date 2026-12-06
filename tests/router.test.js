import assert from "node:assert/strict";
import test from "node:test";
import { resolveRoute } from "../js/router.js";

test("resolveRoute allows #start, #setup, and #expired before sign-in and routes cleanly after sign-in", () => {
  assert.equal(resolveRoute("#today", false), "start");
  assert.equal(resolveRoute("#notes", false), "start");
  assert.equal(resolveRoute("", false), "start");
  assert.equal(resolveRoute("#start", false), "start");
  assert.equal(resolveRoute("#setup", false), "setup");
  assert.equal(resolveRoute("#expired", false), "expired");

  assert.equal(resolveRoute("#today", true), "today");
  assert.equal(resolveRoute("#threads", true), "threads");
  assert.equal(resolveRoute("#setup", true), "setup");
  assert.equal(resolveRoute("#start", true), "start");
  assert.equal(resolveRoute("#unknown", true), "today");
  assert.equal(resolveRoute("", true), "today");
});
