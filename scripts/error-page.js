/*
 * Signal-lost page behavior.
 * Chooses one real catalogue signal and mounts the unified AmbientCanvas
 * with p53 protein silhouettes so 404 shares the same particle engine as seasons.
 */
document.addEventListener("DOMContentLoaded", () => {
  const dataNode = document.querySelector("#error-page-data");
  const data = dataNode ? JSON.parse(dataNode.textContent || "{}") : {};
  const tracks = Array.isArray(data.tracks) ? data.tracks : [];
  const deployedRoot = typeof data.deployedRoot === "string" ? data.deployedRoot : "/";
  const root = location.hostname.endsWith("github.io") ? deployedRoot : "/";
  const favicon = document.querySelector("#favicon");
  const homeLink = document.querySelector("#home-link");
  if (favicon) favicon.href = root + "covers/GSI_favicon.svg";

  // Mount unified AmbientCanvas with raining p53 protein silhouettes.
  if (window.GSIAmbientCanvas && typeof window.GSIAmbientCanvas.mount === "function") {
    const PROTEIN_SPRITES = [
      {
        type: "svg",
        weight: 0.4,
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M29 4 L42 10 L48 22 L60 28 L52 40 L59 52 L44 59 L31 50 L18 61 L11 45 L3 36 L14 25 L8 12 L22 14 Z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><path d="M22 22 C28 16, 40 20, 42 30 C44 40, 32 46, 23 40 C16 35, 17 26, 22 22 Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2"/></svg>',
      },
      {
        type: "svg",
        weight: 0.35,
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M16 14 C24 6, 44 8, 49 20 C54 32, 42 40, 46 50 C49 58, 30 60, 22 52 C14 44, 24 34, 16 26 C11 21, 12 18, 16 14 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2.4"/><circle cx="33" cy="24" r="5" fill="currentColor" fill-opacity="0.35"/><circle cx="29" cy="43" r="4" fill="currentColor" fill-opacity="0.35"/></svg>',
      },
      {
        type: "svg",
        weight: 0.25,
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><polygon points="32,5 54,18 50,45 28,59 9,42 14,17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M18 24 Q32 14 44 28 T26 46" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
      },
    ];

    window.GSIAmbientCanvas.mount(
      {
        id: "gsi-ambient-canvas",
        testId: "error-protein-canvas",
        className: "gsi-ambient-canvas gsi-protein-canvas",
        depthLayers: true,
        sprites: PROTEIN_SPRITES,
        density: { mobile: 14, tablet: 18, desktop: 24 },
        velocity: { min: 22, max: 48 },
        wind: { base: 3, sway: 12 },
        sizeRange: [28, 56],
        spin: { min: -0.55, max: 0.55 },
        darkColor: "#f1ede3",
        darkSecondaryColor: "#ff4fa3",
        lightColor: "#64748b",
        lightSecondaryColor: "#d63b84",
        darkAlpha: [0.16, 0.36],
        lightAlpha: [0.22, 0.44],
      },
      { container: document.body }
    );

    const staticFallback = document.querySelector(".protein-rain");
    if (staticFallback) staticFallback.hidden = true;
  }

  function syncThemeLinks(readBaseUrl) {
    if (!window.GSIContext) return;
    const params = GSIContext.archiveParams({ state: GSIContext.read() });
    if (homeLink) homeLink.href = GSIContext.href(root, params);
    const read = document.querySelector("#signal-read");
    if (read && readBaseUrl) read.href = GSIContext.href(readBaseUrl, params);
  }

  if (!tracks.length) {
    syncThemeLinks("");
    window.addEventListener("gsi-theme-change", () => syncThemeLinks(""));
    return;
  }

  const selected = tracks[Math.floor(Math.random() * tracks.length)];
  const card = document.querySelector("#recommendation");
  const cover = document.querySelector("#signal-cover");
  if (card) card.style.setProperty("--accent", selected.accent || "#ff4fa3");
  if (cover) {
    cover.src = root + "covers/" + (selected.cover || "");
    cover.alt = (selected.album || "Signal") + " cover";
  }
  const track = document.querySelector("#signal-track");
  const artist = document.querySelector("#signal-artist");
  const spotify = document.querySelector("#signal-spotify");
  const apple = document.querySelector("#signal-apple");
  const read = document.querySelector("#signal-read");
  if (track) track.textContent = selected.track || "";
  if (artist) artist.textContent = selected.artist || "";
  if (spotify) spotify.href = selected.spotify || "#";
  if (apple) apple.href = selected.apple || "#";
  const readBaseUrl = root + (selected.url || "");
  if (read) read.href = readBaseUrl;
  syncThemeLinks(readBaseUrl);
  window.addEventListener("gsi-theme-change", () => syncThemeLinks(readBaseUrl));
});
