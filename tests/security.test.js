import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const REPO_ROOT = path.resolve(import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname), "..");

const EXPECTED_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src https://api.github.com; base-uri 'none'; form-action 'none'";

test("index.html includes exact Section 4 CSP and zero inline scripts, style tags, or style attributes", () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf-8");
  assert.ok(html.includes(EXPECTED_CSP), "Expected exact Section 4 CSP meta tag");
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  // Every <script> tag must have a src attribute (no inline script bodies)
  const scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
  assert.ok(scripts.length >= 1);
  for (const tag of scripts) {
    assert.match(tag, /\ssrc="/i);
    const inner = tag.replace(/^<script\b[^>]*>/i, "").replace(/<\/script>$/i, "").trim();
    assert.equal(inner, "");
  }
});

test("no JS file under js/ uses innerHTML", () => {
  const walk = (dir) => {
    const files = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) files.push(...walk(full));
      else if (ent.name.endsWith(".js")) files.push(full);
    }
    return files;
  };
  for (const file of walk(path.join(REPO_ROOT, "js"))) {
    const src = fs.readFileSync(file, "utf-8");
    assert.doesNotMatch(src, /\.innerHTML\b/, `Forbidden innerHTML in ${file}`);
  }
});
