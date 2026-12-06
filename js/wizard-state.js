/** Guided setup wizard state machine, persistence, contract parsing, and Section 8.4 error classifier. */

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

export const WIZARD_STEPS = Object.freeze([
  "welcome",
  "step1",
  "step2",
  "step3",
  "step4",
  "step5",
  "done",
]);

const CHECK_BLOCK_RE = /<!--\s*scrip:check\s+(\{[\s\S]*?\})\s*-->/;

/**
 * Default blank wizard state.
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
    preset: "india",
    topics: [...ALL_TOPICS],
    regionMix: "india_heavy",
    level: "curious generalist",
    interests: "",
    timezone: "Asia/Kolkata",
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
    const merged = { ...base, ...parsed };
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
  if (repoState.signedIn && repoState.repoPrivate) {
    if (repoState.checkPassed || saved?.checkPassed) {
      return "step5";
    }
    if (saved?.step === "step5") {
      return "step5";
    }
    return "step4";
  }
  if (saved && WIZARD_STEPS.includes(saved.step)) {
    return saved.step;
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

/**
 * Validate Step 5 form fields and build the exact setup issue matching contracts/setup_issue.json.
 * @param {{
 *   preset: string,
 *   topics: string[],
 *   regionMix: string,
 *   interests: string,
 *   level: string,
 *   timezone: string,
 *   extraSources?: Array<{url: string, region: string, tier: string}>
 * }} form
 * @returns {{ok: true, issue: {title: string, labels: string[], body: string}, payload: object} | {ok: false, errors: string[]}}
 */
export function buildSetupIssuePayload(form) {
  const errors = [];
  const validPresets = ["india", "global", "blank"];
  const validMixes = ["india_heavy", "balanced", "global_heavy"];
  const validLevels = ["learning the basics", "curious generalist", "experienced"];

  if (!validPresets.includes(form.preset)) {
    errors.push("Choose a starting preset.");
  }
  const cleanTopics = Array.isArray(form.topics)
    ? [...new Set(form.topics.filter((t) => ALL_TOPICS.includes(t)))]
    : [];
  if (cleanTopics.length < 3) {
    errors.push("Select at least 3 topics.");
  }
  if (!validMixes.includes(form.regionMix)) {
    errors.push("Choose a region mix.");
  }
  if (!validLevels.includes(form.level)) {
    errors.push("Choose a reading level.");
  }
  const cleanInterests = String(form.interests || "").trim();
  if (cleanInterests.length > 200) {
    errors.push("Interests must be 200 characters or fewer.");
  }
  const tz = String(form.timezone || "").trim();
  if (!tz) {
    errors.push("Enter a valid timezone.");
  } else {
    try {
      Intl.DateTimeFormat("en-US", { timeZone: tz });
    } catch {
      errors.push(`Unknown timezone: ${tz}`);
    }
  }

  const extras = Array.isArray(form.extraSources) ? form.extraSources : [];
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
