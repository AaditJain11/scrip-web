import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { computeTopicSpread30d, computeWeeklyStats } from "../js/stats.js";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

test("computeWeeklyStats and computeTopicSpread30d aggregate 7d totals, region mix, and 30d topics", () => {
  const stats = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "fixtures/stats-sample.json"), "utf-8"));
  const weekly = computeWeeklyStats(stats, "2026-12-05");
  assert.equal(weekly.picks, 9);
  assert.equal(weekly.notes, 1);
  assert.equal(weekly.skipped, 1);
  assert.equal(weekly.expired, 3);
  assert.equal(weekly.indiaPct, 67);
  assert.equal(weekly.globalPct, 33);

  const topics = computeTopicSpread30d(stats, "2026-12-05");
  assert.equal(topics[0].topic, "equity-markets");
  assert.equal(topics[0].count, 4);
  assert.equal(topics[1].topic, "fixed-income-credit");
  assert.equal(topics[1].count, 2);
});
