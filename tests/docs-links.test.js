import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = path.resolve(
  import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const MD_LINK_RE = /\[[^\]]+\]\(([^)]+)\)/g;

function _walkMd(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) _walkMd(full, out);
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

test("S64: every relative Markdown link in scrip-web resolves to an existing file", () => {
  const mdFiles = _walkMd(ROOT);
  assert.ok(mdFiles.length >= 3, "Expected README.md, COPY.md, docs/*.md");
  for (const mdPath of mdFiles) {
    const text = fs.readFileSync(mdPath, "utf-8");
    let m;
    while ((m = MD_LINK_RE.exec(text)) !== null) {
      const target = m[1].trim().split("#")[0];
      if (!target || target.startsWith("http://") || target.startsWith("https://") || target.startsWith("mailto:")) {
        continue;
      }
      const resolved = path.resolve(path.dirname(mdPath), target);
      assert.ok(
        fs.existsSync(resolved),
        `Broken relative link in ${path.relative(ROOT, mdPath)}: ${m[1]}`,
      );
    }
  }
});
