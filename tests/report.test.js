import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildWeekReport } from "../js/report.js";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

test("buildWeekReport generates complete Section 6.6 report with ratings breakdowns, threads, and triggers", () => {
  const stats = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "fixtures/stats-sample.json"), "utf-8"));
  const threads = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "fixtures/threads-sample.json"), "utf-8"));
  const runLog = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "fixtures/run-log-sample.json"), "utf-8"));

  const picks = [
    {
      valid: true,
      itemId: "arxiv:2403.08811",
      pickDate: "2026-12-05",
      lane: "thread",
      sourceName: "arXiv",
      kind: "research",
    },
    {
      valid: true,
      itemId: "fin_1",
      pickDate: "2026-12-05",
      lane: "fresh",
      sourceName: "Finshots",
      kind: "explainer",
    },
  ];
  const ratings = { "arxiv:2403.08811": "GLAD", fin_1: "MEH" };

  const text = buildWeekReport({
    todayKey: "2026-12-05",
    statsData: stats,
    picks,
    ratings,
    threads,
    runLogsByDate: { "2026-12-05": runLog },
  });

  assert.match(text, /Picks: 9/);
  assert.match(text, /Notes: 1 \(note rate: 11%\)/);
  assert.match(text, /Region mix: 67% India \/ 33% Global \(target 80\/20\)/);
  assert.match(text, /Total: GLAD 1, MEH 1, NOISE 0/);
  assert.match(text, /thread: GLAD 1, MEH 0, NOISE 0/);
  assert.match(text, /Finshots: GLAD 0, MEH 1, NOISE 0/);
  assert.match(text, /Created \(last 7d\): t_1: Sovereign bond liquidity/);
  assert.match(text, /Addressed: t_3: Index rebalancing flows/);
  assert.match(text, /Days with no run log:.*2026-12-04/);
  assert.match(text, /- 2026-12-05: workflow_dispatch/);
});
