/*
 * Homepage state helpers.
 * These functions do not touch the DOM. They turn the current filter, layout,
 * and format into predictable values that home-page.js can apply to the page.
 */
(() => {
  const POP_SIGNALS = Object.freeze([
    [12, 16, 26, -900, 3.7],
    [72, 12, 52, -2400, 5.1],
    [42, 36, 34, -600, 4.3],
    [82, 58, 24, -3100, 5.7],
    [18, 70, 58, -1700, 4.9],
    [58, 78, 30, -3800, 6.2],
    [34, 8, 20, -1200, 3.4],
  ]);

  // Keep query-string rules in one place so every generated link carries the
  // same state and never invents an unsupported view or format.
  function contextHref({ baseHref, activeFilter, activeView, activeFormat, activeTheme, activeSeason = "", allowedViews, allowedThemes = new Set(["light", "dark"]) }) {
    const params = new URLSearchParams();
    if (activeFilter) params.set("filter", activeFilter);
    if (allowedViews.has(activeView)) params.set("view", activeView);
    if (activeFormat === "albums") params.set("format", activeFormat);
    if (allowedThemes.has(activeTheme)) params.set("theme", activeTheme);
    const cleanSeason = String(activeSeason || "").trim().toLowerCase();
    if (cleanSeason && /^[a-z0-9_-]{1,24}$/.test(cleanSeason)) params.set("season", cleanSeason);
    return `${baseHref}${params.size ? `?${params}` : ""}`;
  }

  // Cards keep their tags in data attributes; matching them here keeps album
  // grouping and ordinary song filtering on the same rule.
  function cardMatchesFilter(card, filterName) {
    if (!filterName) return true;
    return (card.dataset.tags || "").split(" ").includes(filterName);
  }

  function cardMatchesSearch(card, searchQuery, searchTextBySlug) {
    const q = String(searchQuery || "").trim().toLowerCase();
    if (!q) return true;
    const terms = q.split(/\s+/).filter(Boolean);
    if (!terms.length) return true;
    const title = card.querySelector("h2")?.textContent || "";
    const artist = card.dataset.artist || card.querySelector("p")?.textContent || "";
    const album = card.dataset.album || card.querySelector("span")?.textContent || "";
    const tags = card.dataset.tags || "";
    const baseHref = card.dataset.baseHref || card.getAttribute("href") || "";
    const slugMatch = baseHref.match(/\/([^/?#]+)\.html$/);
    const slug = slugMatch ? slugMatch[1] : "";
    const extraBlob = (slug && searchTextBySlug && searchTextBySlug.get(slug)) || "";
    const haystack = `${title} ${artist} ${album} ${tags} ${extraBlob}`.toLowerCase();
    return terms.every(term => haystack.includes(term));
  }

  function formatCount(count) {
    const amount = Number(count) || 0;
    return amount >= 1000
      ? new Intl.NumberFormat("en-US").format(amount)
      : String(amount).padStart(2, "0");
  }

  function signalLabel(count) {
    const amount = Number(count) || 0;
    return `${formatCount(amount)} SIGNAL${amount === 1 ? "" : "S"}`;
  }

  function albumLabel(count) {
    const amount = Number(count) || 0;
    return `${formatCount(amount)} signal${amount === 1 ? "" : "s"}`;
  }

  function toolbarCountLabel(count, formatName) {
    const amount = Number(count) || 0;
    const noun = formatName === "albums" ? "ALBUM" : "SONG";
    return `${formatCount(amount)} ${noun}${amount === 1 ? "" : "S"}`;
  }

  // Return fresh arrays so a decoration pass cannot mutate the source list.
  function popSignals() {
    return POP_SIGNALS.map(signal => [...signal]);
  }

  window.GSIHomeState = Object.freeze({
    contextHref,
    cardMatchesFilter,
    cardMatchesSearch,
    signalLabel,
    albumLabel,
    toolbarCountLabel,
    popSignals,
  });
})();
