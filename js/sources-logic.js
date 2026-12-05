/** Pure helpers for SOURCES screen and run-log selection (Section 6.5, W15). */

import { addDays } from "./dates.js";

const RUN_LOG_RE = /^(\d{4}-\d{2}-\d{2})\.log\.json$/;

/**
 * Extract valid YYYY-MM-DD.log.json entries sorted newest-first.
 * @param {Array<{name?: string, path?: string, type?: string}>} dirEntries
 * @returns {Array<{date: string, name: string, path: string}>}
 */
export function listRunLogEntriesNewestFirst(dirEntries) {
  const out = [];
  for (const e of Array.isArray(dirEntries) ? dirEntries : []) {
    if (!e || e.type !== "file" || typeof e.name !== "string") continue;
    const m = RUN_LOG_RE.exec(e.name);
    if (!m) continue;
    out.push({ date: m[1], name: e.name, path: e.path || `runs/${e.name}` });
  }
  out.sort((a, b) => b.date.localeCompare(a.date));
  return out;
}

/**
 * Select run-log entries within the 7-day window ending on todayKey (inclusive).
 * @param {Array<{date: string, name: string, path: string}>} entries
 * @param {string} todayKey
 */
export function selectLast7DayRunLogs(entries, todayKey) {
  const startKey = addDays(todayKey, -6);
  return entries.filter((e) => e.date >= startKey && e.date <= todayKey);
}

/**
 * Merge newest run log `sources` array with `source_state.json`.
 * @param {Record<string, any> | null} latestRunLog
 * @param {Record<string, any> | null} sourceState
 */
export function mergeSourceHealthRows(latestRunLog, sourceState) {
  const stateMap = sourceState && typeof sourceState === "object" ? sourceState : {};
  const runSources = Array.isArray(latestRunLog?.sources) ? latestRunLog.sources : [];
  const seen = new Set();
  const rows = [];

  for (const rs of runSources) {
    if (!rs || typeof rs.id !== "string") continue;
    seen.add(rs.id);
    const st = stateMap[rs.id] || {};
    const status = String(rs.status || "unknown");
    const failures = Number(st.consecutive_failures || 0);
    const autoDisabled = Boolean(st.auto_disabled);
    rows.push({
      id: rs.id,
      status,
      items: Number(rs.items || 0),
      error: rs.error ? String(rs.error) : "",
      consecutiveFailures: failures,
      autoDisabled,
      lastSuccess: st.last_success ? String(st.last_success) : "",
      lastError: st.last_error ? String(st.last_error) : "",
      hasFailure: status === "error" || failures > 0 || autoDisabled,
    });
  }

  for (const [id, st] of Object.entries(stateMap)) {
    if (seen.has(id) || !st || typeof st !== "object") continue;
    const failures = Number(st.consecutive_failures || 0);
    const autoDisabled = Boolean(st.auto_disabled);
    rows.push({
      id,
      status: autoDisabled ? "auto_disabled" : "not_in_last_run",
      items: 0,
      error: "",
      consecutiveFailures: failures,
      autoDisabled,
      lastSuccess: st.last_success ? String(st.last_success) : "",
      lastError: st.last_error ? String(st.last_error) : "",
      hasFailure: failures > 0 || autoDisabled,
    });
  }

  return rows;
}
