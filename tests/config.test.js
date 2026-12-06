import assert from "node:assert/strict";
import test from "node:test";
import { isValidRepoName, safeHttpsUrl } from "../js/config.js";

test("isValidRepoName enforces W12 owner lock regex", () => {
  assert.equal(isValidRepoName("AaditJain11/Scrip"), true);
  assert.equal(isValidRepoName("AaditJain11/scrip-test_1.0"), true);
  assert.equal(isValidRepoName("OtherUser/Scrip"), false);
  assert.equal(isValidRepoName("AaditJain11/"), false);
  assert.equal(isValidRepoName("AaditJain11/Scrip/extra"), false);
  assert.equal(isValidRepoName("AaditJain11/Scrip?x=1"), false);
  assert.equal(isValidRepoName(""), false);
});

test("safeHttpsUrl allows https only and rejects http, javascript, data, and invalid URLs", () => {
  assert.equal(safeHttpsUrl("https://finshots.in/archive/test"), "https://finshots.in/archive/test");
  assert.equal(safeHttpsUrl("http://finshots.in/archive/test"), null);
  assert.equal(safeHttpsUrl("javascript:alert(1)"), null);
  assert.equal(safeHttpsUrl("JAVASCRIPT:alert(1)"), null);
  assert.equal(safeHttpsUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(safeHttpsUrl("not-a-url"), null);
  assert.equal(safeHttpsUrl(""), null);
});
