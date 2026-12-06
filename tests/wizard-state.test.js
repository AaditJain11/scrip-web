import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_TOPICS,
  buildSetupIssuePayload,
  classifyWizardError,
  createInitialWizardState,
  deriveWizardStepFromState,
  loadWizardState,
  parseCheckComment,
  saveWizardState,
} from "../js/wizard-state.js";

function _memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("classifyWizardError covers every Section 8.4 row with non-empty plain-language message and fix", () => {
  const codes = [
    "repo_not_found",
    "repo_public",
    "repo_org_owned",
    "wrong_user",
    "token_cannot_see_repo",
    "token_rejected",
    "token_cannot_write_issues",
    "gemini_secret_missing",
    "gemini_key_invalid",
    "gemini_model_unavailable",
    "gemini_rate_limited",
    "sample_feed_failed",
    "timed_out",
    "offline",
  ];
  const seenMessages = new Set();
  for (const code of codes) {
    const out = classifyWizardError(code);
    assert.equal(out.code, code);
    assert.ok(out.message.length > 10, `Missing message for ${code}`);
    assert.ok(out.fix.length > 10, `Missing fix for ${code}`);
    // Section 8.5: no emoji in error messages
    assert.doesNotMatch(out.message, /[\u{1F300}-\u{1FAFF}]/u, `Emoji in ${code}`);
    seenMessages.add(out.message);
  }
  assert.equal(seenMessages.size, codes.length, "Every 8.4 row must have a distinct message");
});

test("wizard state persists and resumes across reload at every step", () => {
  const store = _memStorage();
  for (const step of ["welcome", "step1", "step2", "step3", "step4", "step5"]) {
    const s = { ...createInitialWizardState(), step, repo: "example-user/scrip" };
    saveWizardState(s, store);
    const loaded = loadWizardState(store);
    assert.equal(loaded.step, step);
    assert.equal(loaded.repo, "example-user/scrip");
  }

  // Re-deriving from real repo state
  assert.equal(deriveWizardStepFromState({ step: "step2" }, { signedIn: true, repoPrivate: true }), "step4");
  assert.equal(
    deriveWizardStepFromState({ step: "step4" }, { signedIn: true, repoPrivate: true, checkPassed: true }),
    "step5",
  );
  assert.equal(deriveWizardStepFromState({ step: "step5" }, { hasPicks: true }), "done");
});

test("parseCheckComment and buildSetupIssuePayload match scrip-core wire contracts", () => {
  const checkComment =
    "### Scrip Setup Check: PASS\n\n" +
    '<!-- scrip:check {"v":1,"ok":true,"core_version":"v0.4.1","checks":[{"id":"private_repo","ok":true,"detail":"Repository is private.","fix":null}]} -->\n';
  const parsed = parseCheckComment(checkComment);
  assert.ok(parsed);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.core_version, "v0.4.1");
  assert.equal(parsed.checks[0].id, "private_repo");

  const valid = buildSetupIssuePayload({
    preset: "india",
    topics: ALL_TOPICS.slice(0, 5),
    regionMix: "india_heavy",
    interests: "Indian and global markets",
    level: "curious generalist",
    timezone: "Asia/Kolkata",
    extraSources: [],
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.issue.title, "[scrip-setup] Start my Scrip");
  assert.deepEqual(valid.issue.labels, ["scrip", "scrip-setup"]);
  assert.match(valid.issue.body, /^<!-- scrip:setup \{.*\} -->\n$/);

  const invalid = buildSetupIssuePayload({
    preset: "india",
    topics: ["macro-economy"], // < 3
    regionMix: "india_heavy",
    interests: "x".repeat(205),
    level: "curious generalist",
    timezone: "Bad/Zone",
    extraSources: [{ url: "http://insecure.example/feed", region: "india", tier: "core" }],
  });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.length >= 4);
});
