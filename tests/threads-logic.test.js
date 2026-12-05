import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { isThreadCommandConfirmation } from "../js/poll.js";
import { composeThreadCommand, groupThreads } from "../js/threads-logic.js";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

test("groupThreads partitions into OPEN (with boosted first), ADDRESSED, and DROPPED", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "fixtures/threads-sample.json"), "utf-8"));
  const grouped = groupThreads(raw);
  assert.deepEqual(grouped.open.map((t) => t.id), ["t_1", "t_2"]);
  assert.deepEqual(grouped.addressed.map((t) => t.id), ["t_3"]);
  assert.deepEqual(grouped.dropped.map((t) => t.id), ["t_4"]);
});

test("composeThreadCommand formats exact slash commands and validates thread ids", () => {
  assert.equal(composeThreadCommand("boost", "t_1"), "/boost t_1");
  assert.equal(composeThreadCommand("drop", "t_2"), "/drop t_2");
  assert.equal(composeThreadCommand("resolve", "t_12"), "/resolve t_12");
  assert.throws(() => composeThreadCommand("boost", "bad_id"));
  assert.throws(() => composeThreadCommand("unknown", "t_1"));
  assert.equal(isThreadCommandConfirmation("Boosted thread `t_1` (`QT`) — prioritized."), true);
  assert.equal(isThreadCommandConfirmation("Dropped thread `t_2` (`duration`)."), true);
  assert.equal(isThreadCommandConfirmation("Marked thread `t_1` (`QT`) as **addressed**."), true);
  assert.equal(isThreadCommandConfirmation("Random bot note"), false);
});
