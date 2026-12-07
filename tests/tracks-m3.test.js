import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { GitHubApiClient, testConnection } from "../js/api.js";
import { COPY } from "../js/copy.js";
import { localTimeToUtcCron } from "../js/cron.js";
import { filterNotes } from "../js/notes-logic.js";
import { normalizePickIssue } from "../js/state.js";
import { computeWeeklyStats } from "../js/stats.js";
import {
  AI_ML_TOPICS,
  ALL_TOPICS,
  TRACK_CATALOG,
  buildSetupIssuePayloadV2,
  classifySetupOutcome,
  computeTrackMix,
  estimateWeeklyPicks,
  pollWithClock,
  runSetupPollingFlow,
  verifyRepoStillPrivate,
} from "../js/wizard-state.js";

const ROOT = path.resolve(
  import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const CONTRACTS_DIR = path.join(ROOT, "fixtures", "contracts");

test("buildSetupIssuePayloadV2 matches real fixtures/contracts/setup_issue_dual_track.json", () => {
  const contractIssue = JSON.parse(
    fs.readFileSync(path.join(CONTRACTS_DIR, "setup_issue_dual_track.json"), "utf-8"),
  );
  const m = /<!--\s*scrip:setup\s+(\{[\s\S]*?\})\s*-->/.exec(contractIssue.body);
  assert.ok(m, "Missing scrip:setup block in contract");
  const contractPayload = JSON.parse(m[1]);

  const built = buildSetupIssuePayloadV2({
    trackMix: contractPayload.track_mix,
    tracks: {
      "ai-ml": {
        preset: contractPayload.tracks["ai-ml"].preset,
        topics: contractPayload.tracks["ai-ml"].topics,
        interests: contractPayload.tracks["ai-ml"].interests,
      },
      finance: {
        preset: contractPayload.tracks.finance.preset,
        topics: contractPayload.tracks.finance.topics,
        interests: contractPayload.tracks.finance.interests,
        regionMix: contractPayload.tracks.finance.region_mix,
      },
    },
    level: contractPayload.level,
    timezone: contractPayload.timezone,
    extraSources: contractPayload.extra_sources,
  });

  assert.equal(built.ok, true);
  assert.equal(built.issue.title, contractIssue.title);
  assert.deepEqual(built.issue.labels, contractIssue.labels);
  assert.deepEqual(built.payload, contractPayload);
  assert.equal(built.issue.body, contractIssue.body);
});

test("buildSetupIssuePayloadV2 validates single-track and rejects every invalid v2 field", () => {
  // Valid AI/ML-only with an AI/ML extra source (region: null)
  const okAi = buildSetupIssuePayloadV2({
    trackMix: { "ai-ml": 1.0 },
    tracks: {
      "ai-ml": {
        preset: "default",
        topics: AI_ML_TOPICS.slice(0, 3),
        interests: "LLMs and inference",
      },
    },
    level: "experienced",
    timezone: "UTC",
    extraSources: [
      { url: "https://example.com/ai.xml", track: "ai-ml", tier: "trusted", region: null },
    ],
  });
  assert.equal(okAi.ok, true);
  assert.equal(okAi.payload.v, 2);
  assert.equal(okAi.payload.extra_sources[0].region, null);

  // Invalid trackMix weights rejected
  const badMix = buildSetupIssuePayloadV2({
    trackMix: { "ai-ml": 0.65, finance: 0.25 },
    tracks: {
      "ai-ml": { preset: "default", topics: AI_ML_TOPICS.slice(0, 3), interests: "" },
      finance: { preset: "india", topics: ALL_TOPICS.slice(0, 3), interests: "", regionMix: "india_heavy" },
    },
    level: "curious generalist",
    timezone: "UTC",
    extraSources: [],
  });
  assert.equal(badMix.ok, false);
  assert.ok(badMix.errors.length >= 2);

  // Invalid per-track, level, timezone, and extra_sources fields collected together
  const bad = buildSetupIssuePayloadV2({
    trackMix: { "ai-ml": 0.7, finance: 0.3 },
    tracks: {
      "ai-ml": {
        preset: "nonexistent",
        topics: AI_ML_TOPICS.slice(0, 2),
        interests: "x".repeat(201),
        regionMix: "india_heavy",
      },
      finance: {
        preset: "india",
        topics: ALL_TOPICS.slice(0, 3),
        interests: "ok",
        regionMix: "bad_mix",
      },
    },
    level: "invalid",
    timezone: "Bad/Zone",
    extraSources: [
      { url: "https://example.com/a.xml", track: "ai-ml", tier: "trusted", region: "india" },
    ],
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 6, `Expected >=6 errors, got ${bad.errors.length}`);
});

test("computeTrackMix and estimateWeeklyPicks work for single-track and all 10% slider steps", () => {
  assert.deepEqual(computeTrackMix("ai-ml", 70), { "ai-ml": 1.0 });
  assert.deepEqual(computeTrackMix("finance", 30), { finance: 1.0 });
  assert.deepEqual(estimateWeeklyPicks({ "ai-ml": 1.0 }, 21), { "ai-ml": 21 });

  for (let pct = 10; pct <= 90; pct += 10) {
    const mix = computeTrackMix("both", pct);
    assert.ok(Math.abs(mix["ai-ml"] + mix.finance - 1.0) < 1e-6);
    const est = estimateWeeklyPicks(mix, 21);
    assert.equal(est["ai-ml"] + est.finance, 21);
    assert.ok(est["ai-ml"] >= 1 && est.finance >= 1);
  }
});

test("normalizePickIssue parses real pick_issue_ai_ml.json (nullable region, track:ai-ml) and pick_issue.json", () => {
  const aiContract = JSON.parse(
    fs.readFileSync(path.join(CONTRACTS_DIR, "pick_issue_ai_ml.json"), "utf-8"),
  );
  const aiPick = normalizePickIssue({
    number: 42,
    state: "open",
    html_url: "https://github.com/example-user/scrip/issues/42",
    labels: aiContract.labels.map((name) => ({ name })),
    body: aiContract.body,
  });
  assert.equal(aiPick.valid, true);
  assert.equal(aiPick.track, "ai-ml");
  assert.equal(aiPick.region, null);
  assert.equal(aiPick.promptBlocks?.length, 3);
  for (const blk of aiPick.promptBlocks) {
    assert.ok(!/buying or selling/i.test(blk.text), "AI/ML prompt must not contain finance advice wording");
  }

  const finContract = JSON.parse(
    fs.readFileSync(path.join(CONTRACTS_DIR, "pick_issue.json"), "utf-8"),
  );
  const finPick = normalizePickIssue({
    number: 43,
    state: "open",
    html_url: "https://github.com/example-user/scrip/issues/43",
    labels: finContract.labels.map((name) => ({ name })),
    body: finContract.body,
  });
  assert.equal(finPick.valid, true);
  assert.equal(finPick.track, "finance");
  assert.equal(finPick.region, "india");
});

test("computeWeeklyStats aggregates by_track and handles AI/ML-only (regionTotal=0)", () => {
  const stats = {
    days: {
      "2026-12-04": { picks: 3, notes: 2, skipped: 0, expired: 0, by_region: { india: 1, global: 0 }, by_track: { "ai-ml": 2, finance: 1 } },
      "2026-12-05": { picks: 3, notes: 1, skipped: 1, expired: 0, by_region: { india: 0, global: 1 }, by_track: { "ai-ml": 2, finance: 1 } },
    },
  };
  const weekly = computeWeeklyStats(stats, "2026-12-06");
  assert.equal(weekly.trackTotal, 6);
  assert.deepEqual(weekly.byTrack, { "ai-ml": 4, finance: 2 });
  assert.deepEqual(weekly.trackShares, [
    { track: "ai-ml", count: 4, pct: 67 },
    { track: "finance", count: 2, pct: 33 },
  ]);
  assert.equal(weekly.regionTotal, 2);
  assert.equal(weekly.indiaPct, 50);

  const aiOnly = computeWeeklyStats(
    { days: { "2026-12-05": { picks: 3, notes: 1, by_track: { "ai-ml": 3 } } } },
    "2026-12-06",
  );
  assert.equal(aiOnly.regionTotal, 0);
  assert.equal(aiOnly.trackTotal, 3);
  assert.deepEqual(aiOnly.trackShares, [{ track: "ai-ml", count: 3, pct: 100 }]);
});

test("filterNotes filters by track cleanly", () => {
  const notes = [
    { title: "Speculative Decoding", source: "arXiv", track: "ai-ml", region: "", topics: ["ml-systems-efficiency"], body: "Tree draft" },
    { title: "RBI MPC Hold", source: "Mint", track: "finance", region: "india", topics: ["central-banking-rates"], body: "Repo rate" },
  ];
  assert.equal(filterNotes(notes, { track: "all" }).length, 2);
  assert.equal(filterNotes(notes, { track: "ai-ml" }).length, 1);
  assert.equal(filterNotes(notes, { track: "ai-ml" })[0].title, "Speculative Decoding");
  assert.equal(filterNotes(notes, { track: "finance" }).length, 1);
  assert.equal(filterNotes(notes, { track: "finance" })[0].title, "RBI MPC Hold");
});

test("M3 wizard has 6 steps, data-driven TRACK_CATALOG, and UTC fallback (T1, T14, T17)", () => {
  assert.equal(COPY.steps.length, 6);
  for (let i = 0; i < 6; i += 1) {
    assert.equal(COPY.steps[i].number, i + 1);
    assert.equal(COPY.steps[i].total, 6);
  }
  assert.equal(COPY.steps[4].id, "step5a");
  assert.equal(COPY.steps[5].id, "step5b");
  assert.equal(TRACK_CATALOG["ai-ml"].topics.length, 12);
  assert.equal(TRACK_CATALOG.finance.topics.length, 13);

  const wizSrc = fs.readFileSync(path.join(ROOT, "js", "ui", "wizard.js"), "utf-8");
  assert.ok(!wizSrc.includes("Asia/Kolkata"), "wizard.js must use UTC fallback, not Asia/Kolkata (T17)");
  assert.ok(!/\.innerHTML\b/.test(wizSrc), "wizard.js must never use innerHTML");
});

test("T29: pollWithClock checks immediately (0ms elapsed) and flags Actions at 60s and slow at 4m", async () => {
  let now = 0;
  let checks = 0;
  const ticks = [];
  const res = await pollWithClock({
    intervalMs: 60_000,
    maxMs: 300_000,
    nowFn: () => now,
    sleepFn: async (ms) => {
      now += ms;
    },
    isHiddenFn: () => false,
    onTick: (info) => ticks.push(info),
    checkFn: async () => {
      checks += 1;
      return checks >= 5 ? "done" : null;
    },
  });
  assert.equal(res.value, "done");
  assert.equal(ticks[0].elapsedMs, 0);
  assert.equal(ticks[0].showActionsLink, false);
  assert.equal(ticks[1].elapsedMs, 60_000);
  assert.equal(ticks[1].showActionsLink, true);
  assert.equal(ticks[1].isSlow, false);
  assert.equal(ticks[4].elapsedMs, 240_000);
  assert.equal(ticks[4].isSlow, true);
});

test("T29: runSetupPollingFlow handles success, nopicks (contract), and failed with fake clock", async () => {
  const nopicksContract = JSON.parse(
    fs.readFileSync(path.join(CONTRACTS_DIR, "onboard_nopicks_outcome.json"), "utf-8"),
  );

  // 1. nopicks: closes on tick 1 -> returns nopicks immediately with ZERO 6-minute wait
  let now = 0;
  let pickCalls = 0;
  const npRes = await runSetupPollingFlow({
    setupNum: 10,
    nowFn: () => now,
    sleepFn: async (ms) => {
      now += ms;
    },
    isHiddenFn: () => false,
    client: {
      fetchIssue: async () => ({ state: "closed", labels: [{ name: nopicksContract.label }] }),
      fetchIssueComments: async () => [{ body: nopicksContract.comment }],
      fetchOpenIssuesByLabel: async () => {
        pickCalls += 1;
        return [];
      },
    },
  });
  assert.equal(npRes.outcome, "nopicks");
  assert.equal(npRes.message, nopicksContract.comment);
  assert.equal(pickCalls, 0);
  assert.equal(now, 0);

  // 2. failed: returns failed immediately
  now = 0;
  const failRes = await runSetupPollingFlow({
    setupNum: 11,
    nowFn: () => now,
    sleepFn: async (ms) => {
      now += ms;
    },
    isHiddenFn: () => false,
    client: {
      fetchIssue: async () => ({ state: "closed", labels: [{ name: "scrip-setup-failed" }] }),
      fetchIssueComments: async () => [{ body: "Could not save your settings." }],
      fetchOpenIssuesByLabel: async () => [],
    },
  });
  assert.equal(failRes.outcome, "failed");
  assert.equal(failRes.message, "Could not save your settings.");
  assert.equal(now, 0);

  // 3. success: confirms picks immediately on first confirmation check
  now = 0;
  const okRes = await runSetupPollingFlow({
    setupNum: 12,
    nowFn: () => now,
    sleepFn: async (ms) => {
      now += ms;
    },
    isHiddenFn: () => false,
    client: {
      fetchIssue: async () => ({ state: "closed", labels: [{ name: "scrip-setup" }] }),
      fetchIssueComments: async () => [{ body: "Setup complete! First daily run opened **3** pick(s)." }],
      fetchOpenIssuesByLabel: async () => [{ number: 13 }],
    },
  });
  assert.equal(okRes.outcome, "success");
  assert.equal(okRes.picks.length, 1);
  assert.equal(now, 0);

  // 4. success label but 0 picks after 60s confirmation poll -> degrades to nopicks at 60s (not 360s)
  now = 0;
  const degraded = await runSetupPollingFlow({
    setupNum: 14,
    nowFn: () => now,
    sleepFn: async (ms) => {
      now += ms;
    },
    isHiddenFn: () => false,
    client: {
      fetchIssue: async () => ({ state: "closed", labels: [{ name: "scrip-setup" }] }),
      fetchIssueComments: async () => [{ body: "Setup complete!" }],
      fetchOpenIssuesByLabel: async () => [],
    },
  });
  assert.equal(degraded.outcome, "nopicks");
  assert.equal(now, 60_000);
});

test("T30: wizard copy uses 'about 3 to 5 minutes' and never 'about 2 to 3 minutes'", () => {
  assert.ok(COPY.steps[5].progressRunning.includes("about 3 to 5 minutes"));
  const copyMd = fs.readFileSync(path.join(ROOT, "COPY.md"), "utf-8");
  assert.ok(!copyMd.includes("2 to 3 minutes"), "COPY.md should not mention 2 to 3 minutes");
});

test("T35: Step 3 blocks public repo even with stale private cache and verifyRepoStillPrivate blocks flipped repo", async () => {
  const seenCaches = [];
  const fakeFetch = async (url, init = {}) => {
    seenCaches.push({ url, cache: init.cache });
    if (String(url).endsWith("/user")) {
      return { ok: true, status: 200, headers: new Map(), json: async () => ({ login: "alice" }) };
    }
    if (String(url).includes("/repos/alice/scrip")) {
      return {
        ok: true,
        status: 200,
        headers: new Map(),
        json: async () => ({ full_name: "alice/scrip", private: false, owner: { type: "User" } }),
      };
    }
    return { ok: true, status: 200, headers: new Map(), json: async () => [] };
  };

  // Even if sessionStorage had a stale cached response saying private: true, testConnection uses cache: no-store
  const res = await testConnection({ repo: "alice/scrip", token: "tok_test", fetchFn: fakeFetch });
  assert.equal(res.ok, false);
  const privChk = res.checks.find((c) => c.id === "private");
  assert.equal(privChk.ok, false);
  assert.equal(privChk.code, "repo_public");
  const repoCall = seenCaches.find((c) => String(c.url).includes("/repos/alice/scrip"));
  assert.equal(repoCall.cache, "no-store");

  // Mid-wizard flip private -> public blocked before check/setup issue creation
  let flipPublic = false;
  const client = new GitHubApiClient({
    token: "tok_test",
    repo: "alice/scrip",
    fetchFn: async (url, init = {}) => {
      assert.equal(init.cache, "no-store");
      return {
        ok: true,
        status: 200,
        headers: new Map(),
        json: async () => ({ full_name: "alice/scrip", private: !flipPublic }),
      };
    },
  });
  assert.deepEqual(await verifyRepoStillPrivate(client), { ok: true });
  flipPublic = true;
  assert.deepEqual(await verifyRepoStillPrivate(client), { ok: false, code: "repo_public" });
});

test("T38: localTimeToUtcCron never emits :00 or :30 UTC (shifts 3 min earlier, including half-hour timezones)", () => {
  const ref = new Date("2026-12-07T00:00:00Z");
  // Asia/Kolkata (+05:30): 07:00 IST -> 01:30 UTC -> shifts to 01:27 UTC (27 1 * * *)
  const ist7 = localTimeToUtcCron(7, 0, "Asia/Kolkata", ref);
  assert.equal(ist7.cron, "27 1 * * *");
  assert.equal(ist7.adjusted, true);
  assert.ok(ist7.explanation.includes("3 minutes earlier"));

  // Asia/Kolkata (+05:30): 07:30 IST -> 02:00 UTC -> shifts to 01:57 UTC (57 1 * * *)
  const ist730 = localTimeToUtcCron(7, 30, "Asia/Kolkata", ref);
  assert.equal(ist730.cron, "57 1 * * *");
  assert.equal(ist730.adjusted, true);

  // UTC 00:00 -> wraps across midnight to 23:57 UTC (57 23 * * *)
  const utc0 = localTimeToUtcCron(0, 0, "UTC", ref);
  assert.equal(utc0.cron, "57 23 * * *");
  assert.equal(utc0.adjusted, true);

  // Quiet minute untouched: 07:15 IST -> 01:45 UTC
  const ist715 = localTimeToUtcCron(7, 15, "Asia/Kolkata", ref);
  assert.equal(ist715.cron, "45 1 * * *");
  assert.equal(ist715.adjusted, false);
});
