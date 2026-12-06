/** SETUP screen: manual sign-in, guided setup shortcut, Change delivery time card (S11), and #expired screen (Section 9). */

import { testConnection } from "../api.js";
import { getRepo, getToken, isSignedIn, saveCredentials } from "../auth.js";
import { COPY } from "../copy.js";
import { localTimeToUtcCron } from "../cron.js";
import { safeHttpsUrl } from "../config.js";
import { buildDailyWorkflowEditUrl, buildPreFilledTokenUrl } from "../urls.js";
import { extractOwnerFromRepo } from "../wizard-state.js";

function _el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function _renderDeliveryTimeCard(repo, showToast) {
  const card = _el("section", "card card-teal delivery-card");
  card.append(_el("p", "eyebrow", COPY.deliveryTime.eyebrow));
  card.append(_el("h2", "section-title", COPY.deliveryTime.title));

  let defaultTz = "Asia/Kolkata";
  try {
    defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone || defaultTz;
  } catch {
    // Keep default
  }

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
 * Render the #setup screen (manual sign-in + guided wizard link + Change delivery time card).
 * @param {HTMLElement} container
 * @param {{onSignedIn: () => void, onStartWizard?: () => void, showToast: (msg: string) => void}} callbacks
 */
export function renderSetupScreen(container, { onSignedIn, onStartWizard, showToast }) {
  container.replaceChildren();

  const card = _el("section", "card setup-card");
  card.append(_el("p", "eyebrow", "CONNECT TO YOUR PRIVATE SCRIP REPO"));
  card.append(_el("h1", "setup-title", "Sign in to Scrip Web"));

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
  tokenInput.placeholder = "github_pat_...";
  tokenInput.value = getToken() || "";
  tokenInput.autocomplete = "off";
  tokenGroup.append(tokenLabel, tokenInput);

  const rememberWrap = _el("label", "checkbox-row");
  const rememberBox = _el("input");
  rememberBox.type = "checkbox";
  rememberBox.checked = true;
  rememberWrap.append(rememberBox, document.createTextNode(" Remember on this device"));

  const statusSlot = _el("div", "setup-status");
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
    showToast("Saved credentials.");
    onSignedIn();
  });

  btnRow.append(testBtn, saveBtn);
  card.append(repoGroup, tokenGroup, rememberWrap, btnRow, statusSlot);
  container.append(card);

  // Section 9 / S11: Change delivery time card when a valid repo is known
  const currentRepo = getRepo();
  if (currentRepo) {
    container.append(_renderDeliveryTimeCard(currentRepo, showToast));
  }
}

/**
 * Section 9: Expired key screen (#expired).
 * @param {HTMLElement} container
 * @param {{onBackToSignIn: () => void}} callbacks
 */
export function renderExpiredKeyScreen(container, { onBackToSignIn }) {
  container.replaceChildren();
  const card = _el("section", "card card-yellow setup-card");
  card.append(_el("p", "eyebrow", COPY.expiredKey.eyebrow));
  card.append(_el("h1", "setup-title", COPY.expiredKey.title));
  card.append(_el("p", "", COPY.expiredKey.desc));

  const username = extractOwnerFromRepo(getRepo());
  const tokenUrl = safeHttpsUrl(buildPreFilledTokenUrl(username));
  const row = _el("div", "btn-row");
  if (tokenUrl) {
    const a = _el("a", "btn btn-primary", COPY.expiredKey.createBtn);
    a.href = tokenUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    row.append(a);
  }
  const backBtn = _el("button", "btn", COPY.expiredKey.signInBtn);
  backBtn.type = "button";
  backBtn.addEventListener("click", () => onBackToSignIn());
  row.append(backBtn);
  card.append(row);
  container.append(card);
}
