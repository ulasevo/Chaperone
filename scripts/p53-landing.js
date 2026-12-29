/*
 * Radio P53 landing-page context, focus behavior, and live continuous radio player.
 * Links inherit the route context, while IntersectionObserver only adds a visual
 * focus class; native document scrolling remains the source of movement.
 */
(() => {
  function mountP53Landing() {
    const contextNode = document.querySelector("#p53-landing-context");
    let landingContext = {};
    if (contextNode) {
      try {
        landingContext = JSON.parse(contextNode.textContent || "{}");
      } catch {
        landingContext = {};
      }
    }
    let queue = Array.isArray(landingContext.queue) ? landingContext.queue : [];
    const cleanups = [];

    function syncLinks() {
      if (!window.GSIContext) return;
      const p53State = GSIContext.read();
      const p53Params = GSIContext.archiveParams({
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
    cleanups.push(() => window.removeEventListener("gsi-theme-change", syncLinks));

    const toggleBtn = document.getElementById("p53-tuner-toggle");
    const labelEl = toggleBtn?.querySelector(".p53-hero-play-label") || null;

    function syncRadioUi(detail) {
      const state = detail || window.GSIPeekAudio?.getRadioState?.() || {
        active: false,
        radioMode: false,
        state: "idle",
        item: null,
      };
      const isPlaying = Boolean(state.radioMode && state.state === "playing");
      const isPaused = Boolean(state.radioMode && state.state === "paused");
      const activeSlug = state.radioMode && state.item ? state.item.slug : "";

      if (toggleBtn) {
        toggleBtn.setAttribute("aria-pressed", String(isPlaying));
        toggleBtn.classList.toggle("is-playing", isPlaying);
        toggleBtn.setAttribute(
          "aria-label",
          isPlaying ? "Pause Radio P53" : isPaused ? "Resume Radio P53" : "Play Radio P53"
        );
        if (labelEl) {
          labelEl.textContent = isPlaying ? "PAUSE" : isPaused ? "RESUME" : "TUNE IN";
        }
      }

      document.querySelectorAll(".transmission-card[data-slug]").forEach((card) => {
        card.classList.toggle("is-broadcasting", Boolean(activeSlug && card.dataset.slug === activeSlug));
      });
    }

    async function ensureQueueLoaded() {
      if (queue.length) return queue;
      try {
        const res = await fetch("../data/p53-radio.json");
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.queue) && data.queue.length) {
            queue = data.queue;
          }
        }
      } catch {
        /* fallback optional */
      }
      return queue;
    }

    if (toggleBtn && toggleBtn.dataset.bound !== "true") {
      toggleBtn.dataset.bound = "true";
      toggleBtn.addEventListener("click", async () => {
        const playable = await ensureQueueLoaded();
        window.GSIPeekAudio?.toggleRadio?.(playable);
      });
    }

    const onRadioState = (ev) => syncRadioUi(ev.detail);
    window.addEventListener("gsi-radio-state", onRadioState);
    cleanups.push(() => {
      window.removeEventListener("gsi-radio-state", onRadioState);
    });
    syncRadioUi();

    const cards = [...document.querySelectorAll(".transmission-card")];
    if (cards.length && "IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            cards.forEach((card) => card.classList.remove("is-focused"));
            entry.target.classList.add("is-focused");
          });
        },
        { rootMargin: "-28% 0px -52% 0px", threshold: 0.15 }
      );
      cards.forEach((card) => observer.observe(card));
      cleanups.push(() => observer.disconnect());
    }

    return () => {
      for (const fn of cleanups) {
        try { fn(); } catch { /* ignore */ }
      }
    };
  }

  window.GSIP53Landing = Object.freeze({ mount: mountP53Landing });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountP53Landing, { once: true });
  } else {
    mountP53Landing();
  }
})();
