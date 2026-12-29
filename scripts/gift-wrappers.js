/*
 * Shared festive gift wrapper definitions and pure helpers for Chaperone.
 * Five distinct tactile materials (Glühwein, Evergreen, Black Ice, Tinsel, Archival Frost)
 * shared by the Sender live preview and the 100% opaque Recipient Unwrap Gate.
 */

export const DEFAULT_WRAPPER_PRESET = "gluhwein";
export const HOLD_UNWRAP_MS = 1200;

export const WRAPPER_PRESETS = Object.freeze([
  Object.freeze({
    id: "gluhwein",
    name: "Glühwein",
    material: "embossed-frame",
    base: "#240811",
    ink: "#fbf4ec",
    mutedInk: "rgba(251, 244, 236, 0.76)",
    accent: "#e5b887",
    barBg: "rgba(251, 244, 236, 0.13)",
    barBorder: "rgba(229, 184, 135, 0.42)",
    barFill: "#fbf4ec",
    barFillInk: "#240811",
    isLight: false,
    // Deep spiced claret velvet with subtle woven linen tooth + warm mulberry bloom
    background: [
      "repeating-linear-gradient(0deg, rgba(229, 184, 135, 0.032) 0 1px, transparent 1px 18px)",
      "repeating-linear-gradient(90deg, rgba(229, 184, 135, 0.026) 0 1px, transparent 1px 18px)",
      "radial-gradient(ellipse 76% 52% at 18% 14%, rgba(196, 62, 82, 0.42), transparent 68%)",
      "radial-gradient(ellipse 68% 58% at 86% 88%, rgba(229, 184, 135, 0.16), transparent 68%)",
      "linear-gradient(150deg, #240811 0%, #571425 52%, #7d2134 100%)",
    ].join(", "),
  }),
  Object.freeze({
    id: "evergreen",
    name: "Evergreen",
    material: "tartan-weave",
    base: "#0b1e16",
    ink: "#f3f6f0",
    mutedInk: "rgba(243, 246, 240, 0.76)",
    accent: "#d9c286",
    barBg: "rgba(243, 246, 240, 0.13)",
    barBorder: "rgba(217, 194, 134, 0.36)",
    barFill: "#f3f6f0",
    barFillInk: "#0c2018",
    isLight: false,
    // Authentic woven winter tartan plaid (intersecting pine bands + fine antique-gold hairlines)
    background: [
      "repeating-linear-gradient(90deg, transparent 0 46px, rgba(217, 194, 134, 0.14) 46px 47.5px, transparent 47.5px 94px)",
      "repeating-linear-gradient(0deg, transparent 0 46px, rgba(217, 194, 134, 0.12) 46px 47.5px, transparent 47.5px 94px)",
      "repeating-linear-gradient(90deg, rgba(9, 24, 18, 0.34) 0 22px, transparent 22px 46px, rgba(64, 128, 96, 0.18) 46px 68px, transparent 68px 94px)",
      "repeating-linear-gradient(0deg, rgba(9, 24, 18, 0.28) 0 22px, transparent 22px 46px, rgba(64, 128, 96, 0.16) 46px 68px, transparent 68px 94px)",
      "radial-gradient(ellipse 72% 52% at 22% 16%, rgba(105, 166, 128, 0.22), transparent 70%)",
      "linear-gradient(155deg, #0b1e16 0%, #15392a 55%, #204f3b 100%)",
    ].join(", "),
  }),
  Object.freeze({
    id: "black-ice",
    name: "Black Ice",
    material: "halftone-snow",
    base: "#0a1019",
    ink: "#eef5fc",
    mutedInk: "rgba(238, 245, 252, 0.74)",
    accent: "#9cc9f0",
    barBg: "rgba(238, 245, 252, 0.12)",
    barBorder: "rgba(156, 201, 240, 0.36)",
    barFill: "#eef5fc",
    barFillInk: "#0b131e",
    isLight: false,
    // Midnight obsidian-ice with crisp offset halftone snow grain and sharp specular glint
    background: [
      "radial-gradient(circle, rgba(214, 234, 255, 0.26) 1.1px, transparent 1.3px)",
      "radial-gradient(circle, rgba(156, 201, 240, 0.18) 1px, transparent 1.2px)",
      "linear-gradient(124deg, transparent 28%, rgba(196, 226, 255, 0.14) 47%, rgba(255, 255, 255, 0.05) 52%, transparent 66%)",
      "radial-gradient(ellipse 68% 52% at 80% 18%, rgba(118, 174, 224, 0.28), transparent 68%)",
      "linear-gradient(160deg, #080d15 0%, #122133 52%, #1d354f 100%)",
    ].join(", "),
    backgroundSize: "24px 24px, 34px 34px, 100% 100%, 100% 100%, 100% 100%",
    backgroundPosition: "0 0, 12px 14px, 0 0, 0 0, 0 0",
  }),
  Object.freeze({
    id: "tinsel",
    name: "Tinsel",
    material: "ribbon-cross",
    base: "#1a120a",
    ink: "#fcf6ea",
    mutedInk: "rgba(252, 246, 234, 0.76)",
    accent: "#ecc97e",
    barBg: "rgba(252, 246, 234, 0.13)",
    barBorder: "rgba(236, 201, 126, 0.4)",
    barFill: "#fcf6ea",
    barFillInk: "#1d1309",
    isLight: false,
    // Nocturnal bronze-foil with warm champagne shimmer (satin ribbon cross layered via CSS pseudo-elements)
    background: [
      "linear-gradient(115deg, transparent 20%, rgba(247, 220, 152, 0.16) 44%, rgba(255, 245, 214, 0.07) 50%, transparent 68%)",
      "radial-gradient(ellipse 74% 56% at 20% 18%, rgba(226, 174, 88, 0.3), transparent 66%)",
      "radial-gradient(ellipse 64% 52% at 84% 84%, rgba(173, 114, 42, 0.28), transparent 68%)",
      "linear-gradient(148deg, #1a120a 0%, #3d2811 50%, #63421a 100%)",
    ].join(", "),
  }),
  Object.freeze({
    id: "archival-frost",
    name: "Archival Frost",
    material: "cotton-paper",
    base: "#ece7df",
    ink: "#161922",
    mutedInk: "rgba(22, 25, 34, 0.66)",
    accent: "#465e7a",
    barBg: "rgba(22, 25, 34, 0.07)",
    barBorder: "rgba(22, 25, 34, 0.24)",
    barFill: "#161922",
    barFillInk: "#f7f4ee",
    isLight: true,
    // Pressed cotton winter stock with archival dot tooth and crisp slate-frost corner wash
    background: [
      "radial-gradient(circle, rgba(70, 94, 122, 0.17) 0.9px, transparent 1.1px)",
      "radial-gradient(ellipse 72% 54% at 14% 12%, rgba(255, 255, 255, 0.72), transparent 64%)",
      "radial-gradient(ellipse 68% 58% at 88% 88%, rgba(148, 172, 198, 0.32), transparent 68%)",
      "linear-gradient(152deg, #efebe3 0%, #e4e8ee 54%, #d6e0ea 100%)",
    ].join(", "),
    backgroundSize: "18px 18px, 100% 100%, 100% 100%, 100% 100%",
    backgroundPosition: "0 0, 0 0, 0 0, 0 0",
  }),
]);

// Map previous preset IDs cleanly so any already-shared gifts render their upgraded tactile material
const LEGACY_PRESET_ALIASES = Object.freeze({
  "mulled-berry": "gluhwein",
  "pine-velvet": "evergreen",
  "winter-cobalt": "black-ice",
  "candle-amber": "tinsel",
  "snow-linen": "archival-frost",
});

const PRESET_MAP = new Map(WRAPPER_PRESETS.map((p) => [p.id, p]));

export function normalizeWrapperPreset(value) {
  const clean = String(value ?? "").trim().toLowerCase();
  if (PRESET_MAP.has(clean)) return clean;
  if (LEGACY_PRESET_ALIASES[clean]) return LEGACY_PRESET_ALIASES[clean];
  return DEFAULT_WRAPPER_PRESET;
}

export function getWrapperPreset(presetId) {
  return PRESET_MAP.get(normalizeWrapperPreset(presetId)) || WRAPPER_PRESETS[0];
}

/**
 * Builds a 100% opaque tactile wrapper surface and token set for the chosen preset.
 * The final background layer is always an opaque linear-gradient so underlying artwork
 * can never bleed through.
 */
export function buildWrapperSurfaceStyle(presetId) {
  const preset = getWrapperPreset(presetId);
  return {
    presetId: preset.id,
    presetName: preset.name,
    material: preset.material,
    baseColor: preset.base,
    background: preset.background,
    backgroundSize: preset.backgroundSize || "auto",
    backgroundPosition: preset.backgroundPosition || "0 0",
    ink: preset.ink,
    mutedInk: preset.mutedInk,
    accent: preset.accent,
    barBg: preset.barBg,
    barBorder: preset.barBorder,
    barFill: preset.barFill,
    barFillInk: preset.barFillInk,
    isLight: preset.isLight,
  };
}

/**
 * Formats the recipient unwrap headline conditionally from recipientName and senderName:
 * - Both filled:  "{From} sent you a song, {To}"
 * - Only From:    "{From} sent you a song"
 * - Only To:      "Somebody sent you a song, {To}"
 * - Neither:      "Somebody sent you a song"
 */
export function formatRecipientHeadline(recipientName, senderName = "") {
  const to = String(recipientName ?? "").trim();
  const from = String(senderName ?? "").trim();
  const subject = from || "Somebody";
  return to ? `${subject} sent you a song, ${to}` : `${subject} sent you a song`;
}

/**
 * Computes normalized hold-to-unwrap progress (0..1) from elapsed ms.
 */
export function computeHoldProgress(elapsedMs, durationMs = HOLD_UNWRAP_MS) {
  const dur = Math.max(100, Number(durationMs) || HOLD_UNWRAP_MS);
  const el = Math.max(0, Number(elapsedMs) || 0);
  return Math.min(1, el / dur);
}
