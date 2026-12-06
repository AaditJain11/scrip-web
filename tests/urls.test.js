import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_STUDIO_KEY_URL,
  GEMINI_TERMS_URL,
  buildActionsUrl,
  buildDailyWorkflowEditUrl,
  buildPreFilledTokenUrl,
  buildRepoSettingsUrl,
  buildSecretsNewUrl,
  buildTemplateGenerateUrl,
} from "../js/urls.js";

test("URL builders produce exact expected GitHub and Google URLs with proper encoding", () => {
  assert.equal(
    buildTemplateGenerateUrl(),
    "https://github.com/AaditJain11/scrip-template/generate",
  );

  const patUrl = new URL(buildPreFilledTokenUrl("example-user"));
  assert.equal(patUrl.origin + patUrl.pathname, "https://github.com/settings/personal-access-tokens/new");
  assert.equal(patUrl.searchParams.get("name"), "Scrip Web");
  assert.equal(patUrl.searchParams.get("target_name"), "example-user");
  assert.equal(patUrl.searchParams.get("expires_in"), "30");
  assert.equal(patUrl.searchParams.get("issues"), "write");
  assert.equal(patUrl.searchParams.get("contents"), "read");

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
  assert.equal(buildSecretsNewUrl("invalid repo"), null);
  assert.ok(AI_STUDIO_KEY_URL.startsWith("https://"));
  assert.ok(GEMINI_TERMS_URL.startsWith("https://"));
});
