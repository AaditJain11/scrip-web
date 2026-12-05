/** Pure helpers for THREADS screen (Section 6.4, W16). */

const VALID_THREAD_ID_RE = /^t_\d+$/;

/**
 * Group threads into OPEN (open + stale, boosted first then newest), ADDRESSED, and DROPPED.
 * @param {Array<Record<string, any>>} threads
 */
export function groupThreads(threads) {
  const open = [];
  const addressed = [];
  const dropped = [];

  for (const th of Array.isArray(threads) ? threads : []) {
    if (!th || typeof th !== "object" || typeof th.id !== "string") continue;
    const st = String(th.status || "open").toLowerCase();
    if (st === "open" || st === "stale") {
      open.push(th);
    } else if (st === "addressed") {
      addressed.push(th);
    } else {
      dropped.push(th);
    }
  }

  const byCreatedDesc = (a, b) =>
    String(b.created || "").localeCompare(String(a.created || "")) ||
    String(b.id).localeCompare(String(a.id));

  open.sort((a, b) => {
    const ba = a.boosted ? 0 : 1;
    const bb = b.boosted ? 0 : 1;
    if (ba !== bb) return ba - bb;
    return byCreatedDesc(a, b);
  });
  addressed.sort(byCreatedDesc);
  dropped.sort(byCreatedDesc);

  return { open, addressed, dropped };
}

/**
 * Build exact thread slash command: /boost t_N, /drop t_N, or /resolve t_N.
 * @param {"boost" | "drop" | "resolve"} action
 * @param {string} threadId
 * @returns {string}
 */
export function composeThreadCommand(action, threadId) {
  if (!["boost", "drop", "resolve"].includes(action)) {
    throw new Error(`Invalid thread command: ${action}`);
  }
  const cleanId = String(threadId || "").trim();
  if (!VALID_THREAD_ID_RE.test(cleanId)) {
    throw new Error(`Invalid thread id: ${threadId}`);
  }
  return `/${action} ${cleanId}`;
}
