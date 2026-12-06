import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  listRunLogEntriesNewestFirst,
  mergeSourceHealthRows,
  selectLast7DayRunLogs,
} from "../js/sources-logic.js";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

test("listRunLogEntriesNewestFirst and selectLast7DayRunLogs filter and sort run logs", () => {
  const entries = listRunLogEntriesNewestFirst([
    { name: "2026-11-20.log.json", type: "file", path: "runs/2026-11-20.log.json" },
    { name: "2026-12-05.log.json", type: "file", path: "runs/2026-12-05.log.json" },
    { name: "2026-12-03.log.json", type: "file", path: "runs/2026-12-03.log.json" },
    { name: ".gitkeep", type: "file", path: "runs/.gitkeep" },
  ]);
  assert.deepEqual(entries.map((e) => e.date), ["2026-12-05", "2026-12-03", "2026-11-20"]);
  const recent = selectLast7DayRunLogs(entries, "2026-12-05");
  assert.deepEqual(recent.map((e) => e.date), ["2026-12-05", "2026-12-03"]);
});

test("mergeSourceHealthRows merges run log and source_state and flags failures", () => {
  const runLog = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "fixtures/run-log-sample.json"), "utf-8"));
  const state = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "fixtures/source-state-sample.json"), "utf-8"));
  const rows = mergeSourceHealthRows(runLog, state);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, "finshots");
  assert.equal(rows[0].hasFailure, false);
  assert.equal(rows[1].id, "bank-underground");
  assert.equal(rows[1].hasFailure, true);
  assert.equal(rows[1].consecutiveFailures, 2);
});
