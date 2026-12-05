import assert from "node:assert/strict";
import test from "node:test";
import { resolveRoute } from "../js/router.js";

test("resolveRoute forces #setup before sign-in and routes cleanly after sign-in", () => {
  assert.equal(resolveRoute("#today", false), "setup");
  assert.equal(resolveRoute("#notes", false), "setup");
  assert.equal(resolveRoute("", false), "setup");

  assert.equal(resolveRoute("#today", true), "today");
  assert.equal(resolveRoute("#threads", true), "threads");
  assert.equal(resolveRoute("#setup", true), "setup");
  assert.equal(resolveRoute("#unknown", true), "today");
  assert.equal(resolveRoute("", true), "today");
});
