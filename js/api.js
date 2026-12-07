/** GitHub REST API client with ETag caching and strict token redaction (Section 7). */

import {
  API_BASE,
  GITHUB_API_VERSION,
  isValidRepoForUser,
  isValidRepoName,
} from "./config.js";
import { COPY } from "./copy.js";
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
  /**
   * Create a GitHub issue (used by wizard Step 4 [scrip-check] and Step 5 [scrip-setup]).
   * @param {{title: string, body: string, labels?: string[]}} params
   */
  async createIssue({ title, body, labels = [] }) {
    const res = await this.request(`/repos/${this.repo}/issues`, {
      method: "POST",
      body: { title, body, labels },
      useCache: false,
    });
    return res.data;
  }

  /**
   * Fetch a single issue fresh (bypassing ETag cache for polling).
   * @param {number} issueNumber
   */
  /**
   * Fetch repo metadata fresh (cache: no-store) to re-verify private status (T35).
   */
  async fetchRepoFresh() {
    const res = await this.request(`/repos/${this.repo}`, { useCache: false });
    return res.data || null;
  }

  async fetchIssue(issueNumber) {
    const res = await this.request(`/repos/${this.repo}/issues/${issueNumber}`, {
      useCache: false,
    });
    return res.data;
  }

  /**
   * Fetch open issues with a specific label (e.g. "scrip-error", "scrip-update").
   * @param {string} label
   */
  async fetchOpenIssuesByLabel(label) {
    const encoded = encodeURIComponent(label);
    const res = await this.request(
      `/repos/${this.repo}/issues?labels=${encoded}&state=open&per_page=10&sort=created&direction=desc`,
      { useCache: false },
    );
    if (!Array.isArray(res.data)) {
      return [];
    }
    return res.data.filter((item) => item && typeof item === "object" && !("pull_request" in item));
  }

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
    { id: "user", label: "Key belongs to repo owner", ok: false, detail: "", code: null },
    { id: "repo", label: "Repo exists and key can reach it", ok: false, detail: "", code: null },
    { id: "private", label: "Repo is private", ok: false, detail: "", code: null },
    { id: "contents", label: "Key can read repo files", ok: false, detail: "", code: null },
    { id: "issues", label: "Key can read issues", ok: false, detail: "", code: null },
  ];

  if (!isValidRepoName(cleanRepo)) {
    checks[1].detail = COPY.errors.repoNotFound.message;
    checks[1].code = "repo_not_found";
    return { ok: false, checks, login: null, repoInfo: null };
  }
  if (!cleanToken) {
    checks[0].detail = "Enter a fine-grained access key first.";
    checks[0].code = "token_rejected";
    return { ok: false, checks, login: null, repoInfo: null };
  }

  const client = new GitHubApiClient({
    token: cleanToken,
    repo: cleanRepo,
    fetchFn,
    cacheStorage: null,
  });

  // 1. GET /user (S14: repo must start with <login>/)
  let login = null;
  try {
    const res = await client.request("/user", { useCache: false });
    login = res.data?.login || null;
    if (login && isValidRepoForUser(cleanRepo, login)) {
      checks[0].ok = true;
      checks[0].detail = `Signed in as ${login}.`;
    } else {
      checks[0].detail = COPY.errors.wrongUser.message;
      checks[0].code = "wrong_user";
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      checks[0].detail = COPY.errors.tokenRejected.message;
      checks[0].code = "token_rejected";
    } else if (err instanceof ApiError && err.code === "network_error") {
      checks[0].detail = COPY.errors.offline.message;
      checks[0].code = "offline";
    } else {
      checks[0].detail = redactToken(err.message, cleanToken);
      checks[0].code = "token_rejected";
    }
  }

  // 2 & 3. GET /repos/{repo} (exists, personal user account, and private — S4, S5)
  let repoInfo = null;
  try {
    const res = await client.request(`/repos/${cleanRepo}`, { useCache: false });
    repoInfo = res.data || null;
    const ownerType = repoInfo?.owner?.type;
    if (ownerType === "Organization") {
      checks[1].detail = COPY.errors.repoOrgOwned.message;
      checks[1].code = "repo_org_owned";
    } else if (repoInfo && typeof repoInfo.full_name === "string") {
      checks[1].ok = true;
      checks[1].detail = `Connected to ${repoInfo.full_name}.`;
    } else {
      checks[1].detail = COPY.errors.repoNotFound.message;
      checks[1].code = "repo_not_found";
    }

    if (repoInfo && repoInfo.private === true) {
      checks[2].ok = true;
      checks[2].detail = "Repository is private.";
    } else if (repoInfo && repoInfo.private === false) {
      checks[2].detail = COPY.errors.repoPublic.message;
      checks[2].code = "repo_public";
    } else {
      checks[2].detail = "Could not verify repository visibility.";
      checks[2].code = "repo_not_found";
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      checks[1].detail = login
        ? COPY.errors.tokenCannotSeeRepo.message
        : COPY.errors.repoNotFound.message;
      checks[1].code = login ? "token_cannot_see_repo" : "repo_not_found";
      checks[2].detail = "Could not verify privacy until the repo is reachable.";
      checks[2].code = checks[1].code;
    } else if (err instanceof ApiError && err.status === 403) {
      checks[1].detail = COPY.errors.tokenCannotSeeRepo.message;
      checks[1].code = "token_cannot_see_repo";
      checks[2].detail = COPY.errors.tokenCannotSeeRepo.message;
      checks[2].code = "token_cannot_see_repo";
    } else {
      checks[1].detail = redactToken(err.message, cleanToken);
      checks[2].detail = "Could not verify repository visibility.";
    }
  }

  // 4. GET /repos/{repo}/contents/profile.yaml
  try {
    const res = await client.request(`/repos/${cleanRepo}/contents/profile.yaml`, {
      useCache: false,
    });
    if (res.data && typeof res.data.name === "string") {
      checks[3].ok = true;
      checks[3].detail = "Contents read access confirmed.";
    } else {
      checks[3].detail = "Could not read profile.yaml.";
    }
  } catch (err) {
    checks[3].detail = redactToken(err.message, cleanToken);
  }

  // 5. GET /repos/{repo}/issues?per_page=1
  try {
    const res = await client.request(`/repos/${cleanRepo}/issues?per_page=1`, {
      useCache: false,
    });
    if (Array.isArray(res.data)) {
      checks[4].ok = true;
      checks[4].detail = "Issues read access confirmed.";
    } else {
      checks[4].detail = "Unexpected issues response shape.";
    }
  } catch (err) {
    checks[4].detail = redactToken(err.message, cleanToken);
  }

  return { ok: checks.every((c) => c.ok), checks, login, repoInfo };
}
