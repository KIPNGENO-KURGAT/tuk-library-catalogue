
/* ============================================================
   app.js — Shared helpers for every TUK Library page

   Features:
   - Dark / light mode
   - Global font-size adjustment
   - Saved accessibility preferences
   - High-contrast mode
   - Login and session helpers
   - API requests
   - Shared navigation
   - Help overlay
   ============================================================ */

const API = ""; // Same origin — Express serves frontend and API

/* ============================================================
   1. STORAGE HELPERS
   ============================================================ */

function getStoredPreference(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch (error) {
    return fallback;
  }
}

function savePreference(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch (error) {
    console.warn("Could not save display preference.");
  }
}

/* ============================================================
   2. DARK / LIGHT THEME
   ============================================================ */

function applyTheme() {
  const saved = getStoredPreference("theme", "light");

  document.body.classList.toggle("dark", saved === "dark");

  const btn = document.getElementById("theme-toggle");

  if (btn) {
    btn.textContent = saved === "dark" ? "☀️ Light" : "🌙 Dark";
    btn.setAttribute(
      "aria-label",
      saved === "dark" ? "Switch to light mode" : "Switch to dark mode"
    );
  }

  applyHighContrast();
}

function toggleTheme() {
  const current = getStoredPreference("theme", "light");
  const next = current === "dark" ? "light" : "dark";

  savePreference("theme", next);
  applyTheme();

  // Allow page-specific content to refresh its colours if necessary.
  if (typeof window.onThemeChange === "function") {
    window.onThemeChange();
  }
}

/* ============================================================
   3. GLOBAL FONT-SIZE ACCESSIBILITY
   ============================================================ */

const DEFAULT_FONT_SCALE = 1;
const MIN_FONT_SCALE = 0.85;
const MAX_FONT_SCALE = 1.4;
const FONT_SCALE_STEP = 0.1;

function getFontScale() {
  const saved = Number(
    getStoredPreference("fontScale", DEFAULT_FONT_SCALE)
  );

  if (!Number.isFinite(saved)) {
    return DEFAULT_FONT_SCALE;
  }

  return Math.min(
    MAX_FONT_SCALE,
    Math.max(MIN_FONT_SCALE, saved)
  );
}

/*
  Store each element's original computed font size once.
  This prevents repeated increases from multiplying an
  already enlarged font size.
*/

function applyFontScaleToElement(element, scale) {
  if (!element || element.nodeType !== 1) return;

  const tag = element.tagName.toLowerCase();

  // Avoid changing the dimensions of media and embedded content.
  const excluded = [
    "script",
    "style",
    "svg",
    "path",
    "img",
    "video",
    "audio",
    "canvas",
    "iframe",
    "br",
    "hr"
  ];

  if (excluded.includes(tag)) return;

  if (!element.dataset.fontBaseSize) {
    const originalSize = window.getComputedStyle(element).fontSize;

    if (originalSize && originalSize.endsWith("px")) {
      element.dataset.fontBaseSize = originalSize;
    } else {
      return;
    }
  }

  const baseSize = parseFloat(element.dataset.fontBaseSize);

  if (!Number.isFinite(baseSize)) return;

  element.style.fontSize = `${baseSize * scale}px`;
}

function applyFontSize() {
  const scale = getFontScale();

  document.body.classList.toggle(
    "large-text-active",
    scale > 1
  );

  // Apply the selected font scale to existing page elements.
  document.querySelectorAll("body *").forEach(element => {
    applyFontScaleToElement(element, scale);
  });

  // Update the toolbar percentage.
  const value = document.getElementById("font-size-value");

  if (value) {
    value.textContent = `${Math.round(scale * 100)}%`;
  }

  const decreaseButton = document.getElementById("font-decrease");
  const increaseButton = document.getElementById("font-increase");

  if (decreaseButton) {
    decreaseButton.disabled = scale <= MIN_FONT_SCALE;
  }

  if (increaseButton) {
    increaseButton.disabled = scale >= MAX_FONT_SCALE;
  }
}

function changeFontSize(direction) {
  const current = getFontScale();

  const next = Math.min(
    MAX_FONT_SCALE,
    Math.max(
      MIN_FONT_SCALE,
      Math.round((current + direction * FONT_SCALE_STEP) * 100) / 100
    )
  );

  savePreference("fontScale", next);
  applyFontSize();
}

function increaseFontSize() {
  changeFontSize(1);
}

function decreaseFontSize() {
  changeFontSize(-1);
}

function resetFontSize() {
  savePreference("fontScale", DEFAULT_FONT_SCALE);
  applyFontSize();
}

/* ============================================================
   4. HIGH-CONTRAST MODE
   ============================================================ */

function applyHighContrast() {
  const enabled =
    getStoredPreference("highContrast", "false") === "true";

  document.body.classList.toggle("high-contrast", enabled);

  const button = document.getElementById("contrast-toggle");

  if (button) {
    button.classList.toggle("active", enabled);
    button.setAttribute("aria-pressed", String(enabled));
    button.textContent = enabled ? "◐ Contrast On" : "◐ Contrast";
  }
}

function toggleHighContrast() {
  const current =
    getStoredPreference("highContrast", "false") === "true";

  savePreference("highContrast", !current);
  applyHighContrast();
}

/* ============================================================
   5. ACCESSIBILITY TOOLBAR
   ============================================================ */

function createAccessibilityToolbar() {
  const nav = document.getElementById("topnav");

  if (!nav) return;

  // Prevent duplicate toolbars.
  if (document.getElementById("accessibility-toolbar")) return;

  const toolbar = document.createElement("div");

  toolbar.id = "accessibility-toolbar";
  toolbar.className = "accessibility-controls";
  toolbar.setAttribute("role", "group");
  toolbar.setAttribute("aria-label", "Accessibility and display settings");

  toolbar.innerHTML = `
    <span class="accessibility-label">
      Adjust website text size
    </span>

    <button
      type="button"
      id="font-decrease"
      aria-label="Decrease font size"
      title="Decrease font size"
      onclick="decreaseFontSize()"
    >A−</button>

    <span
      id="font-size-value"
      class="font-size-value"
      aria-live="polite"
      aria-atomic="true"
    >100%</span>

    <button
      type="button"
      id="font-increase"
      aria-label="Increase font size"
      title="Increase font size"
      onclick="increaseFontSize()"
    >A+</button>

    <button
      type="button"
      id="font-reset"
      aria-label="Reset font size"
      title="Reset font size"
      onclick="resetFontSize()"
    >Reset</button>

    <button
      type="button"
      id="contrast-toggle"
      class="contrast-toggle"
      aria-label="Toggle high contrast"
      aria-pressed="false"
      title="Toggle high contrast"
      onclick="toggleHighContrast()"
    >◐ Contrast</button>
  `;

  nav.appendChild(toolbar);

  applyFontSize();
  applyHighContrast();
}

/* ============================================================
   6. HANDLE DYNAMICALLY ADDED CONTENT
   ============================================================ */

/*
  Some pages load catalogue cards, account information and
  other content after the initial page has loaded.

  This observer applies the selected font size to newly added
  elements as well.
*/

function observeDynamicContent() {
  if (!document.body || !window.MutationObserver) return;

  const observer = new MutationObserver(records => {
    const scale = getFontScale();

    records.forEach(record => {
      record.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;

        applyFontScaleToElement(node, scale);

        if (node.querySelectorAll) {
          node.querySelectorAll("*").forEach(child => {
            applyFontScaleToElement(child, scale);
          });
        }
      });
    });
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

/* ============================================================
   7. INITIALIZE DISPLAY SETTINGS
   ============================================================ */

function initializeDisplaySettings() {
  applyTheme();
  applyFontSize();
  applyHighContrast();
  createAccessibilityToolbar();
  observeDynamicContent();
}

/*
  Apply saved preferences as early as possible.
  This reduces the chance of the page initially showing
  the wrong theme or font size.
*/

if (document.body) {
  applyTheme();
  applyFontSize();
  applyHighContrast();
}

/* ============================================================
   8. TOKEN / USER SESSION
   ============================================================ */

function getToken() {
  return localStorage.getItem("token");
}

function setSession(token, user) {
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));
}

function clearSession() {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
}

function currentUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch (error) {
    return null;
  }
}

function isLoggedIn() {
  return !!getToken();
}

function isAdmin() {
  const user = currentUser();
  return user && user.role === "admin";
}

/* ============================================================
   9. API FETCH
   ============================================================ */

async function apiFetch(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (getToken()) {
    headers.Authorization = "Bearer " + getToken();
  }

  const response = await fetch(API + path, {
    ...options,
    headers
  });

  let data = {};

  try {
    data = await response.json();
  } catch (error) {
    // Some responses may not contain JSON.
  }

  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }

  return data;
}

/* ============================================================
   10. UI HELPERS
   ============================================================ */

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

function showToast(message, isError = false) {
  let toast = document.getElementById("toast");

  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }

  toast.className = "toast" + (isError ? " error" : "");
  toast.textContent = message;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}

function getParam(name) {
  return new URLSearchParams(window.location.search).get(name) || "";
}

/* ============================================================
   11. LOGIN HELPERS
   ============================================================ */

function requireLoginOrRedirect() {
  if (!isLoggedIn()) {
    window.location.href = "login.html";
    return false;
  }

  return true;
}

function redirectIfLoggedIn() {
  if (isLoggedIn()) {
    window.location.href = "account.html";
    return true;
  }

  return false;
}

/* ============================================================
   12. HELP OVERLAY
   ============================================================ */

function openHelp() {
  const overlay = document.getElementById("help-overlay");

  if (overlay) {
    overlay.classList.remove("hidden");

    const closeButton = overlay.querySelector(".overlay-close");

    if (closeButton) {
      closeButton.focus();
    }
  }
}

function closeHelp() {
  const overlay = document.getElementById("help-overlay");

  if (overlay) {
    overlay.classList.add("hidden");
  }
}

/* ============================================================
   13. NAVIGATION
   ============================================================ */

function renderNav() {
  const nav = document.getElementById("topnav");

  if (!nav) return;

  const user = currentUser();
  const links = [];

  if (user) {
    const firstName = user.name
      ? user.name.split(" ")[0]
      : "Reader";

    links.push(`
      <span class="nav-greeting">
        Hi, ${escapeHtml(firstName)}
      </span>
    `);

    links.push(`<a href="account.html">My Account</a>`);

    if (user.role === "admin") {
      links.push(`<a href="admin.html">Admin</a>`);
    }

    links.push(`
      <a href="#" onclick="logout(); return false;">
        Log out
      </a>
    `);
  } else {
    links.push(`<a href="login.html">Log in</a>`);
    links.push(`<a href="register.html">Register</a>`);
  }

  links.push(`
    <a href="#" onclick="openHelp(); return false;">
      Ask a Librarian
    </a>
  `);

  links.push(`
    <button
      type="button"
      id="theme-toggle"
      class="theme-toggle"
      onclick="toggleTheme()"
      aria-label="Switch colour theme"
    >🌙 Dark</button>
  `);

  nav.innerHTML = links.join("");

  // Add the shared accessibility controls after the navigation links.
  createAccessibilityToolbar();

  // Restore saved display preferences.
  applyTheme();
  applyFontSize();
  applyHighContrast();
}

/* ============================================================
   14. LOGOUT
   ============================================================ */

function logout() {
  clearSession();
  window.location.href = "index.html";
}

/* ============================================================
   15. PAGE INITIALIZATION
   ============================================================ */

document.addEventListener("DOMContentLoaded", () => {
  initializeDisplaySettings();
  renderNav();
});
