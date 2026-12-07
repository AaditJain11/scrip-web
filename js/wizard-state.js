/** Guided setup wizard state machine, persistence, contract parsing, v2 payload builder, and Section 8.4 error classifier. */

import { COPY } from "./copy.js";
import { isValidRepoName, safeHttpsUrl } from "./config.js";

export const WIZARD_STORAGE_KEY = "scrip.wizard";

export const ALL_TOPICS = Object.freeze([
  "macro-economy",
  "central-banking-rates",
  "equity-markets",
  "fixed-income-credit",
  "banking-financial-system",
  "derivatives-risk",
  "corporate-finance-valuation",
  "personal-finance-investing",
  "regulation-policy",
  "commodities-energy",
  "fintech-payments",
  "quant-research",
  "business-stories",
]);

export const AI_ML_TOPICS = Object.freeze([
  "llm-foundations",
  "agents-tool-use",
  "reinforcement-learning",
  "representation-learning",
  "generative-models",
  "evaluation-benchmarks",
  "interpretability-safety",
  "ml-systems-efficiency",
  "time-series-forecasting",
  "probabilistic-ml-statistics",
  "applied-ml-engineering",
  "optimization-theory",
]);

export const TRACK_CATALOG = Object.freeze({
  "ai-ml": Object.freeze({
    id: "ai-ml",
    displayName: "AI and Machine Learning",
    shortLabel: "AI & ML",
    regionEnabled: false,
    topics: AI_ML_TOPICS,
    presets: Object.freeze(["default", "research-only"]),
    defaultPreset: "default",
  }),
  finance: Object.freeze({
    id: "finance",
    displayName: "Finance and Markets",
    shortLabel: "Finance",
    regionEnabled: true,
    topics: ALL_TOPICS,
    presets: Object.freeze(["india", "global", "blank"]),
    defaultPreset: "india",
  }),
});

export const WIZARD_STEPS = Object.freeze([
  "welcome",
  "step1",
  "step2",
  "step3",
  "step4",
  "step5a",
  "step5b",
  "done",
]);

const CHECK_BLOCK_RE = /<!--\s*scrip:check\s+(\{[\s\S]*?\})\s*-->/;
const VALID_MIXES = ["india_heavy", "balanced", "global_heavy"];
const VALID_LEVELS = ["learning the basics", "curious generalist", "experienced"];

/**
 * Compute normalized track_mix object from wizard selection ("ai-ml" | "finance" | "both") and aiMlPct (10..90).
 * @param {"ai-ml" | "finance" | "both"} trackSelection
 * @param {number} [aiMlPct]
 * @returns {Record<string, number>}
 */
export function computeTrackMix(trackSelection, aiMlPct = 50) {
  if (trackSelection === "ai-ml") {
    return { "ai-ml": 1.0 };
  }
  if (trackSelection === "finance") {
    return { finance: 1.0 };
  }
  const snapped = Math.min(90, Math.max(10, Math.round(Number(aiMlPct || 50) / 10) * 10));
  const aiWeight = Number((snapped / 100).toFixed(1));
  const finWeight = Number(((100 - snapped) / 100).toFixed(1));
  return { "ai-ml": aiWeight, finance: finWeight };
}

/**
 * Estimate weekly picks per active track (default 21 picks/week = 3/day * 7 days).
 * @param {Record<string, number>} trackMix
 * @param {number} [picksPerWeek]
 * @returns {Record<string, number>}
 */
export function estimateWeeklyPicks(trackMix, picksPerWeek = 21) {
  const entries = Object.entries(trackMix || {}).filter(([, w]) => Number(w) > 0);
  if (entries.length === 0) return {};
  if (entries.length === 1) {
    return { [entries[0][0]]: picksPerWeek };
  }
  const out = {};
  let assigned = 0;
  for (let i = 0; i < entries.length; i += 1) {
    const [tid, w] = entries[i];
    if (i === entries.length - 1) {
      out[tid] = Math.max(1, picksPerWeek - assigned);
    } else {
      const count = Math.max(1, Math.round(Number(w) * picksPerWeek));
      out[tid] = count;
      assigned += count;
    }
  }
  return out;
}

/**
 * Default blank wizard state (6-step multi-track).
 * @returns {object}
 */
export function createInitialWizardState() {
  return {
    step: "welcome",
    repo: "",
    username: "",
    checkIssueNumber: null,
    checkPassed: false,
    setupIssueNumber: null,
    trackSelection: "both",
    aiMlPct: 50,
    tracks: {
      "ai-ml": {
        preset: "default",
        topics: [...AI_ML_TOPICS],
        interests: "",
      },
      finance: {
        preset: "india",
        topics: [...ALL_TOPICS],
        interests: "",
        regionMix: "india_heavy",
      },
    },
    level: "curious generalist",
    timezone: "UTC",
    extraSources: [],
    tourDismissed: false,
  };
}

/**
 * Load wizard state from storage (defaults to localStorage).
 * @param {Storage | null} [storage]
 * @returns {object}
 */
export function loadWizardState(storage = globalThis.localStorage ?? null) {
  const base = createInitialWizardState();
  if (!storage) return base;
  try {
    const raw = storage.getItem(WIZARD_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return base;
    const merged = {
      ...base,
      ...parsed,
      tracks: {
        "ai-ml": { ...base.tracks["ai-ml"], ...(parsed.tracks?.["ai-ml"] || {}) },
        finance: { ...base.tracks.finance, ...(parsed.tracks?.finance || {}) },
      },
    };
    if (merged.step === "step5") {
      merged.step = "step5a";
    }
    if (!WIZARD_STEPS.includes(merged.step)) {
      merged.step = "welcome";
    }
    return merged;
  } catch {
    return base;
  }
}

/**
 * Save wizard state to storage.
 * @param {object} state
 * @param {Storage | null} [storage]
 */
export function saveWizardState(state, storage = globalThis.localStorage ?? null) {
  if (!storage) return;
  try {
    storage.setItem(WIZARD_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors safely.
  }
}

/**
 * Clear persisted wizard state.
 * @param {Storage | null} [storage]
 */
export function clearWizardState(storage = globalThis.localStorage ?? null) {
  if (!storage) return;
  storage.removeItem(WIZARD_STORAGE_KEY);
}

/**
 * Re-derive the appropriate wizard step on reload from saved state + real repo state (Section 8.1 #5).
 * @param {object} saved
 * @param {{
 *   signedIn?: boolean,
 *   repoPrivate?: boolean,
 *   checkPassed?: boolean,
 *   hasPicks?: boolean
 * }} [repoState]
 * @returns {string}
 */
export function deriveWizardStepFromState(saved, repoState = {}) {
  if (repoState.hasPicks) {
    return "done";
  }
  const normalizedSavedStep = saved?.step === "step5" ? "step5a" : saved?.step;
  if (repoState.signedIn && repoState.repoPrivate) {
    if (normalizedSavedStep === "step5b") {
      return "step5b";
    }
    if (repoState.checkPassed || saved?.checkPassed || normalizedSavedStep === "step5a") {
      return "step5a";
    }
    return "step4";
  }
  if (normalizedSavedStep && WIZARD_STEPS.includes(normalizedSavedStep)) {
    return normalizedSavedStep;
  }
  return "welcome";
}

/**
 * Parse hidden <!-- scrip:check {json} --> from a Setup Check comment or issue body (Section 7.2).
 * Matches contracts/setup_check_comment_*.md.
 * @param {string} body
 * @returns {{v: number, ok: boolean, core_version: string, checks: Array<object>} | null}
 */
export function parseCheckComment(body) {
  const m = CHECK_BLOCK_RE.exec(String(body || ""));
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[1]);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.checks)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function _validateTimezone(tz, errors) {
  const clean = String(tz || "").trim();
  if (!clean) {
    errors.push("Enter a valid timezone.");
    return "";
  }
  try {
    Intl.DateTimeFormat("en-US", { timeZone: clean });
    return clean;
  } catch {
    errors.push(`Unknown timezone: ${clean}`);
    return clean;
  }
}

/**
 * Validate Step 5a/5b fields and build the v2 setup issue matching contracts/setup_issue_dual_track.json.
 * @param {{
 *   trackMix: Record<string, number>,
 *   tracks: Record<string, {preset: string, topics: string[], interests?: string, regionMix?: string, region_mix?: string}>,
 *   level: string,
 *   timezone: string,
 *   extraSources?: Array<{url: string, track: string, tier: string, region?: string | null}>
 * }} form
 * @returns {{ok: true, issue: {title: string, labels: string[], body: string}, payload: object} | {ok: false, errors: string[]}}
 */
export function buildSetupIssuePayloadV2(form) {
  const errors = [];
  const rawMix = form?.trackMix && typeof form.trackMix === "object" ? form.trackMix : {};
  const mixKeys = Object.keys(rawMix);
  const cleanMix = {};

  if (mixKeys.length === 0) {
    errors.push("Choose at least one track.");
  } else {
    let weightSum = 0;
    for (const tid of mixKeys) {
      if (!TRACK_CATALOG[tid]) {
        errors.push(`Unknown track: ${tid}`);
        continue;
      }
      const w = Number(rawMix[tid]);
      if (!Number.isFinite(w) || w < 0.1 - 1e-6 || w > 1.0 + 1e-6) {
        errors.push(`Track ${tid} weight must be between 0.1 and 1.0.`);
        continue;
      }
      const tenths = Math.round(w * 10);
      if (Math.abs(w * 10 - tenths) > 1e-4) {
        errors.push(`Track ${tid} weight must be a multiple of 0.1.`);
        continue;
      }
      const rounded = Number((tenths / 10).toFixed(1));
      cleanMix[tid] = rounded;
      weightSum += rounded;
    }
    if (Object.keys(cleanMix).length > 0 && Math.abs(weightSum - 1.0) > 0.001) {
      errors.push("Track mix weights must sum to 1.0.");
    }
  }

  const rawTracks = form?.tracks && typeof form.tracks === "object" ? form.tracks : {};
  const trackKeys = Object.keys(rawTracks);
  const activeTrackIds = Object.keys(cleanMix);
  if (
    activeTrackIds.length > 0 &&
    (trackKeys.length !== activeTrackIds.length ||
      activeTrackIds.some((tid) => !Object.prototype.hasOwnProperty.call(rawTracks, tid)))
  ) {
    errors.push("Tracks settings must match the active tracks in track_mix.");
  }

  const cleanTracks = {};
  for (const tid of activeTrackIds) {
    const spec = TRACK_CATALOG[tid];
    const cfg = rawTracks[tid] || {};
    if (!spec.presets.includes(cfg.preset)) {
      errors.push(`Choose a valid preset for ${spec.displayName}.`);
    }
    const cleanTopics = Array.isArray(cfg.topics)
      ? [...new Set(cfg.topics.filter((t) => spec.topics.includes(t)))]
      : [];
    if (cleanTopics.length < 3) {
      errors.push(`Select at least 3 topics for ${spec.displayName}.`);
    }
    const cleanInterests = String(cfg.interests || "").trim();
    if (cleanInterests.length > 200) {
      errors.push(`Interests for ${spec.displayName} must be 200 characters or fewer.`);
    }

    const rMix = cfg.region_mix ?? cfg.regionMix;
    if (spec.regionEnabled) {
      if (!VALID_MIXES.includes(rMix)) {
        errors.push(`Choose a region mix for ${spec.displayName}.`);
      }
    } else if (rMix !== undefined && rMix !== null && rMix !== "") {
      errors.push(`Region mix is not supported for ${spec.displayName}.`);
    }

    const trackObj = {
      preset: cfg.preset,
      topics: cleanTopics,
      interests: cleanInterests,
    };
    if (spec.regionEnabled) {
      trackObj.region_mix = rMix;
    }
    cleanTracks[tid] = trackObj;
  }

  if (!VALID_LEVELS.includes(form?.level)) {
    errors.push("Choose a reading level.");
  }
  const tz = _validateTimezone(form?.timezone, errors);

  const extras = Array.isArray(form?.extraSources) ? form.extraSources : [];
  if (extras.length > 5) {
    errors.push("You can add at most 5 extra sources.");
  }
  const cleanExtras = [];
  for (let i = 0; i < extras.length; i += 1) {
    const row = extras[i] || {};
    const safeUrl = safeHttpsUrl(row.url);
    if (!safeUrl) {
      errors.push(`Extra source ${i + 1} must be a valid https:// URL.`);
      continue;
    }
    const tr = String(row.track || "");
    if (!activeTrackIds.includes(tr)) {
      errors.push(`Extra source ${i + 1} must belong to an active track.`);
      continue;
    }
    if (!["core", "trusted", "experimental"].includes(row.tier)) {
      errors.push(`Extra source ${i + 1} needs a valid tier.`);
      continue;
    }
    const spec = TRACK_CATALOG[tr];
    if (spec.regionEnabled) {
      if (!["india", "global"].includes(row.region)) {
        errors.push(`Extra source ${i + 1} needs a valid region (india or global).`);
        continue;
      }
      cleanExtras.push({ url: safeUrl, track: tr, tier: row.tier, region: row.region });
    } else {
      if (row.region !== undefined && row.region !== null && row.region !== "") {
        errors.push(`Extra source ${i + 1} must not specify a region for ${spec.displayName}.`);
        continue;
      }
      cleanExtras.push({ url: safeUrl, track: tr, tier: row.tier, region: null });
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const payload = {
    v: 2,
    track_mix: cleanMix,
    tracks: cleanTracks,
    level: form.level,
    timezone: tz,
    extra_sources: cleanExtras,
  };
  const compact = JSON.stringify(payload);
  return {
    ok: true,
    payload,
    issue: {
      title: "Scrip setup",
      labels: ["scrip", "scrip-setup"],
      body: `Setup submitted from Scrip Web.\n\n<!-- scrip:setup ${compact} -->\n`,
    },
  };
}

/**
 * Validate setup form fields and build the setup issue.
 * Accepts both v2 multi-track forms (trackMix + tracks) and legacy v1 finance-only forms.
 * @param {object} form
 * @returns {{ok: true, issue: {title: string, labels: string[], body: string}, payload: object} | {ok: false, errors: string[]}}
 */
export function buildSetupIssuePayload(form) {
  if (form && (form.trackMix || form.tracks)) {
    return buildSetupIssuePayloadV2(form);
  }
  const errors = [];
  const validPresets = ["india", "global", "blank"];

  if (!validPresets.includes(form?.preset)) {
    errors.push("Choose a starting preset.");
  }
  const cleanTopics = Array.isArray(form?.topics)
    ? [...new Set(form.topics.filter((t) => ALL_TOPICS.includes(t)))]
    : [];
  if (cleanTopics.length < 3) {
    errors.push("Select at least 3 topics.");
  }
  if (!VALID_MIXES.includes(form?.regionMix)) {
    errors.push("Choose a region mix.");
  }
  if (!VALID_LEVELS.includes(form?.level)) {
    errors.push("Choose a reading level.");
  }
  const cleanInterests = String(form?.interests || "").trim();
  if (cleanInterests.length > 200) {
    errors.push("Interests must be 200 characters or fewer.");
  }
  const tz = _validateTimezone(form?.timezone, errors);

  const extras = Array.isArray(form?.extraSources) ? form.extraSources : [];
  if (extras.length > 5) {
    errors.push("You can add at most 5 extra sources.");
  }
  const cleanExtras = [];
  for (let i = 0; i < extras.length; i += 1) {
    const row = extras[i] || {};
    const safeUrl = safeHttpsUrl(row.url);
    if (!safeUrl) {
      errors.push(`Extra source ${i + 1} must be a valid https:// URL.`);
      continue;
    }
    if (!["india", "global"].includes(row.region)) {
      errors.push(`Extra source ${i + 1} needs a valid region.`);
      continue;
    }
    if (!["core", "trusted", "experimental"].includes(row.tier)) {
      errors.push(`Extra source ${i + 1} needs a valid tier.`);
      continue;
    }
    cleanExtras.push({ url: safeUrl, region: row.region, tier: row.tier });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const payload = {
    v: 1,
    preset: form.preset,
    topics: cleanTopics,
    region_mix: form.regionMix,
    interests: cleanInterests,
    level: form.level,
    timezone: tz,
    extra_sources: cleanExtras,
  };
  const compact = JSON.stringify(payload);
  return {
    ok: true,
    payload,
    issue: {
      title: "[scrip-setup] Start my Scrip",
      labels: ["scrip", "scrip-setup"],
      body: `Applying Scrip settings from the guided setup wizard.\n\n<!-- scrip:setup ${compact} -->\n`,
    },
  };
}

/**
 * Map every Section 8.4 failure condition to its exact plain-language message and fix.
 * @param {string} code
 * @returns {{code: string, message: string, fix: string}}
 */
export function classifyWizardError(code) {
  const table = {
    repo_not_found: COPY.errors.repoNotFound,
    repo_public: COPY.errors.repoPublic,
    repo_org_owned: COPY.errors.repoOrgOwned,
    wrong_user: COPY.errors.wrongUser,
    token_cannot_see_repo: COPY.errors.tokenCannotSeeRepo,
    token_rejected: COPY.errors.tokenRejected,
    token_cannot_write_issues: COPY.errors.tokenCannotWriteIssues,
    gemini_secret_missing: COPY.errors.geminiSecretMissing,
    gemini_key_invalid: COPY.errors.geminiKeyInvalid,
    gemini_model_unavailable: COPY.errors.geminiModelUnavailable,
    gemini_rate_limited: COPY.errors.geminiRateLimited,
    sample_feed_failed: COPY.errors.sampleFeedFailed,
    timed_out: COPY.errors.timedOut,
    offline: COPY.errors.offline,
  };
  const match = table[code];
  if (match) {
    return { code, message: match.message, fix: match.fix };
  }
  return {
    code: code || "unknown",
    message: "Something went wrong while checking your repo.",
    fix: "Press Retry or open your repo's Actions tab for details.",
  };
}

/**
 * Extract the username prefix from a valid owner/repo string.
 * @param {string} repo
 * @returns {string}
 */
export function extractOwnerFromRepo(repo) {
  const clean = String(repo || "").trim();
  if (!isValidRepoName(clean)) return "";
  return clean.split("/", 1)[0];
}

/**
 * Immediate-first-check polling loop with fake-clock injection and visibility pause (T29, S46).
 */
export async function pollWithClock({
  intervalMs,
  maxMs,
  isStillActive = () => true,
  checkFn,
  onTick = () => {},
  sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  nowFn = () => Date.now(),
  isHiddenFn = () => Boolean(globalThis.document?.hidden),
  onPause = null,
}) {
  const startedAt = nowFn();
  let hiddenSince = null;

  while (isStillActive()) {
    const elapsedMs = Math.max(0, nowFn() - startedAt);
    onTick({
      elapsedMs,
      showActionsLink: elapsedMs >= 60_000,
      isSlow: elapsedMs >= 240_000,
    });

    try {
      const result = await checkFn();
      if (result !== null && result !== undefined) {
        return { paused: false, timedOut: false, value: result, elapsedMs };
      }
    } catch {
      // Retry on transient error
    }

    if (!isStillActive()) {
      return { paused: true, timedOut: false, value: null, elapsedMs };
    }
    if (nowFn() - startedAt >= maxMs) {
      return { paused: false, timedOut: true, value: null, elapsedMs: nowFn() - startedAt };
    }

    if (isHiddenFn()) {
      if (hiddenSince === null) hiddenSince = nowFn();
      if (nowFn() - hiddenSince > 120_000 && typeof onPause === "function") {
        await onPause();
        hiddenSince = null;
        if (!isStillActive()) {
          return { paused: true, timedOut: false, value: null, elapsedMs: nowFn() - startedAt };
        }
      }
    } else {
      hiddenSince = null;
    }

    await sleepFn(intervalMs);
  }
  return { paused: true, timedOut: false, value: null, elapsedMs: Math.max(0, nowFn() - startedAt) };
}

/**
 * Classify a closed setup issue into success, nopicks, or failed (T27, T29).
 * @param {Record<string, any>} closedIssue
 * @param {Array<{body?: string}>} comments
 * @returns {{outcome: "success" | "nopicks" | "failed", message: string}}
 */
export function classifySetupOutcome(closedIssue, comments = []) {
  const labels = (closedIssue?.labels || []).map((l) =>
    (typeof l === "string" ? l : String(l?.name || "")).toLowerCase(),
  );
  const rawLast = Array.isArray(comments) && comments.length > 0
    ? String(comments[comments.length - 1]?.body || "").trim()
    : "";
  const capped = rawLast.slice(0, 2000);

  if (labels.includes("scrip-setup-failed")) {
    return { outcome: "failed", message: capped || "Setup failed." };
  }
  if (
    labels.includes("scrip-setup-nopicks") ||
    capped.startsWith("Your settings are saved.") ||
    /opened\s+\*\*0\*\*\s+pick\(s\)/i.test(capped)
  ) {
    return {
      outcome: "nopicks",
      message:
        capped ||
        "Your settings are saved. The first daily run opened 0 picks. Check your Actions tab for details.",
    };
  }
  return { outcome: "success", message: capped || "Setup complete!" };
}

/**
 * Orchestrate setup-issue polling and 60-second pick confirmation (T29).
 */
export async function runSetupPollingFlow({
  client,
  setupNum,
  isStillActive = () => true,
  onStatus = () => {},
  sleepFn,
  nowFn,
  isHiddenFn,
  onPause,
}) {
  const setupPoll = await pollWithClock({
    intervalMs: 5000,
    maxMs: 480_000,
    isStillActive,
    sleepFn,
    nowFn,
    isHiddenFn,
    onPause,
    onTick: ({ elapsedMs, showActionsLink, isSlow }) => {
      onStatus({ phase: "setup", elapsedMs, showActionsLink, isSlow });
    },
    checkFn: async () => {
      const issue = await client.fetchIssue(setupNum);
      return issue?.state === "closed" ? issue : null;
    },
  });

  if (setupPoll.paused) return { outcome: "paused" };
  if (!setupPoll.value) return { outcome: "timed_out" };

  const comments = await client.fetchIssueComments(setupNum).catch(() => []);
  const classified = classifySetupOutcome(setupPoll.value, comments);
  if (classified.outcome === "failed" || classified.outcome === "nopicks") {
    return classified;
  }

  // Success: 60-second confirmation poll (immediate first check)
  const pickPoll = await pollWithClock({
    intervalMs: 4000,
    maxMs: 60_000,
    isStillActive,
    sleepFn,
    nowFn,
    isHiddenFn,
    onPause,
    onTick: ({ elapsedMs }) => {
      onStatus({ phase: "confirm", elapsedMs, showActionsLink: true, isSlow: false });
    },
    checkFn: async () => {
      const picks = await client.fetchOpenIssuesByLabel("pick");
      return Array.isArray(picks) && picks.length > 0 ? picks : null;
    },
  });

  if (pickPoll.paused) return { outcome: "paused" };
  if (pickPoll.value) {
    return { outcome: "success", message: classified.message, picks: pickPoll.value };
  }
  return {
    outcome: "nopicks",
    message:
      "Your settings are saved, but no pick issues appeared within 60 seconds. " +
      "Check your Actions tab or open Scrip to see if they arrive shortly.",
  };
}

/**
 * Re-verify via fresh GET /repos (cache: no-store) that the repo is still private (T35).
 * @param {{fetchRepoFresh: () => Promise<any>}} client
 * @returns {Promise<{ok: true} | {ok: false, code: string}>}
 */
export async function verifyRepoStillPrivate(client) {
  try {
    const info = await client.fetchRepoFresh();
    if (info && info.private === true) {
      return { ok: true };
    }
    if (info && info.private === false) {
      return { ok: false, code: "repo_public" };
    }
    return { ok: false, code: "repo_not_found" };
  } catch (err) {
    if (err && err.status === 401) return { ok: false, code: "token_rejected" };
    if (err && err.status === 404) return { ok: false, code: "repo_not_found" };
    return { ok: false, code: "offline" };
  }
}
