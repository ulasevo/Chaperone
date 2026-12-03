/*
 * Homepage layout control.
 * This module only changes the active layout and the short grid transition;
 * card geometry remains in the homepage stylesheet.
 */
(() => {
  function create({ viewButtons, grid, allowedViews, storeView, syncContext }) {
    let viewSwitchTimer = null;

    function applyView(viewName, animate = true, sync = true) {
      if (!allowedViews.has(viewName)) viewName = "wall";
      const previousView = document.body.dataset.view;
      const applyButtons = () => {
        viewButtons.forEach(button => {
          const isActive = button.dataset.view === viewName;
          button.classList.toggle("active", isActive);
          button.setAttribute("aria-pressed", String(isActive));
        });
      };

      const commitView = () => {
        applyButtons();
        document.body.dataset.view = viewName;
        if (sync) syncContext();
      };

      const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (animate && !reduced && previousView && previousView !== viewName) {
        if (window.GSIMotion && typeof window.GSIMotion.runTransition === "function") {
          window.clearTimeout(viewSwitchTimer);
          grid.classList.remove("view-switching");
          window.GSIMotion.runTransition(commitView, {
            type: "grid",
            scopeEl: grid,
            scopeName: "archive-grid",
            pillPairs: [[".view-segmented .view-btn.active", "active-view-pill"]],
          });
          return;
        }
        applyButtons();
        window.clearTimeout(viewSwitchTimer);
        grid.classList.add("view-switching");
        viewSwitchTimer = window.setTimeout(() => {
          document.body.dataset.view = viewName;
          if (sync) syncContext();
          window.requestAnimationFrame(() => {
            grid.classList.remove("view-switching");
          });
        }, 80);
      } else {
        window.clearTimeout(viewSwitchTimer);
        grid.classList.remove("view-switching");
        commitView();
      }
    }

    viewButtons.forEach(button => {
      button.addEventListener("click", () => applyView(button.dataset.view));
    });

    return Object.freeze({ applyView });
  }

  window.GSIHomeLayout = Object.freeze({ create });
})();
