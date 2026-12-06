import assert from "node:assert/strict";
import test from "node:test";
import { findBotReply, isNoteOrSkipConfirmation, pollForBotReply } from "../js/poll.js";

test("findBotReply ignores human and older bot comments and matches new bot confirmation", () => {
  const comments = [
    {
      id: 10,
      created_at: "2026-12-05T05:00:00Z",
      user: { login: "github-actions[bot]", type: "Bot" },
      body: "Saved note: notes/old.md",
    },
    {
      id: 20,
      created_at: "2026-12-05T06:00:00Z",
      user: { login: "AaditJain11", type: "User" },
      body: "Saved note: fake from human",
    },
    {
      id: 21,
      created_at: "2026-12-05T06:00:15Z",
      user: { login: "github-actions[bot]", type: "Bot" },
      body: "Saved note: notes/2026-12-05-sample.md\nNew threads: t_2",
    },
  ];

  const hit = findBotReply(comments, { afterIso: "2026-12-05T06:00:00Z", afterId: 20 });
  assert.equal(hit?.id, 21);
  assert.equal(isNoteOrSkipConfirmation("Skipped `abc123`."), true);
  assert.equal(isNoteOrSkipConfirmation("Random comment"), false);
});

test("pollForBotReply succeeds on matching reply and reports timedOut when none arrives", async () => {
  let calls = 0;
  const ticks = [];
  const resOk = await pollForBotReply({
    fetchComments: async () => {
      calls += 1;
      if (calls < 2) return [];
      return [
        {
          id: 55,
          created_at: "2026-12-05T06:00:12Z",
          user: { login: "github-actions[bot]", type: "Bot" },
          body: "Saved note: notes/2026-12-05-ok.md",
        },
      ];
    },
    afterIso: "2026-12-05T06:00:00Z",
    afterId: 50,
    intervalMs: 6000,
    maxWaitMs: 180000,
    onTick: (pct) => ticks.push(pct),
    sleepFn: async () => {},
  });
  assert.equal(resOk.ok, true);
  assert.equal(resOk.comment.id, 55);
  assert.equal(ticks.length, 3);
  assert.equal(ticks[ticks.length - 1], 100);

  const resTimeout = await pollForBotReply({
    fetchComments: async () => [],
    intervalMs: 6000,
    maxWaitMs: 18000,
    sleepFn: async () => {},
  });
  assert.equal(resTimeout.ok, false);
  assert.equal(resTimeout.timedOut, true);
});
