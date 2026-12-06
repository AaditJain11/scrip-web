/** TODAY screen (W1 read-only + W2 composer, SKIP, NO GAPS, polling, COPY PROMPT). */

import { GitHubApiClient } from "../api.js";
import { getRepo, getToken } from "../auth.js";
import {
  clearDraft,
  composeNoGapsComment,
  composeNoteComment,
  composeSkipComment,
  loadDraft,
  saveDraft,
} from "../compose.js";
import { safeHttpsUrl } from "../config.js";
import { addDays, formatIstDisplay, isAfterIstTime, toIstDateKey } from "../dates.js";
import { extractSafeHost } from "../parse.js";
import { pollForBotReply } from "../poll.js";
import {
  VALID_RATINGS,
  buildDayStrip,
  daysSinceLastNote,
  groupPicksByDate,
  loadRatings,
  normalizePickIssue,
  saveRating,
} from "../state.js";
import { COPY } from "../copy.js";
import { computeHealthStatus, parseUpdateIssue } from "../health.js";
import { buildWeekReport } from "../report.js";
import { listRunLogEntriesNewestFirst, selectLast7DayRunLogs } from "../sources-logic.js";
import { computeTopicSpread30d, computeWeeklyStats } from "../stats.js";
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

const TRACK_LABELS = Object.freeze({
  "ai-ml": "AI & ML",
  finance: "Finance",
});

function _trackLabel(trackId) {
  return TRACK_LABELS[trackId] || trackId || "Finance";
}

function _renderStatCard(statsData, todayKey) {
  const weekly = computeWeeklyStats(statsData, todayKey);
  const topics30 = computeTopicSpread30d(statsData, todayKey);

  const card = _el("section", "card card-yellow");
  card.setAttribute("aria-label", "This week summary");
  card.append(_el("p", "eyebrow", "THIS WEEK (LAST 7 DAYS)"));

  const grid = _el("div", "stat-grid");
  for (const [label, val] of [
    ["Picks", weekly.picks],
    ["Notes", weekly.notes],
    ["Skipped", weekly.skipped],
    ["Expired", weekly.expired],
  ]) {
    const box = _el("div", "stat-box");
    box.append(_el("div", "stat-num", String(val)));
    box.append(_el("div", "stat-name", label));
    grid.append(box);
  }
  card.append(grid);

  if (weekly.trackTotal > 0) {
    const summaryParts = weekly.trackShares.map((s) => `${s.pct}% ${_trackLabel(s.track)}`);
    card.append(_el("p", "mono", `Track mix: ${summaryParts.join(" / ")}`));
    const tBar = _el("div", "track-bar-track");
    for (const seg of weekly.trackShares) {
      const sEl = _el("div", `track-bar-seg track-bar-${seg.track}`);
      sEl.style.width = `${seg.pct}%`;
      sEl.title = `${_trackLabel(seg.track)}: ${seg.count} (${seg.pct}%)`;
      tBar.append(sEl);
    }
    card.append(tBar);
  }

  if (weekly.regionTotal > 0) {
    card.append(
      _el(
        "p",
        "mono",
        `Finance region mix: ${weekly.indiaPct}% India / ${weekly.globalPct}% Global`,
      ),
    );
    const track = _el("div", "region-bar-track");
    const fill = _el("div", "region-bar-fill");
    fill.style.width = `${weekly.indiaPct}%`;
    const mark = _el("div", "region-target-mark");
    track.append(fill, mark);
    card.append(track);
  }

  if (topics30.length > 0) {
    card.append(_el("p", "eyebrow", "TOPICS (LAST 30 DAYS)"));
    const spread = _el("div", "topic-spread");
    for (const row of topics30) {
      spread.append(_el("span", "chip", `${row.topic}: ${row.count}`));
    }
    card.append(spread);
  }
  return card;
}

/**
 * Render the TODAY screen.
 * @param {HTMLElement} container
 * @param {{onUnauthorized: () => void, showToast: (msg: string) => void}} callbacks
 */
export async function renderTodayScreen(container, { onUnauthorized, showToast }) {
  container.replaceChildren();
  const loading = _el("section", "card");
  loading.append(_el("p", "eyebrow", "LOADING"));
  loading.append(_el("p", "mono", "Fetching today's picks and weekly stats from GitHub..."));
  container.append(loading);

  const repo = getRepo();
  const token = getToken();
  const api = new GitHubApiClient({ token, repo, onUnauthorized });
  const now = new Date();
  const todayKey = toIstDateKey(now);

  let issues;
  let statsData;
  let seenData;
  try {
    [issues, statsData, seenData] = await Promise.all([
      api.fetchPickIssues(),
      api.fetchRawJson("stats.json"),
      api.fetchRawJson("seen.json"),
    ]);
  } catch (err) {
    container.replaceChildren();
    const errCard = _el("section", "card card-pink");
    errCard.append(_el("p", "eyebrow", "COULD NOT LOAD TODAY"));
    errCard.append(_el("p", "", err.message || "Unexpected error loading picks."));
    const retryBtn = _el("button", "btn btn-primary", "Retry");
    retryBtn.type = "button";
    retryBtn.addEventListener("click", () => renderTodayScreen(container, { onUnauthorized, showToast }));
    errCard.append(retryBtn);
    container.append(errCard);
    return;
  }

  const readItemIds = new Set(
    Object.entries(seenData || {})
      .filter(([, v]) => v && v.status === "read")
      .map(([id]) => id),
  );
  const notedIssueNums = new Set();
  for (const iss of issues) {
    const tmp = normalizePickIssue(iss, new Set());
    if (tmp.valid && readItemIds.has(tmp.itemId)) {
      notedIssueNums.add(iss.number);
    }
  }

  const picks = issues.map((iss) => normalizePickIssue(iss, notedIssueNums));
  const picksByDate = groupPicksByDate(picks);
  const statsDays = statsData?.days || {};

  let windowEnd = todayKey;
  let selectedDate = todayKey;
  let ratings = loadRatings();

  // Per-issue transient UI state (open drawer, in-flight status, confirmation lines)
  const uiState = new Map();
  function _getUi(issueNum) {
    if (!uiState.has(issueNum)) {
      uiState.set(issueNum, {
        drawer: null, // "prompt" | "composer" | null
        stanceIdx: 0,
        busy: false,
        pollPct: 0,
        pollMsg: "",
        confirmation: "",
        timedOut: false,
      });
    }
    return uiState.get(issueNum);
  }

  async function _submitCommentAndPoll(pick, body, nextStatus, { clearSavedDraft = false } = {}) {
    const st = _getUi(pick.issueNumber);
    if (st.busy || pick.status !== "OPEN") return;

    st.busy = true;
    st.pollPct = 5;
    st.pollMsg = "Saving. Scrip is writing your note";
    st.confirmation = "";
    st.timedOut = false;
    _draw();

    let posted;
    try {
      posted = await api.postIssueComment(pick.issueNumber, body);
    } catch (err) {
      st.busy = false;
      st.pollMsg = "";
      showToast(err.message || "Could not post comment.");
      _draw();
      return;
    }

    const result = await pollForBotReply({
      fetchComments: () => api.fetchIssueComments(pick.issueNumber),
      afterIso: posted?.created_at || "",
      afterId: typeof posted?.id === "number" ? posted.id : 0,
      onTick: (pct, elapsedMs) => {
        st.pollPct = pct;
        const secs = Math.round(elapsedMs / 1000);
        st.pollMsg = `Saving. Scrip is writing your note (${secs}s)...`;
        const fillEl = document.getElementById(`poll-fill-${pick.issueNumber}`);
        if (fillEl) fillEl.style.width = `${pct}%`;
        const msgEl = document.getElementById(`poll-msg-${pick.issueNumber}`);
        if (msgEl) msgEl.textContent = st.pollMsg;
      },
    });

    st.busy = false;
    st.pollMsg = "";
    if (result.ok) {
      if (clearSavedDraft) {
        clearDraft(pick.issueNumber);
      }
      st.confirmation = String(result.comment?.body || "Saved.");
      st.drawer = null;
      pick.status = nextStatus;
      showToast(nextStatus === "SKIPPED" ? "Pick marked SKIPPED." : "Note saved by Scrip.");
    } else {
      st.timedOut = true;
      showToast("Scrip has not replied yet. Check the Actions tab.");
    }
    _draw();
  }

  function _renderPickCard(pick) {
    if (!pick.valid) {
      const bad = _el("article", "card card-pink");
      bad.append(_el("p", "eyebrow", "COULD NOT READ THIS ITEM"));
      bad.append(_el("p", "", `Issue #${pick.issueNumber}: ${pick.error}`));
      const ghLink = _safeLink("btn", "Open on GitHub (github.com)", pick.issueUrl);
      if (ghLink) bad.append(ghLink);
      return bad;
    }

    const st = _getUi(pick.issueNumber);
    const isOpen = pick.status === "OPEN";
    const card = _el("article", `card pick-card pick-kind-${pick.kind}`);
    if (pick.role === "deep") card.id = "today-deep-pick";

    // Top row
    const top = _el("div", "pick-top-row");
    const leftChips = _el("div", "chip-row");
    leftChips.append(
      _el("span", `chip ${pick.role === "deep" ? "chip-role-deep" : ""}`, pick.role.toUpperCase()),
    );
    if (pick.track) {
      leftChips.append(_el("span", `chip chip-track-${pick.track}`, _trackLabel(pick.track)));
    }
    if (pick.expiresOn) {
      leftChips.append(_el("span", "chip", `expires ${formatIstDisplay(pick.expiresOn).slice(0, 6)}`));
    }
    top.append(
      leftChips,
      _el("span", `chip chip-status-${pick.status.toLowerCase()}`, pick.status),
    );
    card.append(top);

    card.append(_el("h2", "pick-title", pick.title));

    const metaParts = [pick.sourceName, pick.region, pick.kind, pick.readingTime].filter(Boolean);
    card.append(_el("p", "pick-meta-line", metaParts.join(" · ")));

    if (pick.topics.length > 0) {
      const tRow = _el("div", "chip-row");
      for (const topic of pick.topics) tRow.append(_el("span", "chip", topic));
      card.append(tRow);
    }

    if (pick.excerpt) card.append(_el("p", "pick-excerpt", pick.excerpt));
    if (pick.whyPicked) card.append(_el("p", "pick-why", `Why picked: ${pick.whyPicked}`));
    if (pick.whyInterest) card.append(_el("p", "pick-why", `Why it may interest you: ${pick.whyInterest}`));

    if (pick.relatedThreads.length > 0) {
      const thWrap = _el("div", "chip-row pick-threads");
      for (const th of pick.relatedThreads) thWrap.append(_el("span", "chip", th));
      card.append(thWrap);
    }

    // Action buttons
    const actions = _el("div", "btn-row");
    const host = extractSafeHost(pick.articleUrl);
    const readLink = _safeLink("btn btn-primary", `Read It (${host})`, pick.articleUrl);
    if (readLink) actions.append(readLink);

    if (pick.promptBlocks && pick.promptBlocks.length >= 3) {
      const promptBtn = _el("button", "btn", "Copy Prompt");
      promptBtn.type = "button";
      promptBtn.disabled = !isOpen || st.busy;
      promptBtn.addEventListener("click", () => {
        st.drawer = st.drawer === "prompt" ? null : "prompt";
        _draw();
      });
      actions.append(promptBtn);
    }

    const writeBtn = _el("button", "btn btn-yellow", "Write Note");
    writeBtn.type = "button";
    writeBtn.disabled = !isOpen || st.busy;
    writeBtn.addEventListener("click", () => {
      st.drawer = st.drawer === "composer" ? null : "composer";
      _draw();
    });
    actions.append(writeBtn);

    const skipBtn = _el("button", "btn", "Skip");
    skipBtn.type = "button";
    skipBtn.disabled = !isOpen || st.busy;
    skipBtn.addEventListener("click", async () => {
      const confirmed = await showConfirmDialog({
        title: "Skip this pick?",
        message: `This will post "skip" to issue #${pick.issueNumber} and close it.`,
        confirmLabel: "Post Skip",
      });
      if (confirmed) {
        await _submitCommentAndPoll(pick, composeSkipComment(), "SKIPPED");
      }
    });
    actions.append(skipBtn);

    const noGapsBtn = _el("button", "btn", "No Gaps");
    noGapsBtn.type = "button";
    noGapsBtn.disabled = !isOpen || st.busy;
    noGapsBtn.addEventListener("click", async () => {
      const confirmed = await showConfirmDialog({
        title: "Mark read with no gaps?",
        message: `This will post "no gaps" to issue #${pick.issueNumber} and save a quick note.`,
        confirmLabel: "Post No Gaps",
      });
      if (confirmed) {
        await _submitCommentAndPoll(pick, composeNoGapsComment(), "NOTED");
      }
    });
    actions.append(noGapsBtn);

    const ghLink = _safeLink("btn", "Open on GitHub (github.com)", pick.issueUrl);
    if (ghLink) actions.append(ghLink);
    card.append(actions);

    // COPY PROMPT drawer
    if (st.drawer === "prompt" && pick.promptBlocks) {
      const drawer = _el("div", "drawer");
      const tabs = _el("div", "tab-row");
      pick.promptBlocks.forEach((blk, idx) => {
        const tabBtn = _el(
          "button",
          `btn ${st.stanceIdx === idx ? "btn-primary" : ""}`,
          blk.label,
        );
        tabBtn.type = "button";
        tabBtn.addEventListener("click", () => {
          st.stanceIdx = idx;
          _draw();
        });
        tabs.append(tabBtn);
      });
      const activeBlock = pick.promptBlocks[st.stanceIdx] || pick.promptBlocks[0];
      const pre = _el("pre", "prompt-pre", activeBlock.text);
      const copyBtn = _el("button", "btn btn-yellow", "Copy to Clipboard");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(activeBlock.text);
          showToast(`Copied "${activeBlock.label}" prompt.`);
        } catch {
          showToast("Clipboard blocked by browser. Select and copy the text above.");
        }
      });
      drawer.append(tabs, pre, copyBtn);
      card.append(drawer);
    }

    // Inline note composer drawer
    if (st.drawer === "composer" && isOpen) {
      const drawer = _el("div", "drawer");
      const draft = loadDraft(pick.issueNumber);

      const uField = _el("div", "field");
      const uLabel = _el("label", "field-label", "Understood");
      const uId = `understood-${pick.issueNumber}`;
      uLabel.setAttribute("for", uId);
      const uArea = _el("textarea", "textarea");
      uArea.id = uId;
      uArea.value = draft.understood;
      uArea.placeholder = "What clicked? Explain the mechanism in your own words...";
      uField.append(uLabel, uArea);

      const gField = _el("div", "field");
      const gLabel = _el(
        "label",
        "field-label",
        'Gaps (one per line; also "I want to know more about...")',
      );
      const gId = `gaps-${pick.issueNumber}`;
      gLabel.setAttribute("for", gId);
      const gArea = _el("textarea", "textarea");
      gArea.id = gId;
      gArea.value = draft.gaps;
      gArea.placeholder = "- Optional open questions or concepts to revisit";
      gField.append(gLabel, gArea);

      const submitBtn = _el("button", "btn btn-primary", "Submit Note");
      submitBtn.type = "button";
      submitBtn.disabled = st.busy || !uArea.value.trim();

      const onInput = () => {
        saveDraft(pick.issueNumber, { understood: uArea.value, gaps: gArea.value });
        submitBtn.disabled = st.busy || !uArea.value.trim();
      };
      uArea.addEventListener("input", onInput);
      gArea.addEventListener("input", onInput);

      submitBtn.addEventListener("click", async () => {
        let body;
        try {
          body = composeNoteComment({ understood: uArea.value, gaps: gArea.value });
        } catch (err) {
          showToast(err.message);
          return;
        }
        await _submitCommentAndPoll(pick, body, "NOTED", { clearSavedDraft: true });
      });

      drawer.append(uField, gField, submitBtn);
      card.append(drawer);
    }

    // Polling progress bar
    if (st.busy && st.pollMsg) {
      const pollBox = _el("div", "poll-box");
      pollBox.setAttribute("aria-live", "polite");
      const pMsg = _el("p", "mono", st.pollMsg);
      pMsg.id = `poll-msg-${pick.issueNumber}`;
      pollBox.append(pMsg);
      const track = _el("div", "poll-bar-track");
      const fill = _el("div", "poll-bar-fill");
      fill.id = `poll-fill-${pick.issueNumber}`;
      fill.style.width = `${st.pollPct}%`;
      track.append(fill);
      pollBox.append(track);
      card.append(pollBox);
    }

    // Bot confirmation lines
    if (st.confirmation) {
      const cBox = _el("div", "confirm-box");
      cBox.setAttribute("aria-live", "polite");
      cBox.append(_el("p", "eyebrow", "SCRIP CONFIRMED"));
      cBox.append(_el("pre", "confirm-pre", st.confirmation));
      card.append(cBox);
    }

    // Timeout notice (keeps draft)
    if (st.timedOut) {
      const tBox = _el("div", "poll-box");
      tBox.append(_el("p", "", "Scrip has not replied yet. Check the Actions tab."));
      const actLink = _safeLink(
        "btn",
        "Check Actions (github.com)",
        `https://github.com/${repo}/actions/workflows/on-comment.yml`,
      );
      if (actLink) tBox.append(actLink);
      card.append(tBox);
    }

    // Local-only rating row (W6)
    const ratingRow = _el("div", "rating-row");
    ratingRow.append(_el("span", "rating-label", "Rate this pick:"));
    const currentRating = ratings[pick.itemId] || "";
    for (const r of VALID_RATINGS) {
      const btn = _el("button", `rating-btn ${currentRating === r ? "is-selected" : ""}`, r);
      btn.type = "button";
      btn.setAttribute("aria-pressed", currentRating === r ? "true" : "false");
      btn.addEventListener("click", () => {
        ratings = saveRating(pick.itemId, r);
        showToast(`Saved rating: ${ratings[pick.itemId] || "cleared"}.`);
        _draw();
      });
      ratingRow.append(btn);
    }
    card.append(ratingRow);

    return card;
  }

  let reportOpen = false;
  let reportLoading = false;
  let reportText = "";

  async function _openWeekReport() {
    reportOpen = true;
    reportLoading = true;
    reportText = "";
    _draw();

    try {
      const [runEntries, threads] = await Promise.all([
        api.fetchDirectory("runs"),
        api.fetchRawJson("threads.json"),
      ]);
      const recent = selectLast7DayRunLogs(listRunLogEntriesNewestFirst(runEntries), todayKey);
      const runLogsByDate = {};
      await Promise.all(
        recent.map(async (entry) => {
          const data = await api.fetchRawJson(entry.path);
          if (data) runLogsByDate[entry.date] = data;
        }),
      );
      reportText = buildWeekReport({
        todayKey,
        statsData,
        picks,
        ratings,
        threads: Array.isArray(threads) ? threads : [],
        runLogsByDate,
      });
    } catch (err) {
      reportText = `Could not generate week report: ${err.message || "unknown error"}`;
    } finally {
      reportLoading = false;
      _draw();
    }
  }

  let healthStatus = null;
  let updateInfo = null;
  let updateBusy = false;
  let tourPending = globalThis.localStorage?.getItem("scrip.tourPending") === "1";

  // Load Health Strip (runs/*.log.json + open scrip-error) and Update Banner (open scrip-update)
  (async () => {
    try {
      const [runEntries, errIssues, updIssues] = await Promise.all([
        api.fetchDirectory("runs").catch(() => []),
        api.fetchOpenIssuesByLabel("scrip-error").catch(() => []),
        api.fetchOpenIssuesByLabel("scrip-update").catch(() => []),
      ]);
      const newest = listRunLogEntriesNewestFirst(runEntries)[0] || null;
      const latestLog = newest ? await api.fetchRawJson(newest.path).catch(() => null) : null;
      healthStatus = computeHealthStatus({
        latestRunLog: latestLog,
        openErrorIssue: errIssues[0] || null,
        now,
      });
      updateInfo = updIssues.length > 0 ? parseUpdateIssue(updIssues[0]) : null;
      _draw();
    } catch {
      // Non-fatal: TODAY still renders picks cleanly.
    }
  })();

  function _renderHealthAndUpdate() {
    if (healthStatus && healthStatus.state !== "waiting") {
      const strip = _el("div", `health-strip is-${healthStatus.tone}`);
      strip.setAttribute("role", "status");
      strip.append(_el("span", "health-text", healthStatus.text));
      if (healthStatus.issueUrl) {
        const link = _safeLink("inline-link", "Open error issue", healthStatus.issueUrl);
        if (link) strip.append(link);
      }
      container.append(strip);
    }

    if (updateInfo) {
      const banner = _el("section", "card card-blue update-banner");
      const left = _el("div", "update-banner-body");
      left.append(_el("strong", "", COPY.update.bannerText(updateInfo.version)));
      if (updateInfo.whatsNew) {
        left.append(_el("p", "update-notes-preview", updateInfo.whatsNew.slice(0, 180)));
      }
      const btn = _el("button", "btn btn-primary", updateBusy ? "Updating..." : COPY.update.buttonLabel);
      btn.type = "button";
      btn.disabled = updateBusy;
      btn.addEventListener("click", async () => {
        const confirmed = await showConfirmDialog({
          title: COPY.update.dialogTitle(updateInfo.version),
          message: `Action needed: ${updateInfo.actionNeeded}`,
          confirmLabel: "Post /update",
        });
        if (!confirmed) return;
        updateBusy = true;
        _draw();
        try {
          const posted = await api.postIssueComment(updateInfo.issueNumber, "/update");
          showToast(COPY.update.polling);
          const reply = await pollForBotReply({
            fetchComments: () => api.fetchIssueComments(updateInfo.issueNumber),
            afterCommentId: posted?.id || 0,
            matchFn: (body) => body.includes(`Updating to ${updateInfo.version}`),
            timeoutMs: 90_000,
          });
          if (reply) {
            showToast(COPY.update.success(updateInfo.version));
            updateInfo = null;
          } else {
            showToast("Posted /update. Check Actions for confirmation.");
          }
        } catch (err) {
          showToast(`Update failed: ${err.message || "unknown error"}`);
        } finally {
          updateBusy = false;
          _draw();
        }
      });
      banner.append(left, btn);
      container.append(banner);
    }

    if (tourPending) {
      const tour = _el("section", "card card-teal tour-card");
      const top = _el("div", "tour-top");
      top.append(_el("strong", "", COPY.firstUseTour.welcomeBanner));
      const skip = _el("button", "btn", COPY.firstUseTour.skipBtn);
      skip.type = "button";
      skip.addEventListener("click", () => {
        tourPending = false;
        globalThis.localStorage?.removeItem("scrip.tourPending");
        _draw();
      });
      top.append(skip);
      tour.append(top);
      const grid = _el("div", "tour-grid");
      for (const c of COPY.firstUseTour.cards) {
        const box = _el("div", "tour-step");
        box.append(_el("strong", "", c.title));
        box.append(_el("p", "", c.body));
        grid.append(box);
      }
      tour.append(grid);
      tour.append(_el("p", "mono tour-tip", COPY.firstUseTour.homeScreenTip));
      container.append(tour);
    }
  }

  function _draw() {
    container.replaceChildren();
    _renderHealthAndUpdate();
    const dayPicks = picksByDate.get(selectedDate) || [];
    const openCount = dayPicks.filter((p) => p.status === "OPEN").length;

    const head = _el("div", "today-header");
    head.append(_el("p", "eyebrow", "WORTH A READ?"));
    head.append(
      _el("h1", "page-title", selectedDate === todayKey ? "Today" : formatIstDisplay(selectedDate)),
    );
    head.append(
      _el("p", "today-subtitle", `${formatIstDisplay(selectedDate)} · ${openCount} picks open`),
    );
    container.append(head);

    const stripWrap = _el("div", "day-strip-wrap");
    const prevBtn = _el("button", "day-arrow", "←");
    prevBtn.type = "button";
    prevBtn.setAttribute("aria-label", "Previous 7 days");
    prevBtn.addEventListener("click", () => {
      windowEnd = addDays(windowEnd, -7);
      selectedDate = windowEnd;
      _draw();
    });

    const nextBtn = _el("button", "day-arrow", "→");
    nextBtn.type = "button";
    nextBtn.setAttribute("aria-label", "Next 7 days");
    nextBtn.disabled = windowEnd >= todayKey;
    nextBtn.addEventListener("click", () => {
      const shifted = addDays(windowEnd, 7);
      windowEnd = shifted > todayKey ? todayKey : shifted;
      selectedDate = windowEnd;
      _draw();
    });

    const strip = _el("div", "day-strip");
    for (const tile of buildDayStrip(windowEnd, picksByDate, statsDays)) {
      const btn = _el("button", `day-tile ${tile.dateKey === selectedDate ? "is-selected" : ""}`);
      btn.type = "button";
      btn.setAttribute("aria-pressed", tile.dateKey === selectedDate ? "true" : "false");
      btn.append(_el("span", "day-tile-weekday", tile.weekday));
      btn.append(_el("span", "day-tile-num", String(tile.dayNum)));
      const marks = _el("span", "day-tile-marks");
      if (tile.hasPicks) marks.append(_el("span", "day-dot"));
      if (tile.hasNote) marks.append(_el("span", "", "✓"));
      btn.append(marks);
      btn.addEventListener("click", () => {
        selectedDate = tile.dateKey;
        _draw();
      });
      strip.append(btn);
    }
    stripWrap.append(prevBtn, strip, nextBtn);
    container.append(stripWrap);

    const gapDays = daysSinceLastNote(todayKey, statsDays);
    if (gapDays !== null && gapDays >= 2) {
      const banner = _el("section", "card card-blue reminder-banner");
      const msg = _el("div");
      msg.append(_el("p", "eyebrow", `${gapDays} DAYS SINCE YOUR LAST NOTE`));
      msg.append(_el("p", "", "Pick up today's deep read to keep your streak going."));
      const jumpBtn = _el("button", "btn", "Jump to Deep Read");
      jumpBtn.type = "button";
      jumpBtn.addEventListener("click", () => {
        const deepEl = document.getElementById("today-deep-pick");
        if (deepEl) deepEl.scrollIntoView({ behavior: "smooth" });
      });
      banner.append(msg, jumpBtn);
      container.append(banner);
    }

    if (dayPicks.length === 0) {
      const empty = _el("section", "card card-teal");
      empty.append(
        _el("p", "eyebrow", selectedDate === todayKey ? "TODAY" : formatIstDisplay(selectedDate)),
      );
      empty.append(_el("h2", "card-hero-title", "NO PICKS"));
      empty.append(_el("p", "", "No picks on this day."));
      if (selectedDate === todayKey && isAfterIstTime(now, 9, 30)) {
        const actionsUrl = `https://github.com/${repo}/actions/workflows/daily.yml`;
        empty.append(_el("p", "", "Today's run may not have happened. Check Actions:"));
        const link = _safeLink("btn", "Check Actions (github.com)", actionsUrl);
        if (link) empty.append(link);
      }
      container.append(empty);
    } else {
      for (const pick of dayPicks) {
        container.append(_renderPickCard(pick));
      }
    }

    container.append(_renderStatCard(statsData, todayKey));

    // Section 6.6: WEEK REPORT button & copyable panel
    const repActions = _el("div", "btn-row");
    const repBtn = _el("button", "btn btn-primary", reportOpen ? "Refresh Week Report" : "Week Report");
    repBtn.type = "button";
    repBtn.disabled = reportLoading;
    repBtn.addEventListener("click", _openWeekReport);
    repActions.append(repBtn);

    const copyRatingsBtn = _el("button", "btn", "Copy Ratings JSON");
    copyRatingsBtn.type = "button";
    copyRatingsBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(JSON.stringify(ratings, null, 2));
        showToast("Copied ratings JSON.");
      } catch {
        showToast("Clipboard blocked by browser.");
      }
    });
    repActions.append(copyRatingsBtn);
    container.append(repActions);

    if (reportOpen) {
      const panel = _el("section", "card report-panel");
      panel.setAttribute("aria-label", "Week report");
      panel.append(_el("p", "eyebrow", "WEEK REPORT (COPY & PASTE)"));
      if (reportLoading) {
        panel.append(_el("p", "mono", "Loading last 7 days of run logs and threads..."));
      } else {
        panel.append(_el("pre", "note-pre", reportText));
        const pBtns = _el("div", "btn-row");
        const copyRepBtn = _el("button", "btn btn-yellow", "Copy Week Report");
        copyRepBtn.type = "button";
        copyRepBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(reportText);
            showToast("Copied Week Report to clipboard.");
          } catch {
            showToast("Clipboard blocked by browser. Select and copy above.");
          }
        });
        const closeBtn = _el("button", "btn", "Close");
        closeBtn.type = "button";
        closeBtn.addEventListener("click", () => {
          reportOpen = false;
          _draw();
        });
        pBtns.append(copyRepBtn, closeBtn);
        panel.append(pBtns);
      }
      container.append(panel);
    }
  }

  _draw();
}
