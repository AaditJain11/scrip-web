/** Scrip Web entrypoint (complete v0: SETUP, TODAY, NOTES, THREADS, SOURCES). */

import { isSignedIn, signOut } from "./auth.js";
import { navigateTo, resolveRoute } from "./router.js";
import { renderNotesScreen } from "./ui/notes.js";
import { renderSetupScreen } from "./ui/setup.js";
import { renderSourcesScreen } from "./ui/sources.js";
import { renderThreadsScreen } from "./ui/threads.js";
import { renderTodayScreen } from "./ui/today.js";

const appEl = document.getElementById("app");
const toastEl = document.getElementById("toast");
const signOutBtn = document.getElementById("signout-btn");
const navLinks = Array.from(document.querySelectorAll(".nav-pill[data-route]"));

let toastTimer = null;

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
  const signedIn = isSignedIn();
  const route = resolveRoute(globalThis.location.hash, signedIn);
  if (globalThis.location.hash !== `#${route}`) {
    navigateTo(route);
  }
  updateNav(route, signedIn);

  const callbacks = {
    onUnauthorized: () => {
      signOut();
      showToast("Token rejected or expired. Sign in again.");
      navigateTo("setup");
      renderCurrentRoute();
    },
    showToast,
  };

  if (route === "setup") {
    renderSetupScreen(appEl, {
      onSignedIn: () => navigateTo("today"),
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
    navigateTo("setup");
    renderCurrentRoute();
  });
}

globalThis.addEventListener("hashchange", renderCurrentRoute);
renderCurrentRoute();
