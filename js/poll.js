/** Bot confirmation polling after posting a comment (Section 6.2). */

export const DEFAULT_POLL_INTERVAL_MS = 6000;
export const DEFAULT_POLL_MAX_WAIT_MS = 180000;

/**
 * True when a GitHub comment object was authored by a bot account.
 * @param {Record<string, any>} comment
 * @returns {boolean}
 */
export function isBotComment(comment) {
  const user = comment?.user;
  if (!user || typeof user !== "object") {
    return false;
  }
  if (user.type === "Bot") {
    return true;
  }
  return typeof user.login === "string" && user.login.endsWith("[bot]");
}

/**
 * Default matcher for note/skip confirmations from Scrip's on-comment workflow.
 * @param {string} body
 * @returns {boolean}
 */
export function isNoteOrSkipConfirmation(body) {
  if (typeof body !== "string") {
    return false;
  }
  return body.includes("Saved note:") || /^Skipped\s+`/.test(body.trim());
}

/**
 * Find the first matching bot reply created after the posted comment.
 * @param {Array<Record<string, any>>} comments
 * @param {{afterIso?: string, afterId?: number, matchBody?: (body: string) => boolean}} opts
 * @returns {Record<string, any> | null}
 */
export function findBotReply(
  comments,
  { afterIso = "", afterId = 0, matchBody = isNoteOrSkipConfirmation } = {},
) {
  if (!Array.isArray(comments)) {
    return null;
  }
  const afterMs = afterIso ? Date.parse(afterIso) : 0;

  for (const c of comments) {
    if (!c || typeof c !== "object") continue;
    if (!isBotComment(c)) continue;
    if (afterId && typeof c.id === "number" && c.id <= afterId) continue;
    if (afterMs && typeof c.created_at === "string") {
      const cMs = Date.parse(c.created_at);
      if (!Number.isNaN(cMs) && cMs < afterMs) continue;
    }
    const body = typeof c.body === "string" ? c.body : "";
    if (matchBody(body)) {
      return c;
    }
  }
  return null;
}

/**
 * Poll GET comments every intervalMs up to maxWaitMs until a matching bot reply arrives.
 * @param {{
 *   fetchComments: () => Promise<Array<Record<string, any>>>,
 *   afterIso?: string,
 *   afterId?: number,
 *   matchBody?: (body: string) => boolean,
 *   intervalMs?: number,
 *   maxWaitMs?: number,
 *   onTick?: (progressPct: number, elapsedMs: number) => void,
 *   sleepFn?: (ms: number) => Promise<void>,
 * }} opts
 */
export async function pollForBotReply({
  fetchComments,
  afterIso = "",
  afterId = 0,
  matchBody = isNoteOrSkipConfirmation,
  intervalMs = DEFAULT_POLL_INTERVAL_MS,
  maxWaitMs = DEFAULT_POLL_MAX_WAIT_MS,
  onTick = null,
  sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const maxAttempts = Math.max(1, Math.floor(maxWaitMs / Math.max(1, intervalMs)));

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    await sleepFn(intervalMs);
    const elapsedMs = attempt * intervalMs;
    const pct = Math.min(100, Math.round((elapsedMs / maxWaitMs) * 100));
    if (typeof onTick === "function") {
      onTick(pct, elapsedMs);
    }
    try {
      const comments = await fetchComments();
      const hit = findBotReply(comments, { afterIso, afterId, matchBody });
      if (hit) {
        return { ok: true, comment: hit, timedOut: false };
      }
    } catch {
      // Transient polling errors continue until timeout.
    }
  }
  return { ok: false, comment: null, timedOut: true };
}
