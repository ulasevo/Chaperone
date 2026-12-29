import { submitRecommendation, createSignalGift } from "./firebase-client.js";
import {
  WRAPPER_PRESETS,
  DEFAULT_WRAPPER_PRESET,
  normalizeWrapperPreset,
  buildWrapperSurfaceStyle,
  formatRecipientHeadline,
} from "./gift-wrappers.js";

function syncLinks() {
  if (!window.GSIContext) return;
  const params = GSIContext.archiveParams({ state: GSIContext.read() });
  document.querySelectorAll('a[href^="index.html"]').forEach((link) => {
    link.href = GSIContext.href("index.html", params);
  });
}

syncLinks();
window.addEventListener("gsi-theme-change", syncLinks);
window.addEventListener("gsi-season-change", syncLinks);

const supportedProviders = new Map([
  ["music.apple.com", "Apple Music"], ["itunes.apple.com", "Apple Music"],
  ["open.spotify.com", "Spotify"], ["spotify.link", "Spotify"],
  ["youtube.com", "YouTube"], ["music.youtube.com", "YouTube Music"],
  ["youtu.be", "YouTube"], ["soundcloud.com", "SoundCloud"],
  ["bandcamp.com", "Bandcamp"], ["deezer.com", "Deezer"], ["tidal.com", "Tidal"],
]);

const providerFor = (value) => {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return [...supportedProviders.entries()].find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1] || null;
  } catch {
    return null;
  }
};

function currentSeason() {
  return document.documentElement?.dataset?.season || "";
}

function downloadPendingRecommendation(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "chaperone-recommendation.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
  document.body.append(ta);
  ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  if (!ok) throw new Error("Clipboard unavailable");
  return true;
}

/* ---------------- Mode Switcher & Responsive Preview Slot ---------------- */
const headingEl = document.querySelector("#recommend-heading");
const leadEl = document.querySelector("#recommend-lead");
const previewShowcaseEl = document.querySelector("#gift-preview-showcase");
const previewSlotDesktop = document.querySelector("#gift-preview-slot-desktop");
const previewSlotMobile = document.querySelector("#gift-preview-slot-mobile");
const recommendForm = document.querySelector("#recommend-form");
const giftForm = document.querySelector("#gift-form");
const switchToRecommendBtn = document.querySelector("#switch-to-recommend");
const switchToGiftBtn = document.querySelector("#switch-to-gift");

let catalogEntries = [];
let catalogLoaded = false;
let catalogLoading = null;
let selectedEntry = null;
let pendingGiftSlug = "";
let userToggledMode = false;

let selectedPreset = DEFAULT_WRAPPER_PRESET;

const mobilePreviewQuery = window.matchMedia("(max-width: 900px)");
function syncPreviewPlacement() {
  if (!previewShowcaseEl || !previewSlotDesktop || !previewSlotMobile) return;
  const target = mobilePreviewQuery.matches ? previewSlotMobile : previewSlotDesktop;
  if (previewShowcaseEl.parentElement !== target) {
    target.append(previewShowcaseEl);
  }
}

syncPreviewPlacement();
if (typeof mobilePreviewQuery.addEventListener === "function") {
  mobilePreviewQuery.addEventListener("change", syncPreviewPlacement);
} else if (typeof mobilePreviewQuery.addListener === "function") {
  mobilePreviewQuery.addListener(syncPreviewPlacement);
}

function setMode(mode, { updateUrl = false } = {}) {
  const isGift = mode === "gift";
  if (recommendForm) recommendForm.hidden = isGift;
  if (giftForm) giftForm.hidden = !isGift;
  if (previewShowcaseEl) previewShowcaseEl.hidden = !isGift;

  if (headingEl) {
    if (isGift) {
      headingEl.innerHTML = 'Let the <span class="songs-emphasis">SONGS</span> show your love';
    } else {
      headingEl.textContent = "Time for YOU to take the wheel";
    }
  }
  if (leadEl) {
    leadEl.textContent = isGift
      ? "Select a song, write a note, choose your wrapper and copy the link. The recipient will unpack your gift when they use the link!"
      : "Send a song, album or a playlist that carries a piece of you. Note that I will be able to see what you write here, but it won't be public unless you request it to be.";
  }
  document.title = isGift
    ? "Let the SONGS show your love · Chaperone"
    : "Time for YOU to take the wheel · Chaperone";
  document.body.dataset.recommendMode = isGift ? "gift" : "recommend";

  if (updateUrl && window.history?.replaceState) {
    const url = new URL(window.location.href);
    if (isGift) {
      url.searchParams.delete("mode");
    } else {
      url.searchParams.set("mode", "recommend");
      url.searchParams.delete("slug");
    }
    window.history.replaceState(null, "", url.toString());
  }

  if (isGift) {
    syncPreviewPlacement();
    ensureCatalogLoaded();
    syncWrapperPreview();
  }
}

switchToRecommendBtn?.addEventListener("click", () => {
  userToggledMode = true;
  setMode("recommend", { updateUrl: true });
});
switchToGiftBtn?.addEventListener("click", () => {
  userToggledMode = true;
  setMode("gift", { updateUrl: true });
});

/* ---------------- Standard Recommend Intake ---------------- */
const recommendStatus = document.querySelector("#recommend-status");
const recommendSubmitBtn = document.querySelector("#recommend-submit-btn");

const setRecommendStatus = (message, kind = "") => {
  if (!recommendStatus) return;
  recommendStatus.textContent = message;
  recommendStatus.dataset.kind = kind;
};

function prefillRecommendFromQuery() {
  const params = new URLSearchParams(window.location.search);
  const incomingLink = (params.get("link") || "").trim();
  const incomingTrack = (params.get("track") || "").trim();
  const linkInput = document.querySelector("#recommend-link");
  const noteInput = document.querySelector("#recommend-note");
  if (!linkInput || !incomingLink) return;
  if (!providerFor(incomingLink)) return;
  linkInput.value = incomingLink;
  if (incomingTrack) {
    setRecommendStatus(`Link ready for “${incomingTrack}”. Add a short note to send it.`, "");
  } else {
    setRecommendStatus("Link pre-filled. Add a short note to send it.", "");
  }
  if (noteInput) noteInput.focus();
}

recommendForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const link = (document.querySelector("#recommend-link")?.value || "").trim();
  const note = (document.querySelector("#recommend-note")?.value || "").trim();
  const name = (document.querySelector("#recommend-name")?.value || "").trim();
  const provider = providerFor(link);

  if (!link) return setRecommendStatus("Paste a link before sending.", "error");
  if (!note) return setRecommendStatus("Leave a short note before sending.", "error");
  if (!provider) return setRecommendStatus("Use a link from a supported music provider.", "error");

  if (recommendSubmitBtn) recommendSubmitBtn.disabled = true;
  setRecommendStatus("Sending…");

  const fallbackPayload = {
    link,
    provider,
    note,
    name,
    season: currentSeason(),
    submittedAt: new Date().toISOString(),
  };

  try {
    await submitRecommendation({
      link,
      provider,
      note,
      senderName: name,
      season: currentSeason(),
    });
    recommendForm.reset();
    setRecommendStatus("Got it. Thank you for sharing!", "success");
  } catch {
    try {
      const response = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fallbackPayload),
      });
      if (!response.ok) throw new Error(`submission returned ${response.status}`);
      recommendForm.reset();
      setRecommendStatus("Got it. Thank you for sharing!", "success");
    } catch {
      downloadPendingRecommendation(fallbackPayload);
      setRecommendStatus("Saved a local copy while offline.", "success");
    }
  } finally {
    if (recommendSubmitBtn) recommendSubmitBtn.disabled = false;
  }
});

/* ---------------- Festive Gift Builder ---------------- */
const trackListEl = document.querySelector("#gift-track-list");
const wrapperPresetsEl = document.querySelector("#gift-wrapper-presets");
const wrapperPreviewEl = document.querySelector("#gift-wrapper-preview");
const previewHeadlineEl = document.querySelector("#gift-preview-headline");

const giftNoteInput = document.querySelector("#gift-note");
const giftNoteCountEl = document.querySelector("#gift-note-count");
const giftRecipientInput = document.querySelector("#gift-recipient");
const giftSenderInput = document.querySelector("#gift-sender");
const giftSubmitBtn = document.querySelector("#gift-submit-btn");
const giftStatusEl = document.querySelector("#gift-status");
const giftResultEl = document.querySelector("#gift-result");
const giftResultSummaryEl = document.querySelector("#gift-result-summary");
const giftLinkOutputEl = document.querySelector("#gift-link-output");
const giftCopyBtn = document.querySelector("#gift-copy-btn");
const giftPreviewLinkEl = document.querySelector("#gift-preview-link");
const giftResetBtn = document.querySelector("#gift-reset-btn");

const setGiftStatus = (message, kind = "") => {
  if (!giftStatusEl) return;
  giftStatusEl.textContent = message;
  giftStatusEl.dataset.kind = kind;
};

function updateNoteCounter() {
  if (!giftNoteInput || !giftNoteCountEl) return;
  giftNoteCountEl.textContent = `${giftNoteInput.value.length} / 400`;
}

giftNoteInput?.addEventListener("input", updateNoteCounter);
updateNoteCounter();

function syncPreviewHeadline() {
  if (!previewHeadlineEl) return;
  previewHeadlineEl.textContent = formatRecipientHeadline(
    giftRecipientInput?.value || "",
    giftSenderInput?.value || ""
  );
}

function syncWrapperPreview() {
  const style = buildWrapperSurfaceStyle(selectedPreset);
  if (wrapperPreviewEl) {
    wrapperPreviewEl.style.backgroundColor = style.baseColor;
    wrapperPreviewEl.style.backgroundImage = style.background;
    wrapperPreviewEl.style.backgroundSize = style.backgroundSize;
    wrapperPreviewEl.style.backgroundPosition = style.backgroundPosition;
    wrapperPreviewEl.style.setProperty("--preview-ink", style.ink);
    wrapperPreviewEl.style.setProperty("--preview-muted", style.mutedInk);
    wrapperPreviewEl.style.setProperty("--preview-bar-bg", style.barBg);
    wrapperPreviewEl.style.setProperty("--preview-bar-border", style.barBorder);
    wrapperPreviewEl.dataset.wrapperPreset = style.presetId;
    wrapperPreviewEl.dataset.light = style.isLight ? "true" : "false";
  }
  syncPreviewHeadline();
  wrapperPresetsEl?.querySelectorAll(".gift-preset-btn").forEach((btn) => {
    const active = btn.dataset.preset === style.presetId;
    btn.setAttribute("aria-checked", active ? "true" : "false");
    btn.classList.toggle("is-active", active);
  });
}

function renderWrapperPresets() {
  if (!wrapperPresetsEl) return;
  wrapperPresetsEl.innerHTML = "";
  const frag = document.createDocumentFragment();

  for (const preset of WRAPPER_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gift-preset-btn";
    btn.setAttribute("role", "radio");
    btn.dataset.preset = preset.id;
    const isActive = preset.id === selectedPreset;
    btn.setAttribute("aria-checked", isActive ? "true" : "false");
    if (isActive) btn.classList.add("is-active");

    const swatch = document.createElement("span");
    swatch.className = "gift-preset-swatch";
    swatch.dataset.wrapperPreset = preset.id;
    swatch.setAttribute("aria-hidden", "true");
    const previewStyle = buildWrapperSurfaceStyle(preset.id);
    swatch.style.backgroundColor = previewStyle.baseColor;
    swatch.style.backgroundImage = previewStyle.background;
    swatch.style.backgroundSize = previewStyle.backgroundSize;

    const label = document.createElement("span");
    label.className = "gift-preset-name";
    label.textContent = preset.name;

    btn.append(swatch, label);
    btn.addEventListener("click", () => {
      selectedPreset = normalizeWrapperPreset(preset.id);
      syncWrapperPreview();
    });
    frag.append(btn);
  }
  wrapperPresetsEl.append(frag);
}

giftRecipientInput?.addEventListener("input", syncPreviewHeadline);
giftSenderInput?.addEventListener("input", syncPreviewHeadline);

renderWrapperPresets();
syncWrapperPreview();

function selectGiftEntry(entry) {
  selectedEntry = entry || null;
  trackListEl?.querySelectorAll(".gift-track-option").forEach((el) => {
    const active = Boolean(selectedEntry && el.dataset.slug === selectedEntry.slug);
    el.setAttribute("aria-selected", active ? "true" : "false");
    el.classList.toggle("is-selected", active);
  });
}

function renderTrackList() {
  if (!trackListEl) return;
  trackListEl.innerHTML = "";

  if (!catalogEntries.length) {
    const empty = document.createElement("p");
    empty.className = "gift-track-empty";
    empty.textContent = catalogLoaded ? "No songs available right now." : "Loading songs…";
    trackListEl.append(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const entry of catalogEntries) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gift-track-option";
    btn.setAttribute("role", "option");
    btn.dataset.slug = entry.slug;
    const isSelected = selectedEntry?.slug === entry.slug;
    btn.setAttribute("aria-selected", isSelected ? "true" : "false");
    if (isSelected) btn.classList.add("is-selected");

    const img = document.createElement("img");
    img.src = entry.cover || "covers/GSI_favicon.svg";
    img.alt = "";
    img.width = 40;
    img.height = 40;
    img.loading = "lazy";
    img.decoding = "async";

    const meta = document.createElement("span");
    meta.className = "gift-track-meta";
    const title = document.createElement("strong");
    title.textContent = entry.track;
    const artist = document.createElement("span");
    artist.textContent = entry.artist;
    meta.append(title, artist);

    const check = document.createElement("span");
    check.className = "gift-track-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "✓";

    btn.append(img, meta, check);

    btn.addEventListener("click", () => {
      selectGiftEntry(entry);
      setGiftStatus("");
    });
    frag.append(btn);
  }
  trackListEl.append(frag);

  if (selectedEntry) {
    const selectedEl = trackListEl.querySelector(`.gift-track-option[data-slug="${CSS.escape(selectedEntry.slug)}"]`);
    selectedEl?.scrollIntoView?.({ block: "nearest" });
  }
}

async function ensureCatalogLoaded() {
  if (catalogLoaded) {
    if (pendingGiftSlug) {
      const found = catalogEntries.find((e) => e.slug === pendingGiftSlug);
      if (found) selectGiftEntry(found);
      pendingGiftSlug = "";
    }
    return;
  }
  if (catalogLoading) return catalogLoading;
  renderTrackList();
  catalogLoading = (async () => {
    try {
      const res = await fetch("data/wnt-catalog.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const raw = Array.isArray(data?.entries) ? data.entries : [];
      catalogEntries = raw
        .filter((e) => e && e.slug && e.track && e.artist && (e.url || e.p53Url))
        .sort((a, b) => a.track.localeCompare(b.track));
      catalogLoaded = true;
      if (pendingGiftSlug) {
        const found = catalogEntries.find((e) => e.slug === pendingGiftSlug);
        if (found) selectGiftEntry(found);
        pendingGiftSlug = "";
      }
      renderTrackList();
    } catch {
      catalogLoaded = true;
      setGiftStatus("Could not load the song list. Please reload and try again.", "error");
      renderTrackList();
    }
  })();
  return catalogLoading;
}

giftForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedEntry) {
    setGiftStatus("Pick a song from the list first.", "error");
    trackListEl?.querySelector(".gift-track-option")?.focus();
    return;
  }
  const note = (giftNoteInput?.value || "").trim();
  const recipientName = (giftRecipientInput?.value || "").trim();
  const senderName = (giftSenderInput?.value || "").trim();
  if (!note) {
    setGiftStatus("Write a short note before wrapping your gift.", "error");
    giftNoteInput?.focus();
    return;
  }

  const targetPath = selectedEntry.url || selectedEntry.p53Url;
  const pageType = selectedEntry.pageType || (String(targetPath).startsWith("p53/") ? "p53" : "entry");
  if (!targetPath) {
    setGiftStatus("This song does not have a shareable page yet.", "error");
    return;
  }

  if (giftSubmitBtn) giftSubmitBtn.disabled = true;
  setGiftStatus("Wrapping your gift…");

  try {
    const { giftId } = await createSignalGift({
      slug: selectedEntry.slug,
      pageType,
      track: selectedEntry.track,
      artist: selectedEntry.artist,
      note,
      senderName,
      recipientName,
      season: currentSeason(),
      wrapperPreset: selectedPreset,
    });

    const shareRelative = `share.html?id=${encodeURIComponent(giftId)}&w=${encodeURIComponent(selectedPreset)}`;
    const shareUrl = new URL(shareRelative, window.location.href);
    const fullHref = shareUrl.href;

    if (giftLinkOutputEl) giftLinkOutputEl.value = fullHref;
    if (giftPreviewLinkEl) giftPreviewLinkEl.href = shareRelative;
    if (giftResultSummaryEl) {
      const targetLine = recipientName ? `For ${recipientName} · ` : "";
      giftResultSummaryEl.textContent = `${targetLine}${selectedEntry.track} — ${selectedEntry.artist}`;
    }
    if (giftResultEl) {
      giftResultEl.hidden = false;
      giftResultEl.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    }

    let copied = false;
    try {
      await copyText(fullHref);
      copied = true;
      if (giftSubmitBtn) {
        giftSubmitBtn.textContent = "Copied link!";
        window.setTimeout(() => {
          giftSubmitBtn.textContent = "Wrap & Copy Link";
        }, 2200);
      }
      if (giftCopyBtn) {
        giftCopyBtn.textContent = "Copied!";
        window.setTimeout(() => {
          giftCopyBtn.textContent = "Copy link";
        }, 2200);
      }
    } catch {
      copied = false;
    }

    setGiftStatus(
      copied
        ? "Wrapped and copied to your clipboard."
        : "Wrapped! Copy the link below to share it.",
      "success"
    );
  } catch (err) {
    console.error(err);
    setGiftStatus("Couldn't wrap your gift right now. Check your connection and try again.", "error");
  } finally {
    if (giftSubmitBtn) giftSubmitBtn.disabled = false;
  }
});

giftCopyBtn?.addEventListener("click", async () => {
  const val = giftLinkOutputEl?.value || "";
  if (!val) return;
  try {
    await copyText(val);
    giftCopyBtn.textContent = "Copied!";
    window.setTimeout(() => {
      giftCopyBtn.textContent = "Copy link";
    }, 2000);
  } catch {
    setGiftStatus("Couldn't copy automatically — select the link field above.", "error");
  }
});

giftResetBtn?.addEventListener("click", () => {
  if (giftNoteInput) giftNoteInput.value = "";
  if (giftRecipientInput) giftRecipientInput.value = "";
  if (giftSenderInput) giftSenderInput.value = "";
  updateNoteCounter();
  syncWrapperPreview();
  if (giftResultEl) giftResultEl.hidden = true;
  setGiftStatus("");
});

/* ---------------- Initial URL & Seasonal Mode Resolution ---------------- */
const initParams = new URLSearchParams(window.location.search);
const initMode = (initParams.get("mode") || "").trim().toLowerCase();
const hasIncomingLink = Boolean((initParams.get("link") || "").trim());
pendingGiftSlug = (initParams.get("slug") || "").trim().toLowerCase();

function resolveSeasonalDefaultMode() {
  const active = window.GSISeasons?.getActiveSeason?.();
  if (active?.recommendDefaultMode === "gift" || active?.recommendDefaultMode === "recommend") {
    return active.recommendDefaultMode;
  }
  return currentSeason() === "winter" ? "gift" : "recommend";
}

function applyInitialOrSeasonalMode() {
  const qs = new URLSearchParams(window.location.search);
  const modeParam = (qs.get("mode") || "").trim().toLowerCase();
  const incomingLink = Boolean((qs.get("link") || "").trim());
  if (modeParam === "recommend" || (incomingLink && modeParam !== "gift")) {
    setMode("recommend", { updateUrl: false });
    prefillRecommendFromQuery();
  } else if (modeParam === "gift" || pendingGiftSlug || resolveSeasonalDefaultMode() === "gift") {
    setMode("gift", { updateUrl: false });
  } else {
    setMode("recommend", { updateUrl: false });
    prefillRecommendFromQuery();
  }
}

applyInitialOrSeasonalMode();

window.addEventListener("gsi-season-change", () => {
  syncLinks();
  const qs = new URLSearchParams(window.location.search);
  const modeParam = (qs.get("mode") || "").trim().toLowerCase();
  const incomingLink = Boolean((qs.get("link") || "").trim());
  if (!userToggledMode && !modeParam && !pendingGiftSlug && !incomingLink) {
    setMode(resolveSeasonalDefaultMode(), { updateUrl: false });
  }
});
