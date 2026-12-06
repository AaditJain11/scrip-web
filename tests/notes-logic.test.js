import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { extractUnderstoodPreview, filterNotes, sortNoteEntriesNewestFirst } from "../js/notes-logic.js";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

test("sortNoteEntriesNewestFirst keeps only .md files sorted descending", () => {
  const sorted = sortNoteEntriesNewestFirst([
    { name: "2026-12-03-a.md", type: "file" },
    { name: ".gitkeep", type: "file" },
    { name: "2026-12-05-b.md", type: "file" },
    { name: "subdir", type: "dir" },
  ]);
  assert.deepEqual(sorted.map((x) => x.name), ["2026-12-05-b.md", "2026-12-03-a.md"]);
});

test("extractUnderstoodPreview extracts first 140 chars of Understood section", () => {
  const md = fs.readFileSync(path.join(REPO_ROOT, "fixtures/note-sample.md"), "utf-8");
  assert.equal(extractUnderstoodPreview(md, 140), "Placeholder understanding note text.");

  const longBody = "## Understood\n\n" + "word ".repeat(50) + "\n\n## Gaps\n\n- g1";
  const preview = extractUnderstoodPreview(longBody, 40);
  assert.ok(preview.endsWith("…"));
  assert.ok(preview.length <= 41);
});

test("filterNotes filters by region, topic, and text search", () => {
  const notes = [
    { title: "Gilt liquidity", source: "Bank Underground", region: "global", topics: ["fixed-income-credit"], body: "QT" },
    { title: "RBI policy", source: "Finshots", region: "india", topics: ["central-banking-rates"], body: "Repo" },
  ];
  assert.equal(filterNotes(notes, { region: "india" }).length, 1);
  assert.equal(filterNotes(notes, { topic: "fixed-income-credit" }).length, 1);
  assert.equal(filterNotes(notes, { query: "repo" }).length, 1);
});
