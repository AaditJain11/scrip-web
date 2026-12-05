/** Static configuration, owner lock (W12), and safe URL validation. */

export const OWNER_LOGIN = "AaditJain11";
export const DEFAULT_REPO = "AaditJain11/Scrip";
export const REPO_REGEX = /^AaditJain11\/[A-Za-z0-9._-]+$/;

export const API_BASE = "https://api.github.com";
// Verified against https://docs.github.com/rest/overview/api-versions (latest: 2026-03-10)
export const GITHUB_API_VERSION = "2026-03-10";

export const STORAGE_PREFIX = "scrip.";
export const PAT_STORAGE_KEY = "scrip.pat";
export const REPO_STORAGE_KEY = "scrip.repo";

/**
 * Validate owner/repo string against W12 regex.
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
