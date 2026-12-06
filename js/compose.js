/** Comment body composition (Section 6.2, Section 4.7) and per-issue draft autosave. */

export const MAX_COMMENT_CHARS = 60000;
const DRAFT_PREFIX = "scrip.draft.";

/**
 * Compose a note comment from Understood and optional Gaps text (Section 6.2).
 * - Non-empty Gaps => ## Understood\n\n<understood>\n\n## Gaps\n\n<gaps>
 * - Empty Gaps     => ## Understood\n\n<understood>\n\nno gaps
 * @param {{understood: string, gaps?: string}} params
 * @returns {string}
 */
export function composeNoteComment({ understood, gaps = "" }) {
  const cleanUnderstood = String(understood ?? "").trim();
  if (!cleanUnderstood) {
    throw new Error("Understood text is required.");
  }
  const cleanGaps = String(gaps ?? "")
    .replace(/^\s*\r?\n/, "")
    .replace(/\r?\n\s*$/, "")
    .trim();

  const body = cleanGaps
    ? `## Understood\n\n${cleanUnderstood}\n\n## Gaps\n\n${cleanGaps}`
    : `## Understood\n\n${cleanUnderstood}\n\nno gaps`;

  if (body.length > MAX_COMMENT_CHARS) {
    throw new Error(`Comment exceeds ${MAX_COMMENT_CHARS} character limit.`);
  }
  return body;
}

/**
 * Compose exact SKIP comment (Section 6.2).
 * @returns {string}
 */
export function composeSkipComment() {
  return "skip";
}

/**
 * Compose exact standalone NO GAPS comment (Section 6.2).
 * @returns {string}
 */
export function composeNoGapsComment() {
  return "no gaps";
}

function _draftKey(issueNumber) {
  return `${DRAFT_PREFIX}${issueNumber}`;
}

/**
 * Load saved draft for an issue from localStorage.
 * @param {number} issueNumber
 * @param {Storage} [storage]
 * @returns {{understood: string, gaps: string}}
 */
export function loadDraft(issueNumber, storage = globalThis.localStorage) {
  if (!storage) {
    return { understood: "", gaps: "" };
  }
  try {
    const raw = storage.getItem(_draftKey(issueNumber));
    if (!raw) {
      return { understood: "", gaps: "" };
    }
    const parsed = JSON.parse(raw);
    return {
      understood: typeof parsed?.understood === "string" ? parsed.understood : "",
      gaps: typeof parsed?.gaps === "string" ? parsed.gaps : "",
    };
  } catch {
    return { understood: "", gaps: "" };
  }
}

/**
 * Autosave draft for an issue to localStorage.
 * @param {number} issueNumber
 * @param {{understood: string, gaps: string}} draft
 * @param {Storage} [storage]
 */
export function saveDraft(issueNumber, draft, storage = globalThis.localStorage) {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(
      _draftKey(issueNumber),
      JSON.stringify({
        understood: String(draft.understood ?? ""),
        gaps: String(draft.gaps ?? ""),
      }),
    );
  } catch {
    // Ignore storage quota errors safely.
  }
}

/**
 * Clear saved draft for an issue.
 * @param {number} issueNumber
 * @param {Storage} [storage]
 */
export function clearDraft(issueNumber, storage = globalThis.localStorage) {
  if (!storage) {
    return;
  }
  storage.removeItem(_draftKey(issueNumber));
}
