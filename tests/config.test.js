import assert from "node:assert/strict";
import test from "node:test";
import { isValidRepoForUser, isValidRepoName, safeHttpsUrl } from "../js/config.js";

test("isValidRepoName and isValidRepoForUser enforce S14 dynamic personal owner rules", () => {
  assert.equal(isValidRepoName("example-user/scrip"), true);
  assert.equal(isValidRepoName("AaditJain11/Scrip"), true);
  assert.equal(isValidRepoName("OtherUser/scrip-test_1.0"), true);
  assert.equal(isValidRepoName("example-user/"), false);
  assert.equal(isValidRepoName("example-user/scrip/extra"), false);
  assert.equal(isValidRepoName("example-user/scrip?x=1"), false);
  assert.equal(isValidRepoName(""), false);

  assert.equal(isValidRepoForUser("example-user/scrip", "example-user"), true);
  assert.equal(isValidRepoForUser("Example-User/scrip", "example-user"), true);
  assert.equal(isValidRepoForUser("other-user/scrip", "example-user"), false);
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
