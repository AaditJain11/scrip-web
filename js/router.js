/** Hash router for #setup, #today, #notes, #threads, #sources. */

export const VALID_ROUTES = Object.freeze([
  "setup",
  "today",
  "notes",
  "threads",
  "sources",
]);

/**
 * Parse a location hash and enforce sign-in gate.
 * Before sign-in, every route except "setup" redirects to "setup".
 * @param {string} hash
 * @param {boolean} signedIn
 * @returns {string}
 */
export function resolveRoute(hash, signedIn) {
  const cleaned = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  if (!signedIn) {
    return "setup";
  }
  if (VALID_ROUTES.includes(cleaned)) {
    return cleaned;
  }
  return "today";
}

/**
 * Update window.location.hash without double-prefixing.
 * @param {string} route
 */
export function navigateTo(route) {
  const target = `#${route}`;
  if (globalThis.location && globalThis.location.hash !== target) {
    globalThis.location.hash = target;
  }
}
