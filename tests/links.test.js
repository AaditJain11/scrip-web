import assert from "node:assert/strict";
import test from "node:test";
import { COPY } from "../js/copy.js";
import {
  AI_STUDIO_KEY_URL,
  GEMINI_TERMS_URL,
  TEMPLATE_README_URL,
  buildActionsUrl,
  buildDailyWorkflowEditUrl,
  buildPreFilledTokenUrl,
  buildRepoSettingsUrl,
  buildSecretsNewUrl,
  buildTemplateGenerateUrl,
} from "../js/links.js";

test("js/links.js builders return exact expected URLs with proper encoding (S50)", () => {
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

  const exactPat = buildPreFilledTokenUrl("example-user");
  assert.equal(
    exactPat,
    "https://github.com/settings/personal-access-tokens/new?name=Scrip+Web&description=Read+private+Scrip+notes+and+post+issue+comments+%2830+days%29&target_name=example-user&expires_in=30&issues=write&contents=read",
  );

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

test("js/copy.js preserves exact Section 8.3 privacy copy and 30-day token expiry (S47, S49)", () => {
  const fullPrivacy = `${COPY.privacy.paragraph1Prefix}${COPY.privacy.termsLinkLabel} ${COPY.privacy.paragraph2}`;
  assert.ok(fullPrivacy.includes("Your notes stay in your private GitHub repo. This website does not store them."));
  assert.ok(fullPrivacy.includes("On Google's free tier, Google may use that text to improve its products, and people may review it."));
  assert.ok(fullPrivacy.includes("The access key you give this website can read your private notes and post to your issues. Keep it private and let it expire."));
  assert.ok(COPY.steps[2].intro.includes("30 days"));
  assert.ok(COPY.expiredKey.desc.includes("30 days"));
  assert.ok(COPY.steps[0].honestLimit.includes("step 3"));
});
