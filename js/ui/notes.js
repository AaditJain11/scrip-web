/** NOTES screen (Section 6.3): newest-first list, 30-at-a-time pagination, filters, detail view. */

import { GitHubApiClient } from "../api.js";
import { getRepo, getToken } from "../auth.js";
import { safeHttpsUrl } from "../config.js";
import { formatIstDisplay } from "../dates.js";
import { extractUnderstoodPreview, filterNotes, sortNoteEntriesNewestFirst } from "../notes-logic.js";
import { parseFrontMatter } from "../parse.js";

const PAGE_SIZE = 30;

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
 * Render the NOTES screen.
 */
export async function renderNotesScreen(container, { onUnauthorized, showToast }) {
  container.replaceChildren();
  const loading = _el("section", "card");
  loading.append(_el("p", "eyebrow", "LOADING"));
  loading.append(_el("p", "mono", "Fetching saved notes from GitHub..."));
  container.append(loading);

  const repo = getRepo();
  const token = getToken();
  const api = new GitHubApiClient({ token, repo, onUnauthorized });

  let allEntries;
  try {
    allEntries = sortNoteEntriesNewestFirst(await api.fetchDirectory("notes"));
  } catch (err) {
    container.replaceChildren();
    const errCard = _el("section", "card card-pink");
    errCard.append(_el("p", "eyebrow", "COULD NOT LOAD NOTES"));
    errCard.append(_el("p", "", err.message || "Unexpected error loading notes."));
    const retry = _el("button", "btn btn-primary", "Retry");
    retry.type = "button";
    retry.addEventListener("click", () => renderNotesScreen(container, { onUnauthorized, showToast }));
    errCard.append(retry);
    container.append(errCard);
    return;
  }

  const loadedNotes = [];
  let nextOffset = 0;
  let trackFilter = "all";
  let regionFilter = "all";
  let topicFilter = "all";
  let searchText = "";
  let selectedNote = null;
  let loadingMore = false;

  async function _loadNextBatch() {
    if (loadingMore || nextOffset >= allEntries.length) return;
    loadingMore = true;
    const batch = allEntries.slice(nextOffset, nextOffset + PAGE_SIZE);
    nextOffset += batch.length;

    const rawFiles = await Promise.all(
      batch.map(async (entry) => {
        try {
          const text = await api.fetchRawText(entry.path);
          return { entry, text };
        } catch {
          return { entry, text: null };
        }
      }),
    );

    const yamlLib = globalThis.jsyaml;
    for (const { entry, text } of rawFiles) {
      if (!text) continue;
      const parsed = yamlLib ? parseFrontMatter(text, yamlLib) : null;
      const meta = parsed?.meta || {};
      const body = parsed ? parsed.body : text;
      loadedNotes.push({
        path: entry.path,
        title: String(meta.title || entry.name.replace(/\.md$/, "")),
        dateRead: String(meta.date_read || entry.name.slice(0, 10)),
        source: String(meta.source || "Unknown"),
        track: String(meta.track || (meta.region ? "finance" : "")).toLowerCase(),
        region: String(meta.region || "").toLowerCase(),
        kind: String(meta.kind || "").toLowerCase(),
        lane: String(meta.lane || "").toLowerCase(),
        topics: Array.isArray(meta.topics) ? meta.topics.map(String) : [],
        issueNumber: typeof meta.issue_number === "number" ? meta.issue_number : null,
        threadsCreated: Array.isArray(meta.threads_created) ? meta.threads_created.map(String) : [],
        threadsAddressed: Array.isArray(meta.threads_addressed)
          ? meta.threads_addressed.map(String)
          : [],
        understoodEmpty: Boolean(meta.understood_empty),
        preview: extractUnderstoodPreview(body, 140),
        body,
      });
    }
    loadingMore = false;
  }

  await _loadNextBatch();

  function _drawDetail(note) {
    container.replaceChildren();
    const backBtn = _el("button", "btn", "← Back to Notes");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => {
      selectedNote = null;
      _draw();
    });

    const card = _el("article", "card");
    card.append(_el("p", "eyebrow", note.dateRead ? formatIstDisplay(note.dateRead) : "NOTE"));
    card.append(_el("h1", "page-title", note.title));

    const chips = _el("div", "chip-row");
    chips.append(_el("span", "chip", note.source));
    if (note.track) chips.append(_el("span", `chip chip-track-${note.track}`, note.track === "ai-ml" ? "AI & ML" : note.track === "finance" ? "Finance" : note.track));
    if (note.region) chips.append(_el("span", "chip", note.region));
    if (note.kind) chips.append(_el("span", "chip", note.kind));
    if (note.lane) chips.append(_el("span", "chip", `lane:${note.lane}`));
    for (const t of note.topics) chips.append(_el("span", "chip", t));
    if (note.threadsCreated.length > 0) {
      chips.append(_el("span", "chip", `threads: ${note.threadsCreated.join(", ")}`));
    }
    if (note.understoodEmpty) chips.append(_el("span", "chip", "no gaps"));
    card.append(chips);

    const pre = _el("pre", "note-pre", note.body);
    card.append(pre);

    const actions = _el("div", "btn-row");
    if (note.issueNumber) {
      const ghLink = _safeLink(
        "btn btn-primary",
        "Edit on GitHub (github.com)",
        `https://github.com/${repo}/issues/${note.issueNumber}`,
      );
      if (ghLink) actions.append(ghLink);
    }
    actions.append(backBtn);
    card.append(actions);
    container.append(card);
  }

  function _draw() {
    if (selectedNote) {
      _drawDetail(selectedNote);
      return;
    }

    container.replaceChildren();
    container.append(_el("p", "eyebrow", "YOUR READING LOG"));
    container.append(_el("h1", "page-title", "Notes"));
    container.append(
      _el("p", "today-subtitle", `${loadedNotes.length} of ${allEntries.length} notes loaded`),
    );

    // Filter bar
    const filterCard = _el("section", "card");
    const searchField = _el("div", "field");
    const sLabel = _el("label", "field-label", "Search loaded notes");
    sLabel.setAttribute("for", "notes-search");
    const sInput = _el("input", "input");
    sInput.id = "notes-search";
    sInput.type = "search";
    sInput.value = searchText;
    sInput.placeholder = "Filter by title, source, topic, or text...";
    sInput.addEventListener("input", () => {
      searchText = sInput.value;
      _drawListOnly();
    });
    searchField.append(sLabel, sInput);

    const allTracks = Array.from(new Set(loadedNotes.map((n) => n.track).filter(Boolean))).sort();
    const trackOptions = allTracks.length > 0 ? ["all", ...allTracks] : ["all", "ai-ml", "finance"];
    const trackRow = _el("div", "chip-row filter-row");
    trackRow.append(_el("span", "rating-label", "Track:"));
    for (const tr of trackOptions) {
      const label = tr === "ai-ml" ? "AI & ML" : tr === "finance" ? "Finance" : tr;
      const b = _el("button", `rating-btn ${trackFilter === tr ? "is-selected" : ""}`, label);
      b.type = "button";
      b.addEventListener("click", () => {
        trackFilter = tr;
        _draw();
      });
      trackRow.append(b);
    }

    const regRow = _el("div", "chip-row filter-row");
    regRow.append(_el("span", "rating-label", "Region:"));
    for (const r of ["all", "india", "global"]) {
      const b = _el("button", `rating-btn ${regionFilter === r ? "is-selected" : ""}`, r);
      b.type = "button";
      b.addEventListener("click", () => {
        regionFilter = r;
        _draw();
      });
      regRow.append(b);
    }

    const allTopics = Array.from(new Set(loadedNotes.flatMap((n) => n.topics))).sort();
    const topRow = _el("div", "chip-row filter-row");
    topRow.append(_el("span", "rating-label", "Topic:"));
    for (const t of ["all", ...allTopics]) {
      const b = _el("button", `rating-btn ${topicFilter === t ? "is-selected" : ""}`, t);
      b.type = "button";
      b.addEventListener("click", () => {
        topicFilter = t;
        _draw();
      });
      topRow.append(b);
    }

    filterCard.append(searchField, trackRow, regRow, topRow);
    container.append(filterCard);

    const listHost = _el("div");
    listHost.id = "notes-list-host";
    container.append(listHost);

    function _drawListOnly() {
      listHost.replaceChildren();
      const filtered = filterNotes(loadedNotes, {
        track: trackFilter,
        region: regionFilter,
        topic: topicFilter,
        query: searchText,
      });

      if (filtered.length === 0) {
        const empty = _el("section", "card card-teal");
        empty.append(_el("h2", "card-hero-title", "NO NOTES"));
        empty.append(_el("p", "", "No notes match the current filter."));
        listHost.append(empty);
      } else {
        for (const note of filtered) {
          const card = _el("article", "card note-card");
          const top = _el("div", "pick-top-row");
          top.append(_el("span", "chip", note.dateRead ? formatIstDisplay(note.dateRead) : ""));
          const noteBadges = _el("div", "chip-row");
          if (note.track) noteBadges.append(_el("span", `chip chip-track-${note.track}`, note.track === "ai-ml" ? "AI & ML" : note.track === "finance" ? "Finance" : note.track));
          if (note.region) noteBadges.append(_el("span", "chip", note.region));
          if (!note.track && !note.region) noteBadges.append(_el("span", "chip", "note"));
          top.append(noteBadges);
          card.append(top);
          card.append(_el("h2", "pick-title", note.title));
          card.append(_el("p", "pick-meta-line", note.source));
          if (note.topics.length > 0) {
            const trow = _el("div", "chip-row");
            for (const t of note.topics) trow.append(_el("span", "chip", t));
            card.append(trow);
          }
          if (note.preview) {
            card.append(_el("p", "pick-excerpt", note.preview));
          }
          const openBtn = _el("button", "btn btn-primary", "Open Note");
          openBtn.type = "button";
          openBtn.addEventListener("click", () => {
            selectedNote = note;
            _draw();
          });
          card.append(openBtn);
          listHost.append(card);
        }
      }

      if (nextOffset < allEntries.length) {
        const moreBtn = _el("button", "btn btn-yellow", "Load More Notes");
        moreBtn.type = "button";
        moreBtn.addEventListener("click", async () => {
          moreBtn.disabled = true;
          moreBtn.textContent = "Loading...";
          await _loadNextBatch();
          _draw();
        });
        listHost.append(moreBtn);
      }
    }

    _drawListOnly();
  }

  _draw();
}
