import assert from "node:assert/strict";
import test from "node:test";
import { addDays, formatIstDisplay, formatIstEpochSeconds, toIstDateKey } from "../js/dates.js";

test("toIstDateKey handles Asia/Kolkata midnight boundary accurately", () => {
  // 18:29:59 UTC is 23:59:59 IST on Dec 4
  assert.equal(toIstDateKey("2026-12-04T18:29:59Z"), "2026-12-04");
  // 18:30:00 UTC is 00:00:00 IST on Dec 5
  assert.equal(toIstDateKey("2026-12-04T18:30:00Z"), "2026-12-05");
});

test("formatIstDisplay formats YYYY-MM-DD and Date objects as DD Mon YYYY", () => {
  assert.equal(formatIstDisplay("2026-12-05"), "05 Dec 2026");
  assert.equal(formatIstDisplay(new Date("2026-12-04T18:30:00Z")), "05 Dec 2026");
});

test("addDays steps across month and year boundaries", () => {
  assert.equal(addDays("2026-12-05", -7), "2026-11-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("formatIstEpochSeconds formats rate-limit reset timestamps in IST", () => {
  // 2026-12-05T06:00:00Z == 11:30 IST
  const epoch = Math.floor(Date.parse("2026-12-05T06:00:00Z") / 1000);
  assert.equal(formatIstEpochSeconds(epoch), "05 Dec 2026, 11:30 IST");
});
