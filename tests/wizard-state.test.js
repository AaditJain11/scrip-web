import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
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

const CONTRACTS_DIR = path.resolve(
  import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname),
  "..",
  "fixtures",
  "contracts",
);

function _memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("classifyWizardError covers every Section 8.4 row with distinct plain-language message and zero emoji", () => {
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
  const seen = new Set();
  for (const code of codes) {
    const out = classifyWizardError(code);
    assert.equal(out.code, code);
    assert.ok(out.message.length > 10, `Missing message for ${code}`);
    assert.ok(out.fix.length > 10, `Missing fix for ${code}`);
    assert.doesNotMatch(out.message, /[\u{1F300}-\u{1FAFF}]/u, `Emoji in ${code}`);
    seen.add(out.message);
  }
  assert.equal(seen.size, codes.length);
});

test("wizard state persists and resumes across reload at every step", () => {
  const store = _memStorage();
  for (const step of ["welcome", "step1", "step2", "step3", "step4", "step5a", "step5b"]) {
    const s = { ...createInitialWizardState(), step, repo: "example-user/scrip" };
    saveWizardState(s, store);
    const loaded = loadWizardState(store);
    assert.equal(loaded.step, step);
    assert.equal(loaded.repo, "example-user/scrip");
  }
  // Legacy persisted "step5" maps cleanly to "step5a"
  saveWizardState({ ...createInitialWizardState(), step: "step5", repo: "example-user/scrip" }, store);
  assert.equal(loadWizardState(store).step, "step5a");

  assert.equal(deriveWizardStepFromState({ step: "step2" }, { signedIn: true, repoPrivate: true }), "step4");
  assert.equal(
    deriveWizardStepFromState({ step: "step4" }, { signedIn: true, repoPrivate: true, checkPassed: true }),
    "step5a",
  );
  assert.equal(deriveWizardStepFromState({ step: "step5b" }, { signedIn: true, repoPrivate: true }), "step5b");
  assert.equal(deriveWizardStepFromState({ step: "step5b" }, { hasPicks: true }), "done");
});

test("parseCheckComment parses all 5 real contract samples from fixtures/contracts/ (S42)", () => {
  const cases = [
    ["setup_check_comment_pass.md", true, null],
    ["setup_check_comment_public_repo.md", false, "private_repo"],
    ["setup_check_comment_invalid_gemini_key.md", false, "gemini_models"],
    ["setup_check_comment_missing_secret.md", false, "gemini_secret"],
    ["setup_check_comment_org_repo.md", false, "user_account"],
  ];
  for (const [file, expOk, failedId] of cases) {
    const body = fs.readFileSync(path.join(CONTRACTS_DIR, file), "utf-8");
    const parsed = parseCheckComment(body);
    assert.ok(parsed, `Failed to parse ${file}`);
    assert.equal(parsed.ok, expOk, `${file} ok mismatch`);
    assert.equal(parsed.checks.length, 10, `${file} must have 10 checks`);
    if (failedId) {
      const target = parsed.checks.find((c) => c.id === failedId);
      assert.ok(target && target.ok === false, `${file} should fail ${failedId}`);
      assert.ok(target.fix && target.fix.length > 5);
    }
  }
});

test("buildSetupIssuePayload matches real fixtures/contracts/setup_issue.json and validates all fields (S42, S43)", () => {
  const contractIssue = JSON.parse(
    fs.readFileSync(path.join(CONTRACTS_DIR, "setup_issue.json"), "utf-8"),
  );
  const m = /<!--\s*scrip:setup\s+(\{[\s\S]*?\})\s*-->/.exec(contractIssue.body);
  assert.ok(m);
  const contractPayload = JSON.parse(m[1]);

  const built = buildSetupIssuePayload({
    preset: contractPayload.preset,
    topics: contractPayload.topics,
    regionMix: contractPayload.region_mix,
    interests: contractPayload.interests,
    level: contractPayload.level,
    timezone: contractPayload.timezone,
    extraSources: contractPayload.extra_sources,
  });
  assert.equal(built.ok, true);
  assert.equal(built.issue.title, contractIssue.title);
  assert.deepEqual(built.issue.labels, contractIssue.labels);
  assert.deepEqual(built.payload, contractPayload);
  assert.ok(built.issue.body.includes(`<!-- scrip:setup ${JSON.stringify(contractPayload)} -->`));

  // Rejects invalid fields
  const bad = buildSetupIssuePayload({
    preset: "india",
    topics: ALL_TOPICS.slice(0, 2),
    regionMix: "india_heavy",
    interests: "a".repeat(201),
    level: "curious generalist",
    timezone: "Bad/Zone",
    extraSources: [{ url: "http://example.com/feed", region: "india", tier: "core" }],
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 4);
});
