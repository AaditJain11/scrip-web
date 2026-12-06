/** Static configuration, S14 dynamic owner validation, and safe URL validation. */

export const DEFAULT_REPO = "";
export const REPO_REGEX = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

export const API_BASE = "https://api.github.com";
// Verified against https://docs.github.com/rest/overview/api-versions (latest: 2026-03-10)
export const GITHUB_API_VERSION = "2026-03-10";

export const STORAGE_PREFIX = "scrip.";
export const PAT_STORAGE_KEY = "scrip.pat";
export const REPO_STORAGE_KEY = "scrip.repo";

/**
 * Validate owner/repo string against Section 8.2 Step 1 regex (S14: any personal GitHub username).
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidRepoName(value) {
  if (typeof value !== "string") {
    return false;
  }
  return REPO_REGEX.test(value.trim());
}

/**
 * S14: verify repo starts with `<login>/` (case-insensitive owner match).
 * @param {string} repo
 * @param {string} login
 * @returns {boolean}
 */
export function isValidRepoForUser(repo, login) {
  const cleanRepo = String(repo || "").trim();
  const cleanLogin = String(login || "").trim();
  if (!isValidRepoName(cleanRepo) || !cleanLogin) {
    return false;
  }
  const owner = cleanRepo.split("/", 1)[0];
  return owner.toLowerCase() === cleanLogin.toLowerCase();
}

/**
 * Return a normalized https: URL string, or null if invalid or non-https.
 * Rejects http:, javascript:, data:, blob:, and malformed URLs.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function safeHttpsUrl(raw) {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}
