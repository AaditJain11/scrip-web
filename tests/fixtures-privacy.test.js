import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

export function scanFixturesAgainstDenyList(fixturesDir, denyListPath) {
  if (!fs.existsSync(denyListPath) || !fs.existsSync(fixturesDir)) {
    return [];
  }
  const denied = fs
    .readFileSync(denyListPath, "utf-8")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (denied.length === 0) {
    return [];
  }
  const hits = [];
  for (const entry of fs.readdirSync(fixturesDir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name === ".gitkeep") {
      continue;
    }
    const content = fs.readFileSync(path.join(fixturesDir, entry.name), "utf-8");
    for (const needle of denied) {
      if (content.includes(needle)) {
        hits.push({ file: entry.name, needle });
      }
    }
  }
  return hits;
}

test("W17: .gitignore excludes fixtures-private/ and fixtures/ contains no denied strings", () => {
  const gitignore = fs.readFileSync(path.join(REPO_ROOT, ".gitignore"), "utf-8");
  assert.match(gitignore, /^fixtures-private\/$/m);

  const hits = scanFixturesAgainstDenyList(
    path.join(REPO_ROOT, "fixtures"),
    path.join(REPO_ROOT, "fixtures-private", "deny-list.txt"),
  );
  assert.deepEqual(hits, []);
});

test("W17: deny-list scanner catches private strings in fixtures", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scrip-web-w17-"));
  const fixDir = path.join(tmp, "fixtures");
  fs.mkdirSync(fixDir);
  fs.writeFileSync(path.join(fixDir, "sample.json"), '{"note": "PRIVATE_PHRASE_XYZ"}');
  const denyPath = path.join(tmp, "deny-list.txt");
  fs.writeFileSync(denyPath, "PRIVATE_PHRASE_XYZ\n");

  const hits = scanFixturesAgainstDenyList(fixDir, denyPath);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].file, "sample.json");
  fs.rmSync(tmp, { recursive: true, force: true });
});
