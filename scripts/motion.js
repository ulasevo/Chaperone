/*
 * Shared Chaperone motion orchestrator.
 * Coordinates View Transitions (page navigation, shared hero cover morphs, theme
 * mode radial reveals, grid state switches), discrete dialog/popover show & hide,
 * and reading-room scroll progress bars while honoring prefers-reduced-motion.
 */
(() => {
  const NAV_STORAGE_KEY = "gsi-vt-nav";
  let cachedDiscreteSupport;

  function normalizePathname(input) {
    let raw = String(input || "/").trim();
    if (!raw) return "/";
    try {
      raw = new URL(raw, "https://chaperone.invalid").pathname || "/";
    } catch {
      raw = raw.split(/[?#]/)[0] || "/";
    }
    raw = raw.replace(/\\/g, "/").replace(/^\/Chaperone(?=\/|$)/i, "");
    return raw || "/";
  }

  function routeDepth(pathname) {
    const clean = normalizePathname(pathname);
    if (clean === "/" || clean === "/index.html") return 0;
    if (/^\/entries\/[^/]+/i.test(clean)) return 2;
    if (/^\/p53\/(?!index\.html$)[^/]+/i.test(clean)) return 2;
    return 1;
  }

  function classifyNavigationDirection(fromUrl, toUrl) {
    const fromDepth = routeDepth(fromUrl);
    const toDepth = routeDepth(toUrl);
    if (toDepth > fromDepth) return "forward";
    if (toDepth < fromDepth) return "back";
    return "peer";
  }

  function prefersReducedMotion() {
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

  function canTransitionDisplay() {
    if (cachedDiscreteSupport !== undefined) return cachedDiscreteSupport;
    if (
      typeof document === "undefined" ||
      typeof window === "undefined" ||
      !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
      !document.body
    ) {
      cachedDiscreteSupport = false;
      return false;
    }
    const probe = document.createElement("div");
    probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
    document.body.appendChild(probe);
    window.getComputedStyle(probe).display;
    probe.style.display = "none";
    cachedDiscreteSupport = window.getComputedStyle(probe).display === "block";
    probe.remove();
    return cachedDiscreteSupport;
  }

  function showDiscrete(el) {
    if (!el) return el;
    delete el.dataset.vtCloseId;
    el.removeAttribute("data-closing");
    el.hidden = false;
    return el;
  }

  async function hideDiscrete(el) {
    if (!el || el.hidden) return;
    const token = String(Date.now() + Math.random());
    el.dataset.vtCloseId = token;
    if (prefersReducedMotion()) {
      el.removeAttribute("data-closing");
      el.hidden = true;
      return;
    }
    if (canTransitionDisplay()) {
      el.hidden = true;
    } else {
      el.setAttribute("data-closing", "");
    }
    const animations = typeof el.getAnimations === "function" ? el.getAnimations() : [];
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => window.setTimeout(resolve, 450)),
      ]);
    }
    if (el.dataset.vtCloseId === token && el.hasAttribute("data-closing")) {
      el.removeAttribute("data-closing");
      el.hidden = true;
    }
  }

  function isElementInViewport(el) {
    if (!el || typeof window === "undefined" || typeof el.getBoundingClientRect !== "function") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    const vw = window.innerWidth || 1440;
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < vh && rect.right > 0 && rect.left < vw;
  }

  function applyOriginVars(originEl) {
    if (typeof document === "undefined" || !originEl || typeof originEl.getBoundingClientRect !== "function") {
      return;
    }
    const rect = originEl.getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    const radius = Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y));
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--vt-x", `${x.toFixed(1)}px`);
    rootStyle.setProperty("--vt-y", `${y.toFixed(1)}px`);
    rootStyle.setProperty("--vt-r", `${Math.ceil(radius)}px`);
  }

  function settleTransition(vt, onFinally) {
    if (!vt) {
      if (typeof onFinally === "function") onFinally();
      return Promise.resolve();
    }
    Promise.resolve(vt.ready).catch(() => {});
    Promise.resolve(vt.updateCallbackDone).catch(() => {});
    return Promise.resolve(vt.finished)
      .catch(() => {})
      .finally(() => {
        if (typeof onFinally === "function") onFinally();
      });
  }

  function runTransition(updateFn, options = {}) {
    if (typeof updateFn !== "function") return Promise.resolve();
    const {
      type = "grid",
      scopeEl = null,
      scopeName = "archive-grid",
      originEl = null,
      pillPairs = [],
    } = options;

    if (
      typeof document === "undefined" ||
      typeof document.startViewTransition !== "function" ||
      prefersReducedMotion() ||
      document.hidden
    ) {
      updateFn();
      return Promise.resolve();
    }

    const root = document.documentElement;
    const taggedNodes = [];

    function tagNode(node, vtName) {
      if (!node || !vtName) return;
      node.style.viewTransitionName = vtName;
      taggedNodes.push(node);
    }

    function cleanup() {
      for (const node of taggedNodes) {
        if (node && node.style) {
          node.style.viewTransitionName = "";
        }
      }
      if (root.dataset.vtType === type) {
        delete root.dataset.vtType;
      }
    }

    if (originEl) applyOriginVars(originEl);
    root.dataset.vtType = type;

    if (type === "theme" && originEl) {
      tagNode(originEl, "theme-toggle");
    }

    if (scopeEl && scopeName) {
      tagNode(scopeEl, scopeName);
    }

    const oldPills = [];
    for (const [selector, vtName] of pillPairs) {
      const current = document.querySelector(selector);
      if (current) {
        current.style.viewTransitionName = vtName;
        oldPills.push(current);
        taggedNodes.push(current);
      }
    }

    const wrappedUpdate = () => {
      for (const pill of oldPills) {
        if (pill && pill.style) pill.style.viewTransitionName = "";
      }
      updateFn();
      for (const [selector, vtName] of pillPairs) {
        const next = document.querySelector(selector);
        if (next && !taggedNodes.some((n) => n !== next && n.style?.viewTransitionName === vtName)) {
          tagNode(next, vtName);
        }
      }
    };

    let transition;
    try {
      transition = document.startViewTransition({
        update: wrappedUpdate,
        types: [type],
      });
    } catch {
      try {
        transition = document.startViewTransition(wrappedUpdate);
      } catch {
        cleanup();
        updateFn();
        return Promise.resolve();
      }
    }

    return settleTransition(transition, cleanup);
  }

  function readStoredNav() {
    try {
      const raw = window.sessionStorage?.getItem(NAV_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || Date.now() - Number(parsed.at || 0) > 15000) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeStoredNav(data) {
    try {
      window.sessionStorage?.setItem(NAV_STORAGE_KEY, JSON.stringify({ ...data, at: Date.now() }));
    } catch {
      /* sessionStorage optional */
    }
  }

  function findCoverForLink(link) {
    if (!link) return null;
    const directImg = link.querySelector("img");
    if (directImg && isElementInViewport(directImg)) return directImg;
    return null;
  }

  function findSubpageHeroCover() {
    if (typeof document === "undefined") return null;
    const candidate = document.querySelector(".cover-frame img, .cover, .album-cover, .p53-cover img");
    return isElementInViewport(candidate) ? candidate : null;
  }

  function findMatchingIndexCover(pathname) {
    if (typeof document === "undefined" || !pathname) return null;
    const targetFile = normalizePathname(pathname).split("/").pop();
    if (!targetFile) return null;
    const cards = document.querySelectorAll(".grid a.card, .grid .filter-album-summary");
    for (const card of cards) {
      const href = normalizePathname(card.dataset.baseHref || card.getAttribute("href") || "");
      if (href.split("/").pop() === targetFile) {
        const img = card.querySelector("img");
        if (isElementInViewport(img)) return img;
      }
    }
    return null;
  }

  function setupNavigationTransitions() {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    document.addEventListener(
      "click",
      (ev) => {
        const link = ev.target?.closest?.("a[href]");
        if (!link) return;
        let url;
        try {
          url = new URL(link.href, window.location.href);
        } catch {
          return;
        }
        if (url.origin !== window.location.origin) return;
        const img = findCoverForLink(link);
        writeStoredNav({
          fromPath: window.location.pathname,
          toPath: url.pathname,
          hasCardImg: Boolean(img),
          clickedSelectorPath: normalizePathname(url.pathname),
        });
      },
      { passive: true }
    );

    window.addEventListener("pageswap", (ev) => {
      if (!ev.viewTransition) return;
      settleTransition(ev.viewTransition);
      if (prefersReducedMotion()) return;
      const toUrl = ev.activation?.entry?.url || readStoredNav()?.toPath || "";
      const dir = toUrl ? classifyNavigationDirection(window.location.href, toUrl) : "peer";
      document.documentElement.dataset.vtDir = dir;
      try {
        ev.viewTransition.types?.add(dir);
      } catch {
        /* types optional */
      }
      let outCover = null;
      if (routeDepth(window.location.pathname) === 0 && toUrl) {
        outCover = findMatchingIndexCover(toUrl);
      } else {
        outCover = findSubpageHeroCover();
      }
      if (outCover) {
        outCover.style.viewTransitionName = "active-cover";
      }
    });

    window.addEventListener("pagereveal", (ev) => {
      if (!ev.viewTransition) return;
      const root = document.documentElement;
      const fromUrl = window.navigation?.activation?.from?.url || readStoredNav()?.fromPath || "";
      const entryUrl = window.navigation?.activation?.entry?.url || window.location.href;
      const dir = fromUrl ? classifyNavigationDirection(fromUrl, entryUrl) : "peer";
      root.dataset.vtDir = dir;
      try {
        ev.viewTransition.types?.add(dir);
      } catch {
        /* types optional */
      }

      let inCover = null;
      if (!prefersReducedMotion()) {
        const depth = routeDepth(window.location.pathname);
        if (depth > 0) {
          inCover = findSubpageHeroCover();
        } else if (dir === "back" && fromUrl) {
          inCover = findMatchingIndexCover(fromUrl);
        }
        if (inCover) {
          inCover.style.viewTransitionName = "active-cover";
        }
      }

      settleTransition(ev.viewTransition, () => {
        if (inCover && inCover.style) inCover.style.viewTransitionName = "";
        delete root.dataset.vtDir;
      });
    });
  }

  function mountReadingProgress() {
    if (typeof document === "undefined" || !document.body) return;
    if (!document.body.matches(".art-room, .p53-landing-room, .p53-transmission-room")) return;
    if (document.querySelector(".gsi-scroll-progress")) return;
    const bar = document.createElement("div");
    bar.className = "gsi-scroll-progress";
    bar.setAttribute("aria-hidden", "true");
    document.body.prepend(bar);
  }

  const api = Object.freeze({
    routeDepth,
    classifyNavigationDirection,
    prefersReducedMotion,
    canTransitionDisplay,
    showDiscrete,
    hideDiscrete,
    runTransition,
  });

  if (typeof window !== "undefined") {
    window.GSIMotion = api;
    setupNavigationTransitions();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mountReadingProgress, { once: true });
    } else {
      mountReadingProgress();
    }
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
