/*
 * Homepage filter-room controller.
 * It owns authored filter copy, playlist visibility, filter-specific decoration,
 * and the active filter button; layout and album grouping are injected helpers.
 */
(() => {
  function create({
    state,
    filterInfo,
    buttons,
    box,
    title,
    description,
    playlistCard,
    playlistCover,
    playlistCta,
    layoutFormatControls,
    filterCount,
    filterRoomLabel,
    filterDecor,
    homeState,
    renderFilterAlbumGroups,
    syncContext,
    filterPanel = document.querySelector("#filter-panel"),
    drawerToggle = document.querySelector("#filter-drawer-toggle"),
    drawerBody = document.querySelector("#filter-drawer-body"),
    quickClearBtn = document.querySelector("#filter-clear-quick-btn"),
    drawerCaret = document.querySelector("#filter-drawer-caret"),
  }) {
    let basslineResizeFrame = null;
    let filterEntranceTimer = null;
    let filterExitTimer = null;
    let isDrawerExpanded = false;
    const gridEl = document.querySelector(".grid");
    const prefersReducedMotion = () => Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    function setDrawerExpanded(expanded) {
      isDrawerExpanded = expanded;
      if (filterPanel) {
        filterPanel.classList.toggle("filter-panel--collapsed", !expanded);
        filterPanel.classList.toggle("filter-panel--expanded", expanded);
      }
      if (drawerToggle) {
        drawerToggle.setAttribute("aria-expanded", String(expanded));
      }
      if (drawerBody) {
        drawerBody.removeAttribute("hidden");
        drawerBody.classList.remove("is-closing");
        drawerBody.inert = !expanded;
        drawerBody.setAttribute("aria-hidden", String(!expanded));
      }
      if (drawerCaret && !drawerCaret.querySelector("svg")) {
        drawerCaret.textContent = expanded ? "▴" : "▾";
      }
    }

    if (drawerBody) {
      drawerBody.inert = !isDrawerExpanded;
      drawerBody.setAttribute("aria-hidden", String(!isDrawerExpanded));
    }

    if (drawerToggle) {
      drawerToggle.addEventListener("click", () => {
        setDrawerExpanded(!isDrawerExpanded);
      });
    }

    if (quickClearBtn) {
      quickClearBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        clearFilter(true);
        drawerToggle?.focus();
      });
    }

    const emptyClearBtn = document.querySelector("#empty-clear-filter-btn");
    if (emptyClearBtn) {
      emptyClearBtn.addEventListener("click", () => {
        clearFilter(true);
        drawerToggle?.focus();
      });
    }

    function renderRoomLabel(info, filterName) {
      // Bassline grows with its room but remains one intentionally unbroken word.
      const lines = filterName === "bassline"
        ? [`BA${"S".repeat(Math.max(5, Math.min(15, Math.round(box.clientWidth / 92))))}LINE`]
        : info.room_label_lines;
      filterRoomLabel.replaceChildren(...lines.map(line => {
        const span = document.createElement("span");
        span.textContent = line;
        return span;
      }));
    }

    window.addEventListener("resize", () => {
      if (state.activeFilter !== "bassline") return;
      window.cancelAnimationFrame(basslineResizeFrame);
      basslineResizeFrame = window.requestAnimationFrame(() => renderRoomLabel(filterInfo.bassline, "bassline"));
    });

    function hidePlaylist() {
      playlistCard.classList.add("hidden");
      playlistCard.hidden = true;
      playlistCard.setAttribute("aria-hidden", "true");
      box.classList.remove("has-playlist");
      layoutFormatControls.classList.remove("has-playlist");
      playlistCard.removeAttribute("href");
      playlistCover.removeAttribute("src");
      playlistCover.style.display = "none";
      playlistCta.textContent = "";
    }

    function clearFilter(sync = true) {
      const wasActive = Boolean(state.activeFilter);
      const finalizeClear = () => {
        box.classList.remove("filter-collapsing");
        box.classList.add("hidden");
        box.hidden = true;
        box.setAttribute("aria-hidden", "true");
        title.textContent = "";
        description.textContent = "";
        box.removeAttribute("data-filter-label");
        box.removeAttribute("data-filter");
        filterRoomLabel.replaceChildren();
        filterDecor.replaceChildren();
        if (filterCount) filterCount.textContent = "";
        delete box.dataset.hasPlaylistCover;
        hidePlaylist();
      };

      const applyClear = (instantBoxHide) => {
        state.activeFilter = null;
        document.body.classList.remove("filter-active");
        document.body.removeAttribute("data-active-filter");
        document.documentElement.style.setProperty("--page-tint", "#ffffff");
        if (quickClearBtn) quickClearBtn.hidden = true;
        buttons.forEach(button => {
          button.classList.remove("active");
          button.setAttribute("aria-pressed", "false");
        });
        renderFilterAlbumGroups(null);
        window.clearTimeout(filterEntranceTimer);
        window.clearTimeout(filterExitTimer);
        box.classList.remove("filter-entering");
        if (instantBoxHide) {
          finalizeClear();
        } else if (wasActive && !box.classList.contains("hidden") && !prefersReducedMotion()) {
          box.classList.add("filter-collapsing");
          filterExitTimer = window.setTimeout(finalizeClear, 180);
        } else {
          finalizeClear();
        }
        if (sync) syncContext();
      };

      if (wasActive && sync && window.GSIMotion && typeof window.GSIMotion.runTransition === "function") {
        window.GSIMotion.runTransition(() => applyClear(true), {
          type: "grid",
          scopeEl: gridEl,
          scopeName: "archive-grid",
        });
        return;
      }
      applyClear(false);
    }

    function setFilter(filterName, animate = true, sync = true) {
      if (state.activeFilter === filterName) {
        clearFilter(sync);
        return;
      }

      const applyFilter = () => {
        state.activeFilter = filterName;
        document.body.classList.add("filter-active");
        document.body.dataset.activeFilter = filterName;
        const info = filterInfo[filterName];
        document.documentElement.style.setProperty("--page-tint", info.color);
        title.textContent = info.label;
        description.textContent = info.description;
        description.hidden = !info.description;
        box.dataset.filterLabel = info.label;
        box.dataset.filter = filterName;
        box.dataset.hasPlaylistCover = String(Boolean(info.playlist_cover));
        window.clearTimeout(filterExitTimer);
        box.classList.remove("hidden", "filter-entering", "filter-collapsing");
        box.hidden = false;
        box.removeAttribute("aria-hidden");
        if (quickClearBtn) {
          quickClearBtn.hidden = false;
        }
        if (animate && (!window.GSIMotion || typeof document.startViewTransition !== "function")) {
          window.clearTimeout(filterEntranceTimer);
          window.requestAnimationFrame(() => {
            box.classList.add("filter-entering");
            filterEntranceTimer = window.setTimeout(() => box.classList.remove("filter-entering"), 1000);
          });
        }
        renderRoomLabel(info, filterName);
        filterDecor.replaceChildren();
        if (filterName === "pop") {
          homeState.popSignals().forEach(([x, y, size, delay, speed]) => {
            const pop = document.createElement("span");
            pop.textContent = "POP";
            pop.style.setProperty("--pop-x", `${x}%`);
            pop.style.setProperty("--pop-y", `${y}%`);
            pop.style.setProperty("--pop-size", `${size}px`);
            pop.style.setProperty("--pop-delay", `${delay}ms`);
            pop.style.setProperty("--pop-speed", `${speed}s`);
            filterDecor.append(pop);
          });
        }
        if (filterCount) filterCount.textContent = "";

        if (info.playlist_url || info.playlist_cover) {
          playlistCard.href = info.playlist_url || "#";
          if (info.playlist_url) playlistCard.target = "_blank";
          else playlistCard.removeAttribute("target");
          playlistCard.style.setProperty("--playlist-accent", info.playlist_color || info.color);
          playlistCta.textContent = info.playlist_cta || (info.playlist_url ? "Want more of the same?" : "PLAYLIST UNAVAILABLE");
          if (info.playlist_cover) {
            playlistCover.src = info.playlist_cover;
            playlistCover.style.display = "block";
          } else {
            playlistCover.removeAttribute("src");
            playlistCover.style.display = "none";
          }
          playlistCard.classList.remove("hidden");
          playlistCard.hidden = false;
          playlistCard.removeAttribute("aria-hidden");
          box.classList.add("has-playlist");
          layoutFormatControls.classList.add("has-playlist");
        } else {
          hidePlaylist();
        }
        buttons.forEach(button => {
          const isActive = button.dataset.filter === filterName;
          button.classList.toggle("active", isActive);
          button.setAttribute("aria-pressed", String(isActive));
        });
        renderFilterAlbumGroups(filterName);
        if (sync) syncContext();
      };

      if (animate && window.GSIMotion && typeof window.GSIMotion.runTransition === "function") {
        window.GSIMotion.runTransition(applyFilter, {
          type: "grid",
          scopeEl: gridEl,
          scopeName: "archive-grid",
        });
        return;
      }
      applyFilter();
    }

    buttons.forEach(button => button.addEventListener("click", () => setFilter(button.dataset.filter)));
    return Object.freeze({ clearFilter, setFilter, setDrawerExpanded });
  }

  window.GSIHomeFilters = Object.freeze({ create });
})();
