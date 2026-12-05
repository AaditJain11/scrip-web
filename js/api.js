/** GitHub REST API client with ETag caching and strict token redaction (Section 7). */

import {
  API_BASE,
  GITHUB_API_VERSION,
  OWNER_LOGIN,
  isValidRepoName,
} from "./config.js";
import { formatIstEpochSeconds } from "./dates.js";

const ETAG_PREFIX = "scrip.etag.";

export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{status?: number, code?: string, resetAt?: string | null}} [meta]
   */
  constructor(message, { status = 0, code = "api_error", resetAt = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.resetAt = resetAt;
  }
}

/**
 * Strip any accidental token occurrence from error strings.
 * @param {string} text
 * @param {string | null | undefined} token
 * @returns {string}
 */
export function redactToken(text, token) {
  const str = String(text ?? "");
  if (!token) {
    return str;
  }
  return str.split(token).join("[REDACTED]");
}

function _cacheKey(url, accept) {
  return `${ETAG_PREFIX}${accept}::${url}`;
}

function _readCache(storage, key) {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && typeof parsed.etag === "string") {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function _writeCache(storage, key, entry) {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(key, JSON.stringify(entry));
  } catch {
    // Ignore sessionStorage quota errors safely.
  }
}

export class GitHubApiClient {
  /**
   * @param {{
   *   token: string,
   *   repo?: string,
   *   fetchFn?: typeof fetch,
   *   cacheStorage?: Storage | null,
   *   onUnauthorized?: () => void
   * }} options
   */
  constructor({
    token,
    repo = "",
    fetchFn = (...args) => globalThis.fetch(...args),
    cacheStorage = globalThis.sessionStorage ?? null,
    onUnauthorized = null,
  }) {
    this._token = String(token || "").trim();
    this.repo = repo;
    this._fetch = fetchFn;
    this._cache = cacheStorage;
    this._onUnauthorized = onUnauthorized;
  }

  /**
   * Perform a GitHub API request to https://api.github.com only.
   * @param {string} path
   * @param {{method?: string, accept?: string, body?: unknown, useCache?: boolean}} [opts]
   */
  async request(
    path,
    {
      method = "GET",
      accept = "application/vnd.github+json",
      body = undefined,
      useCache = true,
    } = {},
  ) {
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const url = `${API_BASE}${cleanPath}`;
    if (!url.startsWith(`${API_BASE}/`)) {
      throw new ApiError("Refused request outside https://api.github.com.", {
        code: "invalid_host",
      });
    }

    const headers = {
      Authorization: `Bearer ${this._token}`,
      Accept: accept,
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
    };

    const isGet = method.toUpperCase() === "GET";
    const cKey = _cacheKey(url, accept);
    const cached = isGet && useCache ? _readCache(this._cache, cKey) : null;
    if (cached?.etag) {
      headers["If-None-Match"] = cached.etag;
    }

    const init = { method: method.toUpperCase(), headers };
    if (!useCache) {
      init.cache = "no-store";
    }
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    let resp;
    try {
      resp = await this._fetch(url, init);
    } catch (err) {
      const safeDetail = redactToken(err?.message || "Network error", this._token);
      throw new ApiError(`Network error: ${safeDetail}. Please retry.`, {
        status: 0,
        code: "network",
      });
    }

    if (resp.status === 304 && cached) {
      return { status: 200, data: cached.data, fromCache: true };
    }

    if (resp.status === 401) {
      if (typeof this._onUnauthorized === "function") {
        this._onUnauthorized();
      }
      throw new ApiError("Token rejected or expired. Sign in again.", {
        status: 401,
        code: "unauthorized",
      });
    }

    if (resp.status === 403) {
      const remaining = resp.headers?.get?.("x-ratelimit-remaining");
      const resetRaw = resp.headers?.get?.("x-ratelimit-reset");
      if (remaining === "0") {
        const resetAt = resetRaw ? formatIstEpochSeconds(Number(resetRaw)) : "soon";
        throw new ApiError(`GitHub API rate limit reached. Resets at ${resetAt}.`, {
          status: 403,
          code: "rate_limited",
          resetAt,
        });
      }
      throw new ApiError(
        "Access forbidden (HTTP 403). Check token repository access and permissions.",
        { status: 403, code: "forbidden" },
      );
    }

    if (resp.status === 404) {
      const target = this.repo || cleanPath;
      throw new ApiError(`Not found (HTTP 404). Check repository name: ${target}.`, {
        status: 404,
        code: "not_found",
      });
    }

    if (!resp.ok) {
      throw new ApiError(
        redactToken(`GitHub API error (HTTP ${resp.status}).`, this._token),
        { status: resp.status, code: "http_error" },
      );
    }

    const isRaw = accept.includes("raw");
    const data = isRaw ? await resp.text() : await resp.json();

    if (isGet && useCache) {
      const etag = resp.headers?.get?.("etag");
      if (etag) {
        _writeCache(this._cache, cKey, { etag, data });
      }
    }

    return { status: resp.status, data, fromCache: false };
  }

  /**
   * Fetch up to 3 pages of issues labeled `pick` (skipping pull requests per Section 7).
   */
  async fetchPickIssues() {
    const all = [];
    for (let page = 1; page <= 3; page += 1) {
      const path = `/repos/${this.repo}/issues?labels=pick&state=all&per_page=100&sort=created&direction=desc&page=${page}`;
      const res = await this.request(path);
      if (!Array.isArray(res.data)) {
        break;
      }
      for (const item of res.data) {
        if (item && typeof item === "object" && !("pull_request" in item)) {
          all.push(item);
        }
      }
      if (res.data.length < 100) {
        break;
      }
    }
    return all;
  }

  /**
   * Fetch raw JSON file from repository contents; returns null on 404.
   * @param {string} filePath
   */
  async fetchRawJson(filePath) {
    const clean = filePath.replace(/^\/+/, "");
    try {
      const res = await this.request(`/repos/${this.repo}/contents/${clean}`, {
        accept: "application/vnd.github.raw+json",
      });
      return JSON.parse(String(res.data || "null"));
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  /**
   * Fetch raw text file from repository contents; returns null on 404.
   * @param {string} filePath
   */
  async fetchRawText(filePath) {
    const clean = filePath.replace(/^\/+/, "");
    try {
      const res = await this.request(`/repos/${this.repo}/contents/${clean}`, {
        accept: "application/vnd.github.raw+json",
      });
      return String(res.data || "");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  /**
   * W4: Post a comment to an issue (the only write operation in Scrip Web).
   * @param {number} issueNumber
   * @param {string} body
   */
  async postIssueComment(issueNumber, body) {
    const res = await this.request(`/repos/${this.repo}/issues/${issueNumber}/comments`, {
      method: "POST",
      body: { body },
      useCache: false,
    });
    return res.data;
  }

  /**
   * Fetch comments on an issue fresh (bypassing ETag cache for polling).
   * @param {number} issueNumber
   */
  async fetchIssueComments(issueNumber) {
    const res = await this.request(
      `/repos/${this.repo}/issues/${issueNumber}/comments?per_page=100`,
      { useCache: false },
    );
    return Array.isArray(res.data) ? res.data : [];
  }

  /**
   * List files in a repo directory (e.g. "notes" or "runs"); returns [] on 404.
   * @param {string} dirPath
   */
  async fetchDirectory(dirPath) {
    const clean = dirPath.replace(/^\/+/, "");
    try {
      const res = await this.request(`/repos/${this.repo}/contents/${clean}`);
      return Array.isArray(res.data) ? res.data : [];
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return [];
      }
      throw err;
    }
  }

  /**
   * Fetch the newest issue labeled `scrip` (Section 7 & 6.4), or null if none exists.
   */
  async fetchNewestScripIssue() {
    const res = await this.request(
      `/repos/${this.repo}/issues?labels=scrip&state=all&per_page=10&sort=created&direction=desc`,
      { useCache: false },
    );
    if (!Array.isArray(res.data)) {
      return null;
    }
    const found = res.data.find((item) => item && typeof item === "object" && !("pull_request" in item));
    return found || null;
  }
}

/**
 * Run the exact 4 read-only checks required by SETUP (Section 6.1, W3, W11, W12).
 * Never stores the token and never writes/posts to GitHub.
 * @param {{
 *   repo: string,
 *   token: string,
 *   fetchFn?: typeof fetch
 * }} params
 */
export async function testConnection({ repo, token, fetchFn }) {
  const cleanRepo = String(repo || "").trim();
  const cleanToken = String(token || "").trim();
  const checks = [
    { id: "user", label: "Account check (GET /user)", ok: false, detail: "" },
    { id: "repo", label: `Repository reachable (${cleanRepo})`, ok: false, detail: "" },
    { id: "contents", label: "Contents read (profile.yaml)", ok: false, detail: "" },
    { id: "issues", label: "Issues read (issues?per_page=1)", ok: false, detail: "" },
  ];

  if (!isValidRepoName(cleanRepo)) {
    checks[1].detail = `Repo must match ${OWNER_LOGIN}/<name>.`;
    return { ok: false, checks };
  }
  if (!cleanToken) {
    checks[0].detail = "Enter a fine-grained token first.";
    return { ok: false, checks };
  }

  const client = new GitHubApiClient({
    token: cleanToken,
    repo: cleanRepo,
    fetchFn,
    cacheStorage: null,
  });

  // Check 1: GET /user (must match OWNER_LOGIN)
  try {
    const res = await client.request("/user", { useCache: false });
    const login = res.data?.login;
    if (login === OWNER_LOGIN) {
      checks[0].ok = true;
      checks[0].detail = `Signed in as ${OWNER_LOGIN}.`;
    } else {
      checks[0].detail = `Token belongs to "${login || "unknown"}", expected ${OWNER_LOGIN}.`;
    }
  } catch (err) {
    checks[0].detail = redactToken(err.message, cleanToken);
  }

  // Check 2: GET /repos/{repo}
  try {
    const res = await client.request(`/repos/${cleanRepo}`, { useCache: false });
    if (res.data && typeof res.data.full_name === "string") {
      checks[1].ok = true;
      checks[1].detail = `Connected to ${res.data.full_name}.`;
    } else {
      checks[1].detail = "Unexpected repository response shape.";
    }
  } catch (err) {
    checks[1].detail = redactToken(err.message, cleanToken);
  }

  // Check 3: GET /repos/{repo}/contents/profile.yaml
  try {
    const res = await client.request(`/repos/${cleanRepo}/contents/profile.yaml`, {
      useCache: false,
    });
    if (res.data && typeof res.data.name === "string") {
      checks[2].ok = true;
      checks[2].detail = "Contents: Read-only confirmed.";
    } else {
      checks[2].detail = "Could not read profile.yaml.";
    }
  } catch (err) {
    checks[2].detail = redactToken(err.message, cleanToken);
  }

  // Check 4: GET /repos/{repo}/issues?per_page=1
  try {
    const res = await client.request(`/repos/${cleanRepo}/issues?per_page=1`, {
      useCache: false,
    });
    if (Array.isArray(res.data)) {
      checks[3].ok = true;
      checks[3].detail = "Issues read access confirmed.";
    } else {
      checks[3].detail = "Unexpected issues response shape.";
    }
  } catch (err) {
    checks[3].detail = redactToken(err.message, cleanToken);
  }

  return { ok: checks.every((c) => c.ok), checks };
}
