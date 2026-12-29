/*
 * Festive Gift Unwrap Gate for Chaperone share landing, Entry, and Radio P53 pages.
 * Activates when ?id=<giftId> or ?gift=<giftId> is present in the URL.
 * Zero spoilers: mounts a 100% opaque full-viewport tactile wrapper styled with the sender's
 * chosen preset, conditional sender/recipient headline, and a single 1.2s press-and-hold bar.
 */
import { getSignalGift, isValidGiftId } from "./firebase-client.js";
import {
  DEFAULT_WRAPPER_PRESET,
  HOLD_UNWRAP_MS,
  normalizeWrapperPreset,
  buildWrapperSurfaceStyle,
  formatRecipientHeadline,
  computeHoldProgress,
} from "./gift-wrappers.js";

function readPageContext() {
  const entryNode = document.querySelector("#gsi-entry-context");
  if (entryNode) {
    try {
      const data = JSON.parse(entryNode.textContent || "{}");
      return {
        hasContext: true,
        pageType: "entry",
        slug: String(data.slug || "").toLowerCase(),
        track: data.track || "",
        artist: data.artistName || "",
        coverSrc: data.coverSrc || "",
      };
    } catch {}
  }
  const p53Node = document.querySelector("#p53-transmission-context");
  if (p53Node) {
    try {
      const data = JSON.parse(p53Node.textContent || "{}");
      return {
        hasContext: true,
        pageType: "p53",
        slug: String(data.slug || "").toLowerCase(),
        track: data.track || "",
        artist: data.artistName || "",
        coverSrc: data.coverSrc || "",
      };
    } catch {}
  }
  return { hasContext: false, pageType: "entry", slug: "", track: "", artist: "", coverSrc: "" };
}

function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}

function triggerHaptic(pattern) {
  if (prefersReducedMotion()) return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {}
}

function syncFallbackLinks() {
  if (!window.GSIContext) return;
  const params = window.GSIContext.archiveParams({ state: window.GSIContext.read() });
  document.querySelectorAll('.share-fallback-shell a[href^="index.html"], .share-fallback-shell a[href^="recommend.html"]').forEach((link) => {
    const rawHref = link.getAttribute("href") || "";
    const baseHref = link.dataset.baseHref || rawHref.split("?")[0];
    if (!baseHref) return;
    link.dataset.baseHref = baseHref;
    link.href = window.GSIContext.href(baseHref, params);
  });
}

function buildTargetUrl(basePath) {
  const target = new URL(basePath, window.location.href);
  const qs = new URLSearchParams(window.location.search);
  const theme = qs.get("theme") || document.documentElement.dataset.gsiTheme || "";
  const season = qs.get("season") || "";
  if (theme === "light" || theme === "dark") target.searchParams.set("theme", theme);
  if (season === "winter" || season === "default") target.searchParams.set("season", season);
  return target.href;
}

function applyWrapperSurface(el, presetId) {
  const style = buildWrapperSurfaceStyle(presetId);
  el.style.backgroundColor = style.baseColor;
  el.style.backgroundImage = style.background;
  el.style.backgroundSize = style.backgroundSize;
  el.style.backgroundPosition = style.backgroundPosition;
  el.style.setProperty("--gate-ink", style.ink);
  el.style.setProperty("--gate-muted", style.mutedInk);
  el.style.setProperty("--gate-accent", style.accent);
  el.style.setProperty("--gate-bar-bg", style.barBg);
  el.style.setProperty("--gate-bar-border", style.barBorder);
  el.style.setProperty("--gate-bar-fill", style.barFill);
  el.style.setProperty("--gate-bar-fill-ink", style.barFillInk);
  el.dataset.wrapperPreset = style.presetId;
  el.dataset.wrapperMaterial = style.material;
  el.dataset.light = style.isLight ? "true" : "false";
  return style;
}

function getFocusableInGate(gate) {
  const candidates = gate.querySelectorAll(
    'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  return [...candidates].filter((el) => {
    if (el.hidden || el.closest("[hidden]")) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  });
}

async function fetchCatalogSignal(rootPrefix, slug) {
  const res = await fetch(`${rootPrefix}data/catalog.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = await res.json();
  const signals = Array.isArray(payload?.signals) ? payload.signals : [];
  return signals.find((item) => String(item?.slug || "").toLowerCase() === slug) || null;
}

function attachPeekPreview(btn, previewUrl, trackName, statusContainer) {
  if (!btn || !previewUrl) return () => {};
  let audio = null;
  let isStarting = false;
  let currentState = "idle";

  let statusNode = statusContainer.querySelector(".gift-peek-status");
  if (!statusNode) {
    statusNode = document.createElement("span");
    statusNode.className = "sr-only gift-peek-status";
    statusNode.setAttribute("role", "status");
    statusNode.setAttribute("aria-live", "polite");
    statusContainer.append(statusNode);
  }

  function setState(state, announcement = "") {
    if (currentState === state && !announcement) return;
    currentState = state;
    btn.classList.remove("is-playing", "is-paused", "is-error");
    if (state === "playing") {
      btn.disabled = false;
      btn.classList.add("is-playing");
      btn.setAttribute("aria-pressed", "true");
      btn.setAttribute("aria-label", `Pause 30-second preview of ${trackName}`);
      btn.innerHTML = 'Pause <span class="peek-icon" aria-hidden="true">❚❚</span>';
    } else if (state === "paused") {
      btn.disabled = false;
      btn.classList.add("is-paused");
      btn.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-label", `Resume 30-second preview of ${trackName}`);
      btn.innerHTML = 'Resume <span class="peek-icon" aria-hidden="true">▶</span>';
    } else if (state === "unavailable") {
      btn.disabled = true;
      btn.classList.add("is-error");
      btn.setAttribute("aria-pressed", "false");
      btn.textContent = "Preview unavailable";
      btn.setAttribute("aria-label", `Preview unavailable for ${trackName}`);
    } else {
      btn.disabled = false;
      btn.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-label", `Peek 30-second preview of ${trackName}`);
      btn.innerHTML = 'PEEK <span class="peek-icon" aria-hidden="true">▶</span>';
    }
    if (announcement) statusNode.textContent = announcement;
  }

  function onPlay() {
    isStarting = false;
    setState("playing", `Playing preview of ${trackName}.`);
  }

  function onPause() {
    isStarting = false;
    if (!audio || audio.ended) return;
    setState("paused", "Preview paused.");
  }

  function onEnded() {
    isStarting = false;
    if (audio) {
      try {
        audio.currentTime = 0;
      } catch {}
    }
    setState("ended", "Preview ended.");
  }

  function cleanupAudio() {
    isStarting = false;
    if (!audio) return;
    const target = audio;
    audio = null;
    target.removeEventListener("play", onPlay);
    target.removeEventListener("pause", onPause);
    target.removeEventListener("ended", onEnded);
    target.removeEventListener("error", onError);
    try {
      target.pause();
      target.removeAttribute("src");
      target.load();
    } catch {}
  }

  function onError() {
    cleanupAudio();
    setState("unavailable", "Audio preview unavailable.");
  }

  function pauseIfPlaying() {
    if (audio && !audio.paused) {
      audio.pause();
      setState("paused", "Preview paused.");
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === "hidden") pauseIfPlaying();
  }

  btn.addEventListener("click", () => {
    if (isStarting || btn.disabled) return;
    if (!audio) {
      audio = new Audio(previewUrl);
      audio.addEventListener("play", onPlay);
      audio.addEventListener("pause", onPause);
      audio.addEventListener("ended", onEnded);
      audio.addEventListener("error", onError);
    }
    if (audio.paused) {
      isStarting = true;
      Promise.resolve(audio.play())
        .then(() => {
          isStarting = false;
          if (audio && !audio.paused) {
            setState("playing", `Playing preview of ${trackName}.`);
          }
        })
        .catch((err) => {
          isStarting = false;
          if (err && err.name === "AbortError") return;
          cleanupAudio();
          setState("unavailable", "Audio preview unavailable.");
        });
    } else {
      audio.pause();
      setState("paused", "Preview paused.");
    }
  });

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", cleanupAudio);

  return () => {
    cleanupAudio();
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", cleanupAudio);
  };
}

async function initGiftUnwrap() {
  const params = new URLSearchParams(window.location.search);
  const giftId = (params.get("id") || params.get("gift") || "").trim();
  const pageCtx = readPageContext();
  const isStandaloneShare = !pageCtx.hasContext;
  const rootPrefix = isStandaloneShare ? "" : "../";

  if (isStandaloneShare) {
    syncFallbackLinks();
    window.addEventListener("gsi-theme-change", syncFallbackLinks);
    window.addEventListener("gsi-season-change", syncFallbackLinks);
  }

  if (!giftId) {
    delete document.documentElement.dataset.giftGate;
    return;
  }

  const gate = document.createElement("div");
  gate.className = "gift-unwrap-gate";
  gate.id = "gift-unwrap-gate";
  gate.setAttribute("role", "dialog");
  gate.setAttribute("aria-modal", "true");
  gate.setAttribute("aria-labelledby", "gift-gate-headline");
  gate.tabIndex = -1;
  gate.dataset.stage = "sealed";

  const presetHint = (params.get("w") || "").trim();
  const initialPreset = presetHint ? normalizeWrapperPreset(presetHint) : DEFAULT_WRAPPER_PRESET;
  const initialStyle = applyWrapperSurface(gate, initialPreset);
  document.documentElement.style.setProperty("--gift-pending-bg", initialStyle.baseColor);

  const shell = document.createElement("div");
  shell.className = "gift-gate-shell";

  // Top bar: Chaperone logo left, clean × close button right
  const topbar = document.createElement("header");
  topbar.className = "gift-gate-topbar";

  const brand = document.createElement("div");
  brand.className = "gift-gate-brand";
  const brandIcon = document.createElement("img");
  brandIcon.src = `${rootPrefix}covers/GSI_favicon.svg`;
  brandIcon.alt = "";
  brandIcon.width = 20;
  brandIcon.height = 20;
  brandIcon.decoding = "async";
  const brandWord = document.createElement("span");
  brandWord.textContent = "Chaperone";
  brand.append(brandIcon, brandWord);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.id = "gift-gate-close";
  closeBtn.className = "gift-gate-close";
  closeBtn.setAttribute("aria-label", "Close gift overlay");
  closeBtn.textContent = "×";

  topbar.append(brand, closeBtn);

  // Stage 1: Sealed Unwrap Gate (zero spoilers)
  const sealedStage = document.createElement("section");
  sealedStage.className = "gift-stage gift-sealed-stage";

  const sealedCopy = document.createElement("div");
  sealedCopy.className = "gift-sealed-copy";

  const headline = document.createElement("h1");
  headline.id = "gift-gate-headline";
  headline.className = "gift-gate-headline";
  headline.textContent = formatRecipientHeadline("", "");

  const subtext = document.createElement("p");
  subtext.className = "gift-gate-subtext";
  subtext.textContent = "but you're going to have to unwrap it first!";

  sealedCopy.append(headline, subtext);

  const holdArea = document.createElement("div");
  holdArea.className = "gift-hold-area";

  const holdBar = document.createElement("button");
  holdBar.type = "button";
  holdBar.id = "gift-hold-bar";
  holdBar.className = "gift-hold-bar";
  holdBar.disabled = true;
  holdBar.setAttribute("aria-busy", "true");
  holdBar.setAttribute("aria-label", "Hold to unwrap");
  holdBar.style.setProperty("--hold-progress", "0");

  const holdFill = document.createElement("span");
  holdFill.className = "gift-hold-fill";
  holdFill.setAttribute("role", "progressbar");
  holdFill.setAttribute("aria-label", "Unwrap progress");
  holdFill.setAttribute("aria-valuemin", "0");
  holdFill.setAttribute("aria-valuemax", "100");
  holdFill.setAttribute("aria-valuenow", "0");

  const holdLabelBase = document.createElement("span");
  holdLabelBase.className = "gift-hold-label gift-hold-label-base";
  holdLabelBase.textContent = "Hold to unwrap";

  const holdLabelFill = document.createElement("span");
  holdLabelFill.className = "gift-hold-label gift-hold-label-fill";
  holdLabelFill.setAttribute("aria-hidden", "true");
  holdLabelFill.textContent = "Hold to unwrap";

  holdBar.append(holdFill, holdLabelBase, holdLabelFill);
  holdArea.append(holdBar);
  sealedStage.append(sealedCopy, holdArea);

  // Stage 2: Clean flattened post-unwrap reveal card (no nested bordered boxes)
  const revealedStage = document.createElement("section");
  revealedStage.className = "gift-stage gift-revealed-stage";
  revealedStage.hidden = true;

  const revealCard = document.createElement("div");
  revealCard.className = "gift-reveal-card";

  const trackRow = document.createElement("div");
  trackRow.className = "gift-reveal-track";

  const coverImg = document.createElement("img");
  coverImg.className = "gift-reveal-cover";
  if (pageCtx.coverSrc) {
    coverImg.src = pageCtx.coverSrc;
  } else {
    coverImg.hidden = true;
  }
  coverImg.alt = "";
  coverImg.width = 84;
  coverImg.height = 84;

  const trackMeta = document.createElement("div");
  trackMeta.className = "gift-reveal-meta";

  const trackTitle = document.createElement("h2");
  trackTitle.className = "gift-reveal-title";

  const trackArtist = document.createElement("p");
  trackArtist.className = "gift-reveal-artist";

  trackMeta.append(trackTitle, trackArtist);
  trackRow.append(coverImg, trackMeta);

  const noteSection = document.createElement("div");
  noteSection.className = "gift-reveal-note-section";

  const noteBody = document.createElement("p");
  noteBody.className = "gift-reveal-note";

  const noteSender = document.createElement("p");
  noteSender.className = "gift-reveal-sender";
  noteSender.hidden = true;

  noteSection.append(noteBody, noteSender);

  const revealActions = document.createElement("div");
  revealActions.className = "gift-reveal-actions";

  const continueBtn = isStandaloneShare
    ? document.createElement("a")
    : document.createElement("button");
  if (!isStandaloneShare) {
    continueBtn.type = "button";
  } else {
    continueBtn.href = buildTargetUrl("index.html");
  }
  continueBtn.id = "gift-continue-btn";
  continueBtn.className = "gift-continue-btn";
  continueBtn.textContent = "Listen & read";

  const peekBtn = document.createElement("button");
  peekBtn.type = "button";
  peekBtn.id = "gift-peek-btn";
  peekBtn.className = "gift-peek-btn";
  peekBtn.hidden = true;
  peekBtn.setAttribute("aria-pressed", "false");
  peekBtn.innerHTML = 'PEEK <span class="peek-icon" aria-hidden="true">▶</span>';

  revealActions.append(continueBtn, peekBtn);
  revealCard.append(trackRow, noteSection, revealActions);
  revealedStage.append(revealCard);

  // Stage 3: Clean Error / Fallback State
  const errorStage = document.createElement("section");
  errorStage.className = "gift-stage gift-error-stage";
  errorStage.hidden = true;

  const errorCopy = document.createElement("div");
  errorCopy.className = "gift-sealed-copy";

  const errorTitle = document.createElement("h1");
  errorTitle.className = "gift-gate-headline";
  errorTitle.textContent = "We couldn't find this gift";

  const errorSub = document.createElement("p");
  errorSub.className = "gift-gate-subtext";
  errorSub.textContent = isStandaloneShare
    ? "This link might be incomplete or expired."
    : "This link might be incomplete or expired. You can still listen to the song below.";

  errorCopy.append(errorTitle, errorSub);

  const errorContinueBtn = isStandaloneShare
    ? document.createElement("a")
    : document.createElement("button");
  if (isStandaloneShare) {
    errorContinueBtn.href = buildTargetUrl("index.html");
    errorContinueBtn.textContent = "Browse archive";
  } else {
    errorContinueBtn.type = "button";
    errorContinueBtn.textContent = "Continue to song";
  }
  errorContinueBtn.className = "gift-continue-btn";

  errorStage.append(errorCopy, errorContinueBtn);

  shell.append(topbar, sealedStage, revealedStage, errorStage);
  gate.append(shell);

  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  document.body.append(gate);
  document.documentElement.dataset.giftGate = "active";

  let closed = false;
  let unwrapped = false;
  let holding = false;
  let holdStart = 0;
  let holdRaf = 0;
  let holdPointerId = null;
  let holdKeyActive = false;
  let giftData = null;
  let cleanupPeek = () => {};

  function setHoldProgress(value) {
    const clamped = Math.max(0, Math.min(1, Number(value) || 0));
    holdBar.style.setProperty("--hold-progress", clamped.toFixed(4));
    holdFill.setAttribute("aria-valuenow", String(Math.round(clamped * 100)));
  }

  function stopHold({ reset = true } = {}) {
    holding = false;
    holdKeyActive = false;
    if (holdRaf) {
      window.cancelAnimationFrame(holdRaf);
      holdRaf = 0;
    }
    if (holdPointerId !== null) {
      try {
        holdBar.releasePointerCapture(holdPointerId);
      } catch {}
      holdPointerId = null;
    }
    holdBar.classList.remove("is-holding");
    if (reset && !unwrapped) {
      setHoldProgress(0);
    }
  }

  function closeOverlay() {
    if (closed) return;
    closed = true;
    stopHold({ reset: false });
    cleanupPeek();
    gate.classList.add("is-closing");
    document.body.style.overflow = previousOverflow;
    delete document.documentElement.dataset.giftGate;
    window.removeEventListener("keydown", onWindowKeyDown);
    window.setTimeout(() => {
      gate.remove();
    }, 220);
  }

  async function populateStandaloneReveal() {
    const slug = String(giftData.slug || "").toLowerCase();
    const fallbackPath =
      giftData.pageType === "p53"
        ? `p53/${encodeURIComponent(slug)}.html`
        : `entries/${encodeURIComponent(slug)}.html`;
    continueBtn.href = buildTargetUrl(fallbackPath);

    try {
      const match = await fetchCatalogSignal(rootPrefix, slug);
      if (closed) return;
      if (match) {
        const resolvedTitle = pageCtx.track || giftData.track || match.track || "Song";
        const resolvedArtist = pageCtx.artist || giftData.artist || match.artist || "";
        trackTitle.textContent = resolvedTitle;
        trackArtist.textContent = resolvedArtist;
        coverImg.alt = `${resolvedTitle} cover art`;

        const coverPath = String(match.cover?.path || "").trim();
        if (coverPath) {
          coverImg.src = `${rootPrefix}${coverPath.replace(/^\/+/, "")}`;
          coverImg.hidden = false;
        } else {
          coverImg.src = `${rootPrefix}covers/GSI_favicon.svg`;
          coverImg.hidden = false;
        }

        const resolvedPagePath =
          giftData.pageType === "p53"
            ? `p53/${encodeURIComponent(slug)}.html`
            : match.page_url || fallbackPath;
        continueBtn.href = buildTargetUrl(resolvedPagePath);

        const previewUrl = String(match.preview_url || "").trim();
        if (previewUrl) {
          peekBtn.hidden = false;
          cleanupPeek = attachPeekPreview(peekBtn, previewUrl, resolvedTitle, revealCard);
        }
      } else {
        coverImg.src = `${rootPrefix}covers/GSI_favicon.svg`;
        coverImg.hidden = false;
      }
    } catch {
      coverImg.src = `${rootPrefix}covers/GSI_favicon.svg`;
      coverImg.hidden = false;
    }
  }

  function completeUnwrap({ fromKeyboard = false } = {}) {
    if (unwrapped || closed || !giftData) return;
    unwrapped = true;
    const wasKey = fromKeyboard || holdKeyActive;
    stopHold({ reset: false });
    setHoldProgress(1);
    holdBar.classList.add("is-complete");
    triggerHaptic([15, 40, 25]);

    const resolvedTrack = pageCtx.track || giftData.track || "Song";
    const resolvedArtist = pageCtx.artist || giftData.artist || "";
    trackTitle.textContent = resolvedTrack;
    trackArtist.textContent = resolvedArtist;
    coverImg.alt = `${resolvedTrack} cover art`;
    noteBody.textContent = giftData.note;
    if (giftData.senderName) {
      noteSender.textContent = `— ${giftData.senderName}`;
      noteSender.hidden = false;
    } else {
      noteSender.hidden = true;
    }

    if (isStandaloneShare) {
      populateStandaloneReveal();
    }

    gate.dataset.stage = "revealed";
    sealedStage.hidden = true;
    revealedStage.hidden = false;
    if (wasKey) {
      continueBtn.focus();
    } else {
      gate.focus({ preventScroll: true });
    }
  }

  function tickHold(now) {
    if (!holding || unwrapped || closed) return;
    const progress = computeHoldProgress(now - holdStart, HOLD_UNWRAP_MS);
    setHoldProgress(progress);
    if (progress >= 1) {
      completeUnwrap();
      return;
    }
    holdRaf = window.requestAnimationFrame(tickHold);
  }

  function startHold() {
    if (holding || unwrapped || closed || holdBar.disabled) return;
    holding = true;
    holdStart = performance.now();
    holdBar.classList.add("is-holding");
    triggerHaptic(12);
    holdRaf = window.requestAnimationFrame(tickHold);
  }

  function onWindowKeyDown(ev) {
    if (ev.key === "Escape") {
      ev.preventDefault();
      closeOverlay();
      return;
    }
    if (ev.key === "Tab") {
      const focusables = getFocusableInGate(gate);
      if (!focusables.length) {
        ev.preventDefault();
        gate.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (ev.shiftKey) {
        if (active === first || active === gate || !gate.contains(active)) {
          ev.preventDefault();
          last.focus();
        }
      } else if (active === last || !gate.contains(active)) {
        ev.preventDefault();
        first.focus();
      }
    }
  }

  window.addEventListener("keydown", onWindowKeyDown);
  closeBtn.addEventListener("click", closeOverlay);
  if (!isStandaloneShare) {
    continueBtn.addEventListener("click", closeOverlay);
    errorContinueBtn.addEventListener("click", closeOverlay);
  } else {
    continueBtn.addEventListener("click", () => cleanupPeek());
  }

  holdBar.addEventListener("contextmenu", (ev) => ev.preventDefault());

  holdBar.addEventListener("pointerdown", (ev) => {
    if (holdBar.disabled || unwrapped) return;
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ev.preventDefault();
    holdPointerId = ev.pointerId;
    try {
      holdBar.setPointerCapture(ev.pointerId);
    } catch {}
    startHold();
  });

  const onPointerEnd = () => {
    if (!unwrapped) stopHold({ reset: true });
  };
  holdBar.addEventListener("pointerup", onPointerEnd);
  holdBar.addEventListener("pointercancel", onPointerEnd);
  holdBar.addEventListener("lostpointercapture", onPointerEnd);

  holdBar.addEventListener("keydown", (ev) => {
    if (holdBar.disabled || unwrapped) return;
    if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      if (!holdKeyActive) {
        holdKeyActive = true;
        startHold();
      }
    }
  });

  holdBar.addEventListener("keyup", (ev) => {
    if (ev.key === " " || ev.key === "Enter") {
      if (!unwrapped && holdKeyActive) {
        stopHold({ reset: true });
      }
    }
  });

  holdBar.addEventListener("blur", () => {
    if (!unwrapped && holding) stopHold({ reset: true });
  });

  holdBar.addEventListener("click", (ev) => {
    if (holdBar.disabled || unwrapped) return;
    if (ev.detail === 0 && !holdKeyActive) {
      completeUnwrap({ fromKeyboard: true });
    }
  });

  function showError(detail) {
    gate.dataset.stage = "error";
    sealedStage.hidden = true;
    revealedStage.hidden = true;
    errorStage.hidden = false;
    if (detail) errorSub.textContent = detail;
    errorContinueBtn.focus();
  }

  if (!isValidGiftId(giftId)) {
    showError(
      isStandaloneShare
        ? "This gift link looks incomplete."
        : "This gift link looks incomplete. You can still listen to the song below."
    );
    return;
  }

  try {
    giftData = await getSignalGift(giftId);
  } catch {
    showError(
      isStandaloneShare
        ? "We couldn't load this gift right now."
        : "We couldn't load this gift right now. You can still listen to the song below."
    );
    return;
  }

  if (!giftData || !giftData.note) {
    showError(
      isStandaloneShare
        ? "We couldn't find a gift for this link."
        : "We couldn't find a gift for this link. You can still listen to the song below."
    );
    return;
  }

  if (pageCtx.slug && giftData.slug && giftData.slug !== pageCtx.slug) {
    showError("This gift link belongs to a different song. You can still listen to this one below.");
    return;
  }

  const applied = applyWrapperSurface(gate, giftData.wrapperPreset || DEFAULT_WRAPPER_PRESET);
  document.documentElement.style.setProperty("--gift-pending-bg", applied.baseColor);
  headline.textContent = formatRecipientHeadline(giftData.recipientName, giftData.senderName);
  holdBar.disabled = false;
  holdBar.removeAttribute("aria-busy");
  gate.focus({ preventScroll: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initGiftUnwrap);
} else {
  initGiftUnwrap();
}
