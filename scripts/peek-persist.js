/*
 * Cross-page soft-navigation persistence while PEEK audio preview is active.
 * Intercepts internal archive links (Home, Entries, Albums, Artists, Radio P53)
 * ONLY when window.GSIPeekAudio?.isActive?.() is true, keeping #peek-dock and its
 * live <audio> playback mounted with zero audio gap and preserving the playing
 * track's room colors on #peek-dock.
 */
(() => {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.GSIPeekPersist) return;

  const PRESERVED_CSS_BASES = new Set([
    "gsi-tokens.css",
    "peek-dock.css",
    "theme-mode.css",
    "art-room.css",
  ]);

  const EXCLUDED_HTML_RE = /(?:^|\/)(?:recommend|inbox|share|404)\.html$/i;
  const ARCHIVE_ROUTE_RE = /(?:^|\/)(?:index\.html|(?:entries|artists|albums|p53)\/[^/]+\.html)$/i;

  let navToken = 0;
  let activeCleanups = [];
  const loadedScripts = new Set();

  function registerCleanup(fn) {
    if (typeof fn === "function") activeCleanups.push(fn);
  }

  function runCleanups() {
    const fns = activeCleanups;
    activeCleanups = [];
    for (const fn of fns) {
      try {
        fn();
      } catch {
        /* ignore cleanup error */
      }
    }
  }

  function isPeekActive() {
    try {
      return Boolean(
        window.GSIPeekAudio &&
          typeof window.GSIPeekAudio.isActive === "function" &&
          window.GSIPeekAudio.isActive()
      );
    } catch {
      return false;
    }
  }

  function cssBasename(href) {
    try {
      const u = new URL(href, window.location.href);
      const parts = u.pathname.split("/").filter(Boolean);
      return (parts[parts.length - 1] || "").toLowerCase();
    } catch {
      const clean = String(href || "").split("?")[0].split("#")[0];
      const parts = clean.split("/").filter(Boolean);
      return (parts[parts.length - 1] || "").toLowerCase();
    }
  }

  function isArchiveRoute(inputUrl) {
    let url;
    try {
      url = inputUrl instanceof URL ? inputUrl : new URL(String(inputUrl), window.location.href);
    } catch {
      return false;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.origin !== window.location.origin) return false;
    const pathname = url.pathname || "/";
    if (EXCLUDED_HTML_RE.test(pathname)) return false;
    if (pathname.endsWith("/")) return true;
    return ARCHIVE_ROUTE_RE.test(pathname);
  }

  function isSameDocumentHash(targetUrl) {
    try {
      const current = new URL(window.location.href);
      const target = targetUrl instanceof URL ? targetUrl : new URL(String(targetUrl), window.location.href);
      return (
        target.origin === current.origin &&
        target.pathname === current.pathname &&
        target.search === current.search &&
        Boolean(target.hash)
      );
    } catch {
      return false;
    }
  }

  function waitForStylesheet(linkEl, timeoutMs = 3000) {
    return new Promise((resolve) => {
      if (linkEl.sheet) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        linkEl.removeEventListener("load", done);
        linkEl.removeEventListener("error", done);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      linkEl.addEventListener("load", done, { once: true });
      linkEl.addEventListener("error", done, { once: true });
    });
  }

  async function prepareStylesheets(parsedDoc, targetUrl) {
    const head = document.head;
    if (!head) return () => {};

    const targetLinks = Array.from(parsedDoc.querySelectorAll('link[rel="stylesheet"][href]'));
    const targetSpecs = [];
    const targetBases = new Set();
    let seenThemeMode = false;

    for (const link of targetLinks) {
      const rawHref = link.getAttribute("href");
      if (!rawHref) continue;
      let absHref;
      try {
        absHref = new URL(rawHref, targetUrl).href;
      } catch {
        continue;
      }
      const base = cssBasename(absHref);
      if (!base) continue;
      targetBases.add(base);
      const afterThemeMode = seenThemeMode;
      if (base === "theme-mode.css") seenThemeMode = true;
      targetSpecs.push({ absHref, base, afterThemeMode });
    }

    const existingLinks = Array.from(head.querySelectorAll('link[rel="stylesheet"][href]'));
    const existingByBase = new Map();
    for (const el of existingLinks) {
      const base = cssBasename(el.href || el.getAttribute("href"));
      if (base && !existingByBase.has(base)) existingByBase.set(base, el);
    }

    const tokensLink = existingByBase.get("gsi-tokens.css") || null;
    const peekDockLink = existingByBase.get("peek-dock.css") || null;
    const themeModeLink = existingByBase.get("theme-mode.css") || null;

    const loadPromises = [];
    for (const spec of targetSpecs) {
      if (existingByBase.has(spec.base)) continue;
      const el = document.createElement("link");
      el.rel = "stylesheet";
      el.href = spec.absHref;
      el.dataset.gsiSoftCss = "true";

      if (spec.base === "art-room.css" && tokensLink && tokensLink.parentNode === head) {
        head.insertBefore(el, tokensLink.nextSibling);
      } else if (spec.base === "peek-dock.css" && themeModeLink && themeModeLink.parentNode === head) {
        head.insertBefore(el, themeModeLink);
      } else if (!spec.afterThemeMode) {
        const anchor =
          (peekDockLink && peekDockLink.parentNode === head ? peekDockLink : null) ||
          (themeModeLink && themeModeLink.parentNode === head ? themeModeLink : null);
        if (anchor) head.insertBefore(el, anchor);
        else head.appendChild(el);
      } else if (themeModeLink && themeModeLink.parentNode === head) {
        head.insertBefore(el, themeModeLink.nextSibling);
      } else {
        head.appendChild(el);
      }

      existingByBase.set(spec.base, el);
      loadPromises.push(waitForStylesheet(el));
    }

    if (loadPromises.length) {
      await Promise.all(loadPromises);
    }

    return function cleanupStaleStylesheets() {
      const currentLinks = Array.from(head.querySelectorAll('link[rel="stylesheet"][href]'));
      for (const el of currentLinks) {
        const base = cssBasename(el.href || el.getAttribute("href"));
        if (!base) continue;
        if (PRESERVED_CSS_BASES.has(base)) continue;
        if (!targetBases.has(base)) {
          el.remove();
        }
      }
    };
  }

  function loadScriptOnce(rawSrc, baseUrl) {
    let absSrc;
    try {
      absSrc = new URL(rawSrc, baseUrl).href;
    } catch {
      return Promise.resolve();
    }
    const base = cssBasename(absSrc);
    if (loadedScripts.has(base)) return Promise.resolve();
    const existing = Array.from(document.querySelectorAll("script[src]")).some(
      (s) => cssBasename(s.src || s.getAttribute("src")) === base
    );
    if (existing) {
      loadedScripts.add(base);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = absSrc;
      script.async = false;
      script.onload = () => {
        loadedScripts.add(base);
        resolve();
      };
      script.onerror = () => resolve();
      document.head.appendChild(script);
    });
  }

  function syncThemeToggle() {
    window.GSITheme?.syncToggle?.();
  }

  async function hydrateEntryPage(targetUrl) {
    const contextNode = document.querySelector("#gsi-entry-context");
    if (!contextNode || !window.GSIContext) return;
    let entryContext = {};
    try {
      entryContext = JSON.parse(contextNode.textContent || "{}");
    } catch {
      return;
    }

    document.querySelectorAll(".section-info-button").forEach((button) => {
      if (button.dataset?.infoBound === "true") return;
      if (button.dataset) button.dataset.infoBound = "true";
      button.addEventListener("click", () => {
        const card = button.closest(".section-card");
        const help = card?.querySelector(".section-help");
        if (!help) return;
        const willOpen = button.getAttribute("aria-expanded") !== "true";
        card?.classList.toggle("is-help-open", willOpen);
        help.classList.toggle("open", willOpen);
        help.setAttribute("aria-hidden", String(!willOpen));
        button.setAttribute("aria-expanded", String(willOpen));
      });
    });

    const filterLabels = entryContext.filterLabels || {};
    const expectedArtistRoute = entryContext.artistSlug || "";
    const artistName = entryContext.artistName || "";
    const hasArtistRoom = entryContext.hasArtistRoom === true;

    function syncLinks() {
      const archiveState = window.GSIContext.read();
      const filter = archiveState.get("filter");
      const artistRoute = archiveState.get("artist");
      const archiveParams = window.GSIContext.archiveParams({ state: archiveState, filterLabels });
      const archiveHref = window.GSIContext.href("../index.html", archiveParams);

      document.querySelectorAll("#trace-archive").forEach((link) => {
        link.href = archiveHref;
      });
      document.querySelectorAll("[data-artist-base-href], [data-album-base-href]").forEach((link) => {
        const contextParams = new URLSearchParams(archiveParams);
        if (link.dataset.albumBaseHref && hasArtistRoom && artistRoute === expectedArtistRoute) {
          contextParams.set("artist", artistRoute);
        }
        const baseHref = link.dataset.artistBaseHref || link.dataset.albumBaseHref;
        link.href = `${baseHref}${contextParams.size ? `?${contextParams}` : ""}`;
      });
      document.querySelectorAll("[data-filter-route]").forEach((link) => {
        if (link.dataset.filterRoute === filter) {
          link.hidden = true;
          return;
        }
        link.hidden = false;
        const filterParams = new URLSearchParams(archiveParams);
        filterParams.set("filter", link.dataset.filterRoute);
        link.href = `../index.html?${filterParams}`;
      });
      document.querySelectorAll("#entry-prev-next a[data-route-base-href]").forEach((link) => {
        const baseHref = link.dataset.routeBaseHref;
        if (baseHref) link.href = window.GSIContext.href(baseHref, archiveParams);
      });
      const alsoAppears = document.querySelector("#also-appears");
      if (alsoAppears) {
        alsoAppears
          .querySelectorAll("a[href]:not([data-filter-route]):not([data-artist-base-href]):not([data-album-base-href])")
          .forEach((link) => {
            const rawHref = link.getAttribute("href") || link.href || "";
            const baseHref = link.dataset.routeBaseHref || String(rawHref).split("?")[0];
            if (!baseHref) return;
            link.dataset.routeBaseHref = baseHref;
            link.href = window.GSIContext.href(baseHref, archiveParams);
          });
        const visibleAlso = [...alsoAppears.querySelectorAll("a")].filter((l) => !l.hidden);
        alsoAppears.querySelectorAll("a").forEach((l) => l.removeAttribute("data-last-visible"));
        if (visibleAlso.length) visibleAlso[visibleAlso.length - 1].setAttribute("data-last-visible", "true");
        alsoAppears.hidden = visibleAlso.length === 0;
      }
      document.querySelectorAll(".p53-counterpart[data-base-href]").forEach((link) => {
        const p53Params = new URLSearchParams(archiveParams);
        if (hasArtistRoom && artistRoute === expectedArtistRoute) p53Params.set("artist", artistRoute);
        link.href = `${link.dataset.baseHref}${p53Params.size ? `?${p53Params}` : ""}`;
      });
      const giftTheme = archiveParams.get("theme");
      const giftSeason = archiveParams.get("season");
      document.querySelectorAll("#room-gift-trigger[data-gift-base-href], #entry-story-btn-gift").forEach((link) => {
        const raw = link.dataset?.giftBaseHref || link.getAttribute("href") || "";
        if (!raw) return;
        const [pathPart, queryPart = ""] = String(raw).split("?");
        const merged = new URLSearchParams(queryPart);
        if (giftTheme) merged.set("theme", giftTheme);
        if (giftSeason) merged.set("season", giftSeason);
        link.href = merged.size ? `${pathPart}?${merged}` : pathPart;
      });

      const hasFilterSegment = Boolean(filter && Object.hasOwn(filterLabels, filter));
      const hasArtistSegment = Boolean(hasArtistRoom && artistRoute === expectedArtistRoute);
      const contextSep = document.querySelector("#trace-context-separator");
      const filterSep = document.querySelector("#trace-filter-separator");
      if (contextSep) contextSep.classList.toggle("hidden", !(hasFilterSegment || hasArtistSegment));
      if (filterSep) filterSep.classList.toggle("hidden", !(hasFilterSegment && hasArtistSegment));

      const traceFilter = document.querySelector("#trace-filter");
      if (traceFilter) {
        if (hasFilterSegment) {
          traceFilter.textContent = filterLabels[filter];
          traceFilter.href = archiveHref;
          traceFilter.classList.remove("hidden");
        } else {
          traceFilter.classList.add("hidden");
        }
      }
      const traceArtist = document.querySelector("#trace-artist");
      if (traceArtist) {
        if (hasArtistSegment) {
          traceArtist.textContent = artistName.toUpperCase();
          traceArtist.href = `../artists/${expectedArtistRoute}.html${archiveParams.size ? `?${archiveParams}` : ""}`;
          traceArtist.classList.remove("hidden");
        } else {
          traceArtist.classList.add("hidden");
        }
      }
    }

    syncLinks();
    window.addEventListener("gsi-theme-change", syncLinks);
    registerCleanup(() => window.removeEventListener("gsi-theme-change", syncLinks));

    const fill = document.querySelector("#reading-progress-fill");
    if (fill) {
      let rafPending = false;
      const updateProgress = () => {
        rafPending = false;
        const maxScroll = Math.max(0, (document.documentElement?.scrollHeight || 0) - window.innerHeight);
        const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 0;
        fill.style.setProperty("--reading-progress", ratio.toFixed(4));
      };
      const scheduleProgress = () => {
        if (rafPending) return;
        rafPending = true;
        window.requestAnimationFrame(updateProgress);
      };
      updateProgress();
      window.addEventListener("scroll", scheduleProgress, { passive: true });
      window.addEventListener("resize", scheduleProgress, { passive: true });
      registerCleanup(() => {
        window.removeEventListener("scroll", scheduleProgress);
        window.removeEventListener("resize", scheduleProgress);
      });
    }

    rebindPeek(entryContext.track || "");
    const heartCleanup = window.GSIHeartFeedback?.init?.();
    if (typeof heartCleanup === "function") registerCleanup(heartCleanup);
    if (!window.GSIStoryStudio) {
      await loadScriptOnce("../scripts/story-studio.js", targetUrl);
    }
    window.GSIStoryStudio?.initEntryStoryStudio?.();
  }

  function hydrateAlbumPage() {
    const dataNode = document.querySelector("#album-room-data");
    if (!dataNode || !window.GSIContext) return;
    let roomData = {};
    try {
      roomData = JSON.parse(dataNode.textContent || "{}");
    } catch {
      return;
    }
    const filterKeys = Array.isArray(roomData.filterKeys) ? roomData.filterKeys : [];
    function syncLinks() {
      const state = window.GSIContext.read();
      const roomParams = window.GSIContext.archiveParams({ state, filterKeys });
      const artistParams = new URLSearchParams(roomParams);
      const entryParams = new URLSearchParams(roomParams);
      const incomingArtist = state.get("artist");
      if (incomingArtist) {
        artistParams.set("artist", incomingArtist);
        entryParams.set("artist", incomingArtist);
      }
      const returnLink = document.querySelector("#album-archive-return");
      if (returnLink) returnLink.href = window.GSIContext.href("../index.html", roomParams);
      document.querySelectorAll("[data-artist-base-href]").forEach((link) => {
        link.href = window.GSIContext.href(link.dataset.artistBaseHref, artistParams);
      });
      document.querySelectorAll("[data-entry-base-href]").forEach((link) => {
        link.href = window.GSIContext.href(link.dataset.entryBaseHref, entryParams);
      });
      document.querySelectorAll("[data-request-base-href]").forEach((link) => {
        const [pathPart, queryPart = ""] = (link.dataset.requestBaseHref || "").split("?");
        const merged = new URLSearchParams(queryPart);
        roomParams.forEach((value, key) => {
          if (!merged.has(key)) merged.set(key, value);
        });
        link.href = window.GSIContext.href(pathPart, merged);
      });
    }
    syncLinks();
    window.addEventListener("gsi-theme-change", syncLinks);
    registerCleanup(() => window.removeEventListener("gsi-theme-change", syncLinks));
    rebindPeek("");
  }

  function hydrateArtistPage() {
    const dataNode = document.querySelector("#artist-room-data");
    if (!dataNode || !window.GSIContext) return;
    let roomData = {};
    try {
      roomData = JSON.parse(dataNode.textContent || "{}");
    } catch {
      return;
    }
    const filterKeys = Array.isArray(roomData.filterKeys) ? roomData.filterKeys : [];
    const filterLabels =
      roomData.filterLabels && typeof roomData.filterLabels === "object" ? roomData.filterLabels : {};
    function syncLinks() {
      const state = window.GSIContext.read();
      const roomParams = window.GSIContext.archiveParams({ state, filterKeys });
      const filter = state.get("filter");
      const artistReturn = document.querySelector("#artist-archive-return");
      if (artistReturn) artistReturn.href = window.GSIContext.href("../index.html", roomParams);
      const filterLink = document.querySelector("#artist-filter-return");
      const sep =
        document.querySelector("#artist-context-separator") ||
        document.querySelector("#artist-filter-separator");
      if (filter && Object.hasOwn(filterLabels, filter)) {
        if (filterLink) {
          filterLink.textContent = String(filterLabels[filter]).toUpperCase();
          filterLink.href = window.GSIContext.href("../index.html", roomParams);
          filterLink.hidden = false;
          if (sep) sep.hidden = false;
        }
      } else if (filterLink) {
        filterLink.hidden = true;
        if (sep) sep.hidden = true;
      }
      document.querySelectorAll("[data-entry-base-href], [data-context-base-href]").forEach((link) => {
        const contextParams = new URLSearchParams(roomParams);
        if (roomData.artistSlug) contextParams.set("artist", roomData.artistSlug);
        const baseHref = link.dataset.entryBaseHref || link.dataset.contextBaseHref;
        link.href = window.GSIContext.href(baseHref, contextParams);
      });
    }
    syncLinks();
    window.addEventListener("gsi-theme-change", syncLinks);
    registerCleanup(() => window.removeEventListener("gsi-theme-change", syncLinks));
    rebindPeek("");
  }

  async function hydrateP53LandingPage(targetUrl) {
    if (!window.GSIP53Landing) {
      await loadScriptOnce("../scripts/p53-landing.js", targetUrl);
    }
    if (window.GSIP53Landing && typeof window.GSIP53Landing.mount === "function") {
      const cleanup = window.GSIP53Landing.mount();
      if (typeof cleanup === "function") registerCleanup(cleanup);
      rebindPeek("");
      return;
    }
    const contextNode = document.querySelector("#p53-landing-context");
    if (!contextNode || !window.GSIContext) return;
    let landingContext = {};
    try {
      landingContext = JSON.parse(contextNode.textContent || "{}");
    } catch {
      landingContext = {};
    }
    function syncLinks() {
      const p53State = window.GSIContext.read();
      const p53Params = window.GSIContext.archiveParams({
        state: p53State,
        filterLabels: landingContext.filterLabels || {},
      });
      const p53Artist = p53State.get("artist");
      const artistSlugs = Array.isArray(landingContext.artistSlugs) ? landingContext.artistSlugs : [];
      if (p53Artist && artistSlugs.includes(p53Artist)) p53Params.set("artist", p53Artist);
      const query = p53Params.size ? `?${p53Params}` : "";
      const homeParams = new URLSearchParams(p53Params);
      homeParams.delete("artist");
      const homeQuery = homeParams.size ? `?${homeParams}` : "";
      const homeReturn = document.querySelector("#p53-home-return");
      if (homeReturn) homeReturn.href = `../index.html${homeQuery}`;
      document.querySelectorAll("[data-base-href]").forEach((link) => {
        link.href = `${link.dataset.baseHref}${query}`;
      });
    }
    syncLinks();
    window.addEventListener("gsi-theme-change", syncLinks);
    registerCleanup(() => window.removeEventListener("gsi-theme-change", syncLinks));
    rebindPeek("");
  }

  async function hydrateP53TransmissionPage(targetUrl) {
    const contextNode = document.querySelector("#p53-transmission-context");
    if (!contextNode || !window.GSIContext) return;
    if (!window.GSIP53Transmission) {
      await loadScriptOnce("../scripts/p53-transmission.js", targetUrl);
    }
    if (window.GSIP53Transmission && typeof window.GSIP53Transmission.init === "function") {
      const p53Cleanup = window.GSIP53Transmission.init();
      if (typeof p53Cleanup === "function") registerCleanup(p53Cleanup);
    }
    const heartCleanup = window.GSIHeartFeedback?.init?.();
    if (typeof heartCleanup === "function") registerCleanup(heartCleanup);
  }

  async function hydrateHomePage(targetUrl) {
    const filterDataNode = document.querySelector("#gsi-filter-data");
    if (!filterDataNode || !window.GSIContext) return;

    const neededScripts = [
      ["GSIHomeState", "scripts/home-state.js"],
      ["GSIHomeLayout", "scripts/home-layout.js"],
      ["GSIHomeFormat", "scripts/home-format.js"],
      ["GSIHomeFilters", "scripts/home-filters.js"],
      ["GSIWntBot", "scripts/wnt-bot.js"],
    ];
    for (const [globalKey, relPath] of neededScripts) {
      if (!window[globalKey]) {
        await loadScriptOnce(relPath, targetUrl);
      }
    }

    if (!window.GSICommandPalette) {
      await loadScriptOnce("scripts/command-palette.js", targetUrl);
    } else {
      const trigger = document.getElementById("gsi-command-trigger");
      if (trigger) trigger.setAttribute("aria-expanded", "false");
    }

    const homeState = window.GSIHomeState;
    const homeLayout = window.GSIHomeLayout;
    const homeFormat = window.GSIHomeFormat;
    const homeFilters = window.GSIHomeFilters;
    if (!homeState || !homeLayout || !homeFormat || !homeFilters) return;

    let filterInfo = {};
    try {
      filterInfo = JSON.parse(filterDataNode.textContent || "{}");
    } catch {
      filterInfo = {};
    }

    const viewButtons = document.querySelectorAll(".view-btn");
    const formatButtons = document.querySelectorAll(".format-option");
    const formatControl = document.querySelector(".format-control");
    const allowedViews = window.GSIContext.allowedViews;
    const buttons = document.querySelectorAll(".filter-btn");
    const cards = document.querySelectorAll(".card");
    const grid = document.querySelector(".grid");
    const state = { activeFilter: null, activeFormat: "songs", searchQuery: "", searchTextBySlug: null };

    function explicitQuerySeason() {
      const raw = String(window.GSIContext.read().get("season") || "").trim().toLowerCase();
      if (/^[a-z0-9_-]{1,24}$/.test(raw)) return raw;
      try {
        const storageKey = window.GSISeasons?.SEASON_STORAGE_KEY || "gsi-season-override";
        const stored = String(localStorage.getItem(storageKey) || "").trim().toLowerCase();
        if (/^[a-z0-9_-]{1,24}$/.test(stored)) return stored;
      } catch {
        /* optional */
      }
      return "";
    }

    function contextHref(baseHref) {
      return homeState.contextHref({
        baseHref,
        activeFilter: state.activeFilter,
        activeView: document.body.dataset.view,
        activeFormat: state.activeFormat,
        activeTheme: document.documentElement.dataset.gsiTheme,
        activeSeason: explicitQuerySeason(),
        allowedViews,
        allowedThemes: window.GSIContext.allowedThemes,
      });
    }

    function syncContext() {
      document.querySelectorAll("[data-base-href], [data-group-base-href]").forEach((link) => {
        link.href = contextHref(link.dataset.baseHref || link.dataset.groupBaseHref);
      });
      const params = new URLSearchParams();
      if (state.activeFilter) params.set("filter", state.activeFilter);
      if (allowedViews.has(document.body.dataset.view)) params.set("view", document.body.dataset.view);
      if (state.activeFormat === "albums") params.set("format", state.activeFormat);
      const activeTheme = window.GSIContext.currentTheme();
      if (activeTheme) params.set("theme", activeTheme);
      const querySeason = explicitQuerySeason();
      if (querySeason) params.set("season", querySeason);
      document.querySelectorAll(".recommend-link").forEach((link) => {
        const recParams = new URLSearchParams();
        if (activeTheme) recParams.set("theme", activeTheme);
        if (querySeason) recParams.set("season", querySeason);
        link.href = recParams.size ? `recommend.html?${recParams}` : "recommend.html";
      });
      const query = params.size ? `?${params}` : "";
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${query}${window.location.hash}`);
    }

    const layout = homeLayout.create({
      viewButtons,
      grid,
      allowedViews,
      storeView: (v) => window.GSIContext.storeView(v),
      syncContext,
    });
    const format = homeFormat.create({
      state,
      formatButtons,
      formatControl,
      cards,
      grid,
      homeState,
      contextHref,
      syncContext,
    });
    const filters = homeFilters.create({
      state,
      filterInfo,
      buttons,
      box: document.querySelector("#filter-description-box"),
      title: document.querySelector("#filter-title"),
      description: document.querySelector("#filter-description"),
      playlistCard: document.querySelector("#playlist-card"),
      playlistCover: document.querySelector("#playlist-cover"),
      playlistCta: document.querySelector("#playlist-cta"),
      layoutFormatControls: document.querySelector(".layout-format-controls"),
      filterCount: document.querySelector("#filter-count"),
      filterRoomLabel: document.querySelector("#filter-room-label"),
      filterDecor: document.querySelector("#filter-decor"),
      homeState,
      renderFilterAlbumGroups: format.renderFilterAlbumGroups,
      syncContext,
    });

    if (window.GSIWntBot && typeof window.GSIWntBot.create === "function") {
      window.GSIWntBot.create({ contextHref });
    }

    const requestedState = window.GSIContext.read();
    const requestedView = requestedState.get("view");
    const requestedFilter = requestedState.get("filter");
    const requestedFormat = requestedState.get("format");
    const savedView = window.GSIContext.loadView("wall");
    layout.applyView(allowedViews.has(requestedView) ? requestedView : savedView, false, false);
    format.applyFormat(requestedFormat === "albums" ? "albums" : "songs", false);
    if (requestedFilter && Object.hasOwn(filterInfo, requestedFilter)) {
      filters.setFilter(requestedFilter, false, false);
    } else {
      filters.clearFilter(false);
    }
    syncContext();

    window.addEventListener("gsi-theme-change", syncContext);
    window.addEventListener("gsi-season-change", syncContext);
    registerCleanup(() => {
      window.removeEventListener("gsi-theme-change", syncContext);
      window.removeEventListener("gsi-season-change", syncContext);
    });
    rebindPeek("");
  }

  function rebindPeek(trackName) {
    const api = window.GSIPeekAudio;
    if (!api) return;
    if (typeof api.rebindPageTriggers === "function") {
      api.rebindPageTriggers({ trackName });
    } else if (typeof api.mount === "function") {
      api.mount({ trackName });
    }
  }

  async function hydrateCurrentPage(targetUrl) {
    syncThemeToggle();
    if (document.querySelector("#gsi-entry-context")) {
      await hydrateEntryPage(targetUrl);
    } else if (document.querySelector("#album-room-data")) {
      hydrateAlbumPage();
    } else if (document.querySelector("#artist-room-data")) {
      hydrateArtistPage();
    } else if (document.querySelector("#p53-landing-context")) {
      await hydrateP53LandingPage(targetUrl);
    } else if (document.querySelector("#p53-transmission-context")) {
      await hydrateP53TransmissionPage(targetUrl);
    } else if (document.querySelector("#gsi-filter-data")) {
      await hydrateHomePage(targetUrl);
    } else {
      rebindPeek("");
    }
  }

  function syncBodyDataset(sourceBody) {
    for (const key of Object.keys(document.body.dataset)) {
      delete document.body.dataset[key];
    }
    for (const attr of Array.from(sourceBody.attributes)) {
      if (attr.name.startsWith("data-")) {
        document.body.setAttribute(attr.name, attr.value);
      }
    }
  }

  function isPreservedBodyNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.id === "peek-dock") return true;
    if (node.id === "gsi-command-dialog") return true;
    if (node.tagName === "AUDIO") return true;
    if (node.tagName === "SCRIPT" && node.getAttribute("type") !== "application/json") return true;
    return false;
  }

  function swapBodyContent(parsedDoc) {
    // Close any open dialogs before swapping
    document.querySelectorAll("dialog[open]").forEach((dlg) => {
      try {
        if (typeof dlg.close === "function") dlg.close();
        else dlg.removeAttribute("open");
      } catch {
        /* ignore */
      }
    });
    document.body.classList.remove("has-command-palette");

    const keepPeekDock = document.body.classList.contains("has-peek-dock") || isPeekActive();
    const keepPeekExpanded = document.body.classList.contains("has-peek-dock-expanded");
    const keepAuditioning = document.body.classList.contains("signal-auditioning");

    // Apply target body classes, room palette CSS custom properties, and data-* attrs
    document.body.className = parsedDoc.body.className || "";
    if (keepPeekDock) document.body.classList.add("has-peek-dock");
    if (keepPeekExpanded) document.body.classList.add("has-peek-dock-expanded");
    if (keepAuditioning) document.body.classList.add("signal-auditioning");
    document.body.style.cssText = parsedDoc.body.getAttribute("style") || "";
    syncBodyDataset(parsedDoc.body);

    const peekDock = document.getElementById("peek-dock");

    // Remove previous page's content nodes while leaving #peek-dock, <audio>, and live scripts untouched
    for (const child of Array.from(document.body.children)) {
      if (isPreservedBodyNode(child)) continue;
      child.remove();
    }

    // Insert target page's body content (including <header class="site-hero">, <main>, #wnt-dock, modals, JSON scripts)
    const frag = document.createDocumentFragment();
    for (const child of Array.from(parsedDoc.body.children)) {
      if (child.id === "peek-dock" || child.id === "gsi-command-dialog") continue;
      if (child.tagName === "SCRIPT" && child.getAttribute("type") !== "application/json") continue;
      frag.appendChild(document.importNode(child, true));
    }

    if (peekDock && peekDock.parentNode === document.body) {
      document.body.insertBefore(frag, peekDock);
    } else {
      document.body.appendChild(frag);
    }
  }

  function scrollAfterNavigation(targetUrl) {
    try {
      const u = new URL(targetUrl, window.location.href);
      if (u.hash && u.hash.length > 1) {
        const targetEl = document.getElementById(decodeURIComponent(u.hash.slice(1)));
        if (targetEl && typeof targetEl.scrollIntoView === "function") {
          targetEl.scrollIntoView({ behavior: "auto" });
          return;
        }
      }
    } catch {
      /* ignore hash scroll error */
    }
    try {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    } catch {
      window.scrollTo(0, 0);
    }
  }

  async function navigate(rawTargetUrl, { push = true } = {}) {
    const token = ++navToken;
    let targetUrl;
    try {
      targetUrl = new URL(String(rawTargetUrl), window.location.href).href;
    } catch {
      return false;
    }

    const fallback = () => {
      if (push) window.location.href = targetUrl;
      else window.location.reload();
    };

    try {
      const response = await fetch(targetUrl, {
        credentials: "same-origin",
        headers: { Accept: "text/html,application/xhtml+xml" },
      });
      if (token !== navToken) return false;
      if (!response.ok) {
        fallback();
        return false;
      }
      const html = await response.text();
      if (token !== navToken) return false;

      const parser = new DOMParser();
      const parsedDoc = parser.parseFromString(html, "text/html");
      if (!parsedDoc || !parsedDoc.body || !parsedDoc.querySelector("main")) {
        fallback();
        return false;
      }

      const finalUrl = response.url || targetUrl;
      const cleanupStaleStylesheets = await prepareStylesheets(parsedDoc, finalUrl);
      if (token !== navToken) return false;

      runCleanups();

      if (push) {
        window.history.pushState({ gsiSoftNav: true, url: finalUrl }, "", finalUrl);
      }

      document.title = parsedDoc.title || document.title;
      swapBodyContent(parsedDoc);
      cleanupStaleStylesheets();
      scrollAfterNavigation(finalUrl);

      await hydrateCurrentPage(finalUrl);
      if (token !== navToken) return false;

      try {
        window.dispatchEvent(new CustomEvent("gsi-soft-nav", { detail: { url: finalUrl } }));
      } catch {
        /* ignore */
      }
      return true;
    } catch {
      if (token === navToken) fallback();
      return false;
    }
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    if (event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!isPeekActive()) return;

    const target = event.target;
    const anchor = target && typeof target.closest === "function" ? target.closest("a[href]") : null;
    if (!anchor) return;
    if (anchor.hasAttribute("download")) return;
    const linkTarget = String(anchor.getAttribute("target") || "").trim();
    if (linkTarget && linkTarget !== "_self") return;

    const rawHref = anchor.getAttribute("href");
    if (!rawHref || rawHref.startsWith("#")) return;

    let resolvedUrl;
    try {
      resolvedUrl = new URL(anchor.href, window.location.href);
    } catch {
      return;
    }

    if (isSameDocumentHash(resolvedUrl)) return;
    if (!isArchiveRoute(resolvedUrl)) return;

    event.preventDefault();
    navigate(resolvedUrl.href, { push: true });
  });

  window.addEventListener("popstate", () => {
    if (!isPeekActive()) return;
    const dest = window.location.href;
    if (!isArchiveRoute(dest)) {
      window.location.reload();
      return;
    }
    navigate(dest, { push: false });
  });

  window.GSIPeekPersist = Object.freeze({
    isArchiveRoute,
    navigate,
  });
})();
