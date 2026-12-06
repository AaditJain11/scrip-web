import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { computeHealthStatus, parseUpdateIssue } from "../js/health.js";

const CONTRACTS_DIR = path.resolve(
  import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname),
  "..",
  "fixtures",
  "contracts",
);

test("computeHealthStatus handles healthy, failed, no-run-yet, and waiting states using real contract samples", () => {
  const runLog = JSON.parse(
    fs.readFileSync(path.join(CONTRACTS_DIR, "daily_run_log.json"), "utf-8"),
  );
  const errSample = JSON.parse(
    fs.readFileSync(path.join(CONTRACTS_DIR, "scrip_error_issue.json"), "utf-8"),
  );

  const nowLate = new Date("2026-12-05T08:00:00Z"); // 13:30 IST (after 09:30)
  const nowEarly = new Date("2026-12-05T02:00:00Z"); // 07:30 IST (before 09:30)

  // Healthy (teal) using real daily_run_log.json (2026-12-05T07:00:00Z = 12:30 IST)
  const healthy = computeHealthStatus({
    latestRunLog: runLog,
    openErrorIssue: null,
    now: nowLate,
    timeZone: "Asia/Kolkata",
  });
  assert.equal(healthy.state, "healthy");
  assert.equal(healthy.tone, "teal");
  assert.equal(healthy.text, "Scrip is running. Last run 12:30 today");

  // Failed (pink) using real scrip_error_issue.json
  const failed = computeHealthStatus({
    latestRunLog: runLog,
    openErrorIssue: {
      number: 50,
      title: errSample.title,
      html_url: "https://github.com/example-user/scrip/issues/50",
    },
    now: nowLate,
    timeZone: "Asia/Kolkata",
  });
  assert.equal(failed.state, "failed");
  assert.equal(failed.tone, "pink");
  assert.equal(failed.text, "Last run failed. See why");
  assert.equal(failed.issueUrl, "https://github.com/example-user/scrip/issues/50");

  // No run yet today (yellow, after 09:30 local)
  const noRun = computeHealthStatus({
    latestRunLog: { ...runLog, date: "2026-12-04" },
    openErrorIssue: null,
    now: nowLate,
    timeZone: "Asia/Kolkata",
  });
  assert.equal(noRun.state, "no_run");
  assert.equal(noRun.tone, "yellow");
  assert.equal(noRun.text, "No run yet today");

  // Waiting before 09:30 local
  const waiting = computeHealthStatus({
    latestRunLog: null,
    openErrorIssue: null,
    now: nowEarly,
    timeZone: "Asia/Kolkata",
  });
  assert.equal(waiting.state, "waiting");
});

test("parseUpdateIssue parses real fixtures/contracts/update_issue.json (S42)", () => {
  const sample = JSON.parse(
    fs.readFileSync(path.join(CONTRACTS_DIR, "update_issue.json"), "utf-8"),
  );
  const parsed = parseUpdateIssue({
    number: 40,
    title: sample.title,
    body: sample.body,
    html_url: "https://github.com/example-user/scrip/issues/40",
  });
  assert.ok(parsed);
  assert.equal(parsed.issueNumber, 40);
  assert.equal(parsed.version, "v0.9.0");
  assert.match(parsed.whatsNew, /Improved onboarding diagnostics/);
  assert.equal(parsed.actionNeeded, "- None.");

  // Rejects hostile version
  assert.equal(
    parseUpdateIssue({ number: 41, body: '<!-- scrip:update {"version":"v1; rm -rf /"} -->' }),
    null,
  );
});
