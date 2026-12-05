/** Asia/Kolkata date utilities using Intl.DateTimeFormat (W7). */

export const TIME_ZONE = "Asia/Kolkata";

const _keyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const _displayFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const _timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const _dateKeyRe = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Convert a Date or epoch/ISO timestamp to YYYY-MM-DD in Asia/Kolkata.
 * @param {Date | number | string} [input]
 * @returns {string}
 */
export function toIstDateKey(input = new Date()) {
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) {
    throw new RangeError("Invalid date input");
  }
  const parts = {};
  for (const p of _keyFmt.formatToParts(dt)) {
    if (p.type === "year" || p.type === "month" || p.type === "day") {
      parts[p.type] = p.value;
    }
  }
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Format a Date or YYYY-MM-DD key as "05 Dec 2026" in Asia/Kolkata.
 * @param {Date | string | number} input
 * @returns {string}
 */
export function formatIstDisplay(input) {
  if (typeof input === "string" && _dateKeyRe.test(input.trim())) {
    const dt = new Date(`${input.trim()}T12:00:00+05:30`);
    return _displayFmt.format(dt);
  }
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) {
    throw new RangeError("Invalid date input");
  }
  return _displayFmt.format(dt);
}

/**
 * Add (or subtract) whole calendar days to a YYYY-MM-DD key.
 * @param {string} dateKey
 * @param {number} deltaDays
 * @returns {string}
 */
export function addDays(dateKey, deltaDays) {
  const m = _dateKeyRe.exec(String(dateKey).trim());
  if (!m) {
    throw new RangeError(`Invalid YYYY-MM-DD key: ${dateKey}`);
  }
  const base = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
  const dt = new Date(base);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

/**
 * Format a UTC epoch (seconds) as a readable IST timestamp (e.g. "05 Dec 2026, 11:30 IST").
 * @param {number} epochSeconds
 * @returns {string}
 */
export function formatIstEpochSeconds(epochSeconds) {
  const dt = new Date(epochSeconds * 1000);
  if (Number.isNaN(dt.getTime())) {
    return "unknown time";
  }
  return `${_displayFmt.format(dt)}, ${_timeFmt.format(dt)} IST`;
}

/**
 * Return true if the given instant is at or after HH:MM in Asia/Kolkata.
 * @param {Date} now
 * @param {number} hour
 * @param {number} minute
 * @returns {boolean}
 */
export function isAfterIstTime(now, hour, minute) {
  const parts = {};
  for (const p of _timeFmt.formatToParts(now)) {
    if (p.type === "hour" || p.type === "minute") {
      parts[p.type] = Number(p.value);
    }
  }
  const cur = (parts.hour || 0) * 60 + (parts.minute || 0);
  return cur >= hour * 60 + minute;
}
