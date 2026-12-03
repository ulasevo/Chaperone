/*
 * Homepage seasonal coordinator.
 * Connects the declarative Season Registry (window.GSISeasons) to the unified
 * AmbientCanvas particle engine (window.GSIAmbientCanvas), the single snow icon
 * toggle, Radio P53 seasonal label, and Wnt Bot seasonal starter prompts.
 */
(() => {
  const FX_STORAGE_KEY = "gsi-winter-fx";

  function loadHelper(browserGlobal, nodePath) {
    if (typeof window !== "undefined" && window[browserGlobal]) return window[browserGlobal];
    if (typeof require === "function") {
      try {
        return require(nodePath);
      } catch {
        return null;
      }
    }
    return null;
  }

  function isWinterEnabled(rootEl) {
    const el = rootEl || (typeof document !== "undefined" ? document.documentElement : null);
    return Boolean(el && el.dataset && el.dataset.season === "winter");
  }

  function prefersReducedMotion() {
    const ambient = loadHelper("GSIAmbientCanvas", "./ambient-canvas.js");
    if (ambient && typeof ambient.prefersReducedMotion === "function") {
      return ambient.prefersReducedMotion();
    }
    try {
      return Boolean(
        typeof window !== "undefined" &&
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    } catch {
      return false;
    }
  }

  function readStoredFxPreference(storage, key = FX_STORAGE_KEY) {
    try {
      const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
      if (!store) return null;
      const val = store.getItem(key);
      if (val === "off" || val === "on") return val;
      return null;
    } catch {
      return null;
    }
  }

  function resolveFxEnabled({ storedPref, reducedMotion } = {}) {
    if (reducedMotion) return false;
    if (storedPref === "off") return false;
    return true;
  }

  function particleTintForTheme(theme) {
    const seasons = loadHelper("GSISeasons", "./seasons/registry.js");
    const ambient = loadHelper("GSIAmbientCanvas", "./ambient-canvas.js");
    const winter = seasons && typeof seasons.getSeason === "function" ? seasons.getSeason("winter") : null;
    if (ambient && winter && winter.particles) {
      return ambient.resolveThemePalette(winter.particles, theme);
    }
    return theme === "light"
      ? { primary: [148, 163, 184], secondary: [100, 116, 139], minAlpha: 0.46, maxAlpha: 0.88 }
      : { primary: [241, 247, 255], secondary: [186, 230, 253], minAlpha: 0.36, maxAlpha: 0.86 };
  }

  function computeParticleCount(viewportWidth) {
    const seasons = loadHelper("GSISeasons", "./seasons/registry.js");
    const ambient = loadHelper("GSIAmbientCanvas", "./ambient-canvas.js");
    const winter = seasons && typeof seasons.getSeason === "function" ? seasons.getSeason("winter") : null;
    if (ambient && winter && winter.particles) {
      return ambient.computeDensity(winter.particles.density, viewportWidth);
    }
    const width = Number(viewportWidth) || 1024;
    if (width <= 640) return 64;
    if (width <= 1100) return 96;
    return 136;
  }

  function syncWntPrompts(season) {
    const wrap = document.getElementById("wnt-prompts");
    if (!wrap || !season || !Array.isArray(season.wntPrompts) || !season.wntPrompts.length) return;
    const chips = [...wrap.querySelectorAll(".wnt-prompt-chip")];
    if (chips.length === season.wntPrompts.length) {
      chips.forEach((chip, idx) => {
        const prompt = season.wntPrompts[idx];
        chip.dataset.wntPrompt = prompt;
        const textSpan = chip.querySelector(".wnt-prompt-text");
        if (textSpan) textSpan.textContent = prompt;
      });
    }
  }

  function syncRadioBanner(season) {
    const banner = document.querySelector(".p53-broadcast");
    if (!banner || !season || !season.radio) return;
    banner.classList.toggle("p53-broadcast--winter", Boolean(season.radio.winterClass));
    const labelEl = banner.querySelector(".p53-radio");
    if (labelEl && season.radio.label) {
      labelEl.textContent = season.radio.label;
    }
  }

  function initSeasonalHomepage() {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    if (!document.body || !document.body.hasAttribute("data-view")) return;

    const root = document.documentElement;
    const seasonsApi = window.GSISeasons;
    const ambientApi = window.GSIAmbientCanvas;

    let reducedMotion = prefersReducedMotion();
    let controller = null;
    let fgController = null;

    function currentSeason() {
      return seasonsApi && typeof seasonsApi.getActiveSeason === "function"
        ? seasonsApi.getActiveSeason()
        : null;
    }

    function currentStorageKey(season) {
      return (season && season.particles && season.particles.storageKey) || FX_STORAGE_KEY;
    }

    function readActiveFxState(season) {
      if (!season || !season.particles) return false;
      const pref = readStoredFxPreference(null, currentStorageKey(season));
      return resolveFxEnabled({ storedPref: pref, reducedMotion });
    }

    function syncFxUi(fxActive, season) {
      const hasParticles = Boolean(season && season.particles);
      const fgConfig = hasParticles ? season.particles.foreground || null : null;
      const fxState = hasParticles && fxActive ? "on" : "off";
      root.dataset.seasonFx = fxState;
      root.dataset.winterFx = fxState;
      if (!hasParticles) {
        if (controller) controller.updateConfig(null);
        if (fgController) fgController.updateConfig(null);
        return;
      }
      if (!controller && ambientApi && typeof ambientApi.mount === "function") {
        controller = ambientApi.mount(season.particles, {
          container: document.body,
          enabled: fxActive,
        });
      } else if (controller) {
        controller.updateConfig(season.particles);
        controller.setEnabled(fxActive);
      }

      if (fgConfig && ambientApi && typeof ambientApi.mount === "function") {
        if (!fgController) {
          fgController = ambientApi.mount(fgConfig, {
            container: document.body,
            enabled: fxActive,
            placement: "append",
          });
        } else {
          fgController.updateConfig(fgConfig);
          fgController.setEnabled(fxActive);
        }
      } else if (fgController) {
        fgController.updateConfig(null);
      }
    }

    function applyCurrentSeason() {
      const season = currentSeason();
      if (!season) return;
      syncWntPrompts(season);
      syncRadioBanner(season);
      syncFxUi(readActiveFxState(season), season);
    }

    window.addEventListener("gsi-season-change", applyCurrentSeason);

    try {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener?.("change", (ev) => {
        reducedMotion = Boolean(ev.matches);
        applyCurrentSeason();
      });
    } catch {
      /* matchMedia optional */
    }

    applyCurrentSeason();
  }

  const api = Object.freeze({
    FX_STORAGE_KEY,
    isWinterEnabled,
    readStoredFxPreference,
    resolveFxEnabled,
    particleTintForTheme,
    computeParticleCount,
  });

  if (typeof window !== "undefined") {
    window.GSIWinterEdition = api;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initSeasonalHomepage, { once: true });
    } else {
      initSeasonalHomepage();
    }
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
