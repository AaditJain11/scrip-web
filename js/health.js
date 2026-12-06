/** Returning-user Health Strip and Update Banner logic (PRD Section 9, contracts/update_issue.json). */

import { COPY } from "./copy.js";
import { safeHttpsUrl } from "./config.js";

const UPDATE_BLOCK_RE = /<!--\s*scrip:update\s+(\{[\s\S]*?\})\s*-->/;
const FENCE_RE = /```(?:text)?\r?\n([\s\S]*?)```/;

function _formatLocalDateKey(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function _formatLocalHHMM(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  const h = parts.hour === "24" ? "00" : parts.hour;
  return `${h}:${parts.minute}`;
}

function _localMinutesSinceMidnight(date, timeZone) {
  const hhmm = _formatLocalHHMM(date, timeZone);
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Compute Section 9 Health Strip state from the newest runs/*.log.json and any open scrip-error issue.
 * @param {{
 *   latestRunLog?: {date?: string, finished_at?: string, started_at?: string} | null,
 *   openErrorIssue?: {number?: number, html_url?: string, title?: string} | null,
 *   now?: Date,
 *   timeZone?: string
 * }} params
 * @returns {{state: "failed" | "healthy" | "no_run" | "waiting", tone: "pink" | "teal" | "yellow" | "neutral", text: string, issueUrl: string | null}}
 */
export function computeHealthStatus({
  latestRunLog = null,
  openErrorIssue = null,
  now = new Date(),
  timeZone = "Asia/Kolkata",
} = {}) {
  if (openErrorIssue) {
    return {
      state: "failed",
      tone: "pink",
      text: COPY.health.failed,
      issueUrl: safeHttpsUrl(openErrorIssue.html_url || ""),
    };
  }

  const todayKey = _formatLocalDateKey(now, timeZone);
  if (latestRunLog && latestRunLog.date === todayKey) {
    const ts = latestRunLog.finished_at || latestRunLog.started_at;
    let timeStr = "today";
    if (ts) {
      const parsed = new Date(ts);
      if (!Number.isNaN(parsed.getTime())) {
        timeStr = _formatLocalHHMM(parsed, timeZone);
      }
    }
    return {
      state: "healthy",
      tone: "teal",
      text: COPY.health.running(timeStr),
      issueUrl: null,
    };
  }

  // Section 9: show yellow "No run yet today" after 09:30 local time
  if (_localMinutesSinceMidnight(now, timeZone) >= 9 * 60 + 30) {
    return {
      state: "no_run",
      tone: "yellow",
      text: COPY.health.noRunYet,
      issueUrl: null,
    };
  }

  return {
    state: "waiting",
    tone: "neutral",
    text: COPY.health.waiting,
    issueUrl: null,
  };
}

/**
 * Parse an open scrip-update issue (matching contracts/update_issue.json) for the Update Banner.
 * @param {{number?: number, title?: string, body?: string, html_url?: string} | null} issue
 * @returns {{
 *   issueNumber: number,
 *   version: string,
 *   whatsNew: string,
 *   actionNeeded: string,
 *   notesText: string,
 *   url: string | null
 * } | null}
 */
export function parseUpdateIssue(issue) {
  if (!issue || typeof issue !== "object" || typeof issue.number !== "number") {
    return null;
  }
  const body = String(issue.body || "");
  const m = UPDATE_BLOCK_RE.exec(body);
  if (!m) return null;

  let version = "";
  try {
    const parsed = JSON.parse(m[1]);
    if (typeof parsed?.version === "string" && /^v[0-9]+\.[0-9]+\.[0-9]+$/.test(parsed.version)) {
      version = parsed.version;
    }
  } catch {
    return null;
  }
  if (!version) return null;

  const fenceMatch = FENCE_RE.exec(body);
  const notesText = fenceMatch ? fenceMatch[1].trim() : "";

  let whatsNew = notesText;
  let actionNeeded = "None.";
  const actionIdx = notesText.search(/##\s*Action needed/i);
  if (actionIdx >= 0) {
    whatsNew = notesText
      .slice(0, actionIdx)
      .replace(/##\s*What's new/i, "")
      .trim();
    actionNeeded = notesText
      .slice(actionIdx)
      .replace(/##\s*Action needed/i, "")
      .trim() || "None.";
  } else {
    whatsNew = notesText.replace(/##\s*What's new/i, "").trim();
  }

  return {
    issueNumber: issue.number,
    version,
    whatsNew,
    actionNeeded,
    notesText,
    url: safeHttpsUrl(issue.html_url || ""),
  };
}
