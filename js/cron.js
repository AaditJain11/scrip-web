/** Local time to UTC cron converter for any IANA timezone including half-hour offsets (S11, 9, 12). */

/**
 * Compute timezone offset in minutes (local - UTC) for a given IANA timezone at refDate.
 * Uses formatToParts so it works reliably across Node/browser ICU builds (including half-hour zones).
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
    if (p.type !== "literal") {
      parts[p.type] = Number(p.value);
    }
  }
  const asUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour === 24 ? 0 : parts.hour,
    parts.minute,
    parts.second,
  );
  // Round to nearest minute to avoid sub-second drift
  return Math.round((asUtcMs - refDate.getTime()) / 60000);
}

/**
 * Convert a local wall-clock time (hour 0..23, minute 0..59) in an IANA timezone to a daily UTC cron line.
 * @param {number} localHour
 * @param {number} localMinute
 * @param {string} timeZone
 * @param {Date} [refDate]
 * @returns {{
 *   cron: string,
 *   utcHour: number,
 *   utcMinute: number,
 *   offsetMinutes: number,
 *   explanation: string,
 *   dstNote: string
 * }}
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
  const utcTotal = ((localTotal - offsetMinutes) % 1440 + 1440) % 1440;
  const utcHour = Math.floor(utcTotal / 60);
  const utcMinute = utcTotal % 60;
  const cron = `${utcMinute} ${utcHour} * * *`;

  const pad = (n) => String(n).padStart(2, "0");
  const explanation =
    `${pad(h)}:${pad(m)} in ${timeZone} is ${pad(utcHour)}:${pad(utcMinute)} UTC (cron: ${cron}).`;
  const dstNote =
    "GitHub Actions runs on UTC. Regions that observe daylight saving time shift by an hour twice a year.";

  return {
    cron,
    utcHour,
    utcMinute,
    offsetMinutes,
    explanation,
    dstNote,
  };
}
