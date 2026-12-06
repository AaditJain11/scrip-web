import assert from "node:assert/strict";
import test from "node:test";
import { computeHealthStatus, parseUpdateIssue } from "../js/health.js";

test("computeHealthStatus handles healthy, failed, no-run-yet, and waiting states (Section 9)", () => {
  const nowLate = new Date("2026-12-05T05:00:00Z"); // 10:30 IST (after 09:30)
  const nowEarly = new Date("2026-12-05T02:00:00Z"); // 07:30 IST (before 09:30)

  // Healthy (teal)
  const healthy = computeHealthStatus({
    latestRunLog: { date: "2026-12-05", finished_at: "2026-12-05T01:34:00Z" },
    openErrorIssue: null,
    now: nowLate,
    timeZone: "Asia/Kolkata",
  });
  assert.equal(healthy.state, "healthy");
  assert.equal(healthy.tone, "teal");
  assert.equal(healthy.text, "Scrip is running. Last run 07:04 today");

  // Failed (pink) takes precedence over healthy log
  const failed = computeHealthStatus({
    latestRunLog: { date: "2026-12-05", finished_at: "2026-12-05T01:34:00Z" },
    openErrorIssue: { number: 50, html_url: "https://github.com/example-user/scrip/issues/50" },
    now: nowLate,
    timeZone: "Asia/Kolkata",
  });
  assert.equal(failed.state, "failed");
  assert.equal(failed.tone, "pink");
  assert.equal(failed.text, "Last run failed. See why");
  assert.equal(failed.issueUrl, "https://github.com/example-user/scrip/issues/50");

  // No run yet today (yellow, after 09:30 local)
  const noRun = computeHealthStatus({
    latestRunLog: { date: "2026-12-04", finished_at: "2026-12-04T01:34:00Z" },
    openErrorIssue: null,
    now: nowLate,
    timeZone: "Asia/Kolkata",
  });
  assert.equal(noRun.state, "no_run");
  assert.equal(noRun.tone, "yellow");
  assert.equal(noRun.text, "No run yet today");

  // Before 09:30 local -> waiting
  const waiting = computeHealthStatus({
    latestRunLog: null,
    openErrorIssue: null,
    now: nowEarly,
    timeZone: "Asia/Kolkata",
  });
  assert.equal(waiting.state, "waiting");
});

test("parseUpdateIssue extracts version, What's new, and Action needed from contracts/update_issue.json format", () => {
  const issue = {
    number: 40,
    title: "Scrip v0.9.0 is available",
    html_url: "https://github.com/example-user/scrip/issues/40",
    body:
      "A new version of Scrip (`v0.9.0`) is available from `AaditJain11/scrip-core`.\n\n" +
      "```text\n## What's new\n- Improved onboarding diagnostics.\n\n## Action needed\n- None.\n```\n\n" +
      "Reply `/update` to switch.\n\n" +
      '<!-- scrip:update {"version":"v0.9.0"} -->\n',
  };
  const parsed = parseUpdateIssue(issue);
  assert.ok(parsed);
  assert.equal(parsed.issueNumber, 40);
  assert.equal(parsed.version, "v0.9.0");
  assert.match(parsed.whatsNew, /Improved onboarding diagnostics/);
  assert.equal(parsed.actionNeeded, "- None.");

  // Rejects issue with invalid/hostile version in hidden block
  assert.equal(
    parseUpdateIssue({ number: 41, body: '<!-- scrip:update {"version":"v1; rm -rf /"} -->' }),
    null,
  );
});
