/** THREADS screen (Section 6.4, W16): OPEN/ADDRESSED/DROPPED groups + /boost, /drop, /resolve. */

import { GitHubApiClient } from "../api.js";
import { getRepo, getToken } from "../auth.js";
import { safeHttpsUrl } from "../config.js";
import { formatIstDisplay } from "../dates.js";
import { isThreadCommandConfirmation, pollForBotReply } from "../poll.js";
import { composeThreadCommand, groupThreads } from "../threads-logic.js";
import { showConfirmDialog } from "./dialog.js";

function _el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function _safeLink(className, label, rawUrl) {
  const safe = safeHttpsUrl(rawUrl);
  if (!safe) return null;
  const a = _el("a", className, label);
  a.setAttribute("href", safe);
  a.setAttribute("target", "_blank");
  a.setAttribute("rel", "noopener noreferrer");
  return a;
}

/**
 * Render the THREADS screen.
 */
export async function renderThreadsScreen(container, { onUnauthorized, showToast }) {
  container.replaceChildren();
  const loading = _el("section", "card");
  loading.append(_el("p", "eyebrow", "LOADING"));
  loading.append(_el("p", "mono", "Fetching threads from GitHub..."));
  container.append(loading);

  const repo = getRepo();
  const token = getToken();
  const api = new GitHubApiClient({ token, repo, onUnauthorized });

  let threads;
  let targetIssue;
  try {
    [threads, targetIssue] = await Promise.all([
      api.fetchRawJson("threads.json"),
      api.fetchNewestScripIssue(),
    ]);
  } catch (err) {
    container.replaceChildren();
    const errCard = _el("section", "card card-pink");
    errCard.append(_el("p", "eyebrow", "COULD NOT LOAD THREADS"));
    errCard.append(_el("p", "", err.message || "Unexpected error loading threads."));
    const retry = _el("button", "btn btn-primary", "Retry");
    retry.type = "button";
    retry.addEventListener("click", () => renderThreadsScreen(container, { onUnauthorized, showToast }));
    errCard.append(retry);
    container.append(errCard);
    return;
  }

  const threadList = Array.isArray(threads) ? threads : [];
  const uiState = new Map();
  function _getUi(tid) {
    if (!uiState.has(tid)) {
      uiState.set(tid, { busy: false, pollPct: 0, pollMsg: "", reply: "", timedOut: false });
    }
    return uiState.get(tid);
  }

  async function _runCommand(th, action) {
    if (!targetIssue) return;
    const cmd = composeThreadCommand(action, th.id);
    const ok = await showConfirmDialog({
      title: `Run ${cmd}?`,
      message: `This will post "${cmd}" to issue #${targetIssue.number} (${targetIssue.title || "scrip"}).`,
      confirmLabel: `Post ${cmd}`,
    });
    if (!ok) return;

    const st = _getUi(th.id);
    st.busy = true;
    st.pollPct = 5;
    st.pollMsg = `Posting ${cmd}...`;
    st.reply = "";
    st.timedOut = false;
    _draw();

    let posted;
    try {
      posted = await api.postIssueComment(targetIssue.number, cmd);
    } catch (err) {
      st.busy = false;
      st.pollMsg = "";
      showToast(err.message || "Could not post thread command.");
      _draw();
      return;
    }

    st.pollMsg = `Waiting for Scrip reply to ${cmd}...`;
    _draw();

    const res = await pollForBotReply({
      fetchComments: () => api.fetchIssueComments(targetIssue.number),
      afterIso: posted?.created_at || "",
      afterId: typeof posted?.id === "number" ? posted.id : 0,
      matchBody: isThreadCommandConfirmation,
      onTick: (pct, elapsedMs) => {
        st.pollPct = pct;
        const secs = Math.round(elapsedMs / 1000);
        st.pollMsg = `Waiting for Scrip reply (${secs}s)...`;
        const fillEl = document.getElementById(`th-poll-fill-${th.id}`);
        if (fillEl) fillEl.style.width = `${pct}%`;
        const msgEl = document.getElementById(`th-poll-msg-${th.id}`);
        if (msgEl) msgEl.textContent = st.pollMsg;
      },
    });

    st.busy = false;
    st.pollMsg = "";
    if (res.ok) {
      st.reply = String(res.comment?.body || "Done.");
      if (action === "boost") th.boosted = true;
      if (action === "drop") th.status = "dropped";
      if (action === "resolve") th.status = "addressed";
      showToast(`Confirmed: ${cmd}`);
    } else {
      st.timedOut = true;
      showToast("Scrip has not replied yet. Check the Actions tab.");
    }
    _draw();
  }

  function _renderThreadCard(th, isOpenGroup) {
    const st = _getUi(th.id);
    const card = _el("article", `card ${th.status === "stale" ? "card-yellow" : ""}`);

    const top = _el("div", "pick-top-row");
    const left = _el("div", "chip-row");
    left.append(_el("span", "chip chip-role-deep", th.id));
    if (th.boosted) left.append(_el("span", "chip", "★ BOOSTED"));
    if (th.type) left.append(_el("span", "chip", String(th.type)));
    top.append(left, _el("span", "chip", String(th.status || "open").toUpperCase()));
    card.append(top);

    card.append(_el("h2", "pick-title", String(th.concept || th.id)));
    if (th.text) card.append(_el("p", "", String(th.text)));

    const picksCount = Array.isArray(th.picks_triggered) ? th.picks_triggered.length : 0;
    const createdLabel = th.created ? formatIstDisplay(th.created) : "unknown";
    card.append(
      _el(
        "p",
        "pick-meta-line",
        `Created ${createdLabel} · searched ${Number(th.times_searched || 0)}× · ${picksCount} picks triggered`,
      ),
    );

    if (isOpenGroup) {
      const actions = _el("div", "btn-row");
      for (const [act, label, cls] of [
        ["boost", "Boost", "btn btn-yellow"],
        ["resolve", "Resolve", "btn btn-primary"],
        ["drop", "Drop", "btn"],
      ]) {
        const b = _el("button", cls, label);
        b.type = "button";
        b.disabled = !targetIssue || st.busy;
        b.addEventListener("click", () => _runCommand(th, act));
        actions.append(b);
      }
      card.append(actions);
    }

    if (st.busy && st.pollMsg) {
      const pollBox = _el("div", "poll-box");
      const msg = _el("p", "mono", st.pollMsg);
      msg.id = `th-poll-msg-${th.id}`;
      const track = _el("div", "poll-bar-track");
      const fill = _el("div", "poll-bar-fill");
      fill.id = `th-poll-fill-${th.id}`;
      fill.style.width = `${st.pollPct}%`;
      track.append(fill);
      pollBox.append(msg, track);
      card.append(pollBox);
    }

    if (st.reply) {
      const box = _el("div", "confirm-box");
      box.append(_el("p", "eyebrow", "SCRIP CONFIRMED"));
      box.append(_el("pre", "confirm-pre", st.reply));
      card.append(box);
    }

    if (st.timedOut) {
      const box = _el("div", "poll-box");
      box.append(_el("p", "", "Scrip has not replied yet. Check the Actions tab."));
      const link = _safeLink(
        "btn",
        "Check Actions (github.com)",
        `https://github.com/${repo}/actions/workflows/on-comment.yml`,
      );
      if (link) box.append(link);
      card.append(box);
    }

    return card;
  }

  function _draw() {
    container.replaceChildren();
    container.append(_el("p", "eyebrow", "OPEN QUESTIONS"));
    container.append(_el("h1", "page-title", "Threads"));

    // W16: explicit message when no issue labeled scrip exists
    if (!targetIssue) {
      const warn = _el("section", "card card-pink");
      warn.append(_el("p", "eyebrow", "COMMANDS UNAVAILABLE"));
      warn.append(_el("p", "", "No scrip issue found to receive commands."));
      container.append(warn);
    }

    const groups = groupThreads(threadList);
    if (threadList.length === 0) {
      const empty = _el("section", "card card-teal");
      empty.append(_el("h2", "card-hero-title", "NO THREADS"));
      empty.append(_el("p", "", "No learning threads extracted yet."));
      container.append(empty);
      return;
    }

    for (const [heading, list, isOpen] of [
      ["Open & Stale", groups.open, true],
      ["Addressed", groups.addressed, false],
      ["Dropped", groups.dropped, false],
    ]) {
      if (list.length === 0) continue;
      container.append(_el("p", "eyebrow section-gap", `${heading.toUpperCase()} (${list.length})`));
      for (const th of list) {
        container.append(_renderThreadCard(th, isOpen));
      }
    }
  }

  _draw();
}
