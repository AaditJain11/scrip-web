/** Weekly stats, track mix, region mix (finance only), and 30-day topic spread (Section 6.2.6, Tracks M3). */

import { addDays } from "./dates.js";

/**
 * Aggregate picks, notes, skipped, expired, by_track, and finance India/Global mix over the last 7 days.
 * @param {Record<string, any> | null} statsData
 * @param {string} todayKey
 */
export function computeWeeklyStats(statsData, todayKey) {
  const days = statsData?.days && typeof statsData.days === "object" ? statsData.days : {};
  const startKey = addDays(todayKey, -6);

  let picks = 0;
  let notes = 0;
  let skipped = 0;
  let expired = 0;
  let india = 0;
  let global = 0;
  const byTrack = {};

  for (const [dKey, row] of Object.entries(days)) {
    if (dKey < startKey || dKey > todayKey || !row || typeof row !== "object") {
      continue;
    }
    picks += Number(row.picks || 0);
    notes += Number(row.notes || 0);
    skipped += Number(row.skipped || 0);
    expired += Number(row.expired || 0);
    india += Number(row.by_region?.india || 0);
    global += Number(row.by_region?.global || 0);
    if (row.by_track && typeof row.by_track === "object") {
      for (const [tid, count] of Object.entries(row.by_track)) {
        const n = Number(count || 0);
        if (n > 0) {
          byTrack[tid] = (byTrack[tid] || 0) + n;
        }
      }
    }
  }

  const regionTotal = india + global;
  const indiaPct = regionTotal > 0 ? Math.round((india / regionTotal) * 100) : 0;
  const globalPct = regionTotal > 0 ? 100 - indiaPct : 0;

  const trackEntries = Object.entries(byTrack).sort((a, b) => a[0].localeCompare(b[0]));
  const trackTotal = trackEntries.reduce((acc, [, n]) => acc + n, 0);
  const trackShares = [];
  let pctSoFar = 0;
  for (let i = 0; i < trackEntries.length; i += 1) {
    const [track, count] = trackEntries[i];
    const pct =
      trackTotal > 0
        ? i === trackEntries.length - 1
          ? Math.max(0, 100 - pctSoFar)
          : Math.round((count / trackTotal) * 100)
        : 0;
    pctSoFar += pct;
    trackShares.push({ track, count, pct });
  }

  return {
    picks,
    notes,
    skipped,
    expired,
    india,
    global,
    regionTotal,
    indiaPct,
    globalPct,
    byTrack,
    trackTotal,
    trackShares,
  };
}

/**
 * Aggregate topic counts over the last 30 days, sorted descending by count then name.
 * @param {Record<string, any> | null} statsData
 * @param {string} todayKey
 * @returns {Array<{topic: string, count: number}>}
 */
export function computeTopicSpread30d(statsData, todayKey) {
  const days = statsData?.days && typeof statsData.days === "object" ? statsData.days : {};
  const startKey = addDays(todayKey, -29);
  const totals = new Map();

  for (const [dKey, row] of Object.entries(days)) {
    if (dKey < startKey || dKey > todayKey || !row || typeof row !== "object") {
      continue;
    }
    const byTopic = row.by_topic && typeof row.by_topic === "object" ? row.by_topic : {};
    for (const [topic, count] of Object.entries(byTopic)) {
      const n = Number(count || 0);
      if (n > 0) {
        totals.set(topic, (totals.get(topic) || 0) + n);
      }
    }
  }

  return Array.from(totals.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
}
