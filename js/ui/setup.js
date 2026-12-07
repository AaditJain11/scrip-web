/** SETUP screen, multi-device hand-off (#connect), Delivery Time card, and #expired screen (S48, S53–S62). */

import { GitHubApiClient, testConnection } from "../api.js";
import { getRepo, getToken, isSignedIn, saveCredentials } from "../auth.js";
import { safeHttpsUrl } from "../config.js";
import { COPY } from "../copy.js";
import { localTimeToUtcCron, parseDailyWorkflowCron, utcCronToLocalHHMM } from "../cron.js";
import {
  HANDOFF_TTL_MS,
  buildLink,
  createAttemptTracker,
  decryptToken,
  encryptToken,
  generateCode,
  isWebCryptoAvailable,
  parseFragment,
} from "../handoff.js";
import {
  DEFAULT_KEY_LIFETIME,
  TOKEN_SETTINGS_URL,
  VALID_KEY_LIFETIMES,
  buildDailyWorkflowEditUrl,
  buildPreFilledTokenUrl,
} from "../links.js";
import { extractOwnerFromRepo } from "../wizard-state.js";

function _el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function _formatCountdown(ms) {
  const secs = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(secs / 60);
  const s = String(secs % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function _renderDeliveryTimeCard(repo, token, showToast) {
  const card = _el("section", "card card-teal delivery-card");
  card.append(_el("p", "eyebrow", COPY.deliveryTime.eyebrow));
  card.append(_el("h2", "section-title", COPY.deliveryTime.title));

  let defaultTz = "UTC";
  try {
    defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone || defaultTz;
  } catch {
    // Keep UTC fallback (T17)
  }

  const currentLine = _el("p", "mono", "Current schedule: reading daily.yml...");
  currentLine.setAttribute("aria-live", "polite");
  card.append(currentLine);

  const row = _el("div", "delivery-controls");
  const timeInput = _el("input", "text-input");
  timeInput.type = "time";
  timeInput.value = "07:00";
  timeInput.setAttribute("aria-label", "Preferred local delivery time");

  const tzInput = _el("input", "text-input");
  tzInput.type = "text";
  tzInput.value = defaultTz;
  tzInput.setAttribute("aria-label", "IANA timezone");
  row.append(timeInput, tzInput);
  card.append(row);

  const cronBox = _el("div", "delivery-output mono");
  const explainP = _el("p", "delivery-explain");
  const dstP = _el("p", "mono delivery-dst", COPY.deliveryTime.note);
  card.append(cronBox, explainP, dstP);

  let fetchedCron = null;

  function updateCurrentDisplay() {
    const tz = tzInput.value.trim() || "UTC";
    if (!fetchedCron) return;
    if (!fetchedCron.ok) {
      currentLine.textContent = "Current schedule: custom schedule";
      return;
    }
    try {
      const localHHMM = utcCronToLocalHHMM(fetchedCron.hour, fetchedCron.minute, tz);
      currentLine.textContent = `Current schedule: ${localHHMM} in ${tz} (cron: "${fetchedCron.cron}")`;
    } catch {
      currentLine.textContent = `Current schedule: cron "${fetchedCron.cron}" (UTC)`;
    }
  }

  if (token && repo) {
    const api = new GitHubApiClient({ token, repo });
    api
      .fetchRawText(".github/workflows/daily.yml")
      .then((yamlText) => {
        if (!yamlText) {
          currentLine.textContent = "Current schedule: daily.yml not found";
          return;
        }
        fetchedCron = parseDailyWorkflowCron(yamlText);
        updateCurrentDisplay();
      })
      .catch(() => {
        currentLine.textContent = "Current schedule: unavailable";
      });
  } else {
    currentLine.textContent = "Current schedule: default 01:27 UTC";
  }

  function updateCron() {
    const [hh, mm] = (timeInput.value || "07:00").split(":").map(Number);
    try {
      const res = localTimeToUtcCron(hh, mm, tzInput.value.trim() || "UTC");
      cronBox.textContent = `cron: "${res.cron}"`;
      explainP.textContent = res.explanation;
    } catch (err) {
      cronBox.textContent = "Invalid time or timezone";
      explainP.textContent = err.message;
    }
    updateCurrentDisplay();
  }
  timeInput.addEventListener("input", updateCron);
  tzInput.addEventListener("input", updateCron);
  updateCron();

  const btnRow = _el("div", "btn-row");
  const copyBtn = _el("button", "btn", "Copy cron line");
  copyBtn.type = "button";
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(cronBox.textContent || "");
      showToast("Copied cron line");
    } catch {
      showToast(cronBox.textContent || "");
    }
  });
  btnRow.append(copyBtn);

  const editUrl = buildDailyWorkflowEditUrl(repo);
  if (editUrl) {
    const a = _el("a", "btn btn-primary", COPY.deliveryTime.editBtn);
    a.href = editUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    btnRow.append(a);
  }
  card.append(btnRow);
  return card;
}

/**
 * Signed-in SETUP card: "Use Scrip on another device" (S58, S59, S61).
 */
function _renderHandoffCard(repo, token, showToast) {
  const card = _el("section", "card card-yellow handoff-card");
  card.append(_el("p", "eyebrow", "MULTI-DEVICE SIGN-IN"));
  card.append(_el("h2", "section-title", COPY.handoff.cardTitle));

  if (!isWebCryptoAvailable()) {
    card.append(_el("p", "", COPY.handoff.cryptoUnavailable));
    return card;
  }

  const scopeP = _el("p", "", `${COPY.handoff.honestScope} `);
  const tokLink = _el("a", "inline-link", COPY.handoff.tokenSettingsLabel);
  tokLink.href = TOKEN_SETTINGS_URL;
  tokLink.target = "_blank";
  tokLink.rel = "noopener noreferrer";
  scopeP.append(tokLink);
  card.append(scopeP);

  const slot = _el("div", "handoff-slot");
  slot.setAttribute("aria-live", "polite");
  card.append(slot);

  let activeLink = "";
  let activeCode = "";
  let countdownTimer = null;

  function clearHandoff() {
    activeLink = "";
    activeCode = "";
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    slot.replaceChildren();
    renderIdle();
  }

  function renderIdle() {
    const createBtn = _el("button", "btn btn-primary", COPY.handoff.createBtn);
    createBtn.type = "button";
    createBtn.addEventListener("click", async () => {
      createBtn.disabled = true;
      slot.replaceChildren(_el("p", "mono", "Encrypting your hand-off link..."));
      try {
        const api = new GitHubApiClient({ token, repo, cacheStorage: null });
        const userRes = await api.request("/user", { useCache: false });
        const login = String(userRes.data?.login || extractOwnerFromRepo(repo));
        activeCode = generateCode();
        const nowMs = Date.now();
        const blob = await encryptToken({
          token,
          repo,
          login,
          code: activeCode,
          nowMs,
        });
        activeLink = buildLink(blob);
        renderActive(nowMs + HANDOFF_TTL_MS);
      } catch {
        activeLink = "";
        activeCode = "";
        slot.replaceChildren(
          _el("p", "wizard-error-msg", "Could not create a hand-off link right now. Try again."),
        );
        const retryBtn = _el("button", "btn", COPY.handoff.createBtn);
        retryBtn.type = "button";
        retryBtn.addEventListener("click", clearHandoff);
        slot.append(retryBtn);
      }
    });
    slot.replaceChildren(createBtn);
  }

  function renderActive(expiresAtMs) {
    slot.replaceChildren();

    const warnBox = _el("p", "wizard-error-msg", COPY.handoff.warning);
    slot.append(warnBox);

    // Link (with Copy button)
    const linkLabel = _el("label", "field-label", "One-time encrypted link");
    linkLabel.setAttribute("for", "handoff-link-out");
    const linkInput = _el("input", "text-input mono");
    linkInput.id = "handoff-link-out";
    linkInput.type = "text";
    linkInput.readOnly = true;
    linkInput.value = activeLink;

    const copyLinkBtn = _el("button", "btn btn-primary", "Copy link");
    copyLinkBtn.type = "button";
    copyLinkBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(activeLink);
        showToast("Copied encrypted link.");
      } catch {
        showToast("Select and copy the link above.");
      }
    });
    slot.append(linkLabel, linkInput, copyLinkBtn);

    // Code displayed LARGE with NO copy button (S58)
    slot.append(_el("p", "eyebrow", "CODE (READ ALOUD OR SEND SEPARATELY — NO COPY BUTTON)"));
    const codeBox = _el("div", "handoff-code-display mono", activeCode);
    slot.append(codeBox);

    const timerP = _el(
      "p",
      "mono handoff-countdown",
      `Expires in ${_formatCountdown(expiresAtMs - Date.now())}`,
    );
    slot.append(timerP);

    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(() => {
      const rem = expiresAtMs - Date.now();
      if (rem <= 0) {
        clearHandoff();
        showToast("Hand-off link expired and cleared.");
      } else {
        timerP.textContent = `Expires in ${_formatCountdown(rem)}`;
      }
    }, 1000);

    const doneBtn = _el("button", "btn", COPY.handoff.doneBtn);
    doneBtn.type = "button";
    doneBtn.addEventListener("click", () => {
      clearHandoff();
      showToast("Cleared hand-off link and code from memory.");
    });
    slot.append(doneBtn);
  }

  renderIdle();
  return card;
}

/**
 * Paste field card: "Have a link from another device?" (S56).
 */
function _renderPasteLinkCard(onBlobReady, showToast) {
  const card = _el("section", "card handoff-paste-card");
  card.append(_el("p", "eyebrow", "SECOND DEVICE"));
  card.append(_el("h2", "section-title", COPY.handoff.pasteLabel));
  if (!isWebCryptoAvailable()) {
    card.append(_el("p", "", COPY.handoff.cryptoUnavailable));
    return card;
  }
  const input = _el("input", "text-input");
  input.type = "text";
  input.placeholder = COPY.handoff.pastePlaceholder;
  input.autocomplete = "off";
  input.setAttribute("aria-label", COPY.handoff.pasteLabel);

  const errP = _el("p", "wizard-error-fix");
  const openBtn = _el("button", "btn btn-yellow", "Continue with link");
  openBtn.type = "button";
  openBtn.addEventListener("click", () => {
    const blob = parseFragment(input.value);
    if (!blob) {
      errP.textContent = "Paste a valid #connect= link from your other device.";
      return;
    }
    input.value = "";
    errP.textContent = "";
    if (showToast) showToast("Link loaded. Enter your 10-character code.");
    onBlobReady(blob);
  });

  const row = _el("div", "handoff-paste-row");
  row.append(input, openBtn);
  card.append(row, errP);
  return card;
}

/**
 * New-device code entry screen (S56, S57): keeps blob in memory only, enforces 5-attempt cap.
 */
export function renderConnectScreen(container, { blob, onConnected, onCancel, showToast }) {
  container.replaceChildren();
  const card = _el("section", "card setup-card");
  card.append(_el("p", "eyebrow", "CONNECT THIS DEVICE"));
  card.append(_el("h1", "setup-title", "Enter your hand-off code"));

  if (!isWebCryptoAvailable()) {
    card.append(_el("p", "", COPY.handoff.cryptoUnavailable));
    const backBtn = _el("button", "btn", "Back");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => onCancel());
    card.append(backBtn);
    container.append(card);
    return;
  }

  card.append(
    _el("p", "", "Type the 10-character code shown on your other device (spaces and hyphens are optional)."),
  );

  const codeField = _el("div", "field-group");
  const codeLabel = _el("label", "field-label", "Hand-off code");
  codeLabel.setAttribute("for", "connect-code");
  const codeInput = _el("input", "text-input mono");
  codeInput.id = "connect-code";
  codeInput.type = "text";
  codeInput.placeholder = "XXXXX-XXXXX";
  codeInput.autocomplete = "off";
  codeField.append(codeLabel, codeInput);

  const rememberWrap = _el("label", "checkbox-row");
  const rememberBox = _el("input");
  rememberBox.type = "checkbox";
  rememberBox.checked = true;
  rememberWrap.append(rememberBox, document.createTextNode(" Remember on this device"));

  const statusSlot = _el("div", "setup-status");
  statusSlot.setAttribute("aria-live", "polite");

  const tracker = createAttemptTracker();
  const connectBtn = _el("button", "btn btn-primary", "Connect");
  connectBtn.type = "button";
  const cancelBtn = _el("button", "btn", "Cancel");
  cancelBtn.type = "button";
  cancelBtn.addEventListener("click", () => {
    codeInput.value = "";
    onCancel();
  });

  connectBtn.addEventListener("click", async () => {
    if (tracker.isLocked()) {
      statusSlot.replaceChildren(_el("p", "wizard-error-msg", COPY.handoff.locked));
      connectBtn.disabled = true;
      return;
    }

    connectBtn.disabled = true;
    statusSlot.replaceChildren(_el("p", "mono", "Decrypting and verifying your repo..."));

    const dec = await decryptToken({ blob, code: codeInput.value });
    if (!dec.ok) {
      if (dec.errorCode === "wrong_code") {
        tracker.recordFailure();
        if (tracker.isLocked()) {
          statusSlot.replaceChildren(_el("p", "wizard-error-msg", COPY.handoff.locked));
          connectBtn.disabled = true;
          return;
        }
        statusSlot.replaceChildren(
          _el("p", "wizard-error-msg", `${COPY.handoff.wrongCode} (${tracker.remaining()} tries left)`),
        );
      } else {
        statusSlot.replaceChildren(_el("p", "wizard-error-msg", dec.message));
      }
      connectBtn.disabled = false;
      return;
    }

    const { token, repo, login } = dec.payload;
    const conn = await testConnection({ repo, token });
    if (!conn.ok || !conn.login || conn.login.toLowerCase() !== login.toLowerCase()) {
      const failing = conn.checks.find((c) => !c.ok);
      const errMsg =
        conn.login && conn.login.toLowerCase() !== login.toLowerCase()
          ? COPY.errors.wrongUser.message
          : failing?.detail || "Could not verify your private repository.";
      statusSlot.replaceChildren(_el("p", "wizard-error-msg", errMsg));
      connectBtn.disabled = false;
      return;
    }

    saveCredentials({ repo, token, remember: rememberBox.checked });
    codeInput.value = "";
    showToast("Connected! Loading Today...");
    onConnected();
  });

  const btnRow = _el("div", "btn-row");
  btnRow.append(connectBtn, cancelBtn);
  card.append(codeField, rememberWrap, btnRow, statusSlot);
  container.append(card);
}

export function renderSetupScreen(
  container,
  { onSignedIn, onStartWizard, onOpenConnectBlob, showToast },
) {
  container.replaceChildren();

  const card = _el("section", "card setup-card");
  card.append(_el("p", "eyebrow", "CONNECT TO YOUR PRIVATE SCRIP REPO"));
  card.append(_el("h1", "setup-title", "Sign in to Scrip Web"));
  card.append(
    _el("p", "mono", "Use a fine-grained access key with Issues (read/write) and Contents (read-only)."),
  );

  if (onStartWizard && !isSignedIn()) {
    const wizRow = _el("div", "btn-row setup-wizard-cta");
    const wizBtn = _el("button", "btn btn-yellow", "New to Scrip? Start guided setup");
    wizBtn.type = "button";
    wizBtn.addEventListener("click", () => onStartWizard());
    wizRow.append(wizBtn);
    card.append(wizRow);
  }

  const repoGroup = _el("div", "field-group");
  const repoLabel = _el("label", "field-label", "Repository (username/name)");
  repoLabel.setAttribute("for", "setup-repo");
  const repoInput = _el("input", "text-input");
  repoInput.id = "setup-repo";
  repoInput.type = "text";
  repoInput.placeholder = "yourname/scrip";
  repoInput.value = getRepo() || "";
  repoInput.autocomplete = "off";
  repoGroup.append(repoLabel, repoInput);

  const tokenGroup = _el("div", "field-group");
  const tokenLabel = _el("label", "field-label", "GitHub Fine-Grained Access Key");
  tokenLabel.setAttribute("for", "setup-token");
  const tokenInput = _el("input", "text-input");
  tokenInput.id = "setup-token";
  tokenInput.type = "password";
  tokenInput.placeholder = "Paste a new access key";
  // S61: never pre-fill or display the stored raw token
  tokenInput.value = "";
  tokenInput.autocomplete = "off";
  tokenGroup.append(tokenLabel, tokenInput);

  const rememberWrap = _el("label", "checkbox-row");
  const rememberBox = _el("input");
  rememberBox.type = "checkbox";
  rememberBox.checked = true;
  rememberWrap.append(rememberBox, document.createTextNode(" Remember on this device"));

  const statusSlot = _el("div", "setup-status");
  statusSlot.setAttribute("aria-live", "polite");
  let lastCheckPassed = false;

  const btnRow = _el("div", "btn-row");
  const testBtn = _el("button", "btn btn-yellow", "Test Connection");
  testBtn.type = "button";
  const saveBtn = _el("button", "btn btn-primary", "Save & Continue");
  saveBtn.type = "button";
  saveBtn.disabled = true;

  async function runTest() {
    testBtn.disabled = true;
    saveBtn.disabled = true;
    statusSlot.replaceChildren(_el("p", "mono", "Testing connection..."));
    const res = await testConnection({
      repo: repoInput.value.trim(),
      token: tokenInput.value.trim(),
    });
    testBtn.disabled = false;
    lastCheckPassed = res.ok;
    saveBtn.disabled = !res.ok;

    const ul = _el("ul", "check-list");
    for (const chk of res.checks) {
      const li = _el("li", chk.ok ? "check-row is-ok" : "check-row is-fail");
      li.append(_el("span", "check-badge", chk.ok ? "PASS" : "FAIL"));
      const body = _el("div", "check-body");
      body.append(_el("strong", "", chk.label));
      body.append(_el("p", "", chk.detail));
      li.append(body);
      ul.append(li);
    }
    statusSlot.replaceChildren(ul);
  }

  testBtn.addEventListener("click", runTest);
  saveBtn.addEventListener("click", () => {
    if (!lastCheckPassed) return;
    saveCredentials({
      repo: repoInput.value.trim(),
      token: tokenInput.value.trim(),
      remember: rememberBox.checked,
    });
    tokenInput.value = "";
    showToast(COPY.handoff.passwordManagerHint);
    onSignedIn();
  });

  btnRow.append(testBtn, saveBtn);
  card.append(repoGroup, tokenGroup, rememberWrap, btnRow, statusSlot);
  container.append(card);

  if (onOpenConnectBlob) {
    container.append(_renderPasteLinkCard(onOpenConnectBlob, showToast));
  }

  const currentRepo = getRepo();
  const currentToken = getToken();
  if (currentRepo && currentToken) {
    container.append(_renderHandoffCard(currentRepo, currentToken, showToast));
    container.append(_renderDeliveryTimeCard(currentRepo, currentToken, showToast));
  }
}

export function renderExpiredKeyScreen(container, { onBackToSignIn }) {
  container.replaceChildren();
  const card = _el("section", "card card-yellow setup-card");
  card.append(_el("p", "eyebrow", COPY.expiredKey.eyebrow));
  card.append(_el("h1", "setup-title", COPY.expiredKey.title));
  card.append(_el("p", "", COPY.expiredKey.desc));

  const username = extractOwnerFromRepo(getRepo());
  let chosenDays = DEFAULT_KEY_LIFETIME;

  const lifeWrap = _el("div", "field-group");
  const lifeLabel = _el("label", "field-label", "Key lifetime");
  lifeLabel.setAttribute("for", "expired-lifetime");
  const lifeSel = _el("select", "text-input");
  lifeSel.id = "expired-lifetime";
  for (const days of VALID_KEY_LIFETIMES) {
    const o = _el("option", "", `${days} days${days === DEFAULT_KEY_LIFETIME ? " (recommended)" : ""}`);
    o.value = String(days);
    o.selected = days === chosenDays;
    lifeSel.append(o);
  }
  const lifeNote = _el("p", "mono wizard-note", COPY.handoff.lifetimeNote(chosenDays));
  lifeWrap.append(lifeLabel, lifeSel, lifeNote);
  card.append(lifeWrap);

  const row = _el("div", "btn-row");
  const createLink = _el("a", "btn btn-primary", COPY.expiredKey.createBtn);
  createLink.href = safeHttpsUrl(buildPreFilledTokenUrl(username, chosenDays)) || TOKEN_SETTINGS_URL;
  createLink.target = "_blank";
  createLink.rel = "noopener noreferrer";

  lifeSel.addEventListener("change", () => {
    chosenDays = Number(lifeSel.value) || DEFAULT_KEY_LIFETIME;
    lifeNote.textContent = COPY.handoff.lifetimeNote(chosenDays);
    createLink.href =
      safeHttpsUrl(buildPreFilledTokenUrl(username, chosenDays)) || TOKEN_SETTINGS_URL;
  });

  const backBtn = _el("button", "btn", COPY.expiredKey.signInBtn);
  backBtn.type = "button";
  backBtn.addEventListener("click", () => onBackToSignIn());
  row.append(createLink, backBtn);
  card.append(row);
  container.append(card);
}
