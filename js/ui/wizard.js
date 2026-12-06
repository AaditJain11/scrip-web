/** Guided 5-step Setup Wizard (#start) — PRD Section 8.1–8.5. Zero innerHTML, strict CSP. */

import { ApiError, GitHubApiClient, testConnection } from "../api.js";
import { getRepo, getToken, isSignedIn, saveCredentials } from "../auth.js";
import { isValidRepoName, safeHttpsUrl } from "../config.js";
import { COPY } from "../copy.js";
import {
  AI_STUDIO_KEY_URL,
  GEMINI_TERMS_URL,
  TEMPLATE_README_URL,
  buildActionsUrl,
  buildPreFilledTokenUrl,
  buildRepoSettingsUrl,
  buildSecretsNewUrl,
  buildTemplateGenerateUrl,
} from "../urls.js";
import {
  ALL_TOPICS,
  buildSetupIssuePayload,
  classifyWizardError,
  deriveWizardStepFromState,
  extractOwnerFromRepo,
  loadWizardState,
  parseCheckComment,
  saveWizardState,
} from "../wizard-state.js";

function _el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function _extLink(className, label, rawUrl) {
  const safe = safeHttpsUrl(rawUrl);
  const a = _el("a", className, label);
  if (safe) {
    a.setAttribute("href", safe);
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener noreferrer");
  }
  return a;
}

function _renderProgress(stepNumber, total, timeLeft) {
  const wrap = _el("div", "wizard-progress");
  const meta = _el("div", "wizard-progress-meta");
  meta.append(_el("span", "eyebrow", `STEP ${stepNumber} OF ${total}`));
  meta.append(_el("span", "mono", timeLeft));
  wrap.append(meta);

  const dots = _el("div", "wizard-progress-steps");
  dots.setAttribute("aria-hidden", "true");
  for (let i = 1; i <= total; i += 1) {
    const seg = _el("span", i <= stepNumber ? "wizard-seg is-done" : "wizard-seg");
    dots.append(seg);
  }
  wrap.append(dots);
  return wrap;
}

function _renderStuckDrawer(items, advancedUrl) {
  const details = _el("details", "wizard-stuck");
  details.append(_el("summary", "wizard-stuck-summary", "Stuck? Common fixes"));
  const ul = _el("ul", "wizard-stuck-list");
  for (const text of items) {
    ul.append(_el("li", "", text));
  }
  details.append(ul);
  const adv = _extLink("wizard-adv-link", COPY.welcome.advancedLink, advancedUrl);
  details.append(adv);
  return details;
}

function _renderPrivacyBox() {
  const box = _el("div", "card card-teal wizard-privacy");
  const p1 = _el("p", "");
  p1.append(document.createTextNode(COPY.privacy.paragraph1Prefix));
  p1.append(_extLink("inline-link", COPY.privacy.termsLinkLabel, GEMINI_TERMS_URL));
  box.append(p1);
  box.append(_el("p", "", COPY.privacy.paragraph2));
  return box;
}

function _renderErrorCard(errInfo, { onRetry, extraLink = null } = {}) {
  const box = _el("div", "card card-pink wizard-error-box");
  box.setAttribute("role", "alert");
  box.append(_el("p", "wizard-error-msg", errInfo.message));
  box.append(_el("p", "wizard-error-fix", `Fix: ${errInfo.fix}`));
  const row = _el("div", "btn-row");
  if (extraLink) {
    row.append(extraLink);
  }
  if (onRetry) {
    const retryBtn = _el("button", "btn btn-primary", "Try again");
    retryBtn.type = "button";
    retryBtn.addEventListener("click", onRetry);
    row.append(retryBtn);
  }
  if (row.childElementCount > 0) box.append(row);
  return box;
}

function _detectBrowserTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) return tz;
  } catch {
    // Fallback below
  }
  return "Asia/Kolkata";
}

function _sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Render the #start guided setup wizard screen.
 * @param {HTMLElement} container
 * @param {{
 *   onComplete: () => void,
 *   onSignInRoute: () => void,
 *   showToast: (msg: string) => void
 * }} callbacks
 */
export function renderWizardScreen(container, { onComplete, onSignInRoute, showToast }) {
  let state = loadWizardState();
  if (!state.timezone) {
    state.timezone = _detectBrowserTimezone();
  }
  if (isSignedIn() && !state.repo) {
    state.repo = getRepo();
    state.username = extractOwnerFromRepo(state.repo);
  }

  // Re-derive initial step from persisted state if already signed in
  if (state.step === "welcome" && isSignedIn() && state.repo) {
    state.step = deriveWizardStepFromState(state, {
      signedIn: true,
      repoPrivate: true,
      checkPassed: Boolean(state.checkPassed),
    });
    saveWizardState(state);
  }

  let activePollId = 0;

  function setState(patch) {
    state = { ...state, ...patch };
    saveWizardState(state);
    render();
  }

  function renderWelcome(root) {
    const card = _el("section", "card wizard-card");
    card.append(_el("p", "eyebrow", COPY.welcome.eyebrow));
    card.append(_el("h1", "wizard-title", COPY.welcome.title));
    for (const line of COPY.welcome.lines) {
      card.append(_el("p", "wizard-lead", line));
    }
    card.append(_el("p", "mono wizard-needs", COPY.welcome.needs));

    const actions = _el("div", "btn-row wizard-actions");
    const startBtn = _el("button", "btn btn-primary", COPY.welcome.startBtn);
    startBtn.type = "button";
    startBtn.addEventListener("click", () => setState({ step: "step1" }));

    const signInBtn = _el("button", "btn", COPY.welcome.signInLink);
    signInBtn.type = "button";
    signInBtn.addEventListener("click", () => onSignInRoute());
    actions.append(startBtn, signInBtn);
    card.append(actions);

    card.append(_renderPrivacyBox());
    card.append(_extLink("wizard-adv-link", COPY.welcome.advancedLink, TEMPLATE_README_URL));
    root.append(card);
  }

  function renderStep1(root) {
    const spec = COPY.steps[0];
    const card = _el("section", "card wizard-card");
    card.append(_renderProgress(spec.number, spec.total, spec.timeLeft));
    card.append(_el("h1", "wizard-title", spec.title));
    card.append(_el("p", "wizard-lead", spec.intro));

    const ol = _el("ol", "wizard-steps-list");
    for (const item of spec.instructions) {
      ol.append(_el("li", "", item));
    }
    card.append(ol);

    const openRow = _el("div", "btn-row");
    openRow.append(_extLink("btn btn-yellow", spec.openBtn, buildTemplateGenerateUrl()));
    card.append(openRow);

    const fieldWrap = _el("div", "field-group");
    const label = _el("label", "field-label", spec.repoLabel);
    label.setAttribute("for", "wiz-repo");
    const input = _el("input", "text-input");
    input.id = "wiz-repo";
    input.type = "text";
    input.placeholder = spec.repoPlaceholder;
    input.value = state.repo || "";
    input.autocomplete = "off";
    fieldWrap.append(label, input);
    card.append(fieldWrap);

    const errSlot = _el("div", "wizard-error-slot");
    card.append(errSlot);

    const nav = _el("div", "btn-row wizard-nav-row");
    const backBtn = _el("button", "btn", "Back");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => setState({ step: "welcome" }));

    const nextBtn = _el("button", "btn btn-primary", spec.nextBtn);
    nextBtn.type = "button";
    nextBtn.addEventListener("click", () => {
      const val = input.value.trim();
      if (!isValidRepoName(val)) {
        errSlot.replaceChildren(
          _renderErrorCard({
            message: "Enter your repository as username/name (for example: alex/scrip).",
            fix: "Check the spelling and make sure there is one slash between your username and repo name.",
          }),
        );
        return;
      }
      setState({
        repo: val,
        username: extractOwnerFromRepo(val),
        step: "step2",
      });
    });
    nav.append(backBtn, nextBtn);
    card.append(nav);
    card.append(_renderStuckDrawer(spec.stuck, TEMPLATE_README_URL));
    root.append(card);
  }

  function renderStep2(root) {
    const spec = COPY.steps[1];
    const card = _el("section", "card wizard-card");
    card.append(_renderProgress(spec.number, spec.total, spec.timeLeft));
    card.append(_el("h1", "wizard-title", spec.title));
    card.append(_el("p", "wizard-lead", spec.intro));

    const actions = _el("div", "wizard-action-stack");
    actions.append(_extLink("btn btn-yellow", `1. ${spec.actions.getKeyBtn}`, AI_STUDIO_KEY_URL));

    const copyBtn = _el("button", "btn", `2. ${spec.actions.copyNameBtn}`);
    copyBtn.type = "button";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText("GEMINI_API_KEY");
        showToast("Copied GEMINI_API_KEY");
      } catch {
        showToast("Secret name: GEMINI_API_KEY");
      }
    });
    actions.append(copyBtn);

    const secretsUrl = buildSecretsNewUrl(state.repo);
    if (secretsUrl) {
      actions.append(_extLink("btn", `3. ${spec.actions.openSecretsBtn}`, secretsUrl));
    }
    card.append(actions);

    card.append(_el("p", "mono wizard-note", spec.honestLimit));

    const nav = _el("div", "btn-row wizard-nav-row");
    const backBtn = _el("button", "btn", "Back");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => setState({ step: "step1" }));

    const nextBtn = _el("button", "btn btn-primary", spec.nextBtn);
    nextBtn.type = "button";
    nextBtn.addEventListener("click", () => setState({ step: "step3" }));
    nav.append(backBtn, nextBtn);
    card.append(nav);
    card.append(_renderStuckDrawer(spec.stuck, TEMPLATE_README_URL));
    root.append(card);
  }

  function renderStep3(root) {
    const spec = COPY.steps[2];
    const card = _el("section", "card wizard-card");
    card.append(_renderProgress(spec.number, spec.total, spec.timeLeft));
    card.append(_el("h1", "wizard-title", spec.title));
    card.append(_el("p", "wizard-lead", spec.intro));

    const ol = _el("ol", "wizard-steps-list");
    for (const item of spec.instructions) {
      ol.append(_el("li", "", item));
    }
    card.append(ol);

    const createRow = _el("div", "btn-row");
    createRow.append(
      _extLink("btn btn-yellow", spec.createKeyBtn, buildPreFilledTokenUrl(state.username)),
    );
    card.append(createRow);

    const fieldWrap = _el("div", "field-group");
    const label = _el("label", "field-label", spec.tokenLabel);
    label.setAttribute("for", "wiz-token");
    const tokenInput = _el("input", "text-input");
    tokenInput.id = "wiz-token";
    tokenInput.type = "password";
    tokenInput.placeholder = "github_pat_...";
    tokenInput.value = getToken() || "";
    tokenInput.autocomplete = "off";
    fieldWrap.append(label, tokenInput);
    card.append(fieldWrap);

    const checkListSlot = _el("div", "wizard-checks-slot");
    card.append(checkListSlot);

    async function runLiveChecks() {
      const tokenVal = tokenInput.value.trim();
      checkListSlot.replaceChildren(_el("p", "mono", "Checking your access key and repo..."));
      const res = await testConnection({ repo: state.repo, token: tokenVal });

      const ul = _el("ul", "check-list");
      let blockingErrCode = null;
      for (const chk of res.checks) {
        const li = _el("li", chk.ok ? "check-row is-ok" : "check-row is-fail");
        li.append(_el("span", "check-badge", chk.ok ? "PASS" : "FAIL"));
        const body = _el("div", "check-body");
        body.append(_el("strong", "", chk.label));
        body.append(_el("p", "", chk.detail));
        li.append(body);
        ul.append(li);
        if (!chk.ok && !blockingErrCode && chk.code) {
          blockingErrCode = chk.code;
        }
      }
      checkListSlot.replaceChildren(ul);

      if (res.ok) {
        saveCredentials({ repo: state.repo, token: tokenVal, remember: true });
        showToast("Connected and verified private repo!");
        setState({ step: "step4", checkPassed: false });
        return;
      }

      if (blockingErrCode) {
        const errInfo = classifyWizardError(blockingErrCode);
        const settingsLink =
          blockingErrCode === "repo_public"
            ? _extLink("btn btn-yellow", "Open GitHub Settings", buildRepoSettingsUrl(state.repo))
            : null;
        checkListSlot.append(
          _renderErrorCard(errInfo, { onRetry: runLiveChecks, extraLink: settingsLink }),
        );
      }
    }

    const nav = _el("div", "btn-row wizard-nav-row");
    const backBtn = _el("button", "btn", "Back");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => setState({ step: "step2" }));

    const checkBtn = _el("button", "btn btn-primary", spec.checkBtn);
    checkBtn.type = "button";
    checkBtn.addEventListener("click", runLiveChecks);
    nav.append(backBtn, checkBtn);
    card.append(nav);
    card.append(_renderStuckDrawer(spec.stuck, TEMPLATE_README_URL));
    root.append(card);
  }

  function renderStep4(root) {
    const spec = COPY.steps[3];
    const card = _el("section", "card wizard-card");
    card.append(_renderProgress(spec.number, spec.total, spec.timeLeft));
    card.append(_el("h1", "wizard-title", spec.title));
    card.append(_el("p", "wizard-lead", spec.intro));

    const statusSlot = _el("div", "wizard-checks-slot");
    card.append(statusSlot);

    const nav = _el("div", "btn-row wizard-nav-row");
    const backBtn = _el("button", "btn", "Back");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => {
      activePollId += 1;
      setState({ step: "step3" });
    });

    const runBtn = _el("button", "btn btn-yellow", spec.runCheckBtn);
    runBtn.type = "button";

    const nextBtn = _el("button", "btn btn-primary", spec.nextBtn);
    nextBtn.type = "button";
    nextBtn.disabled = !state.checkPassed;
    nextBtn.addEventListener("click", () => {
      activePollId += 1;
      setState({ step: "step5" });
    });

    async function triggerSelfCheck() {
      const myPoll = ++activePollId;
      runBtn.disabled = true;
      nextBtn.disabled = true;
      statusSlot.replaceChildren(_el("p", "mono", "Opening self-check issue..."));

      const client = new GitHubApiClient({ token: getToken(), repo: state.repo });
      let issueNum = null;
      try {
        const created = await client.createIssue({
          title: "[scrip-check] Guided setup check",
          body: "Automated check started by Scrip Web guided setup.",
          labels: ["scrip-check"],
        });
        issueNum = created.number;
        saveWizardState({ ...state, checkIssueNumber: issueNum });
      } catch (err) {
        runBtn.disabled = false;
        const code =
          err instanceof ApiError && err.status === 403
            ? "token_cannot_write_issues"
            : err instanceof ApiError && err.status === 401
              ? "token_rejected"
              : "offline";
        statusSlot.replaceChildren(
          _renderErrorCard(classifyWizardError(code), { onRetry: triggerSelfCheck }),
        );
        return;
      }

      statusSlot.replaceChildren(_el("p", "mono", spec.polling));
      const deadline = Date.now() + 180_000; // 3 minutes, polling every 4 seconds
      let parsedResult = null;
      while (Date.now() < deadline && myPoll === activePollId) {
        await _sleep(4000);
        if (myPoll !== activePollId) return;
        try {
          const comments = await client.fetchIssueComments(issueNum);
          for (let i = comments.length - 1; i >= 0; i -= 1) {
            const parsed = parseCheckComment(comments[i]?.body || "");
            if (parsed) {
              parsedResult = parsed;
              break;
            }
          }
          if (parsedResult) break;
        } catch {
          // Keep polling on transient error
        }
      }

      if (myPoll !== activePollId) return;
      runBtn.disabled = false;
      runBtn.textContent = spec.retryBtn;

      if (!parsedResult) {
        const actionsLink = _extLink("btn", "Open Actions tab", buildActionsUrl(state.repo));
        statusSlot.replaceChildren(
          _renderErrorCard(classifyWizardError("timed_out"), {
            onRetry: triggerSelfCheck,
            extraLink: actionsLink,
          }),
        );
        return;
      }

      const ul = _el("ul", "check-list");
      for (const chk of parsedResult.checks) {
        const li = _el("li", chk.ok ? "check-row is-ok" : "check-row is-fail");
        li.append(_el("span", "check-badge", chk.ok ? "PASS" : "FAIL"));
        const body = _el("div", "check-body");
        body.append(_el("strong", "", chk.id));
        body.append(_el("p", "", chk.detail));
        if (!chk.ok && chk.fix) {
          body.append(_el("p", "wizard-error-fix", `Fix: ${chk.fix}`));
        }
        li.append(body);
        ul.append(li);
      }
      statusSlot.replaceChildren(ul);

      if (parsedResult.ok) {
        state = { ...state, checkPassed: true };
        saveWizardState(state);
        nextBtn.disabled = false;
        showToast("All blocking checks passed!");
      }
    }

    runBtn.addEventListener("click", triggerSelfCheck);
    nav.append(backBtn, runBtn, nextBtn);
    card.append(nav);
    card.append(_renderStuckDrawer(spec.stuck, TEMPLATE_README_URL));
    root.append(card);
  }

  function renderStep5(root) {
    const spec = COPY.steps[4];
    const card = _el("section", "card wizard-card");
    card.append(_renderProgress(spec.number, spec.total, spec.timeLeft));
    card.append(_el("h1", "wizard-title", spec.title));
    card.append(_el("p", "wizard-lead", spec.intro));

    // Preset cards
    card.append(_el("p", "eyebrow", "STARTING PRESET"));
    const presetRow = _el("div", "wizard-preset-grid");
    for (const pr of spec.presets) {
      const btn = _el("button", state.preset === pr.id ? "preset-card is-selected" : "preset-card");
      btn.type = "button";
      btn.append(_el("strong", "", pr.title));
      btn.append(_el("span", "preset-desc", pr.desc));
      btn.addEventListener("click", () => setState({ preset: pr.id, regionMix: pr.defaultMix }));
      presetRow.append(btn);
    }
    card.append(presetRow);

    // 13 Topic chips
    card.append(_el("p", "eyebrow", `TOPICS (${state.topics.length} SELECTED, MIN 3)`));
    const chipsWrap = _el("div", "wizard-topics-grid");
    for (const topic of ALL_TOPICS) {
      const active = state.topics.includes(topic);
      const chip = _el("button", active ? "topic-toggle is-active" : "topic-toggle", topic);
      chip.type = "button";
      chip.setAttribute("aria-pressed", active ? "true" : "false");
      chip.addEventListener("click", () => {
        const next = active ? state.topics.filter((t) => t !== topic) : [...state.topics, topic];
        setState({ topics: next });
      });
      chipsWrap.append(chip);
    }
    card.append(chipsWrap);

    // Region mix
    const mixWrap = _el("div", "field-group");
    const mixLabel = _el("label", "field-label", "Region mix");
    mixLabel.setAttribute("for", "wiz-mix");
    const mixSel = _el("select", "text-input");
    mixSel.id = "wiz-mix";
    for (const opt of spec.regionMixOptions) {
      const o = _el("option", "", opt.label);
      o.value = opt.id;
      o.selected = state.regionMix === opt.id;
      mixSel.append(o);
    }
    mixSel.addEventListener("change", () => setState({ regionMix: mixSel.value }));
    mixWrap.append(mixLabel, mixSel);
    card.append(mixWrap);

    // Level
    const lvlWrap = _el("div", "field-group");
    const lvlLabel = _el("label", "field-label", "Reading level");
    lvlLabel.setAttribute("for", "wiz-level");
    const lvlSel = _el("select", "text-input");
    lvlSel.id = "wiz-level";
    for (const opt of spec.levelOptions) {
      const o = _el("option", "", opt);
      o.value = opt;
      o.selected = state.level === opt;
      lvlSel.append(o);
    }
    lvlSel.addEventListener("change", () => setState({ level: lvlSel.value }));
    lvlWrap.append(lvlLabel, lvlSel);
    card.append(lvlWrap);

    // Interests (<= 200 chars)
    const intWrap = _el("div", "field-group");
    const intLabel = _el("label", "field-label", "Interests (optional, max 200 chars)");
    intLabel.setAttribute("for", "wiz-interests");
    const intInput = _el("input", "text-input");
    intInput.id = "wiz-interests";
    intInput.type = "text";
    intInput.maxLength = 200;
    intInput.placeholder = spec.interestsPlaceholder;
    intInput.value = state.interests || "";
    intInput.addEventListener("input", () => {
      state = { ...state, interests: intInput.value };
      saveWizardState(state);
    });
    intWrap.append(intLabel, intInput);
    card.append(intWrap);

    // Timezone
    const tzWrap = _el("div", "field-group");
    const tzLabel = _el("label", "field-label", "Timezone (IANA name)");
    tzLabel.setAttribute("for", "wiz-tz");
    const tzInput = _el("input", "text-input");
    tzInput.id = "wiz-tz";
    tzInput.type = "text";
    tzInput.value = state.timezone || _detectBrowserTimezone();
    tzInput.addEventListener("input", () => {
      state = { ...state, timezone: tzInput.value };
      saveWizardState(state);
    });
    tzWrap.append(tzLabel, tzInput);
    card.append(tzWrap);

    const statusSlot = _el("div", "wizard-checks-slot");
    card.append(statusSlot);

    const nav = _el("div", "btn-row wizard-nav-row");
    const backBtn = _el("button", "btn", "Back");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => {
      activePollId += 1;
      setState({ step: "step4" });
    });

    const startBtn = _el("button", "btn btn-primary", spec.startBtn);
    startBtn.type = "button";
    startBtn.addEventListener("click", async () => {
      const built = buildSetupIssuePayload({
        preset: state.preset,
        topics: state.topics,
        regionMix: state.regionMix,
        interests: intInput.value,
        level: state.level,
        timezone: tzInput.value,
        extraSources: state.extraSources || [],
      });
      if (!built.ok) {
        statusSlot.replaceChildren(
          _renderErrorCard({
            message: built.errors.join(" "),
            fix: "Adjust the highlighted choices above and press Start my Scrip again.",
          }),
        );
        return;
      }

      const myPoll = ++activePollId;
      startBtn.disabled = true;
      statusSlot.replaceChildren(_el("p", "mono", `${spec.progressApplying}...`));

      const client = new GitHubApiClient({ token: getToken(), repo: state.repo });
      let setupNum = null;
      try {
        const created = await client.createIssue(built.issue);
        setupNum = created.number;
        saveWizardState({ ...state, setupIssueNumber: setupNum });
      } catch (err) {
        startBtn.disabled = false;
        statusSlot.replaceChildren(
          _renderErrorCard(
            classifyWizardError(err instanceof ApiError && err.status === 403 ? "token_cannot_write_issues" : "offline"),
          ),
        );
        return;
      }

      statusSlot.replaceChildren(_el("p", "mono", `${spec.progressFetching}...`));
      const deadline = Date.now() + 300_000; // 5 minutes
      while (Date.now() < deadline && myPoll === activePollId) {
        await _sleep(5000);
        if (myPoll !== activePollId) return;
        try {
          const [issue, picks] = await Promise.all([
            client.fetchIssue(setupNum),
            client.fetchOpenIssuesByLabel("pick"),
          ]);
          const labels = (issue?.labels || []).map((l) => (typeof l === "string" ? l : l?.name));
          if (labels.includes("scrip-setup-failed")) {
            startBtn.disabled = false;
            const comments = await client.fetchIssueComments(setupNum);
            const lastBody = comments[comments.length - 1]?.body || "Setup failed.";
            statusSlot.replaceChildren(
              _renderErrorCard({
                message: lastBody,
                fix: "Fix the issues listed above and try again.",
              }),
            );
            return;
          }
          if (picks.length > 0 || issue?.state === "closed") {
            globalThis.localStorage?.setItem("scrip.tourPending", "1");
            setState({ step: "done" });
            onComplete();
            return;
          }
        } catch {
          // Continue polling
        }
      }

      if (myPoll !== activePollId) return;
      startBtn.disabled = false;
      const actionsLink = _extLink("btn", "Open Actions tab", buildActionsUrl(state.repo));
      statusSlot.replaceChildren(
        _renderErrorCard(classifyWizardError("timed_out"), { extraLink: actionsLink }),
      );
    });

    nav.append(backBtn, startBtn);
    card.append(nav);
    card.append(_renderStuckDrawer(spec.stuck, TEMPLATE_README_URL));
    root.append(card);
  }

  function render() {
    container.replaceChildren();
    const wrap = _el("div", "wizard-wrap");
    if (state.step === "welcome") renderWelcome(wrap);
    else if (state.step === "step1") renderStep1(wrap);
    else if (state.step === "step2") renderStep2(wrap);
    else if (state.step === "step3") renderStep3(wrap);
    else if (state.step === "step4") renderStep4(wrap);
    else renderStep5(wrap);
    container.append(wrap);
  }

  render();
}
