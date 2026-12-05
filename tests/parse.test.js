import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import {
  extractSafeHost,
  parseFrontMatter,
  parsePickMeta,
  parsePromptBlocks,
  parseReadingTime,
  parseRelatedThreads,
  parseWhyMayInterest,
} from "../js/parse.js";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

function loadVendoredJsYaml() {
  const code = fs.readFileSync(path.join(REPO_ROOT, "vendor/js-yaml.min.js"), "utf-8");
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.jsyaml;
}

test("parsePickMeta parses real pick-issue fixture, extra keys, and rejects missing/malformed", () => {
  const body = fs.readFileSync(path.join(REPO_ROOT, "fixtures/pick-issue-sample.md"), "utf-8");
  const res = parsePickMeta(body);
  assert.equal(res.ok, true);
  assert.equal(res.meta.item_id, "arxiv:2403.08811");
  assert.equal(res.meta.role, "deep");
  assert.equal(res.meta.pick_date, "2026-12-05");

  const withExtra = parsePickMeta('<!-- scrip:meta {"item_id":"x1","title":"T","extra_field":42} -->');
  assert.equal(withExtra.ok, true);
  assert.equal(withExtra.meta.extra_field, 42);

  assert.equal(parsePickMeta("No meta comment here").ok, false);
  assert.equal(parsePickMeta("<!-- scrip:meta {bad json} -->").ok, false);
});

test("parsePromptBlocks, related threads, reading time, and why-interest extract from real fixture", () => {
  const body = fs.readFileSync(path.join(REPO_ROOT, "fixtures/pick-issue-sample.md"), "utf-8");
  const blocks = parsePromptBlocks(body);
  assert.equal(blocks?.length, 3);
  assert.equal(blocks[0].label, "Explain my gap");
  assert.equal(blocks[1].label, "Challenge my understanding");
  assert.equal(blocks[2].label, "Connect to my past notes");
  assert.deepEqual(parseRelatedThreads(body), ["t_1: Sample sovereign bond topic"]);
  assert.equal(parseReadingTime(body), "unknown");
  assert.match(parseWhyMayInterest(body), /sovereign bond yield dependence/);
});

test("parseFrontMatter parses sanitized Scrip note using vendored js-yaml 4.1.0", () => {
  const jsyaml = loadVendoredJsYaml();
  const noteMd = fs.readFileSync(path.join(REPO_ROOT, "fixtures/note-sample.md"), "utf-8");
  const parsed = parseFrontMatter(noteMd, jsyaml);
  assert.ok(parsed);
  assert.equal(parsed.meta.item_id, "abcdef123456");
  assert.equal(parsed.meta.issue_number, 1);
  assert.match(parsed.body, /## Understood/);
});

test("extractSafeHost returns clean host for https and empty string for unsafe schemes", () => {
  assert.equal(extractSafeHost("https://www.finshots.in/archive/a"), "finshots.in");
  assert.equal(extractSafeHost("javascript:alert(1)"), "");
  assert.equal(extractSafeHost("http://example.com/a"), "");
});
