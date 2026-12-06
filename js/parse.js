/** Pure parsers for Scrip pick issues, prompt packs, and note front matter. */

import { safeHttpsUrl } from "./config.js";

const META_RE = /<!--\s*scrip:meta\s+(\{[\s\S]*?\})\s*-->/;
const WHY_INTEREST_RE = /^\*\*Why it may interest you:\*\*\s*(.+)$/m;
const READING_TIME_RE = /\*\*Reading time:\*\*\s*([^·\n]+)/i;
const FRONT_MATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

/**
 * Parse <!-- scrip:meta {...} --> from a Scrip pick issue body.
 * @param {unknown} body
 * @returns {{ok: true, meta: Record<string, any>} | {ok: false, error: string}}
 */
export function parsePickMeta(body) {
  if (typeof body !== "string" || !body) {
    return { ok: false, error: "Empty issue body" };
  }
  const m = META_RE.exec(body);
  if (!m) {
    return { ok: false, error: "Missing scrip:meta block" };
  }
  let parsed;
  try {
    parsed = JSON.parse(m[1]);
  } catch {
    return { ok: false, error: "Malformed scrip:meta JSON" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "scrip:meta is not a JSON object" };
  }
  if (typeof parsed.item_id !== "string" || !parsed.item_id.trim()) {
    return { ok: false, error: "Missing item_id in scrip:meta" };
  }
  if (typeof parsed.title !== "string" || !parsed.title.trim()) {
    return { ok: false, error: "Missing title in scrip:meta" };
  }
  return { ok: true, meta: parsed };
}

/**
 * Extract "**Why it may interest you:** ..." if present in the issue body.
 * @param {string} body
 * @returns {string}
 */
export function parseWhyMayInterest(body) {
  if (typeof body !== "string") {
    return "";
  }
  const m = WHY_INTEREST_RE.exec(body);
  return m ? m[1].trim() : "";
}

/**
 * Extract reading time label (e.g. "8 min" or "unknown") from issue body.
 * @param {string} body
 * @returns {string}
 */
export function parseReadingTime(body) {
  if (typeof body !== "string") {
    return "";
  }
  const m = READING_TIME_RE.exec(body);
  return m ? m[1].trim() : "";
}

/**
 * Extract related open threads list ("- t_N: concept") from issue body.
 * @param {string} body
 * @returns {string[]}
 */
export function parseRelatedThreads(body) {
  if (typeof body !== "string") {
    return [];
  }
  const marker = "**Related open threads:**";
  const idx = body.indexOf(marker);
  if (idx === -1) {
    return [];
  }
  const after = body.slice(idx + marker.length).split(/\r?\n/);
  const out = [];
  for (const line of after) {
    const t = line.trim();
    if (!t) {
      if (out.length > 0) break;
      continue;
    }
    if (t.startsWith("- ")) {
      out.push(t.slice(2).trim());
    } else {
      break;
    }
  }
  return out;
}

/**
 * Extract the three fenced prompt blocks inside the issue's <details> section.
 * Returns null if all three expected stances are not cleanly found.
 * @param {string} body
 * @returns {Array<{label: string, text: string}> | null}
 */
export function parsePromptBlocks(body) {
  if (typeof body !== "string") {
    return null;
  }
  const start = body.indexOf("<details>");
  const end = body.indexOf("</details>");
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  const section = body.slice(start, end);
  const blockRe = /\*\*([^*]+)\*\*\s*\r?\n```[^\n]*\r?\n([\s\S]*?)\r?\n```/g;
  const blocks = [];
  let match;
  while ((match = blockRe.exec(section)) !== null) {
    blocks.push({
      label: match[1].trim(),
      text: match[2].trim(),
    });
  }
  return blocks.length >= 3 ? blocks.slice(0, 3) : null;
}

/**
 * Parse YAML front matter from a Scrip note markdown file using safe js-yaml load.
 * @param {string} markdown
 * @param {{load: (s: string) => unknown}} yamlLib
 * @returns {{meta: Record<string, any>, body: string} | null}
 */
export function parseFrontMatter(markdown, yamlLib) {
  if (typeof markdown !== "string") {
    return null;
  }
  const m = FRONT_MATTER_RE.exec(markdown);
  if (!m) {
    return null;
  }
  try {
    const meta = yamlLib.load(m[1]);
    if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
      return null;
    }
    return { meta, body: m[2].trim() };
  } catch {
    return null;
  }
}

/**
 * Extract display host from an https: URL, or empty string if unsafe/invalid.
 * @param {unknown} rawUrl
 * @returns {string}
 */
export function extractSafeHost(rawUrl) {
  const safe = safeHttpsUrl(rawUrl);
  if (!safe) {
    return "";
  }
  return new URL(safe).hostname.replace(/^www\./, "");
}
