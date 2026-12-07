/** Local time <-> UTC cron converter and daily.yml schedule parser (S11, S48, Section 9, 12). */

const DAILY_CRON_LINE_RE = /cron:\s*["']?(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*["']?/;
const ANY_CRON_LINE_RE = /cron:\s*["']?([^\r\n"']+)["']?/;

/**
 * Compute timezone offset in minutes (local - UTC) for a given IANA timezone at refDate.
 * @param {string} timeZone
 * @param {Date} [refDate]
 * @returns {number}
 */
export function getTimezoneOffsetMinutes(timeZone, refDate = new Date()) {
  const tz = String(timeZone || "UTC").trim();
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = {};
  for (const p of fmt.formatToParts(refDate)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  const asUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour === 24 ? 0 : parts.hour,
    parts.minute,
    parts.second,
  );
  return Math.round((asUtcMs - refDate.getTime()) / 60000);
}

/**
 * Convert a local wall-clock time (hour 0..23, minute 0..59) in an IANA timezone to a daily UTC cron line.
 */
export function localTimeToUtcCron(localHour, localMinute, timeZone, refDate = new Date()) {
  const h = Number(localHour);
  const m = Number(localMinute);
  if (!Number.isInteger(h) || h < 0 || h > 23) {
    throw new RangeError("Hour must be an integer between 0 and 23.");
  }
  if (!Number.isInteger(m) || m < 0 || m > 59) {
    throw new RangeError("Minute must be an integer between 0 and 59.");
  }
  const offsetMinutes = getTimezoneOffsetMinutes(timeZone, refDate);
  const localTotal = h * 60 + m;
  let utcTotal = ((localTotal - offsetMinutes) % 1440 + 1440) % 1440;
  let adjusted = false;
  if (utcTotal % 60 === 0 || utcTotal % 60 === 30) {
    utcTotal = (utcTotal - 3 + 1440) % 1440;
    adjusted = true;
  }
  const utcHour = Math.floor(utcTotal / 60);
  const utcMinute = utcTotal % 60;
  const cron = `${utcMinute} ${utcHour} * * *`;

  const pad = (n) => String(n).padStart(2, "0");
  const adjustNote = adjusted
    ? " Moved 3 minutes earlier because GitHub is busy at :00 and :30 and picks can arrive hours late."
    : "";
  const explanation =
    `${pad(h)}:${pad(m)} in ${timeZone} maps to ${pad(utcHour)}:${pad(utcMinute)} UTC (cron: ${cron}).${adjustNote}`;
  const dstNote =
    "GitHub Actions runs on UTC. Regions that observe daylight saving time shift by an hour twice a year.";

  return { cron, utcHour, utcMinute, offsetMinutes, adjusted, explanation, dstNote };
}

/**
 * S48: Parse a single daily `cron: "M H * * *"` (or single-quoted) line from daily.yml.
 * Returns { ok: true, minute, hour, cron } or { ok: false, label: "custom schedule", raw }.
 * @param {string} yamlText
 */
export function parseDailyWorkflowCron(yamlText) {
  const text = String(yamlText || "");
  const m = DAILY_CRON_LINE_RE.exec(text);
  if (m) {
    const minute = Number(m[1]);
    const hour = Number(m[2]);
    if (minute >= 0 && minute <= 59 && hour >= 0 && hour <= 23) {
      return { ok: true, minute, hour, cron: `${minute} ${hour} * * *` };
    }
  }
  const any = ANY_CRON_LINE_RE.exec(text);
  return { ok: false, label: "custom schedule", raw: any ? any[1].trim() : null };
}

/**
 * Convert a parsed UTC cron (hour, minute) into local HH:MM in timeZone (S48).
 * @param {number} utcHour
 * @param {number} utcMinute
 * @param {string} timeZone
 * @param {Date} [refDate]
 * @returns {string}
 */
export function utcCronToLocalHHMM(utcHour, utcMinute, timeZone, refDate = new Date()) {
  const offsetMinutes = getTimezoneOffsetMinutes(timeZone, refDate);
  const utcTotal = utcHour * 60 + utcMinute;
  const localTotal = ((utcTotal + offsetMinutes) % 1440 + 1440) % 1440;
  const lh = Math.floor(localTotal / 60);
  const lm = localTotal % 60;
  return `${String(lh).padStart(2, "0")}:${String(lm).padStart(2, "0")}`;
}
