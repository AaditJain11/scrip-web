import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_COMMENT_CHARS,
  clearDraft,
  composeNoGapsComment,
  composeNoteComment,
  composeSkipComment,
  loadDraft,
  saveDraft,
} from "../js/compose.js";

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test("composeNoteComment produces exact Section 6.2 format for all 4 comment shapes", () => {
  const withGaps = composeNoteComment({
    understood: "Bond yields move inversely to prices.",
    gaps: "- How does QT affect gilt dealers?\n- I want to know more about LDI funds",
  });
  assert.equal(
    withGaps,
    "## Understood\n\nBond yields move inversely to prices.\n\n## Gaps\n\n- How does QT affect gilt dealers?\n- I want to know more about LDI funds",
  );

  const withoutGaps = composeNoteComment({
    understood: "Clear explanation of Nifty bank weighting.",
    gaps: "   \n  ",
  });
  assert.equal(
    withoutGaps,
    "## Understood\n\nClear explanation of Nifty bank weighting.\n\nno gaps",
  );

  assert.equal(composeSkipComment(), "skip");
  assert.equal(composeNoGapsComment(), "no gaps");
});

test("composeNoteComment enforces non-empty Understood and 60,000 char cap", () => {
  assert.throws(() => composeNoteComment({ understood: "   " }));
  assert.throws(() => composeNoteComment({ understood: "a".repeat(MAX_COMMENT_CHARS + 1) }));
});

test("drafts autosave per issue and clear cleanly", () => {
  const store = makeMemoryStorage();
  saveDraft(7, { understood: "WIP note", gaps: "- q1" }, store);
  assert.deepEqual(loadDraft(7, store), { understood: "WIP note", gaps: "- q1" });
  clearDraft(7, store);
  assert.deepEqual(loadDraft(7, store), { understood: "", gaps: "" });
});
