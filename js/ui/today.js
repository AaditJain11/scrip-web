/** TODAY read-only screen (Milestone W1: picks, day strip, status chips, empty state, stat card, ratings). */

import { GitHubApiClient } from "../api.js";
import { getRepo, getToken } from "../auth.js";
import { safeHttpsUrl } from "../config.js";
import { addDays, formatIstDisplay, isAfterIstTime, toIstDateKey } from "../dates.js";
import { extractSafeHost } from "../parse.js";
import {
  VALID_RATINGS,
  buildDayStrip,
  daysSinceLastNote,
  groupPicksByDate,
  loadRatings,
  normalizePickIssue,
  saveRating,
} from "../state.js";
import { computeTopicSpread30d, computeWeeklyStats } from "../stats.js";

function _el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function _safeLink(className, label, rawUrl) {
  const safe = safeHttpsUrl(rawUrl);
  if (!safe) {
    return null;
  }
  const a = _el("a", className, label);
  a.setAttribute("href", safe);
  a.setAttribute("target", "_blank");
  a.setAttribute("rel", "noopener noreferrer");
  return a;
}

function _renderPickCard(pick, ratings, onRate) {
  if (!pick.valid) {
    const bad = _el("article", "card card-pink");
    bad.append(_el("p", "eyebrow", "COULD NOT READ THIS ITEM"));
    bad.append(_el("p", "", `Issue #${pick.issueNumber}: ${pick.error}`));
    const ghLink = _safeLink("btn", "Open on GitHub (github.com)", pick.issueUrl);
    if (ghLink) {
      bad.append(ghLink);
    }
    return bad;
  }

  const kindClass = `pick-kind-${pick.kind}`;
  const card = _el("article", `card pick-card ${kindClass}`);
  if (pick.role === "deep") {
    card.id = "today-deep-pick";
  }

  // Top row: role + expiry + status chip
  const top = _el("div", "pick-top-row");
  const leftChips = _el("div", "chip-row");
  const roleChip = _el(
    "span",
    `chip ${pick.role === "deep" ? "chip-role-deep" : ""}`,
    pick.role.toUpperCase(),
  );
  leftChips.append(roleChip);
  if (pick.expiresOn) {
    leftChips.append(_el("span", "chip", `expires ${formatIstDisplay(pick.expiresOn).slice(0, 6)}`));
  }

  const statusChip = _el(
    "span",
    `chip chip-status-${pick.status.toLowerCase()}`,
    pick.status,
  );
  top.append(leftChips, statusChip);
  card.append(top);

  // Title (textContent only — Criterion 8 XSS safe)
  card.append(_el("h2", "pick-title", pick.title));

  // Meta line: source · region · kind · reading time
  const metaParts = [pick.sourceName, pick.region, pick.kind];
  if (pick.readingTime) {
    metaParts.push(pick.readingTime);
  }
  card.append(_el("p", "pick-meta-line", metaParts.join(" · ")));

  // Topic chips
  if (pick.topics.length > 0) {
    const tRow = _el("div", "chip-row");
    for (const topic of pick.topics) {
      tRow.append(_el("span", "chip", topic));
    }
    card.append(tRow);
  }

  // Excerpt
  if (pick.excerpt) {
    card.append(_el("p", "pick-excerpt", pick.excerpt));
  }

  if (pick.whyPicked) {
    card.append(_el("p", "pick-why", `Why picked: ${pick.whyPicked}`));
  }
  if (pick.whyInterest) {
    card.append(_el("p", "pick-why", `Why it may interest you: ${pick.whyInterest}`));
  }

  // Related threads
  if (pick.relatedThreads.length > 0) {
    const thWrap = _el("div", "chip-row pick-threads");
    for (const th of pick.relatedThreads) {
      thWrap.append(_el("span", "chip", th));
    }
    card.append(thWrap);
  }

  // Read-only actions (W1: READ IT + OPEN ON GITHUB; W2 adds Composer/SKIP/NO GAPS/COPY PROMPT)
  const actions = _el("div", "btn-row");
  const host = extractSafeHost(pick.articleUrl);
  const readLink = _safeLink("btn btn-primary", `Read It (${host})`, pick.articleUrl);
  if (readLink) {
    actions.append(readLink);
  }
  const ghLink = _safeLink("btn", "Open on GitHub (github.com)", pick.issueUrl);
  if (ghLink) {
    actions.append(ghLink);
  }
  card.append(actions);

  // Local-only rating row (W6: GLAD, MEH, NOISE)
  const ratingRow = _el("div", "rating-row");
  ratingRow.append(_el("span", "rating-label", "Rate this pick:"));
  const currentRating = ratings[pick.itemId] || "";
  for (const r of VALID_RATINGS) {
    const btn = _el("button", `rating-btn ${currentRating === r ? "is-selected" : ""}`, r);
    btn.type = "button";
    btn.setAttribute("aria-pressed", currentRating === r ? "true" : "false");
    btn.addEventListener("click", () => onRate(pick.itemId, r));
    ratingRow.append(btn);
  }
  card.append(ratingRow);

  return card;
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

  // Region mix bar (CSSOM width — zero style="" attribute)
  card.append(
    _el(
      "p",
      "mono",
      `Region mix: ${weekly.indiaPct}% India / ${weekly.globalPct}% Global (target 80/20)`,
    ),
  );
  const track = _el("div", "region-bar-track");
  const fill = _el("div", "region-bar-fill");
  fill.style.width = `${weekly.indiaPct}%`;
  const mark = _el("div", "region-target-mark");
  track.append(fill, mark);
  card.append(track);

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
 * Render the TODAY read-only screen.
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

  // Derive noted issue numbers from seen.json (status === "read") + stats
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

  function _draw() {
    container.replaceChildren();
    const dayPicks = picksByDate.get(selectedDate) || [];
    const openCount = dayPicks.filter((p) => p.status === "OPEN").length;

    // 1. Header
    const head = _el("div", "today-header");
    head.append(_el("p", "eyebrow", "WORTH A READ?"));
    head.append(_el("h1", "page-title", selectedDate === todayKey ? "Today" : formatIstDisplay(selectedDate)));
    head.append(
      _el("p", "today-subtitle", `${formatIstDisplay(selectedDate)} · ${openCount} picks open`),
    );
    container.append(head);

    // 2. Day strip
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
      if (tile.hasPicks) {
        marks.append(_el("span", "day-dot"));
      }
      if (tile.hasNote) {
        marks.append(_el("span", "", "✓"));
      }
      btn.append(marks);
      btn.addEventListener("click", () => {
        selectedDate = tile.dateKey;
        _draw();
      });
      strip.append(btn);
    }

    stripWrap.append(prevBtn, strip, nextBtn);
    container.append(stripWrap);

    // 3. Blue banner (shown only if last note is >= 2 days old)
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

    // 4 & 5. Pick cards OR empty state
    if (dayPicks.length === 0) {
      const empty = _el("section", "card card-teal");
      empty.append(_el("p", "eyebrow", selectedDate === todayKey ? "TODAY" : formatIstDisplay(selectedDate)));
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
        container.append(
          _renderPickCard(pick, ratings, (itemId, r) => {
            ratings = saveRating(itemId, r);
            showToast(`Saved rating: ${ratings[itemId] || "cleared"}.`);
            _draw();
          }),
        );
      }
    }

    // 6. Yellow stat card ("THIS WEEK")
    container.append(_renderStatCard(statsData, todayKey));
  }

  _draw();
}
