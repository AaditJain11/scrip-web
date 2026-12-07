/** Scrip Web entrypoint (S3: #start wizard, #setup, #expired, #today, #notes, #threads, #sources). */

import { isSignedIn, signOut } from "./auth.js";
import { navigateTo, resolveRoute } from "./router.js";
import { renderNotesScreen } from "./ui/notes.js";
import { consumeConnectFragment } from "./handoff.js";
import { renderConnectScreen, renderExpiredKeyScreen, renderSetupScreen } from "./ui/setup.js";
import { renderSourcesScreen } from "./ui/sources.js";
import { renderThreadsScreen } from "./ui/threads.js";
import { renderTodayScreen } from "./ui/today.js";
import { renderWizardScreen } from "./ui/wizard.js";

const appEl = document.getElementById("app");
const toastEl = document.getElementById("toast");
const signOutBtn = document.getElementById("signout-btn");
const navLinks = Array.from(document.querySelectorAll(".nav-pill[data-route]"));

let toastTimer = null;
// S56: read and strip #connect= fragment immediately before rendering anything; memory only.
let pendingConnectBlob = consumeConnectFragment(globalThis.window);

function showToast(message) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 4000);
}

function updateNav(activeRoute, signedIn) {
  for (const link of navLinks) {
    const r = link.getAttribute("data-route");
    link.classList.toggle("is-active", r === activeRoute);
    if (!signedIn && r !== "setup") {
      link.setAttribute("aria-disabled", "true");
    } else {
      link.removeAttribute("aria-disabled");
    }
  }
  if (signOutBtn) {
    signOutBtn.classList.toggle("hidden", !signedIn);
  }
}

function renderCurrentRoute() {
  const freshBlob = consumeConnectFragment(globalThis.window);
  if (freshBlob) {
    pendingConnectBlob = freshBlob;
  }
  const signedIn = isSignedIn();
  if (pendingConnectBlob) {
    updateNav("setup", signedIn);
    renderConnectScreen(appEl, {
      blob: pendingConnectBlob,
      onConnected: () => {
        pendingConnectBlob = null;
        navigateTo("today");
        renderCurrentRoute();
      },
      onCancel: () => {
        pendingConnectBlob = null;
        navigateTo(signedIn ? "today" : "setup");
        renderCurrentRoute();
      },
      showToast,
    });
    return;
  }
  const route = resolveRoute(globalThis.location.hash, signedIn);
  if (globalThis.location.hash !== `#${route}`) {
    navigateTo(route);
  }
  updateNav(route, signedIn);

  const callbacks = {
    onUnauthorized: () => {
      signOut();
      showToast("Your access key expired or was rejected.");
      navigateTo("expired");
      renderCurrentRoute();
    },
    showToast,
  };

  if (route === "start") {
    renderWizardScreen(appEl, {
      onComplete: () => {
        navigateTo("today");
        renderCurrentRoute();
      },
      onSignInRoute: () => {
        navigateTo("setup");
        renderCurrentRoute();
      },
      showToast,
    });
  } else if (route === "expired") {
    renderExpiredKeyScreen(appEl, {
      onBackToSignIn: () => {
        navigateTo("setup");
        renderCurrentRoute();
      },
    });
  } else if (route === "setup") {
    renderSetupScreen(appEl, {
      onSignedIn: () => {
        navigateTo("today");
        renderCurrentRoute();
      },
      onStartWizard: () => {
        navigateTo("start");
        renderCurrentRoute();
      },
      onOpenConnectBlob: (blob) => {
        pendingConnectBlob = blob;
        renderCurrentRoute();
      },
      showToast,
    });
  } else if (route === "today") {
    renderTodayScreen(appEl, callbacks);
  } else if (route === "notes") {
    renderNotesScreen(appEl, callbacks);
  } else if (route === "threads") {
    renderThreadsScreen(appEl, callbacks);
  } else if (route === "sources") {
    renderSourcesScreen(appEl, callbacks);
  }
}

if (signOutBtn) {
  signOutBtn.addEventListener("click", () => {
    signOut();
    showToast("Signed out. Cleared all local Scrip data.");
    navigateTo("start");
    renderCurrentRoute();
  });
}

globalThis.addEventListener("hashchange", renderCurrentRoute);
renderCurrentRoute();
