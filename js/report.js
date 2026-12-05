/** Plain-text 7-day Week Report generator (Section 6.6, W6, W15). */

import { addDays, formatIstDisplay } from "./dates.js";
import { computeWeeklyStats } from "./stats.js";

function _incBreakdown(map, key, rating) {
  const k = key || "unknown";
  if (!map.has(k)) {
    map.set(k, { GLAD: 0, MEH: 0, NOISE: 0 });
  }
  const bucket = map.get(k);
  if (rating in bucket) {
    bucket[rating] += 1;
  }
}

function _formatBreakdown(label, map) {
  if (map.size === 0) {
    return `${label}: none`;
  }
  const rows = Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, c]) => `  - ${k}: GLAD ${c.GLAD}, MEH ${c.MEH}, NOISE ${c.NOISE}`);
  return `${label}:\n${rows.join("\n")}`;
}

/**
 * Build the plain-text Week Report covering the last 7 days ending todayKey.
 * @param {{
 *   todayKey: string,
 *   statsData: Record<string, any> | null,
 *   picks: Array<Record<string, any>>,
 *   ratings: Record<string, string>,
 *   threads: Array<Record<string, any>>,
 *   runLogsByDate: Record<string, Record<string, any>>,
 * }} params
 * @returns {string}
 */
export function buildWeekReport({
  todayKey,
  statsData,
  picks = [],
  ratings = {},
  threads = [],
  runLogsByDate = {},
}) {
  const startKey = addDays(todayKey, -6);
  const weekly = computeWeeklyStats(statsData, todayKey);
  const noteRate = weekly.picks > 0 ? Math.round((weekly.notes / weekly.picks) * 100) : 0;

  // Ratings summary + breakdowns (lane, source, kind) for picks in the 7-day window
  const totals = { GLAD: 0, MEH: 0, NOISE: 0 };
  const byLane = new Map();
  const bySource = new Map();
  const byKind = new Map();
  const picksById = new Map();
  for (const p of picks) {
    if (p?.valid && p.itemId) {
      picksById.set(p.itemId, p);
    }
  }

  for (const [itemId, r] of Object.entries(ratings || {})) {
    if (!(r in totals)) continue;
    const pick = picksById.get(itemId);
    if (pick && pick.pickDate && (pick.pickDate < startKey || pick.pickDate > todayKey)) {
      continue;
    }
    totals[r] += 1;
    if (pick) {
      _incBreakdown(byLane, pick.lane, r);
      _incBreakdown(bySource, pick.sourceName || pick.sourceId, r);
      _incBreakdown(byKind, pick.kind, r);
    }
  }

  // Topics touched in the last 7 days
  const topicCounts = new Map();
  const daysObj = statsData?.days && typeof statsData.days === "object" ? statsData.days : {};
  for (const [dKey, row] of Object.entries(daysObj)) {
    if (dKey < startKey || dKey > todayKey || !row?.by_topic) continue;
    for (const [topic, n] of Object.entries(row.by_topic)) {
      if (Number(n) > 0) {
        topicCounts.set(topic, (topicCounts.get(topic) || 0) + Number(n));
      }
    }
  }
  const topicsList = Array.from(topicCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t, n]) => `${t} (${n})`);

  // Threads created & addressed in the last 7 days
  const createdThreads = [];
  const addressedThreads = [];
  for (const th of Array.isArray(threads) ? threads : []) {
    if (!th || typeof th !== "object") continue;
    if (typeof th.created === "string" && th.created >= startKey && th.created <= todayKey) {
      createdThreads.push(`${th.id}: ${th.concept || th.text || ""}`);
    }
    if (th.status === "addressed") {
      addressedThreads.push(`${th.id}: ${th.concept || th.text || ""} (${th.addressed_by || "addressed"})`);
    }
  }

  // Run logs & missing days over the 7-day window
  const missingDays = [];
  const triggerLines = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const dKey = addDays(todayKey, offset);
    const log = runLogsByDate[dKey];
    if (!log) {
      missingDays.push(dKey);
      triggerLines.push(`  - ${dKey}: (no run log)`);
    } else {
      const trig = typeof log.trigger === "string" && log.trigger ? log.trigger : "unknown";
      triggerLines.push(`  - ${dKey}: ${trig}`);
    }
  }

  const lines = [
    `SCRIP WEEK REPORT (${formatIstDisplay(startKey)} to ${formatIstDisplay(todayKey)})`,
    "",
    "ACTIVITY (LAST 7 DAYS)",
    `- Picks: ${weekly.picks}`,
    `- Notes: ${weekly.notes} (note rate: ${noteRate}%)`,
    `- Skipped: ${weekly.skipped}`,
    `- Expired: ${weekly.expired}`,
    `- Region mix: ${weekly.indiaPct}% India / ${weekly.globalPct}% Global (target 80/20)`,
    `- Topics touched: ${topicsList.length > 0 ? topicsList.join(", ") : "none"}`,
    "",
    "RATINGS (LOCAL)",
    `- Total: GLAD ${totals.GLAD}, MEH ${totals.MEH}, NOISE ${totals.NOISE}`,
    _formatBreakdown("By lane", byLane),
    _formatBreakdown("By source", bySource),
    _formatBreakdown("By kind", byKind),
    "",
    "THREADS",
    `- Created (last 7d): ${createdThreads.length > 0 ? createdThreads.join("; ") : "none"}`,
    `- Addressed: ${addressedThreads.length > 0 ? addressedThreads.join("; ") : "none"}`,
    "",
    "RUN LOGS & SCHEDULE CHECK",
    `- Days with no run log: ${missingDays.length > 0 ? missingDays.join(", ") : "none"}`,
    "Triggers by day:",
    ...triggerLines,
  ];

  return lines.join("\n");
}
