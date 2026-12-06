/** SETUP screen (Section 6.1, W3, W5, W11, W12). */

import { testConnection } from "../api.js";
import { getRepo, saveCredentials } from "../auth.js";
import { OWNER_LOGIN, isValidRepoName } from "../config.js";

function _el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/**
 * Render the SETUP screen into container using textContent only (no innerHTML).
 * @param {HTMLElement} container
 * @param {{onSignedIn: () => void, showToast: (msg: string) => void}} callbacks
 */
export function renderSetupScreen(container, { onSignedIn, showToast }) {
  container.replaceChildren();

  const header = _el("div");
  header.append(_el("p", "eyebrow", "ONE-WEEK TEST INTERFACE"));
  header.append(_el("h1", "page-title", "Setup"));
  header.append(
    _el(
      "p",
      "muted",
      "Connect your private Scrip repository with a 14-day fine-grained GitHub token.",
    ),
  );
  container.append(header);

  // Security warning banner (Section 4, item 8)
  const warnCard = _el("section", "card card-blue");
  warnCard.setAttribute("aria-label", "Token security notice");
  warnCard.append(_el("p", "eyebrow", "SECURITY NOTICE"));
  warnCard.append(
    _el(
      "p",
      "",
      "Anyone who gets this token can read your private notes and post to your issues. Use a 14-day token.",
    ),
  );
  container.append(warnCard);

  // Credentials card
  const formCard = _el("section", "card");
  formCard.setAttribute("aria-label", "GitHub connection settings");

  const repoField = _el("div", "field");
  const repoLabel = _el("label", "field-label", "Private Scrip Repo");
  repoLabel.setAttribute("for", "setup-repo");
  const repoInput = _el("input", "input input-mono");
  repoInput.id = "setup-repo";
  repoInput.type = "text";
  repoInput.autocomplete = "off";
  repoInput.spellcheck = false;
  repoInput.value = getRepo();
  const repoErr = _el("p", "field-error hidden");
  repoErr.id = "setup-repo-error";
  repoField.append(repoLabel, repoInput, repoErr);

  const tokenField = _el("div", "field");
  const tokenLabel = _el("label", "field-label", "Fine-Grained GitHub Token");
  tokenLabel.setAttribute("for", "setup-token");
  const tokenInput = _el("input", "input input-mono");
  tokenInput.id = "setup-token";
  tokenInput.type = "password";
  tokenInput.autocomplete = "off";
  tokenInput.placeholder = "github_pat_...";
  tokenField.append(tokenLabel, tokenInput);

  const rememberRow = _el("label", "checkbox-row");
  const rememberBox = document.createElement("input");
  rememberBox.id = "setup-remember";
  rememberBox.type = "checkbox";
  rememberBox.checked = true;
  rememberRow.append(rememberBox, _el("span", "", "Remember on this device"));

  const btnRow = _el("div", "btn-row");
  const testBtn = _el("button", "btn btn-yellow", "Test Connection");
  testBtn.type = "button";
  const saveBtn = _el("button", "btn btn-primary", "Save & Continue");
  saveBtn.type = "button";
  saveBtn.disabled = true;
  btnRow.append(testBtn, saveBtn);

  const checkList = _el("ul", "check-list hidden");
  checkList.setAttribute("aria-live", "polite");

  formCard.append(repoField, tokenField, rememberRow, btnRow, checkList);
  container.append(formCard);

  // Token creation guide (W3)
  const guideCard = _el("section", "card card-yellow");
  guideCard.setAttribute("aria-label", "How to create your token");
  guideCard.append(_el("p", "eyebrow", "HOW TO CREATE A 14-DAY TOKEN (W3)"));
  const steps = _el("ol", "guide-list");
  const items = [
    "Open GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.",
    `Set Expiration to 14 days and Resource owner to ${OWNER_LOGIN}.`,
    `Under Repository access, choose "Only select repositories" and pick ${OWNER_LOGIN}/Scrip.`,
    "Under Repository permissions, set: Issues = Read and write, Contents = Read-only, Metadata = Read-only (no other permissions).",
    "Copy the generated token and paste it above, then click TEST CONNECTION.",
  ];
  for (const text of items) {
    steps.append(_el("li", "", text));
  }
  guideCard.append(steps);
  container.append(guideCard);

  // In-memory state only until SAVE & CONTINUE (W11)
  let verifiedRepo = null;
  let verifiedToken = null;

  function _invalidateVerification() {
    verifiedRepo = null;
    verifiedToken = null;
    saveBtn.disabled = true;
  }

  function _validateRepoField() {
    const val = repoInput.value.trim();
    if (!isValidRepoName(val)) {
      repoErr.textContent = `Repo must match ${OWNER_LOGIN}/<repo-name>.`;
      repoErr.classList.remove("hidden");
      return false;
    }
    repoErr.textContent = "";
    repoErr.classList.add("hidden");
    return true;
  }

  repoInput.addEventListener("input", () => {
    _invalidateVerification();
    _validateRepoField();
  });
  tokenInput.addEventListener("input", _invalidateVerification);

  testBtn.addEventListener("click", async () => {
    _invalidateVerification();
    if (!_validateRepoField()) {
      return;
    }
    const repoVal = repoInput.value.trim();
    const tokenVal = tokenInput.value.trim();
    if (!tokenVal) {
      showToast("Paste your GitHub token first.");
      tokenInput.focus();
      return;
    }

    testBtn.disabled = true;
    testBtn.textContent = "Testing...";
    checkList.replaceChildren();
    checkList.classList.remove("hidden");

    try {
      const result = await testConnection({ repo: repoVal, token: tokenVal });
      for (const chk of result.checks) {
        const li = _el("li", `check-item ${chk.ok ? "is-pass" : "is-fail"}`);
        const left = _el("div");
        left.append(_el("strong", "", chk.label));
        if (chk.detail) {
          left.append(_el("div", "muted", chk.detail));
        }
        const badge = _el("span", "check-status", chk.ok ? "PASS" : "FAIL");
        li.append(left, badge);
        checkList.append(li);
      }

      if (result.ok) {
        verifiedRepo = repoVal;
        verifiedToken = tokenVal;
        saveBtn.disabled = false;
        showToast("All 4 checks passed. Click Save & Continue.");
      } else {
        showToast("One or more connection checks failed.");
      }
    } finally {
      testBtn.disabled = false;
      testBtn.textContent = "Test Connection";
    }
  });

  saveBtn.addEventListener("click", () => {
    if (!verifiedRepo || !verifiedToken) {
      return;
    }
    saveCredentials({
      repo: verifiedRepo,
      token: verifiedToken,
      remember: rememberBox.checked,
    });
    tokenInput.value = "";
    verifiedToken = null;
    showToast("Saved. Opening Today.");
    onSignedIn();
  });
}
