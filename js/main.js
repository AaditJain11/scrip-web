/** Scrip Web entrypoint (Milestone W0). */

import { isSignedIn, signOut } from "./auth.js";
import { formatIstDisplay, toIstDateKey } from "./dates.js";
import { navigateTo, resolveRoute } from "./router.js";
import { renderSetupScreen } from "./ui/setup.js";
import { renderNotesScreen } from "./ui/notes.js";
import { renderThreadsScreen } from "./ui/threads.js";
import { renderTodayScreen } from "./ui/today.js";

const appEl = document.getElementById("app");
const toastEl = document.getElementById("toast");
const signOutBtn = document.getElementById("signout-btn");
const navLinks = Array.from(document.querySelectorAll(".nav-pill[data-route]"));

let toastTimer = null;

function showToast(message) {
  if (!toastEl) {
    return;
  }
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  if (toastTimer) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 4000);
}

const PLACEHOLDERS = {
  today: {
    eyebrow: "WORTH A READ?",
    title: "Today",
    cardTitle: "COMING IN W1",
    body: "Today's picks, day strip, stat card, and ratings arrive in Milestone W1.",
  },
  notes: {
    eyebrow: "YOUR READING LOG",
    title: "Notes",
    cardTitle: "COMING IN W3",
    body: "Saved notes browser and filters arrive in Milestone W3.",
  },
  threads: {
    eyebrow: "OPEN QUESTIONS",
    title: "Threads",
    cardTitle: "COMING IN W3",
    body: "Open threads and /boost, /drop, /resolve actions arrive in Milestone W3.",
  },
  sources: {
    eyebrow: "FEED HEALTH",
    title: "Sources",
    cardTitle: "COMING IN W4",
    body: "Read-only source health table arrives in Milestone W4.",
  },
};

function renderPlaceholder(route) {
  const cfg = PLACEHOLDERS[route] || PLACEHOLDERS.today;
  appEl.replaceChildren();

  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow";
  eyebrow.textContent = cfg.eyebrow;

  const h1 = document.createElement("h1");
  h1.className = "page-title";
  h1.textContent = cfg.title;

  const sub = document.createElement("p");
  sub.className = "mono muted";
  sub.textContent = formatIstDisplay(toIstDateKey(new Date()));

  const card = document.createElement("section");
  card.className = "card card-teal";

  const cardTitle = document.createElement("h2");
  cardTitle.className = "card-hero-title";
  cardTitle.textContent = cfg.cardTitle;

  const body = document.createElement("p");
  body.textContent = cfg.body;

  card.append(cardTitle, body);
  appEl.append(eyebrow, h1, sub, card);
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

  if (route === "setup") {
    renderSetupScreen(appEl, {
      onSignedIn: () => navigateTo("today"),
      showToast,
    });
  } else if (route === "today" || route === "notes" || route === "threads") {
    const callbacks = {
      onUnauthorized: () => {
        signOut();
        showToast("Token rejected or expired. Sign in again.");
        navigateTo("setup");
        renderCurrentRoute();
      },
      showToast,
    };
    if (route === "today") renderTodayScreen(appEl, callbacks);
    else if (route === "notes") renderNotesScreen(appEl, callbacks);
    else renderThreadsScreen(appEl, callbacks);
  } else {
    renderPlaceholder(route);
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
