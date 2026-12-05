import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildDayStrip,
  daysSinceLastNote,
  derivePickStatus,
  groupPicksByDate,
  loadRatings,
  normalizePickIssue,
  saveRating,
} from "../js/state.js";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test("derivePickStatus implements exact Section 7 OPEN/EXPIRED/NOTED/SKIPPED rules", () => {
  assert.equal(derivePickStatus({ state: "open", number: 1, labels: [] }), "OPEN");
  assert.equal(derivePickStatus({ state: "closed", number: 2, labels: [{ name: "expired" }] }), "EXPIRED");
  assert.equal(derivePickStatus({ state: "closed", number: 3, labels: [] }, new Set([3])), "NOTED");
  assert.equal(derivePickStatus({ state: "closed", number: 4, labels: [] }, new Set([3])), "SKIPPED");
});

test("Criteria 8 & 9: injected HTML title stays plain text and javascript: URL yields null link", () => {
  const xssIssue = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "fixtures/pick-xss-and-bad-url.json"), "utf-8"),
  );
  const norm = normalizePickIssue(xssIssue);
  assert.equal(norm.valid, true);
  assert.equal(norm.title, "<img src=x onerror=alert(1)>");
  assert.equal(norm.articleUrl, null);
});

test("groupPicksByDate sorts deep first and buildDayStrip marks picks and notes", () => {
  const grouped = groupPicksByDate([
    { pickDate: "2026-12-05", role: "skim", issueNumber: 8, status: "OPEN" },
    { pickDate: "2026-12-05", role: "deep", issueNumber: 7, status: "NOTED" },
  ]);
  assert.deepEqual(
    grouped.get("2026-12-05").map((p) => p.role),
    ["deep", "skim"],
  );

  const stats = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "fixtures/stats-sample.json"), "utf-8"));
  const strip = buildDayStrip("2026-12-05", grouped, stats.days);
  assert.equal(strip.length, 7);
  assert.equal(strip[6].dateKey, "2026-12-05");
  assert.equal(strip[6].hasPicks, true);
  assert.equal(strip[6].hasNote, true);
  assert.equal(daysSinceLastNote("2026-12-05", stats.days), 3);
});

test("W6 local ratings save, update, and toggle off in localStorage", () => {
  const store = makeMemoryStorage();
  saveRating("id_1", "GLAD", store);
  assert.equal(loadRatings(store).id_1, "GLAD");
  saveRating("id_1", "MEH", store);
  assert.equal(loadRatings(store).id_1, "MEH");
  saveRating("id_1", "MEH", store);
  assert.equal(loadRatings(store).id_1, undefined);
});
