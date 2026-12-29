/*
 * Persist the visitor's light/dark preference and carry it through shareable URLs.
 * Microcopy (DIM/LIT vs COZY/DAWN) and toggle icons are supplied declaratively
 * by the active season in window.GSISeasons without hardcoded season conditionals.
 */
(() => {
  const storageKey = "gsi-theme";
  const root = document.documentElement;
  const requested = (() => {
    try {
      const value = new URL(window.location.href).searchParams.get("theme");
      if (value === "light") return "light";
      if (value === "dark" || value === "dim") return "dark";
      return null;
    } catch { return null; }
  })();
  const stored = (() => {
    try {
      const value = localStorage.getItem(storageKey);
      if (value === "light") return "light";
      if (value === "dark" || value === "dim") return "dark";
      return null;
    } catch { return null; }
  })();
  const initial = requested || stored || "dark";

  const FALLBACK_TOGGLE = {
    darkLabel: "DIM",
    lightLabel: "LIT",
    darkAria: "Switch to LIT mode",
    lightAria: "Switch to DIM mode",
    darkIcon:
      '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="M20.4 15.4A8.5 8.5 0 0 1 8.6 3.6 8.5 8.5 0 1 0 20.4 15.4Z"></path></svg>',
    lightIcon:
      '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"></path></svg>',
  };

  const TOGGLE_INNER_HTML =
    '<span class="theme-toggle__side theme-toggle__side--light" aria-hidden="true"></span>' +
    '<span class="theme-toggle__side theme-toggle__side--dark" aria-hidden="true"></span>' +
    '<span class="theme-toggle__thumb" aria-hidden="true"><span class="theme-toggle__icon"></span></span>';

  function resolveToggleSpec() {
    const season = window.GSISeasons && typeof window.GSISeasons.getActiveSeason === "function"
      ? window.GSISeasons.getActiveSeason()
      : null;
    return (season && season.themeToggle) || FALLBACK_TOGGLE;
  }

  function ensureToggleMarkup(toggle) {
    if (!toggle) return;
    if (!toggle.querySelector(".theme-toggle__thumb") || !toggle.querySelector(".theme-toggle__side--dark")) {
      toggle.innerHTML = TOGGLE_INNER_HTML;
    }
  }

  function syncToggleChrome(theme) {
    const toggle = document.querySelector(".theme-toggle");
    if (!toggle) return;
    ensureToggleMarkup(toggle);
    const light = theme === "light";
    const spec = resolveToggleSpec();
    toggle.setAttribute("aria-pressed", String(light));
    toggle.setAttribute("aria-label", light ? spec.lightAria : spec.darkAria);
    const icon = toggle.querySelector(".theme-toggle__icon");
    const lightSide = toggle.querySelector(".theme-toggle__side--light");
    const darkSide = toggle.querySelector(".theme-toggle__side--dark");
    if (icon) icon.innerHTML = light ? spec.lightIcon : spec.darkIcon;
    if (lightSide) lightSide.textContent = spec.lightLabel;
    if (darkSide) darkSide.textContent = spec.darkLabel;
  }

  function getTheme() {
    return root.dataset.gsiTheme === "light" ? "light" : "dark";
  }

  function setTheme(theme, persist = true) {
    const next = theme === "light" ? "light" : "dark";
    root.dataset.gsiTheme = next;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", next === "light" ? "#eee9e6" : "#0d0d0f");
    }
    if (persist) {
      try { localStorage.setItem(storageKey, next); } catch { /* storage is optional */ }
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("theme", next);
      window.history.replaceState(window.history.state, "", `${url.pathname}?${url.searchParams}${url.hash}`);
    } catch { /* URL state is optional in non-browser tests */ }
    try { window.dispatchEvent(new CustomEvent("gsi-theme-change", { detail: { theme: next } })); } catch { /* event dispatch optional */ }
    syncToggleChrome(next);
  }

  function bindToggle(toggle) {
    if (!toggle || toggle.dataset.bound === "true") return;
    toggle.dataset.bound = "true";
    toggle.addEventListener("click", () => {
      const next = root.dataset.gsiTheme === "light" ? "dark" : "light";
      if (window.GSIMotion && typeof window.GSIMotion.runTransition === "function") {
        window.GSIMotion.runTransition(() => setTheme(next), {
          type: "theme",
          originEl: toggle,
        });
      } else {
        setTheme(next);
      }
    });
  }

  function syncToggle() {
    const isHome = Boolean(document.querySelector("header.site-hero"));
    if (isHome && document.body) {
      Array.from(document.body.children)
        .filter((el) => el.classList?.contains("theme-toggle"))
        .forEach((extra) => extra.remove());
    }
    let toggle = document.querySelector(".theme-toggle");
    if (!toggle && document.body) {
      toggle = document.createElement("button");
      toggle.className = "theme-toggle";
      toggle.type = "button";
      toggle.innerHTML = TOGGLE_INNER_HTML;
      const peekDock = document.getElementById("peek-dock");
      if (peekDock && peekDock.parentNode === document.body) {
        document.body.insertBefore(toggle, peekDock);
      } else {
        document.body.append(toggle);
      }
    }
    syncToggleChrome(getTheme());
    bindToggle(toggle);
    return toggle;
  }

  setTheme(initial, true);

  function syncScroll() {
    const isScrolled = (window.scrollY || document.documentElement.scrollTop || 0) > 8;
    root.classList.toggle("is-scrolled", isScrolled);
    root.dataset.scrolled = String(isScrolled);
  }
  window.addEventListener("scroll", syncScroll, { passive: true });
  syncScroll();

  function mount() {
    setTheme(root.dataset.gsiTheme || initial, true);
    syncToggle();
  }

  window.GSITheme = Object.freeze({
    getTheme,
    setTheme,
    syncToggle,
  });

  window.addEventListener("gsi-season-change", () => {
    syncToggleChrome(root.dataset.gsiTheme || initial);
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();
