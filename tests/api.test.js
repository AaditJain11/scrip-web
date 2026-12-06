import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, GitHubApiClient, testConnection } from "../js/api.js";
import { GITHUB_API_VERSION } from "../js/config.js";

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function makeResponse({ status = 200, jsonData = null, textData = "", headers = {} }) {
  const hMap = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k) => hMap.get(k.toLowerCase()) ?? null },
    async json() {
      return jsonData;
    },
    async text() {
      return textData;
    },
  };
}

test("GitHubApiClient sends required headers and reuses ETag cache on 304", async () => {
  const calls = [];
  const token = "github_pat_SUPER_SECRET_TOKEN";
  const cache = makeMemoryStorage();

  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    if (calls.length === 1) {
      return makeResponse({
        status: 200,
        jsonData: { login: "AaditJain11" },
        headers: { ETag: '"abc123"' },
      });
    }
    return makeResponse({ status: 304 });
  };

  const client = new GitHubApiClient({ token, repo: "AaditJain11/Scrip", fetchFn, cacheStorage: cache });
  const r1 = await client.request("/user");
  assert.equal(r1.fromCache, false);
  assert.equal(r1.data.login, "AaditJain11");
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${token}`);
  assert.equal(calls[0].init.headers.Accept, "application/vnd.github+json");
  assert.equal(calls[0].init.headers["X-GitHub-Api-Version"], GITHUB_API_VERSION);
  assert.ok(!calls[0].url.includes(token));

  const r2 = await client.request("/user");
  assert.equal(r2.fromCache, true);
  assert.equal(r2.data.login, "AaditJain11");
  assert.equal(calls[1].init.headers["If-None-Match"], '"abc123"');
});

test("GitHubApiClient handles 401, 403 rate limit, 404, and network errors without leaking token", async () => {
  const token = "github_pat_LEAK_GUARD_999";
  let unauthCalled = false;

  const c401 = new GitHubApiClient({
    token,
    repo: "AaditJain11/Scrip",
    cacheStorage: null,
    onUnauthorized: () => {
      unauthCalled = true;
    },
    fetchFn: async () => makeResponse({ status: 401 }),
  });
  await assert.rejects(
    () => c401.request("/user"),
    (err) => err instanceof ApiError && err.status === 401 && !err.message.includes(token),
  );
  assert.equal(unauthCalled, true);

  const resetEpoch = Math.floor(Date.parse("2026-12-05T06:00:00Z") / 1000);
  const c403 = new GitHubApiClient({
    token,
    repo: "AaditJain11/Scrip",
    cacheStorage: null,
    fetchFn: async () =>
      makeResponse({
        status: 403,
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(resetEpoch) },
      }),
  });
  await assert.rejects(
    () => c403.request("/user"),
    (err) =>
      err instanceof ApiError &&
      err.code === "rate_limited" &&
      err.message.includes("05 Dec 2026, 11:30 IST") &&
      !err.message.includes(token),
  );

  const c404 = new GitHubApiClient({
    token,
    repo: "AaditJain11/Scrip",
    cacheStorage: null,
    fetchFn: async () => makeResponse({ status: 404 }),
  });
  await assert.rejects(
    () => c404.request("/repos/AaditJain11/Scrip"),
    (err) =>
      err instanceof ApiError &&
      err.status === 404 &&
      err.message.includes("AaditJain11/Scrip") &&
      !err.message.includes(token),
  );

  const cNet = new GitHubApiClient({
    token,
    repo: "AaditJain11/Scrip",
    cacheStorage: null,
    fetchFn: async () => {
      throw new TypeError(`fetch failed with ${token}`);
    },
  });
  await assert.rejects(
    () => cNet.request("/user"),
    (err) =>
      err instanceof ApiError &&
      err.code === "network" &&
      !err.message.includes(token) &&
      err.message.includes("[REDACTED]"),
  );
});

test("testConnection passes for good owner token and fails cleanly for wrong owner or missing Issues permission", async () => {
  const okFetch = async (url) => {
    if (url.endsWith("/user")) return makeResponse({ status: 200, jsonData: { login: "AaditJain11" } });
    if (url.endsWith("/repos/AaditJain11/Scrip")) {
      return makeResponse({ status: 200, jsonData: { full_name: "AaditJain11/Scrip", private: true, owner: { type: "User" } } });
    }
    if (url.endsWith("/contents/profile.yaml")) {
      return makeResponse({ status: 200, jsonData: { name: "profile.yaml" } });
    }
    if (url.includes("/issues?per_page=1")) {
      return makeResponse({ status: 200, jsonData: [] });
    }
    return makeResponse({ status: 404 });
  };

  const good = await testConnection({ repo: "AaditJain11/Scrip", token: "pat_ok", fetchFn: okFetch });
  assert.equal(good.ok, true);
  assert.equal(good.checks.filter((c) => c.ok).length, 5);

  const wrongOwner = await testConnection({
    repo: "AaditJain11/Scrip",
    token: "pat_wrong",
    fetchFn: async (url) => {
      if (url.endsWith("/user")) return makeResponse({ status: 200, jsonData: { login: "SomeoneElse" } });
      return okFetch(url);
    },
  });
  assert.equal(wrongOwner.ok, false);
  assert.equal(wrongOwner.checks[0].ok, false);
  assert.equal(wrongOwner.checks[0].code, "wrong_user");

  const noIssues = await testConnection({
    repo: "AaditJain11/Scrip",
    token: "pat_no_issues",
    fetchFn: async (url) => {
      if (url.includes("/issues?per_page=1")) return makeResponse({ status: 403 });
      return okFetch(url);
    },
  });
  assert.equal(noIssues.ok, false);
  assert.equal(noIssues.checks[4].ok, false);
});

test("GitHubApiClient sets cache: no-store when useCache is false (polling freshness)", async () => {
  const seen = [];
  const client = new GitHubApiClient({
    token: "pat_ok",
    repo: "AaditJain11/Scrip",
    cacheStorage: null,
    fetchFn: async (url, init) => {
      seen.push(init.cache);
      return makeResponse({ status: 200, jsonData: [] });
    },
  });
  await client.fetchIssueComments(9);
  assert.equal(seen[0], "no-store");
});

test("testConnection blocks public repos (S5) and organization-owned repos (S4)", async () => {
  const pubFetch = async (url) => {
    if (url.endsWith("/user")) return makeResponse({ status: 200, jsonData: { login: "example-user" } });
    if (url.endsWith("/repos/example-user/scrip")) {
      return makeResponse({
        status: 200,
        jsonData: { full_name: "example-user/scrip", private: false, owner: { type: "User" } },
      });
    }
    if (url.includes("/contents/profile.yaml")) return makeResponse({ status: 200, jsonData: { name: "profile.yaml" } });
    return makeResponse({ status: 200, jsonData: [] });
  };
  const pubRes = await testConnection({ repo: "example-user/scrip", token: "tok", fetchFn: pubFetch });
  assert.equal(pubRes.ok, false);
  assert.equal(pubRes.checks[2].ok, false);
  assert.equal(pubRes.checks[2].code, "repo_public");

  const orgFetch = async (url) => {
    if (url.endsWith("/user")) return makeResponse({ status: 200, jsonData: { login: "my-org" } });
    if (url.endsWith("/repos/my-org/scrip")) {
      return makeResponse({
        status: 200,
        jsonData: { full_name: "my-org/scrip", private: true, owner: { type: "Organization" } },
      });
    }
    if (url.includes("/contents/profile.yaml")) return makeResponse({ status: 200, jsonData: { name: "profile.yaml" } });
    return makeResponse({ status: 200, jsonData: [] });
  };
  const orgRes = await testConnection({ repo: "my-org/scrip", token: "tok", fetchFn: orgFetch });
  assert.equal(orgRes.ok, false);
  assert.equal(orgRes.checks[1].ok, false);
  assert.equal(orgRes.checks[1].code, "repo_org_owned");
});
