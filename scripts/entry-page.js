/*
 * Entry reading-room behavior.
 * The source Markdown is rendered at build time; this file opens help
 * notes, repairs links so the route that led to the entry can be retraced,
 * drives the reading progress rail, and mounts the shared PEEK audio controller.
 */
(() => {
    let progressListenersBound = false;

    function initEntryRoom() {
        const contextNode = document.querySelector("#gsi-entry-context");
        if (!contextNode || !window.GSIContext) return;

        let entryContext;
        try {
            entryContext = JSON.parse(contextNode.textContent || "{}");
        } catch {
            return;
        }

        // Section help is progressive disclosure: it starts closed and never moves
        // the visitor away from the prose they are reading.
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

        // Preserve the route that led here without replacing native browser Back.
        const filterLabels = entryContext.filterLabels || {};
        const expectedArtistRoute = entryContext.artistSlug || "";
        const artistName = entryContext.artistName || "";
        const hasArtistRoom = entryContext.hasArtistRoom === true;

        function syncLinks() {
            const archiveState = GSIContext.read();
            const filter = archiveState.get("filter");
            const artistRoute = archiveState.get("artist");
            const archiveParams = GSIContext.archiveParams({ state: archiveState, filterLabels });
            const archiveHref = GSIContext.href("../index.html", archiveParams);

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
                if (!baseHref) return;
                link.href = GSIContext.href(baseHref, archiveParams);
            });

            const alsoAppears = document.querySelector("#also-appears");
            if (alsoAppears) {
                alsoAppears.querySelectorAll("a[href]:not([data-filter-route]):not([data-artist-base-href]):not([data-album-base-href])").forEach((link) => {
                    const rawHref = (typeof link.getAttribute === "function" ? link.getAttribute("href") : "") || link.href || "";
                    const baseHref = (link.dataset && link.dataset.routeBaseHref) || String(rawHref).split("?")[0];
                    if (!baseHref) return;
                    if (link.dataset) link.dataset.routeBaseHref = baseHref;
                    link.href = GSIContext.href(baseHref, archiveParams);
                });
                const visibleAlsoLinks = [...alsoAppears.querySelectorAll("a")].filter((link) => !link.hidden);
                alsoAppears.querySelectorAll("a").forEach((link) => {
                    link.removeAttribute("data-last-visible");
                });
                if (visibleAlsoLinks.length) {
                    visibleAlsoLinks[visibleAlsoLinks.length - 1].setAttribute("data-last-visible", "true");
                }
                alsoAppears.hidden = visibleAlsoLinks.length === 0;
            }

            document.querySelectorAll(".p53-counterpart[data-base-href]").forEach((link) => {
                const p53Params = new URLSearchParams(archiveParams);
                if (hasArtistRoom && artistRoute === expectedArtistRoute) {
                    p53Params.set("artist", artistRoute);
                }
                link.href = `${link.dataset.baseHref}${p53Params.size ? `?${p53Params}` : ""}`;
            });

            const giftTheme = archiveParams.get("theme");
            const giftSeason = archiveParams.get("season");
            document.querySelectorAll("#room-gift-trigger[data-gift-base-href], #entry-story-btn-gift").forEach((link) => {
                const raw = link.dataset?.giftBaseHref || link.getAttribute?.("href") || "";
                if (!raw) return;
                const [pathPart, queryPart = ""] = String(raw).split("?");
                const merged = new URLSearchParams(queryPart);
                if (giftTheme) merged.set("theme", giftTheme);
                if (giftSeason) merged.set("season", giftSeason);
                link.href = merged.size ? `${pathPart}?${merged}` : pathPart;
            });

            const hasFilterSegment = Boolean(filter && Object.hasOwn(filterLabels, filter));
            const hasArtistSegment = Boolean(hasArtistRoom && artistRoute === expectedArtistRoute);
            const contextSeparator = document.querySelector("#trace-context-separator");
            const filterSeparator = document.querySelector("#trace-filter-separator");

            if (contextSeparator) {
                contextSeparator.classList.toggle("hidden", !(hasFilterSegment || hasArtistSegment));
            }
            if (filterSeparator) {
                // Show the second separator only between Filter and Artist so no trailing arrow appears.
                filterSeparator.classList.toggle("hidden", !(hasFilterSegment && hasArtistSegment));
            }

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

        // 2px reading progress rail: rAF fallback sets --reading-progress (0..1)
        // alongside progressive CSS animation-timeline: scroll().
        function initReadingProgress() {
            const fill = document.querySelector("#reading-progress-fill");
            if (!fill) return;
            let rafPending = false;

            function updateProgress() {
                rafPending = false;
                const currentFill = document.querySelector("#reading-progress-fill");
                if (!currentFill) return;
                const docEl = document.documentElement;
                const maxScroll = Math.max(0, (docEl?.scrollHeight || 0) - window.innerHeight);
                const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 0;
                currentFill.style.setProperty("--reading-progress", ratio.toFixed(4));
            }

            function scheduleProgress() {
                if (rafPending) return;
                rafPending = true;
                window.requestAnimationFrame(updateProgress);
            }

            updateProgress();
            if (!progressListenersBound) {
                progressListenersBound = true;
                window.addEventListener("scroll", scheduleProgress, { passive: true });
                window.addEventListener("resize", scheduleProgress, { passive: true });
            }
        }

        syncLinks();
        initReadingProgress();
        window.GSIPeekAudio?.mount({ trackName: entryContext.track || "" });
    }

    initEntryRoom();
    window.addEventListener("gsi-theme-change", () => {
        const contextNode = document.querySelector("#gsi-entry-context");
        if (!contextNode || !window.GSIContext) return;
        initEntryRoom();
    });
    window.addEventListener("gsi-soft-nav", initEntryRoom);
    window.GSIEntryPage = Object.freeze({ init: initEntryRoom });
})();
