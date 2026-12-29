/*
 * Shared persistent 30-second PEEK & Radio P53 audio controller.
 * Strictly single-track "Now Playing" model (plus continuous Radio P53 rotation):
 * - Tucked bottom-left circular progress-ring floaty (1-tap Play/Pause/Replay)
 *   with an attached expand tab (›) and swipe-right / ArrowRight gesture.
 * - Expanded horizontal scrubber bar with clickable Track — Artist link,
 *   seekable scrubber, synced Like button, Collapse (‹), and Close (✕).
 * - Normal 30s previews stay docked in Ended/Replay state until dismissed via ✕.
 */
(() => {
  const RING_RADIUS = 22;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const SWIPE_THRESHOLD_PX = 44;
  const HEARTS_MAP_KEY = "gsi-hearted-signals-v1";

  const HEART_SVG =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' +
    '<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>' +
    "</svg>";

  const CHEVRON_RIGHT_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="9 18 15 12 9 6"/>' +
    "</svg>";

  const CHEVRON_LEFT_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="15 18 9 12 15 6"/>' +
    "</svg>";

  function formatClock(seconds) {
    const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  }

  function isInteractiveFocusTarget(node) {
    if (!node) return false;
    if (node.isContentEditable) return true;
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || tag === "A") {
      return true;
    }
    if (typeof node.closest === "function") {
      if (node.closest("input, textarea, select, button, a, [contenteditable], dialog[open]")) {
        return true;
      }
    }
    return false;
  }

  function readCssProp(el, prop) {
    if (!el) return "";
    const inlineVal = typeof el.style?.getPropertyValue === "function"
      ? el.style.getPropertyValue(prop).trim()
      : "";
    if (inlineVal) return inlineVal;
    if (typeof window.getComputedStyle === "function") {
      try {
        return window.getComputedStyle(el).getPropertyValue(prop).trim();
      } catch {
        return "";
      }
    }
    return "";
  }

  function captureRoomPalette(triggerEl) {
    const body = document.body;
    const artPrimary = readCssProp(triggerEl, "--art-primary") || readCssProp(body, "--art-primary");
    const artSecondary = readCssProp(triggerEl, "--art-secondary") || readCssProp(body, "--art-secondary");
    const artSurface = readCssProp(triggerEl, "--art-surface") || readCssProp(body, "--art-surface");
    const artGlow = readCssProp(triggerEl, "--art-glow") || readCssProp(body, "--art-glow");
    const accent = readCssProp(triggerEl, "--accent") || readCssProp(body, "--accent");
    const seed = artPrimary || accent || "#7c8ca8";
    return { seed, artPrimary, artSecondary, artSurface, artGlow, accent };
  }

  function resolveTriggerTrackName(btn, explicitName) {
    const initialLabel = (btn?.getAttribute?.("aria-label") || "").trim();
    const labelMatch = initialLabel.match(/^Peek signal of\s+(.+)$/i);
    const fallbackTrack =
      String(explicitName || "").trim() ||
      (document.querySelector?.(".meta h1")?.textContent || "").trim() ||
      (document.querySelector?.(".signal-panel h1")?.textContent || "").trim();
    return labelMatch ? labelMatch[1].trim() : fallbackTrack;
  }

  function labelFor(state, trackName) {
    const target = trackName ? ` of ${trackName}` : "";
    if (state === "playing") return `Pause 30-second preview${target}`;
    if (state === "paused") return `Resume 30-second preview${target}`;
    if (state === "ended") return `Replay 30-second preview${target}`;
    if (state === "unavailable") {
      return trackName ? `Preview unavailable for ${trackName}` : "Preview unavailable";
    }
    if (state === "blocked") {
      return trackName
        ? `Playback blocked for ${trackName}; activate to retry`
        : "Playback blocked; activate to retry";
    }
    return `Peek 30-second preview${target}`;
  }

  function iconGlyphFor(state) {
    if (state === "playing") return "❚❚";
    if (state === "ended") return "↻";
    return "▶";
  }

  // Singleton persistent playback state (strictly one active track)
  let audio = null;
  let activeBtn = null;
  let activeStatusNode = null;
  let activeUrl = "";
  let activeTrackName = "";
  let activePalette = null;
  let activeMeta = null;
  let currentState = "";
  let isStarting = false;
  let suppressPauseState = false;
  let globalListenersBound = false;

  // Continuous Radio P53 queue state (retained for Radio P53 & future tinker queue page)
  let radioMode = false;
  let radioQueue = [];
  let radioOrder = [];
  let radioPos = 0;
  let radioShuffled = false;
  let radioConsecutiveErrors = 0;
  let manualScrubRecent = false;

  // Floating #peek-dock DOM refs
  let dockEl = null;
  let dockTuckedBtn = null;
  let dockTuckedIconEl = null;
  let dockRingFillEl = null;
  let dockExpandBtn = null;
  let dockToggleBtn = null;
  let dockTitleBtn = null;
  let dockTitleEl = null;
  let dockLikeBtn = null;
  let dockScrubber = null;
  let dockFillEl = null;
  let dockTimeEl = null;
  let dockCollapseBtn = null;
  let dockCloseBtn = null;
  let dockVisible = false;
  let dockExpanded = false;

  function canMountDock() {
    return (
      typeof document.createElement === "function" &&
      typeof document.body?.appendChild === "function"
    );
  }

  function ensureStatusNode(btn) {
    if (!btn) return null;
    let node = btn.closest?.(".stream-block")?.querySelector(".audition-status") || null;
    if (!node && typeof document.createElement === "function") {
      node = document.createElement("span");
      node.className = "sr-only audition-status";
      node.setAttribute?.("role", "status");
      node.setAttribute?.("aria-live", "polite");
      node.setAttribute?.("aria-atomic", "true");
      (btn.closest?.(".stream-block") || btn.parentElement || document.body).append?.(node);
    }
    return node;
  }

  function resolveDuration() {
    const d = audio?.duration;
    return Number.isFinite(d) && d > 0 ? d : 30;
  }

  function stampPaletteOnEl(el, palette) {
    if (!el || !palette || typeof el.style?.setProperty !== "function") return;
    if (palette.seed) el.style.setProperty("--peek-seed", palette.seed);
    if (palette.artPrimary) el.style.setProperty("--art-primary", palette.artPrimary);
    if (palette.artSecondary) el.style.setProperty("--art-secondary", palette.artSecondary);
    if (palette.artSurface) el.style.setProperty("--art-surface", palette.artSurface);
    if (palette.artGlow) el.style.setProperty("--art-glow", palette.artGlow);
    if (palette.accent) el.style.setProperty("--accent", palette.accent);
  }

  function resolveSiteRelativeHref(siteRelPath) {
    if (!siteRelPath) return "";
    const clean = String(siteRelPath).replace(/^\/+/, "");
    const pathName = String(window.location?.pathname || "/");
    const isNested = /\/(?:entries|artists|albums|p53)\/[^/]*$/i.test(pathName);
    return isNested ? `../${clean}` : clean;
  }

  function resolveAbsoluteUrl(relOrAbs) {
    if (!relOrAbs) return "";
    try {
      if (typeof URL === "function" && window.location?.href) {
        return new URL(relOrAbs, window.location.href).href;
      }
    } catch { /* fallback to raw */ }
    return String(relOrAbs);
  }

  function isItemLiked(item) {
    if (!item || !item.slug) return false;
    if (window.GSIHeartFeedback?.isLiked) {
      return window.GSIHeartFeedback.isLiked(item.pageType || "entry", item.slug);
    }
    try {
      const map = JSON.parse(localStorage.getItem(HEARTS_MAP_KEY) || "{}");
      const s = String(item.slug).trim().toLowerCase();
      return Boolean(map[`${item.pageType || "entry"}:${s}`] || map[`entry:${s}`] || map[`p53:${s}`]);
    } catch {
      return false;
    }
  }

  function toggleItemLike(item) {
    if (!item || !item.slug) return false;
    if (window.GSIHeartFeedback?.toggleLike) {
      return window.GSIHeartFeedback.toggleLike(item.pageType || "entry", item.slug, item.track || "", item.artist || "");
    }
    try {
      const map = JSON.parse(localStorage.getItem(HEARTS_MAP_KEY) || "{}");
      const s = String(item.slug).trim().toLowerCase();
      const key = `${item.pageType || "entry"}:${s}`;
      const liked = Boolean(map[key] || map[`entry:${s}`] || map[`p53:${s}`]);
      if (liked) {
        delete map[`entry:${s}`];
        delete map[`p53:${s}`];
        delete map[key];
        localStorage.setItem(HEARTS_MAP_KEY, JSON.stringify(map));
        return false;
      }
      map[key] = { heartedAt: new Date().toISOString(), note: "", senderName: "" };
      localStorage.setItem(HEARTS_MAP_KEY, JSON.stringify(map));
      return true;
    } catch {
      return false;
    }
  }

  function readCurrentRoomMeta(triggerEl) {
    const entryNode = document.querySelector?.("#gsi-entry-context");
    if (entryNode) {
      try {
        const ctx = JSON.parse(entryNode.textContent || "{}");
        const btn = triggerEl || document.querySelector?.(".audition-trigger");
        return {
          slug: String(ctx.slug || "").trim().toLowerCase(),
          pageType: "entry",
          originUrl: window.location?.href || "",
          track: String(ctx.track || "").trim(),
          artist: String(ctx.artistName || "").trim(),
          album: String(ctx.album || "").trim(),
          previewUrl: String(btn?.dataset?.previewUrl || "").trim(),
          palette: captureRoomPalette(btn || document.body),
        };
      } catch { /* fall through */ }
    }
    const p53Node = document.querySelector?.("#p53-transmission-context");
    if (p53Node) {
      try {
        const ctx = JSON.parse(p53Node.textContent || "{}");
        const btn = triggerEl || document.querySelector?.(".audition-trigger");
        const tp = ctx.trackPalette || {};
        return {
          slug: String(ctx.slug || "").trim().toLowerCase(),
          pageType: "p53",
          originUrl: window.location?.href || "",
          track: String(ctx.track || "").trim(),
          artist: String(ctx.artistName || "").trim(),
          album: String(ctx.album || "").trim(),
          previewUrl: String(btn?.dataset?.previewUrl || "").trim(),
          palette: tp.primary
            ? {
                seed: tp.primary,
                artPrimary: tp.primary,
                artSecondary: tp.secondary || tp.primary,
                artSurface: tp.surface || "#17151b",
                artGlow: tp.glow || tp.primary,
                accent: ctx.trackAccent || tp.primary,
              }
            : captureRoomPalette(btn || document.body),
        };
      } catch { /* fall through */ }
    }
    return null;
  }

  function currentRadioItem() {
    if (!radioMode || !radioQueue.length || !radioOrder.length) return null;
    const idx = radioOrder[radioPos % radioOrder.length];
    return radioQueue[idx] || null;
  }

  function getRadioState() {
    const item = currentRadioItem();
    return {
      active: Boolean(radioMode && isActive()),
      radioMode,
      state: currentState || "idle",
      shuffled: radioShuffled,
      position: radioOrder.length ? (radioPos % radioOrder.length) + 1 : 0,
      total: radioQueue.length,
      item,
    };
  }

  function emitRadioState() {
    try {
      window.dispatchEvent?.(new CustomEvent("gsi-radio-state", { detail: getRadioState() }));
    } catch { /* ignore */ }
  }

  function updateMediaSession(item) {
    try {
      if (typeof navigator === "undefined" || !navigator.mediaSession) return;
      if (!item) {
        navigator.mediaSession.playbackState = currentState === "playing" ? "playing" : "paused";
        return;
      }
      if (typeof MediaMetadata === "function") {
        const coverHref = item.coverSrc ? resolveAbsoluteUrl(resolveSiteRelativeHref(item.coverSrc)) : "";
        navigator.mediaSession.metadata = new MediaMetadata({
          title: item.track || "Radio P53",
          artist: item.artist ? `${item.artist} · Radio P53` : "Radio P53",
          album: item.album || "Chaperone",
          artwork: coverHref ? [{ src: coverHref }] : [],
        });
      }
      navigator.mediaSession.playbackState = currentState === "playing" ? "playing" : "paused";
      navigator.mediaSession.setActionHandler?.("play", () => toggleActivePlayback());
      navigator.mediaSession.setActionHandler?.("pause", () => pauseActiveAudio());
      navigator.mediaSession.setActionHandler?.("nexttrack", () => nextRadio());
      navigator.mediaSession.setActionHandler?.("previoustrack", () => prevRadio());
    } catch { /* MediaSession optional */ }
  }

  function applyRadioVolumeEnvelope(clamped, duration) {
    if (!audio || !radioMode || manualScrubRecent) return;
    if (!Number.isFinite(duration) || duration <= 4) {
      try { audio.volume = 1; } catch { /* ignore */ }
      return;
    }
    const fadeInSec = 0.5;
    const fadeOutSec = 1.8;
    let vol = 1;
    if (clamped < fadeInSec) vol = 0.28 + 0.72 * (clamped / fadeInSec);
    else if (duration - clamped < fadeOutSec) vol = 0.12 + 0.88 * Math.max(0, (duration - clamped) / fadeOutSec);
    try { audio.volume = Math.max(0.05, Math.min(1, vol)); } catch { /* ignore */ }
  }

  function updateDockProgress(explicitTime) {
    if (!dockEl) return;
    const duration = resolveDuration();
    const isEnded = currentState === "ended" && typeof explicitTime !== "number";
    const rawCurrent = isEnded
      ? duration
      : typeof explicitTime === "number"
        ? explicitTime
        : Number.isFinite(audio?.currentTime)
          ? audio.currentTime
          : 0;
    const clamped = Math.max(0, Math.min(duration, rawCurrent));
    const ratio = duration > 0 ? Math.max(0, Math.min(1, clamped / duration)) : 0;
    const pct = ratio * 100;

    if (!isEnded) applyRadioVolumeEnvelope(clamped, duration);

    if (dockRingFillEl) {
      const offset = RING_CIRCUMFERENCE * (1 - ratio);
      dockRingFillEl.style.strokeDashoffset = offset.toFixed(2);
    }
    if (dockScrubber) {
      dockScrubber.value = String(Math.round(pct * 2) / 2);
      dockScrubber.setAttribute("aria-valuenow", String(Math.round(pct)));
      dockScrubber.setAttribute("aria-valuetext", `${formatClock(clamped)} of ${formatClock(duration)}`);
    }
    if (dockFillEl) {
      dockFillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    if (dockTimeEl) {
      dockTimeEl.textContent = `${formatClock(clamped)} / ${formatClock(duration)}`;
    }
    if (radioMode) {
      try {
        window.dispatchEvent?.(new CustomEvent("gsi-peek-progress", { detail: { ratio, currentTime: clamped, duration } }));
      } catch { /* ignore */ }
    }
  }

  function setExpanded(next) {
    dockExpanded = Boolean(next && dockVisible);
    if (dockEl) {
      dockEl.dataset.expanded = String(dockExpanded);
    }
    if (dockExpandBtn) {
      dockExpandBtn.setAttribute("aria-expanded", String(dockExpanded));
    }
    document.body?.classList?.toggle?.("has-peek-dock-expanded", dockExpanded);
  }

  function setDockVisible(visible) {
    const shouldShow = Boolean(visible && dockEl);
    dockVisible = shouldShow;
    if (dockEl) {
      dockEl.hidden = !shouldShow;
      dockEl.classList?.toggle?.("is-visible", shouldShow);
      if (!shouldShow) setExpanded(false);
    }
    document.body?.classList?.toggle?.("has-peek-dock", shouldShow);
    if (!shouldShow) {
      document.body?.classList?.remove?.("has-peek-dock-expanded");
    }
  }

  function syncDockLikeButton() {
    if (!dockLikeBtn) return;
    const radioItem = currentRadioItem();
    const target = activeMeta || (radioItem ? { slug: radioItem.slug, pageType: "p53", track: radioItem.track, artist: radioItem.artist } : null);
    if (!target || !target.slug) {
      dockLikeBtn.hidden = true;
      return;
    }
    dockLikeBtn.hidden = false;
    const liked = isItemLiked(target);
    dockLikeBtn.setAttribute("aria-pressed", String(liked));
    dockLikeBtn.setAttribute("aria-label", liked ? `Unlike ${target.track || "track"}` : `Like ${target.track || "track"}`);
  }

  function applyButtonVisualState(btn, state, trackName) {
    if (!btn) return;
    btn.classList?.remove("is-playing", "is-paused", "is-error");
    if (state === "playing") {
      btn.disabled = false;
      btn.removeAttribute?.("aria-disabled");
      btn.classList?.add("is-playing");
      btn.setAttribute?.("aria-pressed", "true");
      btn.setAttribute?.("aria-label", labelFor("playing", trackName));
      btn.innerHTML = 'Pause <span class="peek-icon" aria-hidden="true">❚❚</span>';
    } else if (state === "paused") {
      btn.disabled = false;
      btn.removeAttribute?.("aria-disabled");
      btn.classList?.add("is-paused");
      btn.setAttribute?.("aria-pressed", "false");
      btn.setAttribute?.("aria-label", labelFor("paused", trackName));
      btn.innerHTML = 'Resume <span class="peek-icon" aria-hidden="true">▶</span>';
    } else if (state === "unavailable") {
      btn.classList?.add("is-error");
      btn.setAttribute?.("aria-pressed", "false");
      btn.disabled = true;
      btn.setAttribute?.("aria-disabled", "true");
      btn.innerHTML = "Preview unavailable";
      btn.setAttribute?.("aria-label", labelFor("unavailable", trackName));
    } else if (state === "blocked") {
      btn.disabled = false;
      btn.removeAttribute?.("aria-disabled");
      btn.classList?.add("is-error");
      btn.setAttribute?.("aria-pressed", "false");
      btn.innerHTML = "Playback blocked";
      btn.setAttribute?.("aria-label", labelFor("blocked", trackName));
    } else {
      btn.disabled = false;
      btn.removeAttribute?.("aria-disabled");
      btn.setAttribute?.("aria-pressed", "false");
      btn.setAttribute?.("aria-label", labelFor(state === "ended" ? "ended" : "idle", trackName));
      btn.innerHTML = 'PEEK <span class="peek-icon" aria-hidden="true">▶</span>';
    }
  }

  function syncDockState(state) {
    if (!canMountDock()) return;
    if (state === "playing" || state === "paused" || state === "ended") {
      ensureDockMounted();
      if (!dockEl) return;
      if (dockEl.parentNode !== document.body) {
        document.body.appendChild(dockEl);
      }
      dockEl.dataset.state = state;
      dockEl.dataset.mode = radioMode ? "radio" : "peek";

      const radioItem = currentRadioItem();
      const titleText = radioItem
        ? `${radioItem.track} — ${radioItem.artist}`
        : activeMeta?.artist
          ? `${activeMeta.track} — ${activeMeta.artist}`
          : activeTrackName || activeMeta?.track || "30-second preview";

      if (dockTitleEl) {
        dockTitleEl.textContent = titleText;
      }

      const pal = activePalette || activeMeta?.palette;
      if (pal) stampPaletteOnEl(dockEl, pal);

      const isPlaying = state === "playing";
      const glyph = iconGlyphFor(state);
      const ariaLabel = labelFor(state, activeTrackName);

      if (dockTuckedBtn) {
        dockTuckedBtn.setAttribute("aria-pressed", String(isPlaying));
        dockTuckedBtn.setAttribute("aria-label", ariaLabel);
      }
      if (dockTuckedIconEl) {
        dockTuckedIconEl.textContent = glyph;
      }
      if (dockToggleBtn) {
        dockToggleBtn.setAttribute("aria-pressed", String(isPlaying));
        dockToggleBtn.setAttribute("aria-label", ariaLabel);
        dockToggleBtn.innerHTML = `<span class="peek-dock__toggle-icon" aria-hidden="true">${glyph}</span>`;
      }
      syncDockLikeButton();
      setDockVisible(true);
      updateDockProgress();
    } else {
      setExpanded(false);
      setDockVisible(false);
    }
  }

  function setActiveState(state, announcement = "") {
    if (currentState === state && !announcement) return;
    currentState = state;
    applyButtonVisualState(activeBtn, state, activeTrackName);
    document.body?.classList?.toggle?.("signal-auditioning", state === "playing");
    if (announcement && activeStatusNode) {
      activeStatusNode.textContent = announcement;
    }
    syncDockState(state);
  }

  function handleSeekInput() {
    if (!dockScrubber) return;
    manualScrubRecent = true;
    window.setTimeout?.(() => { manualScrubRecent = false; }, 1200);
    const pct = Math.max(0, Math.min(100, Number(dockScrubber.value) || 0));
    const duration = resolveDuration();
    const targetTime = (pct / 100) * duration;
    if (audio) {
      try {
        audio.volume = 1;
        audio.currentTime = targetTime;
      } catch { /* ignore */ }
    }
    if (currentState === "ended") {
      setActiveState("paused");
    }
    updateDockProgress(targetTime);
  }

  function resolveActiveRoomUrl() {
    const radioItem = currentRadioItem();
    if (radioMode && radioItem && radioItem.pageHref) {
      return resolveAbsoluteUrl(resolveSiteRelativeHref(radioItem.pageHref));
    }
    return activeMeta?.originUrl || "";
  }

  function closeDock() {
    suppressPauseState = true;
    isStarting = false;
    radioMode = false;
    cleanupAudio();
    const prevBtn = activeBtn;
    const prevTrack = activeTrackName;
    currentState = "idle";
    activeMeta = null;
    activePalette = null;
    document.body?.classList?.remove?.("signal-auditioning");
    if (prevBtn) applyButtonVisualState(prevBtn, "idle", prevTrack);
    setExpanded(false);
    setDockVisible(false);
    emitRadioState();
  }

  function ensureDockMounted() {
    if (dockEl || !canMountDock()) return;
    const existing = typeof document.getElementById === "function" ? document.getElementById("peek-dock") : null;
    if (existing) {
      dockEl = existing;
      return;
    }

    const aside = document.createElement("aside");
    aside.className = "peek-dock";
    aside.id = "peek-dock";
    aside.setAttribute("role", "region");
    aside.setAttribute("aria-label", "Audio player");
    aside.dataset.state = "idle";
    aside.dataset.expanded = "false";
    aside.hidden = true;

    // Tucked bottom-left controls mounted directly on #peek-dock (no inner wrapper)
    const tuckedBtn = document.createElement("button");
    tuckedBtn.type = "button";
    tuckedBtn.className = "peek-dock__tucked-btn";
    tuckedBtn.setAttribute("aria-pressed", "false");
    tuckedBtn.setAttribute("aria-label", labelFor("playing", activeTrackName));
    tuckedBtn.innerHTML =
      `<svg class="peek-dock__ring" viewBox="0 0 48 48" aria-hidden="true">` +
      `<circle class="peek-dock__ring-track" cx="24" cy="24" r="${RING_RADIUS}"/>` +
      `<circle class="peek-dock__ring-fill" cx="24" cy="24" r="${RING_RADIUS}" stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${RING_CIRCUMFERENCE.toFixed(2)}"/>` +
      `</svg>` +
      `<span class="peek-dock__tucked-icon" aria-hidden="true">▶</span>`;
    tuckedBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleActivePlayback();
    });

    const expandBtn = document.createElement("button");
    expandBtn.type = "button";
    expandBtn.className = "peek-dock__expand";
    expandBtn.setAttribute("aria-expanded", "false");
    expandBtn.setAttribute("aria-label", "Expand audio player");
    expandBtn.title = "Expand player";
    expandBtn.innerHTML = CHEVRON_RIGHT_SVG;
    expandBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      setExpanded(true);
    });

    // Expanded horizontal scrubber bar controls
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "peek-dock__toggle";
    toggleBtn.setAttribute("aria-pressed", "false");
    toggleBtn.setAttribute("aria-label", labelFor("playing", activeTrackName));
    toggleBtn.innerHTML = '<span class="peek-dock__toggle-icon" aria-hidden="true">▶</span>';
    toggleBtn.addEventListener("click", () => toggleActivePlayback());

    const mainWrap = document.createElement("div");
    mainWrap.className = "peek-dock__main";

    const metaRow = document.createElement("div");
    metaRow.className = "peek-dock__meta";

    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "peek-dock__title-btn";
    titleBtn.addEventListener("click", () => {
      const target = resolveActiveRoomUrl();
      if (!target) return;
      setExpanded(false);
      if (window.GSIPeekPersist?.navigate) {
        window.GSIPeekPersist.navigate(target, { push: true });
      } else {
        window.location.href = target;
      }
    });

    const titleSpan = document.createElement("span");
    titleSpan.className = "peek-dock__title";
    titleSpan.setAttribute("dir", "auto");
    titleSpan.textContent = activeTrackName || "30-second preview";
    titleBtn.appendChild(titleSpan);

    const timeSpan = document.createElement("span");
    timeSpan.className = "peek-dock__time";
    timeSpan.textContent = "0:00 / 0:30";

    metaRow.appendChild(titleBtn);
    metaRow.appendChild(timeSpan);

    const scrubberWrap = document.createElement("div");
    scrubberWrap.className = "peek-dock__scrubber-wrap";

    const trackEl = document.createElement("div");
    trackEl.className = "peek-dock__track";
    trackEl.setAttribute("aria-hidden", "true");

    const fillEl = document.createElement("div");
    fillEl.className = "peek-dock__fill";
    trackEl.appendChild(fillEl);

    const scrubber = document.createElement("input");
    scrubber.type = "range";
    scrubber.className = "peek-dock__scrubber";
    scrubber.min = "0";
    scrubber.max = "100";
    scrubber.step = "0.5";
    scrubber.value = "0";
    scrubber.setAttribute("aria-label", "Seek preview");
    scrubber.addEventListener("input", handleSeekInput);
    scrubber.addEventListener("change", handleSeekInput);

    scrubberWrap.appendChild(trackEl);
    scrubberWrap.appendChild(scrubber);

    mainWrap.appendChild(metaRow);
    mainWrap.appendChild(scrubberWrap);

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "peek-dock__actions";

    const likeBtn = document.createElement("button");
    likeBtn.type = "button";
    likeBtn.className = "peek-dock__like";
    likeBtn.setAttribute("aria-pressed", "false");
    likeBtn.setAttribute("aria-label", "Like track");
    likeBtn.innerHTML = HEART_SVG;
    likeBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const radioItem = currentRadioItem();
      const target = activeMeta || (radioItem ? { slug: radioItem.slug, pageType: "p53", track: radioItem.track, artist: radioItem.artist } : null);
      if (!target) return;
      const nextLiked = toggleItemLike(target);
      likeBtn.setAttribute("aria-pressed", String(nextLiked));
      likeBtn.setAttribute("aria-label", nextLiked ? `Unlike ${target.track || "track"}` : `Like ${target.track || "track"}`);
    });

    const collapseBtn = document.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "peek-dock__collapse";
    collapseBtn.setAttribute("aria-label", "Collapse audio player");
    collapseBtn.title = "Collapse";
    collapseBtn.innerHTML = CHEVRON_LEFT_SVG;
    collapseBtn.addEventListener("click", () => setExpanded(false));

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "peek-dock__close";
    closeBtn.setAttribute("aria-label", "Close audio player");
    closeBtn.title = "Close";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", () => closeDock());

    actionsWrap.appendChild(likeBtn);
    actionsWrap.appendChild(collapseBtn);
    actionsWrap.appendChild(closeBtn);

    aside.appendChild(tuckedBtn);
    aside.appendChild(expandBtn);
    aside.appendChild(toggleBtn);
    aside.appendChild(mainWrap);
    aside.appendChild(actionsWrap);

    // Swipe right to expand / swipe left to collapse
    let dragStartX = 0;
    let dragActive = false;
    aside.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      if (ev.target?.closest?.(".peek-dock__scrubber")) return;
      dragActive = true;
      dragStartX = ev.clientX;
    });
    aside.addEventListener("pointerup", (ev) => {
      if (!dragActive) return;
      dragActive = false;
      const dx = ev.clientX - dragStartX;
      if (!dockExpanded && dx >= SWIPE_THRESHOLD_PX) setExpanded(true);
      else if (dockExpanded && dx <= -SWIPE_THRESHOLD_PX) setExpanded(false);
    });
    aside.addEventListener("pointercancel", () => { dragActive = false; });

    // Keyboard expand/collapse inside dock
    aside.addEventListener("keydown", (ev) => {
      if (ev.target?.closest?.(".peek-dock__scrubber")) return;
      if (ev.key === "ArrowRight" && !dockExpanded) {
        ev.preventDefault();
        setExpanded(true);
      } else if ((ev.key === "ArrowLeft" || ev.key === "Escape") && dockExpanded) {
        ev.preventDefault();
        setExpanded(false);
      }
    });

    document.body.appendChild(aside);

    dockEl = aside;
    dockTuckedBtn = tuckedBtn;
    dockTuckedIconEl = tuckedBtn.querySelector(".peek-dock__tucked-icon");
    dockRingFillEl = tuckedBtn.querySelector(".peek-dock__ring-fill");
    dockExpandBtn = expandBtn;
    dockToggleBtn = toggleBtn;
    dockTitleBtn = titleBtn;
    dockTitleEl = titleSpan;
    dockLikeBtn = likeBtn;
    dockScrubber = scrubber;
    dockFillEl = fillEl;
    dockTimeEl = timeSpan;
    dockCollapseBtn = collapseBtn;
    dockCloseBtn = closeBtn;
  }

  function onPlay() {
    isStarting = false;
    suppressPauseState = false;
    radioConsecutiveErrors = 0;
    activeBtn?.removeAttribute?.("aria-busy");
    setActiveState(
      "playing",
      activeTrackName ? `Playing 30-second preview of ${activeTrackName}.` : "Playing 30-second preview."
    );
    updateDockProgress();
    if (radioMode) {
      updateMediaSession(currentRadioItem());
      emitRadioState();
    }
  }

  function onPause() {
    isStarting = false;
    activeBtn?.removeAttribute?.("aria-busy");
    if (suppressPauseState) {
      suppressPauseState = false;
      return;
    }
    if (!audio || audio.ended || currentState === "idle" || currentState === "ended") return;
    setActiveState("paused", "Preview paused.");
    if (radioMode) {
      updateMediaSession(currentRadioItem());
      emitRadioState();
    }
  }

  function onEnded() {
    isStarting = false;
    activeBtn?.removeAttribute?.("aria-busy");
    if (radioMode && radioOrder.length > 0) {
      radioPos = (radioPos + 1) % radioOrder.length;
      playCurrentRadioItem();
      return;
    }
    if (audio) {
      try { audio.currentTime = 0; } catch { /* ignore */ }
    }
    setActiveState("ended", "Preview ended.");
  }

  function onTimeUpdate() {
    updateDockProgress();
  }

  function cleanupAudio() {
    isStarting = false;
    if (!audio) return;
    const target = audio;
    audio = null;
    target.removeEventListener?.("play", onPlay);
    target.removeEventListener?.("pause", onPause);
    target.removeEventListener?.("ended", onEnded);
    target.removeEventListener?.("error", onError);
    target.removeEventListener?.("timeupdate", onTimeUpdate);
    target.removeEventListener?.("loadedmetadata", onTimeUpdate);
    target.removeEventListener?.("durationchange", onTimeUpdate);
    try {
      target.pause();
      target.removeAttribute?.("src");
      target.load?.();
    } catch { /* ignore */ }
  }

  function onError() {
    cleanupAudio();
    activeBtn?.removeAttribute?.("aria-busy");
    if (radioMode && radioOrder.length > 1) {
      radioConsecutiveErrors += 1;
      if (radioConsecutiveErrors < radioOrder.length) {
        radioPos = (radioPos + 1) % radioOrder.length;
        playCurrentRadioItem();
        return;
      }
      radioMode = false;
      emitRadioState();
    }
    setActiveState("unavailable", "Audio preview unavailable.");
  }

  function buildRadioOrder(length, shuffled, pinIndex = 0) {
    const indices = Array.from({ length }, (_, i) => i);
    if (!shuffled || length <= 1) return indices;
    const rest = indices.filter((i) => i !== pinIndex);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    return [pinIndex, ...rest];
  }

  function playCurrentRadioItem() {
    const item = currentRadioItem();
    if (!item || !item.previewUrl) return;
    suppressPauseState = true;
    cleanupAudio();
    if (activeBtn) {
      applyButtonVisualState(activeBtn, "idle", activeTrackName);
      activeBtn = null;
      activeStatusNode = null;
    }
    currentState = "";
    activeUrl = item.previewUrl;
    activeTrackName = item.track || "Radio P53";
    const absOrigin = item.pageHref ? resolveAbsoluteUrl(resolveSiteRelativeHref(item.pageHref)) : "";
    activePalette = item.palette || { seed: "#ff65ad", artPrimary: "#ff65ad", accent: "#ff65ad" };
    activeMeta = {
      slug: item.slug,
      pageType: "p53",
      originUrl: absOrigin,
      track: item.track,
      artist: item.artist,
      album: item.album,
      previewUrl: item.previewUrl,
      palette: activePalette,
    };

    audio = new Audio(item.previewUrl);
    try { audio.volume = 0.28; } catch { /* ignore */ }
    audio.addEventListener?.("play", onPlay);
    audio.addEventListener?.("pause", onPause);
    audio.addEventListener?.("ended", onEnded);
    audio.addEventListener?.("error", onError);
    audio.addEventListener?.("timeupdate", onTimeUpdate);
    audio.addEventListener?.("loadedmetadata", onTimeUpdate);
    audio.addEventListener?.("durationchange", onTimeUpdate);

    suppressPauseState = false;
    isStarting = true;
    Promise.resolve(audio.play())
      .then(() => {
        isStarting = false;
        if (audio && !audio.paused) {
          setActiveState("playing", `Radio P53 playing ${item.track}.`);
          updateDockProgress();
          updateMediaSession(item);
          emitRadioState();
        }
      })
      .catch((err) => {
        isStarting = false;
        if (err && err.name === "AbortError") return;
        if (err && err.name === "NotSupportedError" && radioMode && radioOrder.length > 1) {
          radioConsecutiveErrors += 1;
          if (radioConsecutiveErrors < radioOrder.length) {
            radioPos = (radioPos + 1) % radioOrder.length;
            playCurrentRadioItem();
            return;
          }
        }
        setActiveState("blocked", "Audio playback blocked by browser.");
        emitRadioState();
      });
  }

  function startRadio(queue, options = {}) {
    ensureGlobalListeners();
    const valid = Array.isArray(queue) ? queue.filter((q) => q && q.previewUrl) : [];
    if (!valid.length) return false;
    radioQueue = valid;
    radioMode = true;
    radioConsecutiveErrors = 0;
    if (typeof options.shuffle === "boolean") radioShuffled = options.shuffle;
    const startIdx = options.startSlug
      ? Math.max(0, valid.findIndex((q) => q.slug === options.startSlug))
      : 0;
    radioOrder = buildRadioOrder(valid.length, radioShuffled, startIdx);
    radioPos = radioShuffled ? 0 : startIdx;
    playCurrentRadioItem();
    return true;
  }

  function toggleRadio(queue, options = {}) {
    if (isStarting) return true;
    if (radioMode && isActive()) {
      toggleActivePlayback();
      return true;
    }
    return startRadio(queue && queue.length ? queue : radioQueue, options);
  }

  function nextRadio() {
    if (!radioMode || !radioOrder.length) return;
    radioPos = (radioPos + 1) % radioOrder.length;
    playCurrentRadioItem();
  }

  function prevRadio() {
    if (!radioMode || !radioOrder.length) return;
    radioPos = (radioPos - 1 + radioOrder.length) % radioOrder.length;
    playCurrentRadioItem();
  }

  function toggleRadioShuffle() {
    radioShuffled = !radioShuffled;
    if (radioQueue.length) {
      const curIdx = radioOrder.length ? radioOrder[radioPos % radioOrder.length] : 0;
      radioOrder = buildRadioOrder(radioQueue.length, radioShuffled, curIdx);
      radioPos = radioShuffled ? 0 : curIdx;
    }
    emitRadioState();
    return radioShuffled;
  }

  function startOrToggle(btn, previewUrl, trackName) {
    if (isStarting) return;
    if (btn && btn.disabled) return;
    if (btn && radioMode) {
      radioMode = false;
      emitRadioState();
    }

    const targetUrl = btn?.dataset?.previewUrl || previewUrl || activeUrl;
    if (!targetUrl) return;

    const isDifferentTrack = Boolean(activeUrl && targetUrl !== activeUrl);
    if (isDifferentTrack) {
      suppressPauseState = true;
      cleanupAudio();
      if (activeBtn && activeBtn !== btn) {
        applyButtonVisualState(activeBtn, "idle", activeTrackName);
      }
      currentState = "";
    }

    if (btn) {
      activeBtn = btn;
      activeStatusNode = ensureStatusNode(btn);
      const roomMeta = readCurrentRoomMeta(btn);
      if (roomMeta) activeMeta = roomMeta;
    }
    if (trackName) activeTrackName = trackName;
    if (!activePalette || isDifferentTrack || !dockVisible) {
      activePalette = activeMeta?.palette || captureRoomPalette(btn || activeBtn);
    }
    activeUrl = targetUrl;

    if (!audio) {
      audio = new Audio(targetUrl);
      audio.addEventListener?.("play", onPlay);
      audio.addEventListener?.("pause", onPause);
      audio.addEventListener?.("ended", onEnded);
      audio.addEventListener?.("error", onError);
      audio.addEventListener?.("timeupdate", onTimeUpdate);
      audio.addEventListener?.("loadedmetadata", onTimeUpdate);
      audio.addEventListener?.("durationchange", onTimeUpdate);
    }

    if (audio.paused || currentState === "ended") {
      if (currentState === "ended") {
        try { audio.currentTime = 0; } catch { /* ignore */ }
      }
      suppressPauseState = false;
      isStarting = true;
      activeBtn?.setAttribute?.("aria-busy", "true");
      Promise.resolve(audio.play())
        .then(() => {
          isStarting = false;
          activeBtn?.removeAttribute?.("aria-busy");
          if (audio && !audio.paused) {
            setActiveState(
              "playing",
              activeTrackName ? `Playing 30-second preview of ${activeTrackName}.` : "Playing 30-second preview."
            );
            updateDockProgress();
          }
        })
        .catch((err) => {
          isStarting = false;
          activeBtn?.removeAttribute?.("aria-busy");
          if (err && err.name === "AbortError") return;
          if (err && err.name === "NotSupportedError") {
            cleanupAudio();
            setActiveState("unavailable", "Audio preview unavailable.");
            return;
          }
          setActiveState("blocked", "Audio playback blocked by browser.");
        });
    } else {
      audio.pause();
      setActiveState("paused", "Preview paused.");
    }
  }

  function toggleActivePlayback() {
    if (!activeUrl && !activeBtn) return;
    startOrToggle(null, activeUrl, activeTrackName);
  }

  function pauseActiveAudio() {
    if (audio && !audio.paused) {
      audio.pause();
      setActiveState("paused", "Preview paused.");
    }
  }

  function ensureGlobalListeners() {
    if (globalListenersBound) return;
    globalListenersBound = true;

    document.addEventListener?.("keydown", (event) => {
      if (!isActive()) return;
      if (event.key !== " " && event.code !== "Space") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isInteractiveFocusTarget(event.target) || isInteractiveFocusTarget(document.activeElement)) return;
      event.preventDefault();
      toggleActivePlayback();
    });

    document.addEventListener?.("visibilitychange", () => {
      if (document.visibilityState === "hidden" && !radioMode) pauseActiveAudio();
    });

    document.addEventListener?.("click", (event) => {
      const link = event.target?.closest?.(".stream-link:not(.audition-trigger)");
      if (link) pauseActiveAudio();
    });

    window.addEventListener?.("gsi-theme-change", () => {
      if (activePalette && dockEl) stampPaletteOnEl(dockEl, activePalette);
    });

    window.addEventListener?.("gsi-heart-change", () => {
      syncDockLikeButton();
    });

    window.addEventListener?.("pagehide", () => {
      cleanupAudio();
      activeBtn?.removeAttribute?.("aria-busy");
      if (!activeBtn?.classList?.contains("is-error")) {
        setActiveState("idle");
      } else {
        document.body?.classList?.remove?.("signal-auditioning");
        setDockVisible(false);
      }
    });
  }

  function isActive() {
    return currentState === "playing" || currentState === "paused" || currentState === "ended";
  }

  function getState() {
    return {
      state: currentState || "idle",
      trackName: activeTrackName,
      previewUrl: activeUrl,
      active: isActive(),
      expanded: dockExpanded,
    };
  }

  function bindTrigger(btn, options = {}) {
    if (!btn) return;
    const url = btn.dataset?.previewUrl;
    if (!url) return;

    const triggerTrackName = resolveTriggerTrackName(btn, options.trackName);
    const wasBound = Boolean(btn.dataset && btn.dataset.peekBound === "true");
    if (!wasBound) {
      if (btn.dataset) btn.dataset.peekBound = "true";
      btn.addEventListener("click", () => {
        startOrToggle(btn, btn.dataset?.previewUrl || url, triggerTrackName);
      });
    }
    ensureStatusNode(btn);

    if (isActive() && activeUrl === url) {
      activeBtn = btn;
      activeStatusNode = ensureStatusNode(btn);
      applyButtonVisualState(btn, currentState, activeTrackName || triggerTrackName);
    } else if (!isActive()) {
      activeBtn = btn;
      activeStatusNode = ensureStatusNode(btn);
      activeTrackName = triggerTrackName;
      activeUrl = url;
      applyButtonVisualState(btn, "idle", triggerTrackName);
    } else {
      applyButtonVisualState(btn, "idle", triggerTrackName);
    }
    syncDockState(currentState || "idle");
  }

  function rebindPageTriggers(options = {}) {
    ensureGlobalListeners();
    const btn = document.querySelector?.(".audition-trigger");
    if (btn && btn.dataset?.previewUrl) {
      bindTrigger(btn, options);
    } else {
      activeBtn = null;
      activeStatusNode = null;
      syncDockState(currentState || "idle");
    }
  }

  function mount(options = {}) {
    rebindPageTriggers(options);
  }

  window.GSIPeekAudio = Object.freeze({
    mount,
    rebindPageTriggers,
    isActive,
    getState,
    startRadio,
    toggleRadio,
    nextRadio,
    prevRadio,
    toggleRadioShuffle,
    getRadioState,
    setExpanded,
    closeDock,
  });
})();
