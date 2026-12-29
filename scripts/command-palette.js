/*
 * Chaperone Command Palette (Search + Surprise Me).
 * Self-initializing homepage modal dialog powered by lazy-loaded data/wnt-catalog.json.
 * Supports /, Ctrl+K / Cmd+K, click trigger, light dismiss, full keyboard listbox nav,
 * and theme/season query-param preservation via window.GSIContext.
 */
(() => {
  const MAX_TRACKS = 8;
  const MAX_TRACKS_WITH_OTHER_GROUPS = 4;
  const MAX_ARTISTS = 4;
  const MAX_ALBUMS = 4;
  const MAX_TAGS = 6;

  function normalizeText(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function isEditableTarget(target) {
    if (!target || target.nodeType !== 1) return false;
    const tag = String(target.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (target.isContentEditable) return true;
    if (typeof target.closest === "function" && target.closest("[contenteditable=''], [contenteditable='true'], [contenteditable='plaintext-only']")) {
      return true;
    }
    return false;
  }

  function resolveAssetSrc(asset, defaultPrefix = "covers/") {
    const raw = String(asset || "").trim();
    if (!raw) return "";
    if (/^(?:https?:|data:|\/|covers\/|artist-assets\/)/i.test(raw)) return raw;
    return `${defaultPrefix}${raw}`;
  }

  function resolveSeason() {
    const ctx = window.GSIContext;
    const state = ctx && typeof ctx.read === "function"
      ? ctx.read()
      : new URLSearchParams(window.location.search);
    const querySeason = String(state.get("season") || "").trim().toLowerCase();
    if (/^[a-z0-9_-]{1,24}$/.test(querySeason)) return querySeason;
    try {
      const storageKey = window.GSISeasons?.SEASON_STORAGE_KEY || "gsi-season-override";
      const stored = String(localStorage.getItem(storageKey) || "").trim().toLowerCase();
      if (/^[a-z0-9_-]{1,24}$/.test(stored)) return stored;
    } catch {
      /* storage optional */
    }
    return "";
  }

  function buildContextHref(rawHref) {
    const [pathPart, existingQuery = ""] = String(rawHref || "").split("?");
    const params = new URLSearchParams(existingQuery);
    const ctx = window.GSIContext;
    const state = ctx && typeof ctx.read === "function"
      ? ctx.read()
      : new URLSearchParams(window.location.search);
    const theme = ctx && typeof ctx.currentTheme === "function"
      ? ctx.currentTheme(state)
      : String(document.documentElement.dataset.gsiTheme || "");
    if (theme && (!ctx?.allowedThemes || ctx.allowedThemes.has(theme))) {
      params.set("theme", theme);
    }
    const season = resolveSeason();
    if (season) {
      params.set("season", season);
    }
    if (ctx && typeof ctx.href === "function") {
      return ctx.href(pathPart, params);
    }
    return params.size ? `${pathPart}?${params}` : pathPart;
  }

  function createSvgIcon(pathD, viewBox = "0 0 20 20", width = 16, height = 16) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const paths = Array.isArray(pathD) ? pathD : [pathD];
    for (const d of paths) {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    }
    return svg;
  }

  function extractExcerpt(entry, terms) {
    const blocks = [];
    if (Array.isArray(entry.sections)) {
      for (const s of entry.sections) {
        if (s && s.text) blocks.push(String(s.text));
      }
    }
    if (entry.p53Note) blocks.push(String(entry.p53Note));
    if (entry.albumNote) blocks.push(String(entry.albumNote));
    if (entry.artistNote) blocks.push(String(entry.artistNote));
    if (!blocks.length) return "";

    for (const block of blocks) {
      const norm = normalizeText(block);
      const hitIdx = terms.reduce((best, term) => {
        const idx = norm.indexOf(term);
        if (idx === -1) return best;
        return best === -1 ? idx : Math.min(best, idx);
      }, -1);
      if (hitIdx !== -1) {
        const start = Math.max(0, hitIdx - 34);
        const end = Math.min(block.length, start + 110);
        const prefix = start > 0 ? "…" : "";
        const suffix = end < block.length ? "…" : "";
        return `${prefix}${block.slice(start, end).trim()}${suffix}`;
      }
    }
    return "";
  }

  function init() {
    if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
    const trigger = document.getElementById("gsi-command-trigger");
    if (!trigger) return null;

    let catalog = null;
    let catalogPromise = null;
    let catalogError = "";
    let optionElements = [];
    let activeIndex = -1;
    let lastFocused = null;
    let shouldRestoreFocus = true;
    let indexedTracks = [];

    function getTrigger() {
      return document.getElementById("gsi-command-trigger");
    }

    // Build native <dialog>
    let dialog = document.getElementById("gsi-command-dialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "gsi-command-dialog";
      dialog.className = "gsi-cmd-dialog";
      dialog.setAttribute("aria-labelledby", "gsi-cmd-title");
      dialog.setAttribute("aria-modal", "true");
      document.body.appendChild(dialog);
    }

    const surface = document.createElement("div");
    surface.className = "gsi-cmd-surface";

    const titleEl = document.createElement("h2");
    titleEl.id = "gsi-cmd-title";
    titleEl.className = "gsi-cmd-sr-only";
    titleEl.textContent = "Search Chaperone archive";

    const header = document.createElement("div");
    header.className = "gsi-cmd-header";

    const searchIconWrap = document.createElement("span");
    searchIconWrap.className = "gsi-cmd-search-icon";
    searchIconWrap.setAttribute("aria-hidden", "true");
    searchIconWrap.appendChild(
      createSvgIcon(["M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z", "m14 14 4 4"])
    );

    const input = document.createElement("input");
    input.id = "gsi-cmd-input";
    input.className = "gsi-cmd-input";
    input.type = "search";
    input.placeholder = "Search tracks, artists, albums, tags…";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", "gsi-cmd-results");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-labelledby", "gsi-cmd-title");

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "gsi-cmd-clear";
    clearBtn.setAttribute("aria-label", "Clear search query");
    clearBtn.textContent = "Clear";
    clearBtn.hidden = true;

    const shuffleBtn = document.createElement("button");
    shuffleBtn.type = "button";
    shuffleBtn.id = "gsi-cmd-shuffle";
    shuffleBtn.className = "gsi-cmd-shuffle";
    shuffleBtn.textContent = "Shuffle";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gsi-cmd-close";
    closeBtn.setAttribute("aria-label", "Close search palette");
    closeBtn.appendChild(createSvgIcon(["M5 5l10 10", "M15 5 5 15"], "0 0 20 20", 15, 15));

    header.append(searchIconWrap, input, clearBtn, shuffleBtn, closeBtn);

    const statusBar = document.createElement("div");
    statusBar.id = "gsi-cmd-status";
    statusBar.className = "gsi-cmd-status gsi-cmd-sr-only";
    statusBar.setAttribute("aria-live", "polite");
    statusBar.setAttribute("aria-atomic", "true");

    const resultsEl = document.createElement("div");
    resultsEl.id = "gsi-cmd-results";
    resultsEl.className = "gsi-cmd-results";
    resultsEl.setAttribute("role", "listbox");
    resultsEl.setAttribute("aria-label", "Archive search results");

    surface.append(titleEl, header, statusBar, resultsEl);
    dialog.replaceChildren(surface);

    function indexCatalog(data) {
      const entries = Array.isArray(data?.entries) ? data.entries : [];
      indexedTracks = entries.map((entry) => {
        const prose = [
          ...(Array.isArray(entry.sections) ? entry.sections.map((s) => `${s?.title || ""} ${s?.text || ""}`) : []),
          entry.p53Note || "",
          entry.albumNote || "",
          entry.artistNote || "",
        ].join(" ");
        return {
          entry,
          normTrack: normalizeText(entry.track),
          normArtist: normalizeText(entry.artist),
          normAlbum: normalizeText(entry.album),
          normTags: normalizeText([...(entry.tags || []), ...(entry.tagLabels || [])].join(" ")),
          normYear: String(entry.year || ""),
          normProse: normalizeText(prose),
        };
      });
    }

    async function loadCatalog(forceRetry = false) {
      if (catalog && !forceRetry) return catalog;
      if (catalogPromise && !forceRetry) return catalogPromise;
      catalogError = "";
      catalogPromise = fetch("data/wnt-catalog.json")
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((data) => {
          if (!data || !Array.isArray(data.entries)) {
            throw new Error("Invalid archive catalog format");
          }
          catalog = data;
          indexCatalog(data);
          return catalog;
        })
        .catch(() => {
          catalogPromise = null;
          catalogError = "Archive index couldn’t be loaded right now.";
          return null;
        });
      return catalogPromise;
    }

    function searchCatalog(rawQuery) {
      if (!catalog) return { tracks: [], artists: [], albums: [], tags: [] };
      const q = normalizeText(rawQuery).trim();
      const entries = Array.isArray(catalog.entries) ? catalog.entries : [];
      const artists = Array.isArray(catalog.artists) ? catalog.artists : [];
      const albums = Array.isArray(catalog.albums) ? catalog.albums : [];
      const filters = Array.isArray(catalog.filters) ? catalog.filters : [];

      if (!q) {
        // Default curated browse state when palette opens with empty input
        const p53Slug = String(catalog.currentP53Slug || "");
        const ordered = [];
        const p53Item = entries.find((e) => e.slug === p53Slug);
        if (p53Item) ordered.push({ entry: p53Item, badge: "TRACK", excerpt: "" });
        for (const e of entries) {
          if (ordered.length >= 5) break;
          if (p53Item && e.slug === p53Item.slug) continue;
          ordered.push({ entry: e, badge: "TRACK", excerpt: "" });
        }
        return {
          tracks: ordered,
          artists: artists.slice(0, 4),
          albums: albums.slice(0, 3),
          tags: filters.slice(0, 6),
        };
      }

      const terms = q.split(/\s+/).filter(Boolean);

      const matchedTracks = [];
      for (const item of indexedTracks) {
        const combined = `${item.normTrack} ${item.normArtist} ${item.normAlbum} ${item.normTags} ${item.normYear} ${item.normProse}`;
        if (!terms.every((t) => combined.includes(t))) continue;

        let score = 0;
        if (item.normTrack === q) score += 120;
        else if (item.normTrack.startsWith(q)) score += 90;
        else if (item.normTrack.includes(q)) score += 65;

        if (item.normArtist === q) score += 85;
        else if (item.normArtist.startsWith(q)) score += 60;
        else if (item.normArtist.includes(q)) score += 45;

        if (item.normAlbum.includes(q)) score += 35;
        if (item.normTags.includes(q)) score += 28;
        if (item.normYear === q) score += 24;

        let matchedProseOnly = true;
        for (const t of terms) {
          if (item.normTrack.includes(t)) { score += 18; matchedProseOnly = false; }
          if (item.normArtist.includes(t)) { score += 14; matchedProseOnly = false; }
          if (item.normAlbum.includes(t)) { score += 10; matchedProseOnly = false; }
          if (item.normTags.includes(t)) { score += 8; matchedProseOnly = false; }
          if (item.normProse.includes(t)) { score += 4; }
        }

        const excerpt = matchedProseOnly || terms.some((t) => item.normProse.includes(t) && !item.normTrack.includes(t) && !item.normArtist.includes(t))
          ? extractExcerpt(item.entry, terms)
          : "";

        matchedTracks.push({
          entry: item.entry,
          score,
          badge: "TRACK",
          excerpt,
        });
      }
      matchedTracks.sort((a, b) => b.score - a.score || String(a.entry.track).localeCompare(String(b.entry.track)));

      const matchedArtists = artists
        .filter((a) => {
          const hay = normalizeText(`${a.name} ${a.slug}`);
          return terms.every((t) => hay.includes(t));
        })
        .sort((a, b) => {
          const aPref = normalizeText(a.name).startsWith(q) ? 1 : 0;
          const bPref = normalizeText(b.name).startsWith(q) ? 1 : 0;
          return bPref - aPref || (b.count || 0) - (a.count || 0);
        })
        .slice(0, MAX_ARTISTS);

      const matchedAlbums = albums
        .filter((al) => {
          const hay = normalizeText(`${al.album} ${al.artist} ${al.slug}`);
          return terms.every((t) => hay.includes(t));
        })
        .sort((a, b) => {
          const aPref = normalizeText(a.album).startsWith(q) ? 1 : 0;
          const bPref = normalizeText(b.album).startsWith(q) ? 1 : 0;
          return bPref - aPref || (b.count || 0) - (a.count || 0);
        })
        .slice(0, MAX_ALBUMS);

      const matchedTags = filters
        .filter((f) => {
          const hay = normalizeText(`${f.label} ${f.key} ${f.description || ""}`);
          return terms.every((t) => hay.includes(t));
        })
        .slice(0, MAX_TAGS);

      const hasOtherGroups = matchedArtists.length > 0 || matchedAlbums.length > 0 || matchedTags.length > 0;
      const trackLimit = hasOtherGroups ? MAX_TRACKS_WITH_OTHER_GROUPS : MAX_TRACKS;
      const artistLead = matchedArtists.some((a) => normalizeText(a.name).startsWith(q));
      const tagLead = !artistLead && matchedTags.some((f) => normalizeText(f.label) === q || normalizeText(f.key) === q);

      return {
        tracks: matchedTracks.slice(0, trackLimit),
        artists: matchedArtists,
        albums: matchedAlbums,
        tags: matchedTags,
        artistLead,
        tagLead,
      };
    }

    function setActiveIndex(nextIndex, shouldScroll = true) {
      const count = optionElements.length;
      if (!count) {
        activeIndex = -1;
        input.removeAttribute("aria-activedescendant");
        return;
      }
      const bounded = ((nextIndex % count) + count) % count;
      if (activeIndex >= 0 && optionElements[activeIndex]) {
        optionElements[activeIndex].setAttribute("aria-selected", "false");
        optionElements[activeIndex].classList.remove("is-active");
      }
      activeIndex = bounded;
      const activeEl = optionElements[activeIndex];
      activeEl.setAttribute("aria-selected", "true");
      activeEl.classList.add("is-active");
      input.setAttribute("aria-activedescendant", activeEl.id);
      if (shouldScroll && typeof activeEl.scrollIntoView === "function") {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }

    function createOptionRow({ rawHref, title, meta, excerpt, badge, coverSrc, monogram, accent, kind }) {
      const idx = optionElements.length;
      const link = document.createElement("a");
      link.id = `gsi-cmd-opt-${idx}`;
      link.className = `gsi-cmd-item gsi-cmd-item--${kind}`;
      link.setAttribute("role", "option");
      link.setAttribute("aria-selected", "false");
      link.tabIndex = -1;
      link.dataset.cmdBaseHref = rawHref;
      link.href = buildContextHref(rawHref);
      if (accent) {
        link.style.setProperty("--cmd-item-accent", accent);
      }

      if (coverSrc) {
        const img = document.createElement("img");
        img.className = "gsi-cmd-thumb";
        img.src = coverSrc;
        img.alt = "";
        img.width = 40;
        img.height = 40;
        img.loading = "lazy";
        img.decoding = "async";
        link.appendChild(img);
      } else {
        const iconBox = document.createElement("span");
        iconBox.className = `gsi-cmd-monogram gsi-cmd-monogram--${kind}`;
        iconBox.setAttribute("aria-hidden", "true");
        iconBox.textContent = monogram || "•";
        link.appendChild(iconBox);
      }

      const body = document.createElement("span");
      body.className = "gsi-cmd-item-body";

      const titleSpan = document.createElement("span");
      titleSpan.className = "gsi-cmd-item-title";
      titleSpan.textContent = title;
      body.appendChild(titleSpan);

      if (meta) {
        const metaSpan = document.createElement("span");
        metaSpan.className = "gsi-cmd-item-meta";
        metaSpan.textContent = meta;
        body.appendChild(metaSpan);
      }

      if (excerpt) {
        const excerptSpan = document.createElement("span");
        excerptSpan.className = "gsi-cmd-item-excerpt";
        excerptSpan.textContent = excerpt;
        body.appendChild(excerptSpan);
      }

      link.appendChild(body);

      if (badge) {
        const badgeSpan = document.createElement("span");
        badgeSpan.className = "gsi-cmd-item-badge";
        badgeSpan.textContent = badge;
        link.appendChild(badgeSpan);
      }

      const arrow = document.createElement("span");
      arrow.className = "gsi-cmd-item-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";
      link.appendChild(arrow);

      link.addEventListener("pointerenter", () => {
        const currentIdx = optionElements.indexOf(link);
        if (currentIdx !== -1 && currentIdx !== activeIndex) {
          setActiveIndex(currentIdx, false);
        }
      });

      optionElements.push(link);
      return link;
    }

    function appendGroup(groupId, heading, rows) {
      if (!rows.length) return;
      const group = document.createElement("div");
      group.className = "gsi-cmd-group";
      group.setAttribute("role", "group");
      group.setAttribute("aria-labelledby", groupId);

      const label = document.createElement("div");
      label.id = groupId;
      label.className = "gsi-cmd-group-label";
      label.textContent = heading;

      group.appendChild(label);
      for (const row of rows) {
        group.appendChild(row);
      }
      resultsEl.appendChild(group);
    }

    function renderResults() {
      const query = input.value;
      clearBtn.hidden = !query.trim();
      optionElements = [];
      activeIndex = -1;
      resultsEl.replaceChildren();

      if (catalogError) {
        statusBar.textContent = catalogError;
        const errWrap = document.createElement("div");
        errWrap.className = "gsi-cmd-empty";
        const msg = document.createElement("p");
        msg.textContent = catalogError;
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "gsi-cmd-retry";
        retryBtn.textContent = "Try again";
        retryBtn.addEventListener("click", () => {
          statusBar.textContent = "Loading archive index…";
          loadCatalog(true).then(() => renderResults());
        });
        errWrap.append(msg, retryBtn);
        resultsEl.appendChild(errWrap);
        input.removeAttribute("aria-activedescendant");
        return;
      }

      if (!catalog) {
        statusBar.textContent = "Loading archive index…";
        const loadingWrap = document.createElement("div");
        loadingWrap.className = "gsi-cmd-empty";
        const msg = document.createElement("p");
        msg.textContent = "Loading Chaperone archive…";
        loadingWrap.appendChild(msg);
        resultsEl.appendChild(loadingWrap);
        input.removeAttribute("aria-activedescendant");
        return;
      }

      const { tracks, artists, albums, tags, artistLead, tagLead } = searchCatalog(query);

      const renderTracksGroup = () => {
        const trackRows = tracks.map(({ entry, badge, excerpt }) =>
          createOptionRow({
            kind: "track",
            rawHref: entry.url || `entries/${entry.slug}.html`,
            title: entry.track || entry.slug,
            meta: [entry.artist, entry.album].filter(Boolean).join(" · "),
            excerpt,
            badge: badge || "TRACK",
            coverSrc: resolveAssetSrc(entry.cover, "covers/"),
            monogram: "♪",
            accent: entry.accent || "",
          })
        );
        appendGroup("gsi-cmd-grp-tracks", "Tracks", trackRows);
      };

      const renderArtistsGroup = () => {
        const artistRows = artists.map((artist) =>
          createOptionRow({
            kind: "artist",
            rawHref: artist.url || `artists/${artist.slug}.html`,
            title: artist.name,
            meta: `${artist.count || 1} ${(artist.count || 1) === 1 ? "track" : "tracks"} in archive`,
            badge: "ARTIST",
            coverSrc: resolveAssetSrc(artist.image || artist.cover, "covers/"),
            monogram: String(artist.name || "A").trim().slice(0, 1).toUpperCase(),
          })
        );
        appendGroup("gsi-cmd-grp-artists", "Artists", artistRows);
      };

      const renderAlbumsGroup = () => {
        const albumRows = albums.map((album) =>
          createOptionRow({
            kind: "album",
            rawHref: album.url || `albums/${album.slug}.html`,
            title: album.album,
            meta: [album.artist, album.count ? `${album.count} tracks` : ""].filter(Boolean).join(" · "),
            badge: "ALBUM",
            coverSrc: resolveAssetSrc(album.cover, "covers/"),
            monogram: "◎",
          })
        );
        appendGroup("gsi-cmd-grp-albums", "Albums", albumRows);
      };

      const renderTagsGroup = () => {
        const tagRows = tags.map((tag) =>
          createOptionRow({
            kind: "tag",
            rawHref: `index.html?filter=${encodeURIComponent(tag.key)}`,
            title: tag.label || tag.key,
            meta: "",
            badge: "TAG",
            monogram: "#",
          })
        );
        appendGroup("gsi-cmd-grp-tags", "Tags", tagRows);
      };

      // Surface exact/prefix entity matches ahead of Tracks so multi-entity groups
      // are immediately visible above the fold and keyboard index order matches visual order.
      if (artistLead) {
        renderArtistsGroup();
        renderAlbumsGroup();
        renderTracksGroup();
        renderTagsGroup();
      } else if (tagLead) {
        renderTagsGroup();
        renderTracksGroup();
        renderArtistsGroup();
        renderAlbumsGroup();
      } else {
        renderTracksGroup();
        renderArtistsGroup();
        renderAlbumsGroup();
        renderTagsGroup();
      }

      const total = optionElements.length;
      if (!total) {
        statusBar.textContent = `No matches for "${query.trim()}"`;
        const empty = document.createElement("div");
        empty.className = "gsi-cmd-empty";
        const p = document.createElement("p");
        p.textContent = `No tracks, artists, albums, or tags matched "${query.trim()}".`;
        const hint = document.createElement("small");
        hint.textContent = "Try another keyword, or hit Shuffle above to jump somewhere unexpected.";
        empty.append(p, hint);
        resultsEl.appendChild(empty);
        input.removeAttribute("aria-activedescendant");
        return;
      }

      if (query.trim()) {
        statusBar.textContent = `${total} ${total === 1 ? "result" : "results"} for "${query.trim()}"`;
      } else {
        statusBar.textContent = `${total} suggestions`;
      }

      setActiveIndex(0, false);
    }

    function refreshResultLinks() {
      dialog.querySelectorAll("a[data-cmd-base-href]").forEach((link) => {
        link.href = buildContextHref(link.dataset.cmdBaseHref);
      });
    }

    function isOpen() {
      return Boolean(dialog.open || dialog.hasAttribute("open"));
    }

    function openPalette() {
      if (isOpen()) {
        input.focus();
        input.select();
        return;
      }
      lastFocused = document.activeElement;
      shouldRestoreFocus = true;
      document.body.classList.add("has-command-palette");
      window.dispatchEvent(new CustomEvent("gsi-command-open"));
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      const activeTrigger = getTrigger();
      if (activeTrigger) activeTrigger.setAttribute("aria-expanded", "true");
      renderResults();
      input.focus();
      input.select();

      if (!catalog) {
        loadCatalog().then(() => {
          if (isOpen()) renderResults();
        });
      }
    }

    function closePalette(options = {}) {
      if (!isOpen()) return;
      shouldRestoreFocus = options.restoreFocus !== false;
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
        onDialogClosed();
      }
    }

    function onDialogClosed() {
      document.body.classList.remove("has-command-palette");
      const activeTrigger = getTrigger();
      if (activeTrigger) activeTrigger.setAttribute("aria-expanded", "false");
      if (shouldRestoreFocus) {
        const restoreTarget = lastFocused && document.contains(lastFocused) && typeof lastFocused.focus === "function"
          ? lastFocused
          : activeTrigger;
        if (restoreTarget && typeof restoreTarget.focus === "function") {
          restoreTarget.focus();
        }
      }
      shouldRestoreFocus = true;
    }

    async function handleSurpriseMe() {
      let entries = Array.isArray(catalog?.entries) ? catalog.entries : [];
      if (!entries.length) {
        const loaded = await loadCatalog();
        entries = Array.isArray(loaded?.entries) ? loaded.entries : [];
      }
      if (entries.length) {
        const pick = entries[Math.floor(Math.random() * entries.length)];
        const dest = buildContextHref(pick.url || `entries/${pick.slug}.html`);
        window.location.assign(dest);
        return;
      }
      // Graceful fallback to rendered homepage cards if catalog fetch failed
      const cards = Array.from(document.querySelectorAll(".grid .card[href]"));
      if (cards.length) {
        const card = cards[Math.floor(Math.random() * cards.length)];
        const base = card.dataset.baseHref || card.getAttribute("href");
        window.location.assign(buildContextHref(base));
      }
    }

    // Event wiring
    trigger.setAttribute("aria-expanded", "false");
    document.addEventListener("click", (e) => {
      const target = e.target;
      if (target && typeof target.closest === "function" && target.closest("#gsi-command-trigger")) {
        openPalette();
      }
    });
    closeBtn.addEventListener("click", () => closePalette());
    clearBtn.addEventListener("click", () => {
      input.value = "";
      renderResults();
      input.focus();
    });
    shuffleBtn.addEventListener("click", () => handleSurpriseMe());

    window.addEventListener("gsi-wnt-open", () => {
      if (isOpen()) closePalette({ restoreFocus: false });
    });

    dialog.addEventListener("close", () => onDialogClosed());

    // Backdrop light-dismiss: clicking outside .gsi-cmd-surface hits <dialog> directly
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) {
        closePalette();
      }
    });

    input.addEventListener("input", () => renderResults());

    dialog.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        if (!optionElements.length) return;
        e.preventDefault();
        setActiveIndex(activeIndex + 1, true);
      } else if (e.key === "ArrowUp") {
        if (!optionElements.length) return;
        e.preventDefault();
        setActiveIndex(activeIndex - 1, true);
      } else if (e.key === "Enter" && document.activeElement === input) {
        if (activeIndex >= 0 && optionElements[activeIndex]) {
          e.preventDefault();
          const activeLink = optionElements[activeIndex];
          if (typeof activeLink.click === "function") {
            activeLink.click();
          } else if (activeLink.href) {
            window.location.assign(activeLink.href);
          }
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        closePalette();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.defaultPrevented) return;
      const key = String(e.key || "");
      if ((e.ctrlKey || e.metaKey) && !e.altKey && key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen()) closePalette();
        else openPalette();
        return;
      }
      if (key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isOpen() || isEditableTarget(document.activeElement)) return;
        e.preventDefault();
        openPalette();
      }
    });

    window.addEventListener("gsi-theme-change", () => refreshResultLinks());
    window.addEventListener("gsi-season-change", () => refreshResultLinks());
    window.addEventListener("gsi-soft-nav", () => {
      if (isOpen()) closePalette({ restoreFocus: false });
      const currentTrigger = getTrigger();
      if (currentTrigger) currentTrigger.setAttribute("aria-expanded", "false");
    });

    return Object.freeze({
      open: openPalette,
      close: closePalette,
      isOpen,
      buildContextHref,
    });
  }

  function boot() {
    const api = init();
    if (api) {
      window.GSICommandPalette = api;
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
      boot();
    }
  }
})();
