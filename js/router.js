/** Hash router for #start, #setup, #expired, #today, #notes, #threads, #sources. */

export const VALID_ROUTES = Object.freeze([
  "start",
  "setup",
  "expired",
  "today",
  "notes",
  "threads",
  "sources",
]);

const UNSIGNED_ALLOWED = Object.freeze(["start", "setup", "expired"]);

/**
 * Parse a location hash and enforce sign-in gate.
 * Before sign-in, allows #start (default), #setup, and #expired.
 * @param {string} hash
 * @param {boolean} signedIn
 * @returns {string}
 */
export function resolveRoute(hash, signedIn) {
  const cleaned = String(hash || "").replace(/^#/, "").trim().toLowerCase();
  if (!signedIn) {
    if (UNSIGNED_ALLOWED.includes(cleaned)) {
      return cleaned;
    }
    return "start";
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
