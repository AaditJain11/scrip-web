/** SOURCES screen (Section 6.5, W15): read-only health table from newest run log + source_state.json. */

import { GitHubApiClient } from "../api.js";
import { getRepo, getToken } from "../auth.js";
import { formatIstDisplay } from "../dates.js";
import { listRunLogEntriesNewestFirst, mergeSourceHealthRows } from "../sources-logic.js";

function _el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Render the read-only SOURCES screen.
 */
export async function renderSourcesScreen(container, { onUnauthorized, showToast }) {
  container.replaceChildren();
  const loading = _el("section", "card");
  loading.append(_el("p", "eyebrow", "LOADING"));
  loading.append(_el("p", "mono", "Fetching latest run log and source health from GitHub..."));
  container.append(loading);

  const repo = getRepo();
  const token = getToken();
  const api = new GitHubApiClient({ token, repo, onUnauthorized });

  let runEntries;
  let sourceState;
  let latestLog = null;
  try {
    [runEntries, sourceState] = await Promise.all([
      api.fetchDirectory("runs"),
      api.fetchRawJson("source_state.json"),
    ]);
    const sortedLogs = listRunLogEntriesNewestFirst(runEntries);
    if (sortedLogs.length > 0) {
      latestLog = await api.fetchRawJson(sortedLogs[0].path);
    }
  } catch (err) {
    container.replaceChildren();
    const errCard = _el("section", "card card-pink");
    errCard.append(_el("p", "eyebrow", "COULD NOT LOAD SOURCES"));
    errCard.append(_el("p", "", err.message || "Unexpected error loading source health."));
    const retry = _el("button", "btn btn-primary", "Retry");
    retry.type = "button";
    retry.addEventListener("click", () => renderSourcesScreen(container, { onUnauthorized, showToast }));
    errCard.append(retry);
    container.append(errCard);
    return;
  }

  const rows = mergeSourceHealthRows(latestLog, sourceState);
  container.replaceChildren();
  container.append(_el("p", "eyebrow", "FEED HEALTH (READ-ONLY)"));
  container.append(_el("h1", "page-title", "Sources"));
  const subText = latestLog?.date
    ? `Latest run log: ${formatIstDisplay(latestLog.date)} (trigger: ${latestLog.trigger || "unknown"})`
    : "No run logs found yet.";
  container.append(_el("p", "today-subtitle", subText));

  const card = _el("section", "card");
  if (rows.length === 0) {
    card.append(_el("p", "", "No source health data available yet."));
  } else {
    const wrap = _el("div", "table-wrap");
    const table = _el("table", "health-table");
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const h of ["Source", "Status", "Items", "Failures", "Auto-Disabled", "Last Success", "Error"]) {
      hr.append(_el("th", "", h));
    }
    thead.append(hr);
    table.append(thead);

    const tbody = document.createElement("tbody");
    for (const r of rows) {
      const tr = _el("tr", r.hasFailure ? "row-fail" : "");
      tr.append(_el("td", "mono", r.id));
      tr.append(_el("td", "mono", r.status));
      tr.append(_el("td", "mono", String(r.items)));
      tr.append(_el("td", "mono", String(r.consecutiveFailures)));
      tr.append(_el("td", "mono", r.autoDisabled ? "yes" : "no"));
      tr.append(_el("td", "mono", r.lastSuccess ? r.lastSuccess.slice(0, 10) : "—"));
      tr.append(_el("td", "", r.error || r.lastError || "—"));
      tbody.append(tr);
    }
    table.append(tbody);
    wrap.append(table);
    card.append(wrap);
  }
  container.append(card);

  const noteCard = _el("section", "card card-yellow");
  noteCard.append(_el("p", "eyebrow", "NOTE"));
  noteCard.append(_el("p", "", "Adding sources comes with Scrip F6."));
  container.append(noteCard);
}
