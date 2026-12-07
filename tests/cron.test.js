import assert from "node:assert/strict";
import test from "node:test";
import { localTimeToUtcCron, parseDailyWorkflowCron, utcCronToLocalHHMM } from "../js/cron.js";

test("localTimeToUtcCron converts half-hour offset (Asia/Kolkata) and whole-hour timezones accurately", () => {
  const winter = new Date("2026-12-05T12:00:00Z");

  // 07:00 IST (UTC+5:30) -> 01:30 UTC -> "27 1 * * *"
  const ist = localTimeToUtcCron(7, 0, "Asia/Kolkata", winter);
  assert.equal(ist.cron, "27 1 * * *");
  assert.equal(ist.offsetMinutes, 330);

  // 01:00 IST -> wraps across midnight to 19:30 UTC -> "27 19 * * *"
  const istEarly = localTimeToUtcCron(1, 0, "Asia/Kolkata", winter);
  assert.equal(istEarly.cron, "27 19 * * *");

  // UTC 08:15 -> "15 8 * * *"
  const utc = localTimeToUtcCron(8, 15, "UTC", winter);
  assert.equal(utc.cron, "15 8 * * *");

  // New York winter (EST = UTC-5): 07:00 EST -> 12:00 UTC -> "57 11 * * *"
  const ny = localTimeToUtcCron(7, 0, "America/New_York", winter);
  assert.equal(ny.cron, "57 11 * * *");
  assert.ok(ny.dstNote.includes("daylight saving"));

  assert.throws(() => localTimeToUtcCron(24, 0, "UTC"), RangeError);
  assert.throws(() => localTimeToUtcCron(7, 60, "UTC"), RangeError);
});

test("S48 parseDailyWorkflowCron and utcCronToLocalHHMM parse standard cron and flag custom schedules", () => {
  const winter = new Date("2026-12-05T12:00:00Z");
  const parsed = parseDailyWorkflowCron("on:\n  schedule:\n    - cron: '27 1 * * *'\n");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.hour, 1);
  assert.equal(parsed.minute, 27);
  assert.equal(utcCronToLocalHHMM(1, 30, "Asia/Kolkata", winter), "07:00");

  const custom = parseDailyWorkflowCron('on:\n  schedule:\n    - cron: "0 2 * * 1-5"\n');
  assert.equal(custom.ok, false);
  assert.equal(custom.label, "custom schedule");
});
