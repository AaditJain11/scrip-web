/** Exact external URL builders for Scrip Web guided setup and returning-user actions (S13, S50, S59, S60). */

import { isValidRepoName, safeHttpsUrl } from "./config.js";

export const TEMPLATE_REPO = "AaditJain11/scrip-template";
export const TEMPLATE_README_URL = `https://github.com/${TEMPLATE_REPO}#readme`;
export const AI_STUDIO_KEY_URL = "https://aistudio.google.com/app/apikey";
export const GEMINI_TERMS_URL = "https://ai.google.dev/gemini-api/terms";
export const TOKEN_SETTINGS_URL = "https://github.com/settings/personal-access-tokens";
export const VALID_KEY_LIFETIMES = Object.freeze([30, 90, 180]);
export const DEFAULT_KEY_LIFETIME = 90;

/**
 * URL to create a new repository from scrip-template (Section 8.2 Step 1).
 * @returns {string}
 */
export function buildTemplateGenerateUrl() {
  return `https://github.com/${TEMPLATE_REPO}/generate`;
}

/**
 * Pre-filled fine-grained PAT URL (S60): 30, 90 (default), or 180 days; Issues write, Contents read.
 * @param {string} [username]
 * @param {number} [expiresIn]
 * @returns {string}
 */
export function buildPreFilledTokenUrl(username = "", expiresIn = DEFAULT_KEY_LIFETIME) {
  const days = VALID_KEY_LIFETIMES.includes(Number(expiresIn))
    ? Number(expiresIn)
    : DEFAULT_KEY_LIFETIME;
  const params = new URLSearchParams();
  params.set("name", "Scrip Web");
  params.set("description", `Read private Scrip notes and post issue comments (${days} days)`);
  const cleanUser = String(username || "").trim();
  if (cleanUser) {
    params.set("target_name", cleanUser);
  }
  params.set("expires_in", String(days));
  params.set("issues", "write");
  params.set("contents", "read");
  return `https://github.com/settings/personal-access-tokens/new?${params.toString()}`;
}

/**
 * Direct link to add a new Actions secret in the user's repo (Section 8.2 Step 2).
 * @param {string} repo
 * @returns {string | null}
 */
export function buildSecretsNewUrl(repo) {
  const clean = String(repo || "").trim();
  if (!isValidRepoName(clean)) {
    return null;
  }
  return safeHttpsUrl(`https://github.com/${clean}/settings/secrets/actions/new`);
}

/**
 * Direct link to GitHub's web editor for daily.yml (Section 9, S11).
 * @param {string} repo
 * @returns {string | null}
 */
export function buildDailyWorkflowEditUrl(repo) {
  const clean = String(repo || "").trim();
  if (!isValidRepoName(clean)) {
    return null;
  }
  return safeHttpsUrl(`https://github.com/${clean}/edit/main/.github/workflows/daily.yml`);
}

/**
 * Direct link to the repo's Actions tab (Section 8.2 Step 5 & 8.4).
 * @param {string} repo
 * @returns {string | null}
 */
export function buildActionsUrl(repo) {
  const clean = String(repo || "").trim();
  if (!isValidRepoName(clean)) {
    return null;
  }
  return safeHttpsUrl(`https://github.com/${clean}/actions`);
}

/**
 * Direct link to repository Settings (for changing visibility from public to private).
 * @param {string} repo
 * @returns {string | null}
 */
export function buildRepoSettingsUrl(repo) {
  const clean = String(repo || "").trim();
  if (!isValidRepoName(clean)) {
    return null;
  }
  return safeHttpsUrl(`https://github.com/${clean}/settings`);
}
