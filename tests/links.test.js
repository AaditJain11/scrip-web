import assert from "node:assert/strict";
import test from "node:test";
import { COPY } from "../js/copy.js";
import {
  AI_STUDIO_KEY_URL,
  GEMINI_TERMS_URL,
  TEMPLATE_README_URL,
  TOKEN_SETTINGS_URL,
  buildActionsUrl,
  buildDailyWorkflowEditUrl,
  buildPreFilledTokenUrl,
  buildRepoSettingsUrl,
  buildSecretsNewUrl,
  buildTemplateGenerateUrl,
} from "../js/links.js";

test("js/links.js builders return exact expected URLs for 30, 90 (default), and 180 day lifetimes (S50, S60)", () => {
  assert.equal(
    buildTemplateGenerateUrl(),
    "https://github.com/AaditJain11/scrip-template/generate",
  );
  assert.equal(
    TEMPLATE_README_URL,
    "https://github.com/AaditJain11/scrip-template#readme",
  );
  assert.equal(AI_STUDIO_KEY_URL, "https://aistudio.google.com/app/apikey");
  assert.equal(GEMINI_TERMS_URL, "https://ai.google.dev/gemini-api/terms");
  assert.equal(TOKEN_SETTINGS_URL, "https://github.com/settings/personal-access-tokens");

  // Default is 90 days (S60)
  assert.equal(
    buildPreFilledTokenUrl("example-user"),
    "https://github.com/settings/personal-access-tokens/new?name=Scrip+Web&description=Read+private+Scrip+notes+and+post+issue+comments+%2890+days%29&target_name=example-user&expires_in=90&issues=write&contents=read",
  );
  // Explicit 30, 90, 180 days
  for (const days of [30, 90, 180]) {
    assert.equal(
      buildPreFilledTokenUrl("example-user", days),
      `https://github.com/settings/personal-access-tokens/new?name=Scrip+Web&description=Read+private+Scrip+notes+and+post+issue+comments+%28${days}+days%29&target_name=example-user&expires_in=${days}&issues=write&contents=read`,
    );
  }

  assert.equal(
    buildSecretsNewUrl("example-user/scrip"),
    "https://github.com/example-user/scrip/settings/secrets/actions/new",
  );
  assert.equal(
    buildDailyWorkflowEditUrl("example-user/scrip"),
    "https://github.com/example-user/scrip/edit/main/.github/workflows/daily.yml",
  );
  assert.equal(
    buildActionsUrl("example-user/scrip"),
    "https://github.com/example-user/scrip/actions",
  );
  assert.equal(
    buildRepoSettingsUrl("example-user/scrip"),
    "https://github.com/example-user/scrip/settings",
  );
  assert.equal(buildSecretsNewUrl("bad repo"), null);
});

test("js/copy.js preserves exact Section 8.3 privacy copy and S58-S62 hand-off strings", () => {
  const fullPrivacy = `${COPY.privacy.paragraph1Prefix}${COPY.privacy.termsLinkLabel} ${COPY.privacy.paragraph2}`;
  assert.ok(fullPrivacy.includes("Your notes stay in your private GitHub repo. This website does not store them."));
  assert.ok(fullPrivacy.includes("On Google's free tier, Google may use that text to improve its products, and people may review it."));
  assert.ok(fullPrivacy.includes("The access key you give this website can read your private notes and post to your issues. Keep it private and let it expire."));
  assert.ok(COPY.steps[2].intro.includes("90 days"));
  assert.ok(COPY.expiredKey.desc.includes("30, 90, or 180 days"));
  assert.ok(COPY.handoff.warning.includes("Send the link and the code in different ways"));
  assert.ok(COPY.handoff.passwordManagerHint.includes("GitHub shows a key only once."));
  assert.equal(
    COPY.handoff.lifetimeNote(90),
    "You'll sign in again after 90 days. To avoid making a new key, use 'Use Scrip on another device'.",
  );
});
