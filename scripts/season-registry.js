/* Generated from web/scripts/seasons/*.js in SEASON_REGISTRY_PARTS order. */
/*
 * Declarative season definition: Default (off-season baseline).
 * Registers itself onto the shared season definition table and exports for Node tests.
 */
(() => {
  const SUN_ICON =
    '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="4"></circle>' +
    '<path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"></path>' +
    "</svg>";

  const MOON_ICON =
    '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">' +
    '<path d="M20.4 15.4A8.5 8.5 0 0 1 8.6 3.6 8.5 8.5 0 1 0 20.4 15.4Z"></path>' +
    "</svg>";

  const defaultSeason = Object.freeze({
    id: "default",
    label: "Default",
    dateRange: null,
    themeToggle: Object.freeze({
      darkLabel: "DIM",
      lightLabel: "LIT",
      darkAria: "Switch to LIT mode",
      lightAria: "Switch to DIM mode",
      darkIcon: MOON_ICON,
      lightIcon: SUN_ICON,
    }),
    particles: null,
    wntPrompts: Object.freeze([
      "A song that feels like Christmas",
      "A bassline that sticks",
      "A cloudy day in the middle of fall",
    ]),
    radio: Object.freeze({
      label: "RADIO P53",
      badge: "",
      winterClass: false,
    }),
    storyStamp: Object.freeze({
      enabled: false,
      label: "",
    }),
    giftPostmark: "CHAPERONE",
    recommendDefaultMode: "recommend",
  });

  if (typeof globalThis !== "undefined") {
    globalThis.__GSI_SEASON_DEFS__ = globalThis.__GSI_SEASON_DEFS__ || {};
    globalThis.__GSI_SEASON_DEFS__.default = defaultSeason;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = defaultSeason;
  }
})();

/*
 * Declarative season definition: Winter (v1.12 Winter Edition).
 * Drives COZY / DAWN theme toggle copy, multi-depth snowfall particles (slate-blue #94a3b8 in DAWN),
 * December Wnt Bot prompts, Radio P53 winter stamp, and Story Studio postmark.
 */
(() => {
  const WINTER_DAWN_ICON =
    '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">' +
    '<path d="M12 2.5v19M3.8 7.25l16.4 9.5M20.2 7.25l-16.4 9.5M9.5 4.8L12 7.2l2.5-2.4M9.5 19.2L12 16.8l2.5 2.4M5 10.6l2.4-.7-.6-2.4M19 13.4l-2.4.7.6 2.4M19 10.6l-2.4-.7.6-2.4M5 13.4l2.4.7-.6 2.4"></path>' +
    "</svg>";

  const WINTER_COZY_ICON =
    '<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">' +
    '<path d="M19.6 14.9A7.8 7.8 0 0 1 9.1 4.4a7.8 7.8 0 1 0 10.5 10.5Z"></path>' +
    '<path d="M17.2 4.2v3.6M15.4 6h3.6"></path>' +
    "</svg>";

  const winterSeason = Object.freeze({
    id: "winter",
    label: "Winter",
    dateRange: Object.freeze({
      startMonth: 12,
      startDay: 1,
      endMonth: 1,
      endDay: 5,
    }),
    themeToggle: Object.freeze({
      darkLabel: "COZY",
      lightLabel: "DAWN",
      darkAria: "Switch to DAWN mode",
      lightAria: "Switch to COZY mode",
      darkIcon: WINTER_COZY_ICON,
      lightIcon: WINTER_DAWN_ICON,
    }),
    particles: Object.freeze({
      id: "gsi-ambient-canvas",
      testId: "winter-snow-canvas",
      className: "gsi-ambient-canvas gsi-winter-canvas",
      storageKey: "gsi-winter-fx",
      depthLayers: true,
      sprites: Object.freeze([
        Object.freeze({ type: "puff", weight: 0.26 }),
        Object.freeze({ type: "crystal6", weight: 0.34 }),
        Object.freeze({ type: "star4", weight: 0.16 }),
        Object.freeze({ type: "dot", weight: 0.24 }),
      ]),
      density: Object.freeze({
        mobile: 64,
        tablet: 96,
        desktop: 136,
      }),
      velocity: Object.freeze({
        min: 18,
        max: 40,
      }),
      wind: Object.freeze({
        base: 6,
        sway: 14,
        gustAmp: 12,
        gustPeriod: 9,
      }),
      sizeRange: Object.freeze([1.8, 6.4]),
      spin: Object.freeze({
        min: -0.42,
        max: 0.42,
      }),
      lightColor: "#94a3b8",
      lightSecondaryColor: "#64748b",
      darkColor: "#f1f7ff",
      darkSecondaryColor: "#bae6fd",
      lightAlpha: Object.freeze([0.46, 0.88]),
      darkAlpha: Object.freeze([0.36, 0.86]),
      targetFps: 45,
      foreground: Object.freeze({
        id: "gsi-ambient-canvas-fg",
        testId: "winter-snow-canvas-fg",
        className: "gsi-ambient-canvas gsi-ambient-canvas--fg gsi-winter-canvas",
        depthLayers: true,
        sprites: Object.freeze([
          Object.freeze({ type: "puff", weight: 0.55 }),
          Object.freeze({ type: "crystal6", weight: 0.25 }),
          Object.freeze({ type: "dot", weight: 0.2 }),
        ]),
        density: Object.freeze({
          mobile: 14,
          tablet: 20,
          desktop: 26,
        }),
        velocity: Object.freeze({
          min: 28,
          max: 54,
        }),
        wind: Object.freeze({
          base: 9,
          sway: 18,
          gustAmp: 16,
          gustPeriod: 9,
        }),
        sizeRange: Object.freeze([3.2, 8.6]),
        spin: Object.freeze({
          min: -0.35,
          max: 0.35,
        }),
        lightColor: "#94a3b8",
        lightSecondaryColor: "#64748b",
        darkColor: "#f8fbff",
        darkSecondaryColor: "#cfe8ff",
        lightAlpha: Object.freeze([0.22, 0.44]),
        darkAlpha: Object.freeze([0.18, 0.42]),
        targetFps: 45,
      }),
    }),
    wntPrompts: Object.freeze([
      "A song that feels like December snow",
      "Warm headphones on a freezing walk",
      "Midnight static by a frosted window",
    ]),
    radio: Object.freeze({
      label: "RADIO P53",
      badge: "",
      winterClass: true,
    }),
    storyStamp: Object.freeze({
      enabled: true,
      label: "DEC '26 · v1.12",
    }),
    giftPostmark: "DEC '26 · v1.12",
    recommendDefaultMode: "gift",
  });

  if (typeof globalThis !== "undefined") {
    globalThis.__GSI_SEASON_DEFS__ = globalThis.__GSI_SEASON_DEFS__ || {};
    globalThis.__GSI_SEASON_DEFS__.winter = winterSeason;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = winterSeason;
  }
})();

/*
 * Declarative Season Registry for Chaperone.
 * Resolves the active season from ?season= query override -> explicit config flag ->
 * automatic date-range match -> "default", and synchronizes <html data-season="...">.
 */
(() => {
  const SEASON_STORAGE_KEY = "gsi-season-override";

  function loadDefinitions() {
    const defs = Object.assign({}, (typeof globalThis !== "undefined" && globalThis.__GSI_SEASON_DEFS__) || {});
    if (typeof require === "function" && (!defs.default || !defs.winter)) {
      try {
        if (!defs.default) defs.default = require("./default.js");
      } catch {
        /* browser bundle */
      }
      try {
        if (!defs.winter) defs.winter = require("./winter.js");
      } catch {
        /* browser bundle */
      }
    }
    return defs;
  }

  const REGISTRY = loadDefinitions();

  function normalizeSeasonId(value) {
    const clean = String(value || "").trim().toLowerCase();
    if (!clean) return "";
    if (clean === "none" || clean === "off" || clean === "normal") return "default";
    return clean;
  }

  function isDateInRange(date, range) {
    if (!range || !date) return false;
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return false;
    const month = d.getMonth() + 1;
    const day = d.getDate();
    const current = month * 100 + day;
    const start = Number(range.startMonth) * 100 + Number(range.startDay);
    const end = Number(range.endMonth) * 100 + Number(range.endDay);
    if (!start || !end) return false;
    if (start <= end) {
      return current >= start && current <= end;
    }
    // Cross-year range (e.g., Dec 1 -> Jan 5)
    return current >= start || current <= end;
  }

  function resolveSeasonId({
    querySeason = "",
    storedSeason = "",
    configSeason = "",
    date = new Date(),
    registry = REGISTRY,
  } = {}) {
    const known = registry || REGISTRY;
    const hasSeason = (id) => Boolean(id && Object.prototype.hasOwnProperty.call(known, id));

    const q = normalizeSeasonId(querySeason);
    if (q === "auto") {
      // Explicit ?season=auto bypasses configSeason and resolves strictly by date.
      for (const [id, def] of Object.entries(known)) {
        if (id !== "default" && def && isDateInRange(date, def.dateRange)) {
          return id;
        }
      }
      return "default";
    }
    if (hasSeason(q)) return q;

    const s = normalizeSeasonId(storedSeason);
    if (hasSeason(s)) return s;

    const cfg = normalizeSeasonId(configSeason);
    if (cfg && cfg !== "auto" && hasSeason(cfg)) {
      return cfg;
    }

    for (const [id, def] of Object.entries(known)) {
      if (id !== "default" && def && isDateInRange(date, def.dateRange)) {
        return id;
      }
    }
    return "default";
  }

  function getSeason(id, registry = REGISTRY) {
    const known = registry || REGISTRY;
    const normalized = normalizeSeasonId(id);
    return known[normalized] || known.default || null;
  }

  function listSeasons(registry = REGISTRY) {
    return Object.keys(registry || REGISTRY);
  }

  function readQuerySeason() {
    try {
      if (typeof window === "undefined") return "";
      return normalizeSeasonId(new URLSearchParams(window.location.search).get("season"));
    } catch {
      return "";
    }
  }

  function readStoredSeason() {
    try {
      if (typeof localStorage === "undefined") return "";
      return normalizeSeasonId(localStorage.getItem(SEASON_STORAGE_KEY));
    } catch {
      return "";
    }
  }

  function readConfigSeason(rootEl) {
    const el = rootEl || (typeof document !== "undefined" ? document.documentElement : null);
    if (!el || !el.dataset) return "";
    return normalizeSeasonId(el.dataset.seasonConfig || el.dataset.season || "");
  }

  function applySeason(seasonId, { persist = false, updateUrl = false, emit = true } = {}) {
    const resolved = getSeason(seasonId) || getSeason("default");
    const nextId = resolved ? resolved.id : "default";
    if (typeof document !== "undefined" && document.documentElement) {
      const root = document.documentElement;
      if (!root.dataset.seasonConfig && root.dataset.season) {
        root.dataset.seasonConfig = root.dataset.season;
      }
      root.dataset.season = nextId;
    }
    if (persist) {
      try {
        localStorage.setItem(SEASON_STORAGE_KEY, nextId);
      } catch {
        /* storage optional */
      }
    }
    if (updateUrl && typeof window !== "undefined" && window.history && typeof window.history.replaceState === "function") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("season", nextId);
        window.history.replaceState(null, "", `${url.pathname}?${url.searchParams}${url.hash}`);
      } catch {
        /* history optional */
      }
    }
    if (emit && typeof window !== "undefined" && typeof CustomEvent === "function") {
      try {
        window.dispatchEvent(new CustomEvent("gsi-season-change", { detail: { seasonId: nextId, season: resolved } }));
      } catch {
        /* event dispatch optional */
      }
    }
    return resolved;
  }

  function getActiveSeason() {
    if (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset.season) {
      return getSeason(document.documentElement.dataset.season);
    }
    return getSeason(
      resolveSeasonId({
        querySeason: readQuerySeason(),
        storedSeason: readStoredSeason(),
        configSeason: readConfigSeason(),
      })
    );
  }

  function cycleSeason() {
    const ids = listSeasons();
    if (ids.length < 2) return getActiveSeason();
    const current = getActiveSeason();
    const idx = ids.indexOf(current ? current.id : "default");
    const nextId = ids[(idx + 1) % ids.length];
    return applySeason(nextId, { persist: true, updateUrl: true, emit: true });
  }

  function clearSeasonOverride() {
    try {
      localStorage.removeItem(SEASON_STORAGE_KEY);
    } catch {
      /* optional */
    }
    const nextId = resolveSeasonId({
      querySeason: "",
      storedSeason: "",
      configSeason: readConfigSeason(),
    });
    return applySeason(nextId, { persist: false, updateUrl: false, emit: true });
  }

  function getSeasonConfigForBuild(configSeason = "auto", date = new Date()) {
    const seasonConfig = normalizeSeasonId(configSeason) || "auto";
    const seasonId = resolveSeasonId({
      querySeason: "",
      storedSeason: "",
      configSeason: seasonConfig,
      date,
    });
    const season = getSeason(seasonId) || getSeason("default");
    return {
      seasonId: season ? season.id : "default",
      seasonConfig,
      season,
    };
  }

  function bootstrapDocument() {
    if (typeof document === "undefined" || !document.documentElement) return null;
    const root = document.documentElement;
    if (!root.dataset.seasonConfig) {
      root.dataset.seasonConfig = root.dataset.season || "";
    }
    const querySeason = readQuerySeason();
    const resolvedId = resolveSeasonId({
      querySeason,
      storedSeason: readStoredSeason(),
      configSeason: root.dataset.seasonConfig,
      date: new Date(),
    });
    return applySeason(resolvedId, { persist: false, updateUrl: false, emit: false });
  }

  const api = Object.freeze({
    SEASON_STORAGE_KEY,
    REGISTRY,
    normalizeSeasonId,
    isDateInRange,
    resolveSeasonId,
    getSeason,
    getSeasonConfigForBuild,
    listSeasons,
    readQuerySeason,
    getActiveSeason,
    applySeason,
    cycleSeason,
    clearSeasonOverride,
  });

  if (typeof window !== "undefined") {
    window.GSISeasons = api;
    bootstrapDocument();

    // Hidden curator keyboard switcher (Alt+Shift+S) for instant season previewing.
    window.addEventListener("keydown", (event) => {
      if (event.altKey && event.shiftKey && String(event.key || "").toLowerCase() === "s") {
        const tag = (event.target && event.target.tagName) || "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        event.preventDefault();
        cycleSeason();
      }
    });
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
