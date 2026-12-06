/** Pure helpers for NOTES screen (Section 6.3, Tracks M3). */

/**
 * Filter markdown files in notes/ and sort newest first by filename.
 * @param {Array<{name?: string, path?: string, type?: string}>} entries
 */
export function sortNoteEntriesNewestFirst(entries) {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((e) => e && e.type === "file" && typeof e.name === "string" && e.name.endsWith(".md"))
    .sort((a, b) => b.name.localeCompare(a.name));
}

/**
 * Extract the first maxChars characters of the ## Understood section.
 * @param {string} body
 * @param {number} [maxChars]
 * @returns {string}
 */
export function extractUnderstoodPreview(body, maxChars = 140) {
  if (typeof body !== "string" || !body.trim()) {
    return "";
  }
  const m = /##\s*Understood\s*\r?\n([\s\S]*?)(?=\r?\n##\s|$)/i.exec(body);
  const raw = (m ? m[1] : body).replace(/\s+/g, " ").trim();
  if (raw.length <= maxChars) {
    return raw;
  }
  return `${raw.slice(0, maxChars).trimEnd()}…`;
}

/**
 * Filter loaded note view models by track, region, topic, and case-insensitive text query.
 * @param {Array<Record<string, any>>} notes
 * @param {{track?: string, region?: string, topic?: string, query?: string}} filters
 */
export function filterNotes(notes, { track = "all", region = "all", topic = "all", query = "" } = {}) {
  const q = String(query || "").trim().toLowerCase();
  return notes.filter((n) => {
    if (track !== "all" && (n.track || "") !== track) {
      return false;
    }
    if (region !== "all" && n.region !== region) {
      return false;
    }
    if (topic !== "all" && !(Array.isArray(n.topics) && n.topics.includes(topic))) {
      return false;
    }
    if (q) {
      const hay = `${n.title} ${n.source} ${n.track || ""} ${(n.topics || []).join(" ")} ${n.body}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
