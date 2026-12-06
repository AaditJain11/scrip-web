/** Pick status rules (Section 7), day grouping, day strip, and W6 local ratings. */

import { safeHttpsUrl } from "./config.js";
import { addDays, TIME_ZONE } from "./dates.js";
import {
  parsePickMeta,
  parsePromptBlocks,
  parseReadingTime,
  parseRelatedThreads,
  parseWhyMayInterest,
} from "./parse.js";

export const RATINGS_STORAGE_KEY = "scrip.ratings";
export const VALID_RATINGS = Object.freeze(["GLAD", "MEH", "NOISE"]);

const _weekdayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  weekday: "short",
});

/**
 * Derive pick status per Section 7:
 * - open issue => OPEN
 * - closed with label "expired" => EXPIRED
 * - closed with matching note issue_number => NOTED
 * - any other closed pick => SKIPPED
 * @param {{state?: string, number?: number, labels?: Array<{name?: string} | string>}} issue
 * @param {Set<number>} notedIssueNumbers
 * @returns {"OPEN" | "EXPIRED" | "NOTED" | "SKIPPED"}
 */
export function derivePickStatus(issue, notedIssueNumbers = new Set()) {
  if (issue?.state === "open") {
    return "OPEN";
  }
  const labels = Array.isArray(issue?.labels)
    ? issue.labels.map((l) => (typeof l === "string" ? l : String(l?.name || "")).toLowerCase())
    : [];
  if (labels.includes("expired")) {
    return "EXPIRED";
  }
  if (typeof issue?.number === "number" && notedIssueNumbers.has(issue.number)) {
    return "NOTED";
  }
  return "SKIPPED";
}

/**
 * Normalize a raw GitHub pick issue into a safe view model (or invalid fallback).
 * @param {Record<string, any>} issue
 * @param {Set<number>} notedIssueNumbers
 */
const TRACK_HEADER_RE = /^\*\*Track:\*\*\s*([^·\n]+)/m;

function _extractPickTrack(issue, meta, body) {
  if (typeof meta?.track === "string" && meta.track.trim()) {
    return meta.track.trim().toLowerCase();
  }
  const labels = Array.isArray(issue?.labels)
    ? issue.labels.map((l) => (typeof l === "string" ? l : String(l?.name || "")).toLowerCase())
    : [];
  for (const lbl of labels) {
    if (lbl.startsWith("track:") && lbl.length > 6) {
      return lbl.slice(6);
    }
  }
  const m = TRACK_HEADER_RE.exec(String(body || ""));
  if (m) {
    const label = m[1].trim().toLowerCase();
    if (label.includes("ai") || label.includes("machine learning")) return "ai-ml";
    if (label.includes("finance")) return "finance";
  }
  return "finance";
}

export function normalizePickIssue(issue, notedIssueNumbers = new Set()) {
  const issueUrl = safeHttpsUrl(issue?.html_url);
  const parsed = parsePickMeta(issue?.body);
  if (!parsed.ok) {
    return {
      valid: false,
      issueNumber: typeof issue?.number === "number" ? issue.number : 0,
      issueUrl,
      error: parsed.error,
      pickDate: typeof issue?.created_at === "string" ? issue.created_at.slice(0, 10) : "",
      role: "skim",
      status: derivePickStatus(issue, notedIssueNumbers),
    };
  }

  const m = parsed.meta;
  const articleUrl = safeHttpsUrl(m.url);
  const role = m.role === "deep" ? "deep" : "skim";
  const body = String(issue.body || "");

  return {
    valid: true,
    issueNumber: issue.number,
    issueUrl,
    itemId: String(m.item_id),
    title: String(m.title),
    articleUrl,
    sourceId: String(m.source_id || ""),
    sourceName: String(m.source_name || m.source_id || "Unknown"),
    kind: String(m.kind || "analysis").toLowerCase(),
    track: _extractPickTrack(issue, m, body),
    region: m.region ? String(m.region).toLowerCase() : null,
    tier: String(m.tier || "trusted").toLowerCase(),
    access: String(m.access || "free").toLowerCase(),
    topics: Array.isArray(m.topics) ? m.topics.map(String) : [],
    lane: String(m.lane || "fresh").toLowerCase(),
    role,
    pickDate: typeof m.pick_date === "string" ? m.pick_date : "",
    expiresOn: typeof m.expires_on === "string" ? m.expires_on : "",
    whyPicked: typeof m.why_picked === "string" ? m.why_picked : "",
    whyInterest: parseWhyMayInterest(body),
    readingTime: parseReadingTime(body),
    relatedThreads: parseRelatedThreads(body),
    promptBlocks: parsePromptBlocks(body),
    excerpt: typeof m.excerpt === "string" ? m.excerpt : "",
    status: derivePickStatus(issue, notedIssueNumbers),
  };
}

/**
 * Group normalized picks by pickDate (YYYY-MM-DD), deep first within each day.
 * @param {Array<Record<string, any>>} picks
 * @returns {Map<string, Array<Record<string, any>>>}
 */
export function groupPicksByDate(picks) {
  const map = new Map();
  for (const p of picks) {
    const key = p.pickDate || "";
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, []);
    }
    map.get(key).push(p);
  }
  for (const list of map.values()) {
    list.sort((a, b) => {
      const ra = a.role === "deep" ? 0 : 1;
      const rb = b.role === "deep" ? 0 : 1;
      if (ra !== rb) return ra - rb;
      return (a.issueNumber || 0) - (b.issueNumber || 0);
    });
  }
  return map;
}

/**
 * Build 7 day-strip tiles ending on endDateKey (inclusive).
 * @param {string} endDateKey
 * @param {Map<string, Array<any>>} picksByDate
 * @param {Record<string, any>} statsDays
 */
export function buildDayStrip(endDateKey, picksByDate, statsDays = {}) {
  const tiles = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const dateKey = addDays(endDateKey, offset);
    const dt = new Date(`${dateKey}T12:00:00+05:30`);
    const weekday = _weekdayFmt.format(dt).toUpperCase();
    const dayNum = Number(dateKey.slice(8, 10));
    const dayPicks = picksByDate.get(dateKey) || [];
    const dayStat = statsDays?.[dateKey];
    const hasPicks = dayPicks.length > 0 || Number(dayStat?.picks || 0) > 0;
    const hasNote =
      Number(dayStat?.notes || 0) > 0 || dayPicks.some((p) => p.status === "NOTED");
    tiles.push({ dateKey, weekday, dayNum, hasPicks, hasNote });
  }
  return tiles;
}

/**
 * Compute whole days since the last date with notes > 0 in statsDays, or null if none.
 * @param {string} todayKey
 * @param {Record<string, any>} statsDays
 * @returns {number | null}
 */
export function daysSinceLastNote(todayKey, statsDays = {}) {
  const noteDates = Object.entries(statsDays || {})
    .filter(([, v]) => Number(v?.notes || 0) > 0)
    .map(([d]) => d)
    .filter((d) => d <= todayKey)
    .sort();
  if (noteDates.length === 0) {
    return null;
  }
  const latest = noteDates[noteDates.length - 1];
  const msToday = Date.parse(`${todayKey}T00:00:00Z`);
  const msLatest = Date.parse(`${latest}T00:00:00Z`);
  return Math.max(0, Math.round((msToday - msLatest) / 86400000));
}

/**
 * Read local-only W6 ratings map from storage.
 * @param {Storage} [storage]
 * @returns {Record<string, string>}
 */
export function loadRatings(storage = globalThis.localStorage) {
  if (!storage) return {};
  try {
    const raw = storage.getItem(RATINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Set or toggle a pick rating ("GLAD" | "MEH" | "NOISE") in localStorage only (W6).
 * @param {string} itemId
 * @param {"GLAD" | "MEH" | "NOISE"} rating
 * @param {Storage} [storage]
 * @returns {Record<string, string>}
 */
export function saveRating(itemId, rating, storage = globalThis.localStorage) {
  if (!VALID_RATINGS.includes(rating)) {
    throw new Error(`Invalid rating: ${rating}`);
  }
  const current = loadRatings(storage);
  if (current[itemId] === rating) {
    delete current[itemId];
  } else {
    current[itemId] = rating;
  }
  if (storage) {
    storage.setItem(RATINGS_STORAGE_KEY, JSON.stringify(current));
  }
  return current;
}
