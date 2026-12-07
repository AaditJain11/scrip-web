/** Guided 6-step Multi-Track Setup Wizard (#start) — PRD Section 8, S41–S52, Tracks M3. Zero innerHTML, strict CSP. */

import { ApiError, GitHubApiClient, testConnection } from "../api.js";
import { getRepo, getToken, isSignedIn, saveCredentials } from "../auth.js";
import { isValidRepoName, safeHttpsUrl } from "../config.js";
import { COPY } from "../copy.js";
import {
  AI_STUDIO_KEY_URL,
  DEFAULT_KEY_LIFETIME,
  VALID_KEY_LIFETIMES,
  GEMINI_TERMS_URL,
  TEMPLATE_README_URL,
  buildActionsUrl,
  buildPreFilledTokenUrl,
  buildRepoSettingsUrl,
  buildSecretsNewUrl,
  buildTemplateGenerateUrl,
} from "../links.js";
import {
  TRACK_CATALOG,
  buildSetupIssuePayloadV2,
  classifyWizardError,
  computeTrackMix,
  deriveWizardStepFromState,
  estimateWeeklyPicks,
  extractOwnerFromRepo,
  loadWizardState,
  parseCheckComment,
  pollWithClock,
  runSetupPollingFlow,
  saveWizardState,
  verifyRepoStillPrivate,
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

function _formatElapsed(ms) {
  const secs = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(secs / 60);
  const s = String(secs % 60).padStart(2, "0");
  return `${m}:${s}`;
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
    dots.append(_el("span", i <= stepNumber ? "wizard-seg is-done" : "wizard-seg"));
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
  details.append(_extLink("wizard-adv-link", COPY.welcome.advancedLink, advancedUrl));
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
  if (extraLink) row.append(extraLink);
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
  return "UTC";
}

function _sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * S46 polling loop: shows elapsed time and pauses with a visible Resume button
 * if the tab stays hidden for more than 2 minutes.
 */
function _makePauseHandler(statusSlot) {
  return () =>
    new Promise((resolve) => {
      const box = _el("div", "card card-yellow");
      box.append(_el("p", "", "Polling paused while this tab was in the background."));
      const resumeBtn = _el("button", "btn btn-primary", "Resume");
      resumeBtn.type = "button";
      resumeBtn.addEventListener("click", () => resolve());
      box.append(resumeBtn);
      statusSlot.replaceChildren(box);
    });
}

async function _pollWithVisibility({
  intervalMs,
  maxMs,
  isStillActive,
  statusSlot,
  labelFn,
  checkFn,
}) {
  return pollWithClock({
    intervalMs,
    maxMs,
    isStillActive,
    checkFn,
    onPause: _makePauseHandler(statusSlot),
    onTick: ({ elapsedMs }) => {
      const elapsed = _formatElapsed(elapsedMs);
      const statusP = _el("p", "mono", `${labelFn()} (Elapsed: ${elapsed})`);
      statusP.setAttribute("aria-live", "polite");
      statusSlot.replaceChildren(statusP);
    },
  });
}

export function renderWizardScreen(container, { onComplete, onSignInRoute, showToast }) {
  let state = loadWizardState();
  if (!state.timezone) state.timezone = _detectBrowserTimezone();
  if (isSignedIn() && !state.repo) {
    state.repo = getRepo();
    state.username = extractOwnerFromRepo(state.repo);
  }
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
    for (const item of spec.instructions) ol.append(_el("li", "", item));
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

    // S51: honest limit that Step 1 cannot verify the repo yet
    card.append(_el("p", "mono wizard-note", spec.honestLimit));

    const errSlot = _el("div", "wizard-error-slot");
    errSlot.setAttribute("aria-live", "polite");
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
      setState({ repo: val, username: extractOwnerFromRepo(val), step: "step2" });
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
    for (const item of spec.instructions) ol.append(_el("li", "", item));
    card.append(ol);

    let chosenDays = VALID_KEY_LIFETIMES.includes(Number(state.keyLifetime))
      ? Number(state.keyLifetime)
      : DEFAULT_KEY_LIFETIME;
    const lifeWrap = _el("div", "field-group");
    const lifeLabel = _el("label", "field-label", "Key lifetime");
    lifeLabel.setAttribute("for", "wiz-key-lifetime");
    const lifeSel = _el("select", "text-input");
    lifeSel.id = "wiz-key-lifetime";
    for (const d of VALID_KEY_LIFETIMES) {
      const o = _el("option", "", `${d} days${d === DEFAULT_KEY_LIFETIME ? " (recommended)" : ""}`);
      o.value = String(d);
      o.selected = d === chosenDays;
      lifeSel.append(o);
    }
    const lifeNote = _el("p", "mono wizard-note", COPY.handoff.lifetimeNote(chosenDays));
    lifeWrap.append(lifeLabel, lifeSel, lifeNote);
    card.append(lifeWrap);

    const createRow = _el("div", "btn-row");
    const createLink = _extLink(
      "btn btn-yellow",
      spec.createKeyBtn,
      buildPreFilledTokenUrl(state.username, chosenDays),
    );
    createRow.append(createLink);
    card.append(createRow);

    lifeSel.addEventListener("change", () => {
      chosenDays = Number(lifeSel.value) || DEFAULT_KEY_LIFETIME;
      state = { ...state, keyLifetime: chosenDays };
      saveWizardState(state);
      lifeNote.textContent = COPY.handoff.lifetimeNote(chosenDays);
      const nextUrl = safeHttpsUrl(buildPreFilledTokenUrl(state.username, chosenDays));
      if (nextUrl) createLink.setAttribute("href", nextUrl);
    });

    const fieldWrap = _el("div", "field-group");
    const label = _el("label", "field-label", spec.tokenLabel);
    label.setAttribute("for", "wiz-token");
    const tokenInput = _el("input", "text-input");
    tokenInput.id = "wiz-token";
    tokenInput.type = "password";
    tokenInput.placeholder = "Paste your access key";
    tokenInput.value = "";
    tokenInput.autocomplete = "off";
    fieldWrap.append(label, tokenInput);
    card.append(fieldWrap);

    const checkListSlot = _el("div", "wizard-checks-slot");
    checkListSlot.setAttribute("aria-live", "polite");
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
        if (!chk.ok && !blockingErrCode && chk.code) blockingErrCode = chk.code;
      }
      checkListSlot.replaceChildren(ul);

      if (res.ok) {
        saveCredentials({ repo: state.repo, token: tokenVal, remember: true });
        showToast(COPY.handoff.passwordManagerHint);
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
    statusSlot.setAttribute("aria-live", "polite");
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
      setState({ step: "step5a" });
    });

    async function triggerSelfCheck() {
      const myPoll = ++activePollId;
      runBtn.disabled = true;
      nextBtn.disabled = true;
      statusSlot.replaceChildren(_el("p", "mono", "Opening self-check issue..."));

      const client = new GitHubApiClient({ token: getToken(), repo: state.repo });
      const privCheck = await verifyRepoStillPrivate(client);
      if (!privCheck.ok) {
        runBtn.disabled = false;
        const settingsLink =
          privCheck.code === "repo_public"
            ? _extLink("btn btn-yellow", "Open GitHub Settings", buildRepoSettingsUrl(state.repo))
            : null;
        statusSlot.replaceChildren(
          _renderErrorCard(classifyWizardError(privCheck.code), {
            onRetry: triggerSelfCheck,
            extraLink: settingsLink,
          }),
        );
        return;
      }
      let issueNum = null;
      try {
        // S43: exact check issue title & label
        const created = await client.createIssue({
          title: "[scrip-check] Setup check",
          body: "Automated check started by Scrip Web.",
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

      // S46: poll every 4 seconds for up to 180 seconds
      const pollRes = await _pollWithVisibility({
        intervalMs: 4000,
        maxMs: 180_000,
        isStillActive: () => myPoll === activePollId,
        statusSlot,
        labelFn: () => spec.polling,
        checkFn: async () => {
          const comments = await client.fetchIssueComments(issueNum);
          for (let i = comments.length - 1; i >= 0; i -= 1) {
            const parsed = parseCheckComment(comments[i]?.body || "");
            if (parsed) return parsed;
          }
          return null;
        },
      });

      if (pollRes.paused || myPoll !== activePollId) return;
      runBtn.disabled = false;
      runBtn.textContent = spec.retryBtn;

      const parsedResult = pollRes.value;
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

  function renderStep5a(root) {
    const spec = COPY.steps[4];
    const card = _el("section", "card wizard-card");
    card.append(_renderProgress(spec.number, spec.total, spec.timeLeft));
    card.append(_el("h1", "wizard-title", spec.title));
    card.append(_el("p", "wizard-lead", spec.intro));

    const trackGrid = _el("div", "wizard-track-grid");
    for (const tc of spec.trackCards) {
      const selected = state.trackSelection === tc.id;
      const btn = _el("button", selected ? "preset-card is-selected" : "preset-card");
      btn.type = "button";
      btn.setAttribute("aria-pressed", selected ? "true" : "false");
      btn.append(_el("strong", "", tc.title));
      btn.append(_el("span", "preset-desc", tc.desc));
      btn.addEventListener("click", () => setState({ trackSelection: tc.id }));
      trackGrid.append(btn);
    }
    card.append(trackGrid);

    if (state.trackSelection === "both") {
      const splitBox = _el("div", "wizard-split-box");
      splitBox.append(_el("p", "eyebrow", spec.splitHeading.toUpperCase()));

      const presetRow = _el("div", "wizard-split-presets");
      for (const sp of spec.splitPresets) {
        const active = Number(state.aiMlPct) === sp.aiMlPct;
        const pBtn = _el("button", active ? "btn btn-yellow" : "btn", sp.label);
        pBtn.type = "button";
        pBtn.setAttribute("aria-pressed", active ? "true" : "false");
        pBtn.addEventListener("click", () => setState({ aiMlPct: sp.aiMlPct }));
        presetRow.append(pBtn);
      }
      splitBox.append(presetRow);

      const sliderLabel = _el("label", "field-label", "Adjust split (10% steps)");
      sliderLabel.setAttribute("for", "wiz-split-slider");
      const slider = _el("input", "wizard-slider");
      slider.id = "wiz-split-slider";
      slider.type = "range";
      slider.min = "10";
      slider.max = "90";
      slider.step = "10";
      slider.value = String(state.aiMlPct || 50);

      const readout = _el("p", "mono wizard-split-readout", "");
      function _updateReadout(pct) {
        const mix = computeTrackMix("both", pct);
        const est = estimateWeeklyPicks(mix, 21);
        const finPct = 100 - pct;
        readout.textContent = `${pct}% AI & ML / ${finPct}% Finance — about ${est["ai-ml"]} AI & ML and ${est.finance} Finance picks per week`;
      }
      _updateReadout(Number(state.aiMlPct || 50));

      slider.addEventListener("input", () => {
        const val = Number(slider.value);
        state = { ...state, aiMlPct: val };
        saveWizardState(state);
        _updateReadout(val);
      });
      slider.addEventListener("change", () => setState({ aiMlPct: Number(slider.value) }));

      splitBox.append(sliderLabel, slider, readout);
      card.append(splitBox);
    } else {
      const activeSpec = TRACK_CATALOG[state.trackSelection] || TRACK_CATALOG.finance;
      card.append(
        _el(
          "p",
          "mono wizard-note",
          `100% ${activeSpec.displayName} — about 21 picks per week.`,
        ),
      );
    }

    const nav = _el("div", "btn-row wizard-nav-row");
    const backBtn = _el("button", "btn", "Back");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => setState({ step: "step4" }));

    const nextBtn = _el("button", "btn btn-primary", spec.nextBtn);
    nextBtn.type = "button";
    nextBtn.addEventListener("click", () => setState({ step: "step5b" }));
    nav.append(backBtn, nextBtn);
    card.append(nav);
    card.append(_renderStuckDrawer(spec.stuck, TEMPLATE_README_URL));
    root.append(card);
  }

  function renderStep5b(root) {
    const spec = COPY.steps[5];
    const card = _el("section", "card wizard-card");
    card.append(_renderProgress(spec.number, spec.total, spec.timeLeft));
    card.append(_el("h1", "wizard-title", spec.title));
    card.append(_el("p", "wizard-lead", spec.intro));

    const trackMix = computeTrackMix(state.trackSelection, state.aiMlPct);
    const activeTrackIds = Object.keys(trackMix);

    function updateTrackField(tid, patch) {
      const nextTracks = {
        ...state.tracks,
        [tid]: { ...state.tracks[tid], ...patch },
      };
      setState({ tracks: nextTracks });
    }

    const interestInputs = {};
    for (const tid of activeTrackIds) {
      const cat = TRACK_CATALOG[tid];
      const tState = state.tracks[tid] || {
        preset: cat.defaultPreset,
        topics: [...cat.topics],
        interests: "",
        ...(cat.regionEnabled ? { regionMix: "india_heavy" } : {}),
      };

      const sec = _el("div", "wizard-track-section");
      sec.append(_el("h2", "wizard-track-section-title", cat.displayName));

      // Presets for this track
      sec.append(_el("p", "eyebrow", "STARTING PRESET"));
      const presetRow = _el("div", "wizard-preset-grid");
      for (const pr of spec.trackPresets[tid] || []) {
        const selected = tState.preset === pr.id;
        const btn = _el("button", selected ? "preset-card is-selected" : "preset-card");
        btn.type = "button";
        btn.setAttribute("aria-pressed", selected ? "true" : "false");
        btn.append(_el("strong", "", pr.title));
        btn.append(_el("span", "preset-desc", pr.desc));
        btn.addEventListener("click", () => {
          const patch = { preset: pr.id };
          if (cat.regionEnabled && pr.defaultMix) patch.regionMix = pr.defaultMix;
          updateTrackField(tid, patch);
        });
        presetRow.append(btn);
      }
      sec.append(presetRow);

      // Topic chips for this track
      const selectedTopics = Array.isArray(tState.topics) ? tState.topics : [];
      sec.append(_el("p", "eyebrow", `TOPICS (${selectedTopics.length} SELECTED, MIN 3)`));
      const chipsWrap = _el("div", "wizard-topics-grid");
      for (const topic of cat.topics) {
        const active = selectedTopics.includes(topic);
        const chip = _el("button", active ? "topic-toggle is-active" : "topic-toggle", topic);
        chip.type = "button";
        chip.setAttribute("aria-pressed", active ? "true" : "false");
        chip.addEventListener("click", () => {
          const next = active
            ? selectedTopics.filter((t) => t !== topic)
            : [...selectedTopics, topic];
          updateTrackField(tid, { topics: next });
        });
        chipsWrap.append(chip);
      }
      sec.append(chipsWrap);

      // Region mix ONLY for tracks with regionEnabled (finance)
      if (cat.regionEnabled) {
        const mixWrap = _el("div", "field-group");
        const mixLabel = _el("label", "field-label", "Region mix");
        mixLabel.setAttribute("for", `wiz-mix-${tid}`);
        const mixSel = _el("select", "text-input");
        mixSel.id = `wiz-mix-${tid}`;
        for (const opt of spec.regionMixOptions) {
          const o = _el("option", "", opt.label);
          o.value = opt.id;
          o.selected = (tState.regionMix || "india_heavy") === opt.id;
          mixSel.append(o);
        }
        mixSel.addEventListener("change", () => updateTrackField(tid, { regionMix: mixSel.value }));
        mixWrap.append(mixLabel, mixSel);
        sec.append(mixWrap);
      }

      // Per-track interests with live 200-char counter
      const intWrap = _el("div", "field-group");
      const intTop = _el("div", "field-label-row");
      const intLabel = _el("label", "field-label", `${cat.shortLabel} interests (optional)`);
      intLabel.setAttribute("for", `wiz-interests-${tid}`);
      const intCounter = _el("span", "mono", `${(tState.interests || "").length} / 200`);
      intTop.append(intLabel, intCounter);
      const intInput = _el("input", "text-input");
      intInput.id = `wiz-interests-${tid}`;
      intInput.type = "text";
      intInput.maxLength = 200;
      intInput.placeholder = spec.interestsPlaceholders[tid] || "";
      intInput.value = tState.interests || "";
      intInput.addEventListener("input", () => {
        intCounter.textContent = `${intInput.value.length} / 200`;
        state = {
          ...state,
          tracks: {
            ...state.tracks,
            [tid]: { ...state.tracks[tid], interests: intInput.value },
          },
        };
        saveWizardState(state);
      });
      interestInputs[tid] = intInput;
      intWrap.append(intTop, intInput);
      sec.append(intWrap);

      card.append(sec);
    }

    // Reading level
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

    // Optional extra sources (up to 5) with active track selector & conditional region
    const extrasWrap = _el("div", "field-group");
    const extras = Array.isArray(state.extraSources) ? state.extraSources : [];
    extrasWrap.append(_el("p", "eyebrow", `EXTRA SOURCES (${extras.length} / 5 OPTIONAL)`));
    const extrasList = _el("div", "wizard-extras-list");
    extras.forEach((row, idx) => {
      const rowTrack = activeTrackIds.includes(row.track) ? row.track : activeTrackIds[0];
      row.track = rowTrack;
      const trackSpec = TRACK_CATALOG[rowTrack];
      if (!trackSpec.regionEnabled) row.region = null;
      else if (!["india", "global"].includes(row.region)) row.region = "global";

      const line = _el("div", "wizard-extra-row-v2");
      const uIn = _el("input", "text-input");
      uIn.type = "url";
      uIn.placeholder = "https://example.com/feed";
      uIn.value = row.url || "";
      uIn.setAttribute("aria-label", `Extra source ${idx + 1} URL`);
      uIn.addEventListener("input", () => {
        extras[idx].url = uIn.value;
        saveWizardState({ ...state, extraSources: extras });
      });

      const trSel = _el("select", "text-input");
      trSel.setAttribute("aria-label", `Extra source ${idx + 1} track`);
      for (const tid of activeTrackIds) {
        const o = _el("option", "", TRACK_CATALOG[tid].shortLabel);
        o.value = tid;
        o.selected = rowTrack === tid;
        trSel.append(o);
      }
      trSel.addEventListener("change", () => {
        extras[idx].track = trSel.value;
        extras[idx].region = TRACK_CATALOG[trSel.value].regionEnabled ? "global" : null;
        setState({ extraSources: [...extras] });
      });

      const tSel = _el("select", "text-input");
      tSel.setAttribute("aria-label", `Extra source ${idx + 1} tier`);
      for (const tv of ["core", "trusted", "experimental"]) {
        const o = _el("option", "", tv);
        o.value = tv;
        o.selected = (row.tier || "trusted") === tv;
        tSel.append(o);
      }
      tSel.addEventListener("change", () => {
        extras[idx].tier = tSel.value;
        saveWizardState({ ...state, extraSources: extras });
      });

      const rSel = _el("select", "text-input");
      rSel.setAttribute("aria-label", `Extra source ${idx + 1} region`);
      if (trackSpec.regionEnabled) {
        for (const rv of ["india", "global"]) {
          const o = _el("option", "", rv);
          o.value = rv;
          o.selected = row.region === rv;
          rSel.append(o);
        }
        rSel.addEventListener("change", () => {
          extras[idx].region = rSel.value;
          saveWizardState({ ...state, extraSources: extras });
        });
      } else {
        const o = _el("option", "", "no region");
        o.value = "";
        rSel.append(o);
        rSel.disabled = true;
      }

      const rmBtn = _el("button", "btn", "Remove");
      rmBtn.type = "button";
      rmBtn.addEventListener("click", () => {
        setState({ extraSources: extras.filter((_, i) => i !== idx) });
      });
      line.append(uIn, trSel, tSel, rSel, rmBtn);
      extrasList.append(line);
    });
    extrasWrap.append(extrasList);

    if (extras.length < 5) {
      const addSrcBtn = _el("button", "btn", "+ Add a source");
      addSrcBtn.type = "button";
      addSrcBtn.addEventListener("click", () => {
        const defaultTrack = activeTrackIds[0];
        setState({
          extraSources: [
            ...extras,
            {
              url: "",
              track: defaultTrack,
              tier: "trusted",
              region: TRACK_CATALOG[defaultTrack].regionEnabled ? "global" : null,
            },
          ],
        });
      });
      extrasWrap.append(addSrcBtn);
    }
    card.append(extrasWrap);

    const statusSlot = _el("div", "wizard-checks-slot");
    statusSlot.setAttribute("aria-live", "polite");
    card.append(statusSlot);

    const nav = _el("div", "btn-row wizard-nav-row");
    const backBtn = _el("button", "btn", "Back");
    backBtn.type = "button";
    backBtn.addEventListener("click", () => {
      activePollId += 1;
      setState({ step: "step5a" });
    });

    const startBtn = _el("button", "btn btn-primary", spec.startBtn);
    startBtn.type = "button";

    async function runOnboarding() {
      const activeTracksPayload = {};
      for (const tid of activeTrackIds) {
        const tState = state.tracks[tid] || {};
        const cat = TRACK_CATALOG[tid];
        const entry = {
          preset: tState.preset || cat.defaultPreset,
          topics: tState.topics || [],
          interests: interestInputs[tid] ? interestInputs[tid].value : tState.interests || "",
        };
        if (cat.regionEnabled) {
          entry.regionMix = tState.regionMix || "india_heavy";
        }
        activeTracksPayload[tid] = entry;
      }

      const built = buildSetupIssuePayloadV2({
        trackMix,
        tracks: activeTracksPayload,
        level: state.level,
        timezone: tzInput.value,
        extraSources: (state.extraSources || [])
          .filter((r) => (r.url || "").trim() !== "")
          .map((r) => ({
            url: r.url,
            track: activeTrackIds.includes(r.track) ? r.track : activeTrackIds[0],
            tier: r.tier || "trusted",
            region: TRACK_CATALOG[activeTrackIds.includes(r.track) ? r.track : activeTrackIds[0]].regionEnabled
              ? r.region || "global"
              : null,
          })),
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
      statusSlot.replaceChildren(_el("p", "mono", `${spec.progressRunning} (Elapsed: 0:00)`));

      const client = new GitHubApiClient({ token: getToken(), repo: state.repo });
      const privCheck = await verifyRepoStillPrivate(client);
      if (!privCheck.ok) {
        startBtn.disabled = false;
        const settingsLink =
          privCheck.code === "repo_public"
            ? _extLink("btn btn-yellow", "Open GitHub Settings", buildRepoSettingsUrl(state.repo))
            : null;
        statusSlot.replaceChildren(
          _renderErrorCard(classifyWizardError(privCheck.code), {
            onRetry: runOnboarding,
            extraLink: settingsLink,
          }),
        );
        return;
      }
      let setupNum = null;
      try {
        const created = await client.createIssue(built.issue);
        setupNum = created.number;
        saveWizardState({ ...state, setupIssueNumber: setupNum });
      } catch (err) {
        startBtn.disabled = false;
        statusSlot.replaceChildren(
          _renderErrorCard(
            classifyWizardError(
              err instanceof ApiError && err.status === 403
                ? "token_cannot_write_issues"
                : "offline",
            ),
            { onRetry: runOnboarding },
          ),
        );
        return;
      }

      const actionsUrl = buildActionsUrl(state.repo);
      const flowRes = await runSetupPollingFlow({
        client,
        setupNum,
        isStillActive: () => myPoll === activePollId,
        onPause: _makePauseHandler(statusSlot),
        onStatus: ({ phase, elapsedMs, showActionsLink, isSlow }) => {
          const box = _el("div", "wizard-poll-status");
          box.setAttribute("aria-live", "polite");
          const baseMsg = phase === "confirm" ? spec.progressConfirming : spec.progressRunning;
          box.append(_el("p", "mono", `${baseMsg} (Elapsed: ${_formatElapsed(elapsedMs)})`));
          if (isSlow) {
            box.append(_el("p", "wizard-note", spec.progressSlow));
          }
          if (showActionsLink && actionsUrl) {
            const row = _el("div", "btn-row");
            row.append(_extLink("btn", "Open Actions tab", actionsUrl));
            box.append(row);
          }
          statusSlot.replaceChildren(box);
        },
      });

      if (flowRes.outcome === "paused" || myPoll !== activePollId) return;

      if (flowRes.outcome === "timed_out") {
        startBtn.disabled = false;
        statusSlot.replaceChildren(
          _renderErrorCard(classifyWizardError("timed_out"), {
            onRetry: runOnboarding,
            extraLink: actionsUrl ? _extLink("btn", "Open Actions tab", actionsUrl) : null,
          }),
        );
        return;
      }

      if (flowRes.outcome === "failed") {
        startBtn.disabled = false;
        statusSlot.replaceChildren(
          _renderErrorCard(
            {
              message: flowRes.message,
              fix: "Fix the issues listed above — nothing was changed in your repo — then try again.",
            },
            {
              onRetry: runOnboarding,
              extraLink: actionsUrl ? _extLink("btn", "Open Actions tab", actionsUrl) : null,
            },
          ),
        );
        return;
      }

      if (flowRes.outcome === "nopicks") {
        startBtn.disabled = false;
        const box = _el("div", "card card-yellow");
        box.setAttribute("role", "status");
        box.append(_el("p", "wizard-error-msg", "Settings saved — no picks opened yet"));
        box.append(_el("p", "", flowRes.message));
        const row = _el("div", "btn-row");
        if (actionsUrl) {
          row.append(_extLink("btn btn-yellow", "Open Actions tab", actionsUrl));
        }
        const openAppBtn = _el("button", "btn btn-primary", "Open Scrip");
        openAppBtn.type = "button";
        openAppBtn.addEventListener("click", () => {
          setState({ step: "done" });
          onComplete();
        });
        row.append(openAppBtn);
        box.append(row);
        statusSlot.replaceChildren(box);
        return;
      }

      globalThis.localStorage?.setItem("scrip.tourPending", "1");
      setState({ step: "done" });
      onComplete();
    }

    startBtn.addEventListener("click", runOnboarding);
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
    else if (state.step === "step5a" || state.step === "step5") renderStep5a(wrap);
    else renderStep5b(wrap);
    container.append(wrap);
  }

  render();
}
