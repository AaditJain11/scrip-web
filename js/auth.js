/** Token and repo credential storage (W5, W9, W12). */

import {
  DEFAULT_REPO,
  PAT_STORAGE_KEY,
  REPO_STORAGE_KEY,
  STORAGE_PREFIX,
  isValidRepoName,
} from "./config.js";

function _defaultStores() {
  return {
    local: globalThis.localStorage,
    session: globalThis.sessionStorage,
  };
}

/**
 * Read the stored PAT (prefers localStorage, falls back to sessionStorage).
 * @param {{local: Storage, session: Storage}} [stores]
 * @returns {string | null}
 */
export function getToken(stores = _defaultStores()) {
  const localVal = stores.local?.getItem(PAT_STORAGE_KEY);
  if (localVal) {
    return localVal;
  }
  const sessionVal = stores.session?.getItem(PAT_STORAGE_KEY);
  return sessionVal || null;
}

/**
 * Read the stored repo name, falling back to DEFAULT_REPO.
 * @param {{local: Storage, session: Storage}} [stores]
 * @returns {string}
 */
export function getRepo(stores = _defaultStores()) {
  const raw =
    stores.local?.getItem(REPO_STORAGE_KEY) ||
    stores.session?.getItem(REPO_STORAGE_KEY) ||
    DEFAULT_REPO;
  return isValidRepoName(raw) ? raw.trim() : DEFAULT_REPO;
}

/**
 * True when a non-empty token is currently stored.
 * @param {{local: Storage, session: Storage}} [stores]
 * @returns {boolean}
 */
export function isSignedIn(stores = _defaultStores()) {
  return Boolean(getToken(stores));
}

/**
 * Persist credentials according to W5:
 * - remember === true  -> localStorage (and clear from sessionStorage)
 * - remember === false -> sessionStorage (and clear from localStorage)
 * @param {{repo: string, token: string, remember: boolean}} params
 * @param {{local: Storage, session: Storage}} [stores]
 */
export function saveCredentials({ repo, token, remember }, stores = _defaultStores()) {
  const cleanRepo = String(repo || "").trim();
  const cleanToken = String(token || "").trim();
  if (!isValidRepoName(cleanRepo)) {
    throw new Error("Invalid repository name.");
  }
  if (!cleanToken) {
    throw new Error("Token is required.");
  }

  if (remember) {
    stores.local.setItem(PAT_STORAGE_KEY, cleanToken);
    stores.local.setItem(REPO_STORAGE_KEY, cleanRepo);
    stores.session.removeItem(PAT_STORAGE_KEY);
    stores.session.removeItem(REPO_STORAGE_KEY);
  } else {
    stores.session.setItem(PAT_STORAGE_KEY, cleanToken);
    stores.session.setItem(REPO_STORAGE_KEY, cleanRepo);
    stores.local.removeItem(PAT_STORAGE_KEY);
    stores.local.removeItem(REPO_STORAGE_KEY);
  }
}

function _removeScripKeys(store) {
  if (!store) {
    return;
  }
  const toDelete = [];
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i);
    if (typeof k === "string" && k.startsWith(STORAGE_PREFIX)) {
      toDelete.push(k);
    }
  }
  for (const k of toDelete) {
    store.removeItem(k);
  }
}

/**
 * W5: SIGN OUT deletes every scrip.* key from both localStorage and sessionStorage.
 * @param {{local: Storage, session: Storage}} [stores]
 */
export function signOut(stores = _defaultStores()) {
  _removeScripKeys(stores.local);
  _removeScripKeys(stores.session);
}
