/**
 * face-if-card - Kaomoji-based AI assistant & home status card for Home Assistant
 *
 * Zero dependencies, single-file ES module Web Component.
 * Designed for wall-mounted tablets (Fully Kiosk Browser, HA Companion App, Desktop).
 */

const CARD_TYPE = "face-if-card";
const CARD_EDITOR_TYPE = "face-if-card-editor";
const CARD_VERSION = "0.3.0";
const CORE_EDITOR_FACE_KEYS = [
  "idle",
  "listening",
  "processing",
  "responding",
  "alert",
];

const DEFAULT_FONT_FAMILY =
  "'PixelMplus10', 'MS Gothic', 'Noto Sans Mono CJK JP', 'Hiragino Kaku Gothic ProN', 'DejaVu Sans Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";

const DEFAULT_FACES = {
  idle: {
    text: "( - _ - )",
    animation: "breathe",
    color: "#6b7280",
  },
  listening: {
    text: "( o _ o )",
    animation: "pulse",
    color: "#38bdf8",
  },
  processing: {
    frames: ["( ・_・? )", "( ・_・ )"],
    interval: 400,
    animation: "blink",
    color: "#facc15",
  },
  responding: {
    frames: ["( ^ o ^ )", "( ^ - ^ )"],
    interval: 220,
    animation: "none",
    color: "#4ade80",
  },
  alert: {
    text: "( > _ < )",
    animation: "shake",
    color: "#f87171",
  },
  error: {
    text: "( > _ < )",
    animation: "shake",
    color: "#f87171",
  },
  unavailable: {
    text: "( ? _ ? )",
    animation: "none",
    color: "#9ca3af",
  },
  unknown: {
    text: "( ? _ ? )",
    animation: "none",
    color: "#9ca3af",
  },
};

const STATE_ALIASES = {
  standby: "idle",
  ready: "idle",
  off: "idle",
  sleep: "idle",
  sleeping: "idle",
  wake: "listening",
  awake: "listening",
  thinking: "processing",
  working: "processing",
  loading: "processing",
  speaking: "responding",
  talking: "responding",
  replying: "responding",
  warning: "alert",
  failed: "error",
  problem: "alert",
};

const DEFAULT_ACTIVE_STATUS_STATES = new Set([
  "on",
  "active",
  "playing",
  "cleaning",
  "open",
  "problem",
  "alert",
  "error",
  "true",
  "home",
  "detected",
  "running",
]);

const INACTIVE_OVERLAY_STATES = new Set([
  "",
  "idle",
  "standby",
  "ready",
  "off",
  "sleep",
  "sleeping",
  "unavailable",
  "unknown",
]);

const VALID_OVERLAY_TRIGGERS = new Set(["active", "always", "tap"]);

/**
 * Normalize overlay trigger keyword.
 */
function normalizeOverlayTrigger(value) {
  if (typeof value !== "string") {
    return "active";
  }
  const key = value.trim().toLowerCase();
  return VALID_OVERLAY_TRIGGERS.has(key) ? key : "active";
}

/**
 * Normalize overlay_states config into an array of lowercase state strings.
 * Accepts either an array or a comma-separated string.
 */
function normalizeOverlayStates(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item).trim().toLowerCase())
      .filter((item) => item.length > 0);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.length > 0);
  }
  return [];
}

const VALID_ANIMATIONS = new Set([
  "none",
  "breathe",
  "pulse",
  "blink",
  "bounce",
  "shake",
  "float",
]);

const MIN_FRAME_INTERVAL_MS = 80;
const DEFAULT_FRAME_INTERVAL_MS = 400;

/**
 * Clamp frame interval to a safe positive integer.
 */
function normalizeInterval(value, fallback = DEFAULT_FRAME_INTERVAL_MS) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return fallback;
  }
  return Math.max(MIN_FRAME_INTERVAL_MS, Math.round(num));
}

/**
 * Normalize animation name to a supported keyword.
 */
function normalizeAnimation(value, fallback = "none") {
  if (typeof value !== "string") {
    return fallback;
  }
  const key = value.trim().toLowerCase();
  return VALID_ANIMATIONS.has(key) ? key : fallback;
}

/**
 * Convert #RGB / #RRGGBB / #RRGGBBAA color to rgba() for broad WebView support
 * (avoids color-mix() which older Fully Kiosk Android WebViews may not support).
 * Returns null for non-hex formats so callers can safely fall back.
 */
function hexToRgba(color, alpha) {
  if (typeof color !== "string") {
    return null;
  }
  const trimmed = color.trim();
  if (!trimmed.startsWith("#")) {
    return null;
  }
  const hex = trimmed.slice(1);
  let r, g, b;
  if (hex.length === 3 || hex.length === 4) {
    r = parseInt(hex[0] + hex[0], 16);
    g = parseInt(hex[1] + hex[1], 16);
    b = parseInt(hex[2] + hex[2], 16);
  } else if (hex.length === 6 || hex.length === 8) {
    r = parseInt(hex.slice(0, 2), 16);
    g = parseInt(hex.slice(2, 4), 16);
    b = parseInt(hex.slice(4, 6), 16);
  } else {
    return null;
  }
  if ([r, g, b].some((v) => Number.isNaN(v))) {
    return null;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Merge a single user face entry over an optional default entry.
 * Keeps `text` and `frames` mutually exclusive so overriding a framed face
 * with `text` (or vice versa) never leaks stale fields from defaults.
 */
function normalizeFaceEntry(entry, base) {
  if (typeof entry === "string") {
    return {
      text: entry,
      frames: null,
      interval: DEFAULT_FRAME_INTERVAL_MS,
      animation: base?.animation || "none",
      color: base?.color || "#6b7280",
      border_color: base?.border_color || null,
      label: base?.label || null,
    };
  }
  if (!entry || typeof entry !== "object") {
    return base ? { ...base } : null;
  }

  const hasValidFrames =
    Array.isArray(entry.frames) && entry.frames.length > 0;
  const hasText = entry.text !== undefined && entry.text !== null;

  let frames = null;
  let text = null;

  if (hasValidFrames) {
    frames = entry.frames.map((frame) => String(frame));
  } else if (hasText) {
    text = String(entry.text);
  } else if (base?.frames && base.frames.length > 0) {
    frames = [...base.frames];
  } else if (base?.text !== undefined && base?.text !== null) {
    text = String(base.text);
  } else {
    text = "( - _ - )";
  }

  const defaultAnim = hasValidFrames ? "none" : base?.animation || "none";

  return {
    text,
    frames,
    interval: normalizeInterval(
      entry.interval,
      base?.interval || DEFAULT_FRAME_INTERVAL_MS
    ),
    animation: normalizeAnimation(entry.animation, defaultAnim),
    color:
      typeof entry.color === "string" && entry.color.trim()
        ? entry.color.trim()
        : base?.color || "#6b7280",
    border_color:
      typeof entry.border_color === "string" && entry.border_color.trim()
        ? entry.border_color.trim()
        : null,
    label:
      typeof entry.label === "string" && entry.label.trim()
        ? entry.label.trim()
        : null,
  };
}

/**
 * Build the merged faces dictionary (preserving defaults + applying user overrides).
 */
function buildFacesMap(userFaces) {
  const map = {};
  for (const [key, def] of Object.entries(DEFAULT_FACES)) {
    map[key] = normalizeFaceEntry(def, null);
  }
  if (userFaces && typeof userFaces === "object") {
    for (const [rawKey, entry] of Object.entries(userFaces)) {
      const key = String(rawKey);
      const base = map[key] || map[key.toLowerCase()] || null;
      const normalized = normalizeFaceEntry(entry, base);
      if (normalized) {
        map[key] = normalized;
      }
    }
  }
  return map;
}

/**
 * Lookup a key in a map with exact match first, then lowercase match.
 */
function lookupCaseInsensitive(map, key) {
  if (!key || !map) {
    return undefined;
  }
  if (Object.prototype.hasOwnProperty.call(map, key)) {
    return map[key];
  }
  const lower = String(key).toLowerCase();
  if (Object.prototype.hasOwnProperty.call(map, lower)) {
    return map[lower];
  }
  for (const [k, v] of Object.entries(map)) {
    if (k.toLowerCase() === lower) {
      return v;
    }
  }
  return undefined;
}

/**
 * Format an entity state for the compact status label.
 */
function formatStateLabel(rawState, face, hass, entityId) {
  if (face?.label) {
    return face.label;
  }
  if (!entityId) {
    return rawState;
  }
  const stateObj = hass?.states?.[entityId];
  if (stateObj && typeof hass.formatEntityState === "function") {
    try {
      const formatted = hass.formatEntityState(stateObj);
      if (formatted) {
        return formatted;
      }
    } catch (_err) {
      // Fall back to raw state below
    }
  }
  return rawState;
}

/**
 * Check whether a status_entity matches the configured condition.
 */
function matchesStatusCondition(stateValue, item) {
  const lower = String(stateValue).toLowerCase();
  if (Array.isArray(item.states)) {
    return item.states.some((s) => String(s).toLowerCase() === lower);
  }
  if (item.state !== undefined && item.state !== null) {
    return String(item.state).toLowerCase() === lower;
  }
  return DEFAULT_ACTIVE_STATUS_STATES.has(lower);
}

const STYLES = `
  :host {
    display: block;
    box-sizing: border-box;
    --face-if-font: var(--face-if-font-family, ${DEFAULT_FONT_FAMILY});
    --face-if-accent: #6b7280;
    --face-if-border: rgba(107, 114, 128, 0.55);
    --face-if-surface: rgba(107, 114, 128, 0.08);
    --face-if-glow: rgba(107, 114, 128, 0.16);
    --face-if-bg: var(--ha-card-background, var(--card-background-color, #111827));
    --face-if-text: var(--primary-text-color, #f3f4f6);
    --face-if-muted: var(--secondary-text-color, #9ca3af);
    --face-if-radius: var(--ha-card-border-radius, 12px);
    --face-if-window-bg: var(--face-if-message-background, rgba(0, 0, 0, 0.22));
    --face-if-window-border: var(--face-if-message-border, var(--face-if-border));
    --face-if-max-lines: 0;
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  [hidden] {
    display: none !important;
  }

  :host([data-overlay-hidden="true"]) {
    display: none !important;
  }

  :host([data-overlay-open="true"]) {
    display: block !important;
    width: 0 !important;
    height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: visible !important;
    border: none !important;
  }

  .inline-anchor {
    display: contents;
  }

  /* Fullscreen instant overlay (no open/close animation) */
  dialog.overlay-dialog {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: clamp(16px, 4vw, 48px);
    border: none;
    background: var(--face-if-overlay-background, rgba(10, 14, 24, 0.94));
    color: var(--face-if-text);
    box-sizing: border-box;
    overflow: auto;
    transition: none !important;
    animation: none !important;
  }

  dialog.overlay-dialog[open] {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  dialog.overlay-dialog::backdrop {
    background: rgba(5, 8, 16, 0.85);
    transition: none !important;
    animation: none !important;
  }

  dialog.overlay-dialog:focus {
    outline: none;
  }

  .overlay-content {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    max-width: 960px;
    max-height: 720px;
    margin: auto;
    pointer-events: none;
  }

  .overlay-content > ha-card {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    pointer-events: auto;
    transition: none !important;
    animation: none !important;
  }

  .overlay-content > ha-card .card-layout {
    flex: 1 1 auto;
    height: 100%;
  }

  .overlay-content > ha-card .face-stage,
  .overlay-content > ha-card .message-box {
    transition: none !important;
  }

  .overlay-content > ha-card .face-text {
    font-size: clamp(2rem, 12cqi, 6.4rem);
    transition: none !important;
  }

  .overlay-content > ha-card .card-layout.horizontal:not([data-narrow="true"]) .face-text {
    font-size: clamp(1.8rem, 7.5cqi, 4.2rem);
  }

  .overlay-content > ha-card .message-text {
    font-size: clamp(1rem, 3cqi, 1.85rem);
  }

  .overlay-content > ha-card .state-row {
    font-size: clamp(0.75rem, 2.2cqi, 1.05rem);
  }

  .overlay-close {
    position: fixed;
    top: max(14px, env(safe-area-inset-top));
    right: max(14px, env(safe-area-inset-right));
    z-index: 10;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    background: rgba(17, 24, 39, 0.72);
    color: var(--face-if-text, #f3f4f6);
    font-size: 1.5rem;
    line-height: 1;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .overlay-close:hover,
  .overlay-close:focus-visible {
    border-color: var(--face-if-accent);
    color: var(--face-if-accent);
    outline: none;
  }

  .overlay-edit-badge {
    position: absolute;
    top: 7px;
    left: 9px;
    z-index: 2;
    padding: 2px 7px;
    border-radius: 4px;
    border: 1px solid var(--face-if-border);
    background: var(--face-if-bg);
    color: var(--face-if-accent);
    font-size: 0.65rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    pointer-events: none;
  }

  ha-card {
    display: block;
    position: relative;
    height: 100%;
    padding: var(--face-if-padding, 14px);
    background: var(--face-if-bg);
    color: var(--face-if-text);
    border-radius: var(--face-if-radius);
    border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color, rgba(255, 255, 255, 0.12)));
    box-shadow: var(--ha-card-box-shadow, none);
    font-family: var(--face-if-font);
    overflow: hidden;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition: border-color 0.25s ease, box-shadow 0.25s ease;
    container-type: inline-size;
  }

  ha-card.clickable {
    cursor: pointer;
  }

  ha-card.clickable:focus-visible {
    outline: 2px solid var(--face-if-accent);
    outline-offset: 2px;
  }

  ha-card.clickable:active .card-layout {
    transform: scale(0.992);
  }

  .card-layout {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    min-width: 0;
    transition: transform 0.1s ease;
  }

  .card-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .card-layout.horizontal .card-body {
    flex-direction: row;
    align-items: stretch;
  }

  .card-layout.horizontal .face-stage {
    flex: 0 0 42%;
    max-width: 48%;
    min-width: 0;
  }

  .card-layout.horizontal .message-wrap {
    flex: 1 1 58%;
    min-width: 0;
    display: flex;
    align-items: center;
  }

  .card-layout.horizontal .message-box {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
  }

  .card-layout.horizontal[data-narrow="true"] .card-body {
    flex-direction: column;
  }

  .card-layout.horizontal[data-narrow="true"] .face-stage {
    flex: 1 1 auto;
    max-width: none;
  }

  .card-layout.horizontal[data-narrow="true"] .message-wrap {
    flex: 0 0 auto;
    display: block;
  }

  .card-layout.horizontal[data-narrow="true"] .message-box {
    height: auto;
    display: block;
  }

  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
    margin-bottom: -4px;
  }

  .card-header[hidden] {
    display: none;
  }

  .card-name {
    font-size: clamp(0.72rem, 2.8cqi, 0.9rem);
    letter-spacing: 0.06em;
    color: var(--face-if-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Main retro frame holding the kaomoji face */
  .face-stage {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    flex: 1 1 auto;
    min-height: 92px;
    padding: 20px 14px 16px;
    border-radius: 8px;
    border: 2px solid var(--face-if-border);
    background: var(--face-if-surface);
    box-shadow: 0 0 18px var(--face-if-glow), inset 0 0 12px var(--face-if-glow);
    transition: border-color 0.25s ease, background-color 0.25s ease, box-shadow 0.25s ease;
    overflow: hidden;
  }

  .face-stage.has-badges {
    padding-top: 28px;
  }

  .badges {
    position: absolute;
    top: 7px;
    right: 9px;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px;
    max-width: calc(100% - 18px);
    z-index: 2;
    pointer-events: auto;
  }

  .badges[hidden] {
    display: none;
  }

  .badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.55em;
    height: 1.55em;
    padding: 0 4px;
    font-size: 0.9rem;
    font-size: clamp(0.78rem, 3.8cqi, 1.05rem);
    line-height: 1;
    border-radius: 5px;
    border: 1px solid var(--face-if-border);
    background: var(--face-if-bg);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
  }

  .face-text-wrap {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 1.45em;
    text-align: center;
  }

  .face-text {
    display: inline-block;
    font-family: var(--face-if-font);
    font-size: 2rem;
    font-size: clamp(1.15rem, 9.5cqi, 3.4rem);
    font-weight: 700;
    line-height: 1.25;
    letter-spacing: 0.02em;
    color: var(--face-if-accent);
    white-space: pre;
    font-variant-numeric: tabular-nums;
    text-shadow: 0 0 10px var(--face-if-glow);
    transition: color 0.2s ease, text-shadow 0.2s ease;
    transform-origin: center center;
    will-change: transform, opacity;
  }

  .card-layout.horizontal:not([data-narrow="true"]) .face-text {
    font-size: 1.65rem;
    font-size: clamp(1rem, 5.2cqi, 2.4rem);
  }

  /* Compact state pill */
  .state-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    padding: 2px 9px;
    border-radius: 999px;
    border: 1px solid var(--face-if-border);
    background: var(--face-if-bg);
    color: var(--face-if-accent);
    font-size: 0.72rem;
    font-size: clamp(0.65rem, 2.8cqi, 0.82rem);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .state-row[hidden] {
    display: none;
  }

  .state-dot {
    flex: 0 0 auto;
    width: 0.55em;
    height: 0.55em;
    border-radius: 50%;
    background: var(--face-if-accent);
    box-shadow: 0 0 6px var(--face-if-accent);
  }

  .state-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .thinking-dots {
    display: inline-block;
    width: 1.6em;
    text-align: left;
  }

  .thinking-dots[hidden] {
    display: none;
  }

  .thinking-dots::after {
    content: ".";
    animation: face-if-dots 1.2s steps(1, end) infinite;
  }

  /* Retro game-style message window (speech bubble) */
  .message-wrap {
    position: relative;
    min-width: 0;
  }

  .message-wrap[hidden] {
    display: none;
  }

  .message-box {
    position: relative;
    padding: 10px 12px;
    min-height: 2.9em;
    border-radius: 6px;
    border: 2px solid var(--face-if-window-border);
    background: var(--face-if-window-bg);
    color: var(--face-if-text);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.08),
      0 2px 0 rgba(0, 0, 0, 0.25);
    transition: border-color 0.25s ease, opacity 0.25s ease;
  }

  /* Subtle pixel-style corner notch pointing toward the face */
  .message-box::before,
  .message-box::after {
    content: "";
    position: absolute;
    pointer-events: none;
    border-style: solid;
    border-color: transparent;
  }

  /* Vertical layout: pointer at top center */
  .card-layout.vertical .message-box::before,
  .card-layout.horizontal[data-narrow="true"] .message-box::before {
    top: -10px;
    left: 22px;
    border-width: 0 7px 8px 7px;
    border-bottom-color: var(--face-if-window-border);
  }

  .card-layout.vertical .message-box::after,
  .card-layout.horizontal[data-narrow="true"] .message-box::after {
    top: -7px;
    left: 24px;
    border-width: 0 5px 6px 5px;
    border-bottom-color: var(--face-if-bg);
  }

  /* Horizontal layout: pointer on left edge */
  .card-layout.horizontal:not([data-narrow="true"]) .message-box::before {
    top: 50%;
    left: -10px;
    transform: translateY(-50%);
    border-width: 7px 8px 7px 0;
    border-right-color: var(--face-if-window-border);
  }

  .card-layout.horizontal:not([data-narrow="true"]) .message-box::after {
    top: 50%;
    left: -7px;
    transform: translateY(-50%);
    border-width: 5px 6px 5px 0;
    border-right-color: var(--face-if-bg);
  }

  .message-box.is-empty {
    opacity: 0.42;
    border-style: dashed;
  }

  .message-text {
    margin: 0;
    font-family: var(--face-if-font);
    font-size: 0.9rem;
    font-size: clamp(0.8rem, 3.2cqi, 1.05rem);
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .message-text.clamped {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--face-if-max-lines);
    overflow: hidden;
  }

  .message-prefix {
    color: var(--face-if-accent);
    margin-right: 0.25em;
  }

  .message-empty-placeholder {
    color: var(--face-if-muted);
    font-size: 0.82rem;
    letter-spacing: 0.14em;
  }

  /* Animations */
  .anim-breathe {
    animation: face-if-breathe 4s ease-in-out infinite;
  }

  .anim-pulse {
    animation: face-if-pulse 1.3s ease-in-out infinite;
  }

  .face-stage.stage-pulse {
    animation: face-if-stage-pulse 1.3s ease-in-out infinite;
  }

  .anim-blink {
    animation: face-if-blink 1.1s ease-in-out infinite;
  }

  .anim-bounce {
    animation: face-if-bounce 0.7s ease-in-out infinite;
  }

  .anim-shake {
    animation: face-if-shake 0.5s ease-in-out infinite;
  }

  .anim-float {
    animation: face-if-float 3.4s ease-in-out infinite;
  }

  .face-stage.stage-alert .state-dot {
    animation: face-if-blink 0.6s step-end infinite;
  }

  @keyframes face-if-breathe {
    0%, 100% {
      transform: scale(1);
      opacity: 0.88;
    }
    50% {
      transform: scale(1.035);
      opacity: 1;
    }
  }

  @keyframes face-if-pulse {
    0%, 100% {
      transform: scale(1);
    }
    50% {
      transform: scale(1.06);
    }
  }

  @keyframes face-if-stage-pulse {
    0%, 100% {
      box-shadow: 0 0 12px var(--face-if-glow), inset 0 0 8px var(--face-if-glow);
    }
    50% {
      box-shadow: 0 0 26px var(--face-if-border), inset 0 0 16px var(--face-if-glow);
    }
  }

  @keyframes face-if-blink {
    0%, 100% {
      opacity: 1;
    }
    50% {
      opacity: 0.55;
    }
  }

  @keyframes face-if-bounce {
    0%, 100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-5px);
    }
  }

  @keyframes face-if-shake {
    0%, 100% {
      transform: translateX(0);
    }
    20% {
      transform: translateX(-3px);
    }
    40% {
      transform: translateX(3px);
    }
    60% {
      transform: translateX(-2px);
    }
    80% {
      transform: translateX(2px);
    }
  }

  @keyframes face-if-float {
    0%, 100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-4px);
    }
  }

  @keyframes face-if-dots {
    0% { content: "."; }
    33% { content: ".."; }
    66% { content: "..."; }
  }

  @media (prefers-reduced-motion: reduce) {
    .anim-breathe,
    .anim-pulse,
    .anim-blink,
    .anim-bounce,
    .anim-shake,
    .anim-float,
    .face-stage.stage-pulse,
    .face-stage.stage-alert .state-dot,
    .thinking-dots::after {
      animation: none !important;
    }
  }
`;

class FaceIfCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });

    this._config = null;
    this._hass = null;
    this._faces = null;
    this._primaryEntity = undefined;

    this._activeFrameKey = null;
    this._activeFrames = null;
    this._activeInterval = DEFAULT_FRAME_INTERVAL_MS;
    this._frameIndex = 0;
    this._frameTimer = null;

    this._lastSignature = null;
    this._resizeObserver = null;
    this._rendered = false;
    this._preview = false;
    this._editMode = false;

    this._overlayOpen = false;
    this._overlayDismissed = false;
    this._manualOverlayOpen = false;
    this._lastOverlayActive = false;

    this._onTap = this._handleTap.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onOverlayBackdropClick = this._handleOverlayBackdropClick.bind(this);
    this._onOverlayCancel = this._handleOverlayCancel.bind(this);
    this._onOverlayCloseClick = this._handleOverlayCloseClick.bind(this);
  }

  static getConfigElement() {
    return document.createElement(CARD_EDITOR_TYPE);
  }

  static getStubConfig() {
    return {
      name: "AI Assistant",
      show_name: false,
      show_state: true,
    };
  }

  set preview(value) {
    this._preview = Boolean(value);
    if (this._config && this._rendered) {
      this._syncOverlayState(this._getCurrentState());
    }
  }

  get preview() {
    return this._preview;
  }

  set editMode(value) {
    this._editMode = Boolean(value);
    if (this._config && this._rendered) {
      this._syncOverlayState(this._getCurrentState());
    }
  }

  get editMode() {
    return this._editMode;
  }

  setConfig(config) {
    if (!config || typeof config !== "object") {
      throw new Error("Invalid configuration for face-if-card");
    }

    const layout = this._resolveLayout(config);
    const hideEmpty =
      config.hide_empty_message === true || config.keep_message_space === false;

    this._config = {
      name: typeof config.name === "string" ? config.name : "",
      entity: typeof config.entity === "string" ? config.entity.trim() : "",
      message_entity:
        typeof config.message_entity === "string"
          ? config.message_entity.trim()
          : "",
      message_attribute:
        typeof config.message_attribute === "string"
          ? config.message_attribute.trim()
          : "",
      message_prefix:
        typeof config.message_prefix === "string" ? config.message_prefix : "",
      status_entities: Array.isArray(config.status_entities)
        ? config.status_entities
        : [],
      show_name: Boolean(config.show_name),
      show_state: config.show_state !== false,
      show_indicator: config.show_indicator !== false,
      font_family:
        typeof config.font_family === "string" && config.font_family.trim()
          ? config.font_family.trim()
          : DEFAULT_FONT_FAMILY,
      layout,
      overlay: Boolean(config.overlay),
      overlay_trigger: normalizeOverlayTrigger(config.overlay_trigger),
      overlay_states: normalizeOverlayStates(config.overlay_states),
      hide_empty_message: hideEmpty,
      max_message_lines:
        Number.isInteger(config.max_message_lines) &&
        config.max_message_lines > 0
          ? config.max_message_lines
          : 0,
      tap_action:
        config.tap_action && typeof config.tap_action === "object"
          ? config.tap_action
          : { action: "more-info" },
    };

    this._faces = buildFacesMap(config.faces);
    this._primaryEntity =
      this._config.entity || this._config.message_entity || undefined;

    this._overlayDismissed = false;
    this._manualOverlayOpen = false;
    this._lastOverlayActive = false;

    this._lastSignature = null;
    this._stopFrameTimer();
    this._activeFrameKey = null;
    this._activeFrames = null;

    if (!this._rendered) {
      this._buildDom();
    }
    this._applyStaticConfig();
    this._updateView();
  }

  _resolveLayout(config) {
    if (typeof config.layout === "string") {
      return config.layout.trim().toLowerCase() === "horizontal"
        ? "horizontal"
        : "vertical";
    }
    if (typeof config.message_position === "string") {
      const pos = config.message_position.trim().toLowerCase();
      if (pos === "right" || pos === "side" || pos === "horizontal") {
        return "horizontal";
      }
    }
    return "vertical";
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config) {
      this._updateView();
    }
  }

  get hass() {
    return this._hass;
  }

  getCardSize() {
    if (!this._config) {
      return 2;
    }
    if (this._config.overlay && this._config.overlay_trigger !== "tap") {
      return 0;
    }
    if (this._config.message_entity && this._config.layout === "vertical") {
      return 3;
    }
    return 2;
  }

  getGridOptions() {
    const hasVerticalMessage =
      this._config?.message_entity && this._config?.layout !== "horizontal";
    return {
      rows: hasVerticalMessage ? 3 : 2,
      columns: 6,
      min_rows: 2,
      min_columns: 3,
    };
  }

  connectedCallback() {
    if (this._rendered) {
      this._setupResizeObserver();
      this._updateNarrowState();
      if (this._activeFrames && this._activeFrames.length > 1) {
        this._startFrameTimer();
      }
      if (this._config) {
        this._syncOverlayState(this._getCurrentState());
      }
    }
  }

  disconnectedCallback() {
    this._stopFrameTimer();
    this._closeOverlayDialog();
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }

  _buildDom() {
    const root = this.shadowRoot;
    root.innerHTML = "";

    const style = document.createElement("style");
    style.textContent = STYLES;
    root.appendChild(style);

    const card = document.createElement("ha-card");
    card.addEventListener("click", this._onTap);
    card.addEventListener("keydown", this._onKeyDown);

    const layout = document.createElement("div");
    layout.className = "card-layout vertical";

    // Header (name)
    const header = document.createElement("div");
    header.className = "card-header";
    header.hidden = true;

    const nameEl = document.createElement("div");
    nameEl.className = "card-name";
    header.appendChild(nameEl);

    // Face stage
    const stage = document.createElement("div");
    stage.className = "face-stage";

    const overlayEditBadge = document.createElement("span");
    overlayEditBadge.className = "overlay-edit-badge";
    overlayEditBadge.hidden = true;
    stage.appendChild(overlayEditBadge);

    const badgesEl = document.createElement("div");
    badgesEl.className = "badges";
    badgesEl.hidden = true;
    stage.appendChild(badgesEl);

    const faceWrap = document.createElement("div");
    faceWrap.className = "face-text-wrap";

    const faceTextEl = document.createElement("span");
    faceTextEl.className = "face-text";
    faceWrap.appendChild(faceTextEl);
    stage.appendChild(faceWrap);

    const stateRow = document.createElement("div");
    stateRow.className = "state-row";
    stateRow.hidden = true;

    const stateDot = document.createElement("span");
    stateDot.className = "state-dot";
    stateDot.setAttribute("aria-hidden", "true");
    stateRow.appendChild(stateDot);

    const stateLabel = document.createElement("span");
    stateLabel.className = "state-label";
    stateRow.appendChild(stateLabel);

    const thinkingDots = document.createElement("span");
    thinkingDots.className = "thinking-dots";
    thinkingDots.setAttribute("aria-hidden", "true");
    thinkingDots.hidden = true;
    stateRow.appendChild(thinkingDots);

    stage.appendChild(stateRow);

    // Message window
    const messageWrap = document.createElement("div");
    messageWrap.className = "message-wrap";
    messageWrap.hidden = true;

    const messageBox = document.createElement("div");
    messageBox.className = "message-box";

    const messageText = document.createElement("p");
    messageText.className = "message-text";

    const messagePrefix = document.createElement("span");
    messagePrefix.className = "message-prefix";

    const messageContent = document.createElement("span");
    messageContent.className = "message-content";

    const messagePlaceholder = document.createElement("span");
    messagePlaceholder.className = "message-empty-placeholder";
    messagePlaceholder.textContent = "…";

    messageText.appendChild(messagePrefix);
    messageText.appendChild(messageContent);
    messageText.appendChild(messagePlaceholder);
    messageBox.appendChild(messageText);
    messageWrap.appendChild(messageBox);

    const body = document.createElement("div");
    body.className = "card-body";
    body.appendChild(stage);
    body.appendChild(messageWrap);

    layout.appendChild(header);
    layout.appendChild(body);
    card.appendChild(layout);

    const inlineAnchor = document.createElement("div");
    inlineAnchor.className = "inline-anchor";
    inlineAnchor.appendChild(card);
    root.appendChild(inlineAnchor);

    // Top-layer dialog for zero-animation fullscreen overlay
    const overlayDialog = document.createElement("dialog");
    overlayDialog.className = "overlay-dialog";
    overlayDialog.addEventListener("click", this._onOverlayBackdropClick);
    overlayDialog.addEventListener("cancel", this._onOverlayCancel);

    const overlayCloseBtn = document.createElement("button");
    overlayCloseBtn.type = "button";
    overlayCloseBtn.className = "overlay-close";
    overlayCloseBtn.setAttribute("aria-label", "閉じる");
    overlayCloseBtn.textContent = "×";
    overlayCloseBtn.addEventListener("click", this._onOverlayCloseClick);

    const overlayContent = document.createElement("div");
    overlayContent.className = "overlay-content";

    overlayDialog.appendChild(overlayCloseBtn);
    overlayDialog.appendChild(overlayContent);
    root.appendChild(overlayDialog);

    this._els = {
      inlineAnchor,
      overlayDialog,
      overlayCloseBtn,
      overlayContent,
      overlayEditBadge,
      card,
      layout,
      header,
      nameEl,
      stage,
      badgesEl,
      faceTextEl,
      stateRow,
      stateLabel,
      thinkingDots,
      messageWrap,
      messageBox,
      messageText,
      messagePrefix,
      messageContent,
      messagePlaceholder,
    };

    this._rendered = true;
    this._setupResizeObserver();
  }

  _setupResizeObserver() {
    if (this._resizeObserver || typeof ResizeObserver === "undefined") {
      return;
    }
    this._resizeObserver = new ResizeObserver(() => {
      this._updateNarrowState();
    });
    this._resizeObserver.observe(this);
  }

  _updateNarrowState() {
    if (!this._els || !this._config) {
      return;
    }
    if (this._config.layout !== "horizontal") {
      this._els.layout.removeAttribute("data-narrow");
      return;
    }
    const width = this.getBoundingClientRect().width;
    if (width > 0 && width < 320) {
      this._els.layout.setAttribute("data-narrow", "true");
    } else {
      this._els.layout.removeAttribute("data-narrow");
    }
  }

  _applyStaticConfig() {
    const cfg = this._config;
    const els = this._els;

    this.style.setProperty("--face-if-font-family", cfg.font_family);
    if (cfg.max_message_lines > 0) {
      this.style.setProperty("--face-if-max-lines", String(cfg.max_message_lines));
      els.messageText.classList.add("clamped");
    } else {
      els.messageText.classList.remove("clamped");
    }

    els.layout.className = `card-layout ${cfg.layout}`;
    this._updateNarrowState();

    const showHeader = cfg.show_name && cfg.name.length > 0;
    els.header.hidden = !showHeader;
    els.nameEl.textContent = cfg.name;

    const canOpenOnTap =
      cfg.overlay &&
      (cfg.overlay_trigger === "tap" ||
        (cfg.overlay_trigger === "always" && this._overlayDismissed));
    const isClickable = cfg.tap_action?.action !== "none" || canOpenOnTap;
    els.card.classList.toggle("clickable", isClickable);
    if (isClickable) {
      els.card.setAttribute("role", "button");
      els.card.setAttribute("tabindex", "0");
    } else {
      els.card.removeAttribute("role");
      els.card.removeAttribute("tabindex");
    }
  }

  _isInEditOrPreviewMode() {
    if (this._preview || this._editMode || this.hasAttribute("preview")) {
      return true;
    }
    try {
      const search = window.location?.search || "";
      if (/[?&]edit=1(?:&|$)/.test(search)) {
        return true;
      }
    } catch (_err) {
      // Ignore location access issues
    }
    let node = this;
    while (node) {
      const tag = node.tagName;
      if (
        tag === "HUI-CARD-PREVIEW" ||
        tag === "HUI-DIALOG-EDIT-CARD" ||
        tag === "HUI-CARD-EDITOR"
      ) {
        return true;
      }
      if (node.editMode === true || node.lovelace?.editMode === true) {
        return true;
      }
      if (node.classList && node.classList.contains("edit-mode")) {
        return true;
      }
      node = node.parentNode || node.host || null;
    }
    return false;
  }

  _isOverlayStateActive(rawState) {
    const cfg = this._config;
    if (!cfg || !cfg.overlay) {
      return false;
    }
    if (cfg.overlay_trigger === "always") {
      return true;
    }
    if (cfg.overlay_trigger === "tap") {
      return false;
    }
    const lower = String(rawState ?? "").trim().toLowerCase();
    if (cfg.overlay_states && cfg.overlay_states.length > 0) {
      return cfg.overlay_states.includes(lower);
    }
    return !INACTIVE_OVERLAY_STATES.has(lower);
  }

  _openOverlayDialog() {
    const els = this._els;
    if (!els || !els.overlayDialog) {
      return;
    }
    if (els.card.parentNode !== els.overlayContent) {
      els.overlayContent.appendChild(els.card);
    }
    this.removeAttribute("data-overlay-hidden");
    this.setAttribute("data-overlay-open", "true");
    if (!els.overlayDialog.open) {
      try {
        if (typeof els.overlayDialog.showModal === "function") {
          els.overlayDialog.showModal();
        } else {
          els.overlayDialog.setAttribute("open", "");
        }
      } catch (_err) {
        els.overlayDialog.setAttribute("open", "");
      }
    }
    this._overlayOpen = true;
    this._updateNarrowState();
  }

  _closeOverlayDialog() {
    const els = this._els;
    if (!els || !els.overlayDialog) {
      this._overlayOpen = false;
      return;
    }
    if (els.overlayDialog.open) {
      try {
        if (typeof els.overlayDialog.close === "function") {
          els.overlayDialog.close();
        } else {
          els.overlayDialog.removeAttribute("open");
        }
      } catch (_err) {
        els.overlayDialog.removeAttribute("open");
      }
    }
    if (els.card.parentNode !== els.inlineAnchor) {
      els.inlineAnchor.appendChild(els.card);
    }
    this.removeAttribute("data-overlay-open");
    this._overlayOpen = false;
    this._updateNarrowState();
  }

  _syncOverlayState(rawState) {
    const cfg = this._config;
    const els = this._els;
    if (!cfg || !els) {
      return;
    }

    if (!cfg.overlay) {
      this._closeOverlayDialog();
      this.removeAttribute("data-overlay-hidden");
      els.overlayEditBadge.hidden = true;
      return;
    }

    const inEdit = this._isInEditOrPreviewMode();
    if (inEdit) {
      this._closeOverlayDialog();
      this.removeAttribute("data-overlay-hidden");
      els.overlayEditBadge.hidden = false;
      els.overlayEditBadge.textContent = `OVERLAY · ${cfg.overlay_trigger}`;
      return;
    }

    els.overlayEditBadge.hidden = true;

    let shouldOpen = false;
    let shouldHideInline = false;

    if (cfg.overlay_trigger === "tap") {
      shouldOpen = this._manualOverlayOpen;
      shouldHideInline = false;
    } else if (cfg.overlay_trigger === "always") {
      shouldOpen = !this._overlayDismissed;
      shouldHideInline = false;
    } else {
      const isActive = this._isOverlayStateActive(rawState);
      if (!isActive) {
        this._overlayDismissed = false;
      }
      this._lastOverlayActive = isActive;
      shouldOpen = isActive && !this._overlayDismissed;
      shouldHideInline = !shouldOpen;
    }

    if (shouldOpen && this.isConnected) {
      this._openOverlayDialog();
    } else {
      this._closeOverlayDialog();
      if (shouldHideInline) {
        this.setAttribute("data-overlay-hidden", "true");
      } else {
        this.removeAttribute("data-overlay-hidden");
      }
    }
  }

  _dismissOverlay() {
    if (!this._config || !this._config.overlay) {
      return;
    }
    if (this._config.overlay_trigger === "tap") {
      this._manualOverlayOpen = false;
    } else {
      this._overlayDismissed = true;
    }
    this._syncOverlayState(this._getCurrentState());
    this._applyStaticConfig();
  }

  _handleOverlayBackdropClick(event) {
    if (event.target === this._els?.overlayDialog) {
      event.stopPropagation();
      this._dismissOverlay();
    }
  }

  _handleOverlayCancel(event) {
    event.preventDefault();
    this._dismissOverlay();
  }

  _handleOverlayCloseClick(event) {
    event.stopPropagation();
    this._dismissOverlay();
  }

  _getCurrentState() {
    const entityId = this._config.entity;
    if (!entityId) {
      return "idle";
    }
    const stateObj = this._hass?.states?.[entityId];
    if (!stateObj) {
      return "unavailable";
    }
    return String(stateObj.state ?? "unknown");
  }

  _resolveFace(rawState) {
    const faces = this._faces;
    let face = lookupCaseInsensitive(faces, rawState);
    if (face) {
      return face;
    }
    const alias = STATE_ALIASES[String(rawState).toLowerCase()];
    if (alias) {
      face = lookupCaseInsensitive(faces, alias);
      if (face) {
        return face;
      }
    }
    return (
      lookupCaseInsensitive(faces, "default") ||
      lookupCaseInsensitive(faces, "idle") ||
      normalizeFaceEntry(DEFAULT_FACES.idle, null)
    );
  }

  _collectBadges() {
    const cfg = this._config;
    const hass = this._hass;
    const badges = [];
    const seen = new Set();

    const pushBadge = (entry) => {
      if (!entry || !entry.badge) {
        return;
      }
      const dedupeKey = `${entry.badge}::${entry.label || ""}`;
      if (seen.has(dedupeKey)) {
        return;
      }
      seen.add(dedupeKey);
      badges.push(entry);
    };

    if (cfg.status_entities.length > 0 && hass?.states) {
      for (const item of cfg.status_entities) {
        if (
          item &&
          typeof item === "object" &&
          typeof item.entity === "string" &&
          typeof item.badge === "string" &&
          item.badge.trim()
        ) {
          const obj = hass.states[item.entity.trim()];
          if (!obj) {
            continue;
          }
          const val = String(obj.state ?? "");
          if (matchesStatusCondition(val, item)) {
            pushBadge({
              badge: item.badge.trim(),
              label:
                typeof item.label === "string" && item.label.trim()
                  ? item.label.trim()
                  : obj.attributes?.friendly_name || item.entity,
              color:
                typeof item.color === "string" && item.color.trim()
                  ? item.color.trim()
                  : null,
            });
          }
        }
      }
    }

    return badges;
  }

  _getMessageText() {
    const cfg = this._config;
    if (!cfg.message_entity) {
      return { configured: false, text: "" };
    }
    const obj = this._hass?.states?.[cfg.message_entity];
    if (!obj) {
      return { configured: true, text: "" };
    }
    let raw;
    if (cfg.message_attribute) {
      raw = obj.attributes?.[cfg.message_attribute];
    } else {
      raw = obj.state;
    }
    if (raw === undefined || raw === null) {
      return { configured: true, text: "" };
    }
    const str = String(raw).trim();
    if (
      !cfg.message_attribute &&
      (str.toLowerCase() === "unknown" || str.toLowerCase() === "unavailable")
    ) {
      return { configured: true, text: "" };
    }
    return { configured: true, text: str };
  }

  _updateView() {
    const cfg = this._config;
    const els = this._els;

    const rawState = this._getCurrentState();
    this._syncOverlayState(rawState);

    const face = this._resolveFace(rawState);
    const stateLabelText = formatStateLabel(
      rawState,
      face,
      this._hass,
      cfg.entity
    );
    const badges = this._collectBadges();
    const message = this._getMessageText();

    const lowerState = String(rawState).toLowerCase();
    const isProcessing =
      lowerState === "processing" ||
      lowerState === "thinking" ||
      lowerState === "working" ||
      lowerState === "loading";
    const isAlert =
      lowerState === "alert" ||
      lowerState === "error" ||
      lowerState === "warning" ||
      lowerState === "failed" ||
      lowerState === "problem";

    const badgesSig = badges.map((b) => `${b.badge}:${b.label}:${b.color || ""}`).join("|");
    const faceSig = face.frames
      ? `F:${face.frames.join("\x1f")}:${face.interval}`
      : `T:${face.text}`;
    const signature = [
      rawState,
      stateLabelText,
      faceSig,
      face.animation,
      face.color,
      face.border_color || "",
      badgesSig,
      message.configured ? "1" : "0",
      message.text,
    ].join("\x1e");

    if (signature === this._lastSignature) {
      return;
    }
    this._lastSignature = signature;

    // Accent / border / glow colors (with hex->rgba for older WebViews)
    const accent = face.color || "#6b7280";
    const border = face.border_color || hexToRgba(accent, 0.72) || accent;
    const surface = hexToRgba(accent, 0.08) || "rgba(128, 128, 128, 0.08)";
    const glow = hexToRgba(accent, 0.22) || "rgba(128, 128, 128, 0.16)";

    this.style.setProperty("--face-if-accent", accent);
    this.style.setProperty("--face-if-border", border);
    this.style.setProperty("--face-if-surface", surface);
    this.style.setProperty("--face-if-glow", glow);

    // Stage classes
    els.stage.classList.toggle("stage-pulse", face.animation === "pulse");
    els.stage.classList.toggle("stage-alert", isAlert);
    els.stage.classList.toggle("has-badges", badges.length > 0);

    // Face text & frame animation
    els.faceTextEl.className = "face-text";
    if (face.animation && face.animation !== "none") {
      els.faceTextEl.classList.add(`anim-${face.animation}`);
    }

    if (face.frames && face.frames.length > 1) {
      const frameKey = `${face.frames.join("\x1f")}::${face.interval}`;
      if (this._activeFrameKey !== frameKey) {
        this._activeFrameKey = frameKey;
        this._activeFrames = face.frames;
        this._activeInterval = face.interval;
        this._frameIndex = 0;
        els.faceTextEl.textContent = face.frames[0];
        this._startFrameTimer();
      }
    } else {
      this._stopFrameTimer();
      this._activeFrameKey = null;
      this._activeFrames = null;
      els.faceTextEl.textContent =
        face.frames && face.frames.length === 1 ? face.frames[0] : face.text;
    }

    // State pill
    els.stateRow.hidden = !cfg.show_state;
    els.stateLabel.textContent = stateLabelText;
    els.thinkingDots.hidden = !(cfg.show_indicator && isProcessing);

    // Badges
    els.badgesEl.innerHTML = "";
    if (badges.length > 0) {
      els.badgesEl.hidden = false;
      for (const item of badges) {
        const span = document.createElement("span");
        span.className = "badge";
        span.textContent = item.badge;
        span.title = item.label || item.badge;
        span.setAttribute("aria-label", item.label || item.badge);
        if (item.color) {
          span.style.borderColor = item.color;
        }
        els.badgesEl.appendChild(span);
      }
    } else {
      els.badgesEl.hidden = true;
    }

    // Message window
    if (!message.configured || (!message.text && cfg.hide_empty_message)) {
      els.messageWrap.hidden = true;
    } else {
      els.messageWrap.hidden = false;
      const isEmpty = message.text.length === 0;
      els.messageBox.classList.toggle("is-empty", isEmpty);

      if (isEmpty) {
        els.messagePrefix.hidden = true;
        els.messageContent.hidden = true;
        els.messagePlaceholder.hidden = false;
      } else {
        els.messagePlaceholder.hidden = true;
        els.messagePrefix.hidden = !cfg.message_prefix;
        els.messagePrefix.textContent = cfg.message_prefix;
        els.messageContent.hidden = false;
        els.messageContent.textContent = message.text;
      }
    }

    // Accessibility label
    const parts = [];
    if (cfg.name) {
      parts.push(cfg.name);
    }
    parts.push(stateLabelText);
    if (badges.length > 0) {
      parts.push(badges.map((b) => b.label || b.badge).join(", "));
    }
    if (message.text) {
      parts.push(message.text);
    }
    els.card.setAttribute("aria-label", parts.join(" - "));
  }

  _startFrameTimer() {
    this._stopFrameTimer();
    if (
      !this.isConnected ||
      !this._activeFrames ||
      this._activeFrames.length <= 1
    ) {
      return;
    }
    this._frameTimer = window.setInterval(() => {
      if (document.hidden || !this._activeFrames || !this._els) {
        return;
      }
      this._frameIndex = (this._frameIndex + 1) % this._activeFrames.length;
      this._els.faceTextEl.textContent = this._activeFrames[this._frameIndex];
    }, this._activeInterval);
  }

  _stopFrameTimer() {
    if (this._frameTimer !== null) {
      window.clearInterval(this._frameTimer);
      this._frameTimer = null;
    }
  }

  _handleTap(event) {
    if (!this._config) {
      return;
    }

    if (this._config.overlay && !this._isInEditOrPreviewMode()) {
      if (this._config.overlay_trigger === "tap" && !this._overlayOpen) {
        event.stopPropagation();
        this._manualOverlayOpen = true;
        this._syncOverlayState(this._getCurrentState());
        return;
      }
      if (
        this._config.overlay_trigger === "always" &&
        this._overlayDismissed &&
        !this._overlayOpen
      ) {
        event.stopPropagation();
        this._overlayDismissed = false;
        this._syncOverlayState(this._getCurrentState());
        this._applyStaticConfig();
        return;
      }
    }

    if (this._config.tap_action?.action === "none") {
      return;
    }
    event.stopPropagation();

    const action = this._config.tap_action?.action;
    if (
      this._overlayOpen &&
      (action === "more-info" ||
        action === "navigate" ||
        action === "url" ||
        action === "assist")
    ) {
      this._dismissOverlay();
    }

    const actionConfig = {
      entity: this._config.tap_action?.entity || this._primaryEntity,
      tap_action: this._config.tap_action,
    };

    const actionEvent = new Event("hass-action", {
      bubbles: true,
      composed: true,
    });
    actionEvent.detail = {
      config: actionConfig,
      action: "tap",
    };
    this.dispatchEvent(actionEvent);
  }

  _handleKeyDown(event) {
    if (!this._config) {
      return;
    }
    const canOpenOnTap =
      this._config.overlay &&
      (this._config.overlay_trigger === "tap" ||
        (this._config.overlay_trigger === "always" && this._overlayDismissed));
    if (this._config.tap_action?.action === "none" && !canOpenOnTap) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this._handleTap(event);
    }
  }
}

/* ==========================================================================
 * Visual Editor (<face-if-card-editor>)
 * ========================================================================== */

const EDITOR_FORM_SCHEMA = [
  { name: "entity", selector: { entity: { domain: "assist_satellite" } } },
  { name: "name", selector: { text: {} } },
  {
    type: "grid",
    name: "",
    schema: [
      { name: "show_name", selector: { boolean: {} } },
      { name: "show_state", selector: { boolean: {} } },
      { name: "show_indicator", selector: { boolean: {} } },
    ],
  },
  {
    type: "grid",
    name: "",
    schema: [
      {
        name: "layout",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "vertical", label: "縦並び（下）" },
              { value: "horizontal", label: "横並び（右）" },
            ],
          },
        },
      },
      { name: "font_family", selector: { text: {} } },
    ],
  },
  {
    type: "expandable",
    title: "オーバーレイ設定",
    icon: "mdi:fullscreen",
    schema: [
      { name: "overlay", selector: { boolean: {} } },
      {
        name: "overlay_trigger",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "active", label: "アクティブ時のみ（idle以外）" },
              { value: "always", label: "常にオーバーレイ" },
              { value: "tap", label: "タップ時にオーバーレイ" },
            ],
          },
        },
      },
      { name: "overlay_states", selector: { text: {} } },
    ],
  },
  {
    type: "expandable",
    title: "メッセージ / 吹き出し設定",
    icon: "mdi:message-text-outline",
    schema: [
      {
        name: "message_entity",
        selector: { entity: { domain: ["input_text", "sensor", "text"] } },
      },
      { name: "message_attribute", selector: { text: {} } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "message_prefix", selector: { text: {} } },
          {
            name: "max_message_lines",
            selector: { number: { min: 0, max: 20, mode: "box", step: 1 } },
          },
        ],
      },
      { name: "hide_empty_message", selector: { boolean: {} } },
    ],
  },
  {
    type: "expandable",
    title: "アクション",
    icon: "mdi:gesture-tap",
    schema: [{ name: "tap_action", selector: { ui_action: {} } }],
  },
];

const EDITOR_LABELS = {
  entity: "アシストサテライト (entity)",
  name: "カード名 (name)",
  show_name: "名前を表示",
  show_state: "状態ラベルを表示",
  show_indicator: "思考インジケーター",
  layout: "吹き出し位置",
  font_family: "フォント (font_family)",
  overlay: "画面全体にオーバーレイ表示（アニメーションなし）",
  overlay_trigger: "オーバーレイ表示タイミング",
  overlay_states: "オーバーレイする状態（カンマ区切り・任意）",
  message_entity: "メッセージエンティティ (message_entity)",
  message_attribute: "参照属性名（任意）",
  message_prefix: "先頭接頭辞（例: ▸ ）",
  max_message_lines: "最大行数（0=無制限）",
  hide_empty_message: "空メッセージ時に吹き出しを非表示",
  tap_action: "タップアクション",
};

const EDITOR_HELPERS = {
  entity: "assist_satellite.* のみ選択できます（未指定時は idle 表示）",
  font_family: "例: 'PixelMplus10', monospace",
  overlay_states: "未指定時は idle / unavailable / unknown 以外でオーバーレイ表示",
  message_entity: "input_text / sensor / text エンティティを選択できます",
  message_attribute: "未指定時は state を表示します",
};

const EDITOR_STYLES = `
  :host {
    display: block;
    color: var(--primary-text-color, #f3f4f6);
    font-family: var(--paper-font-body1_-_font-family, system-ui, sans-serif);
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  [hidden] {
    display: none !important;
  }

  .editor-root {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  ha-form {
    display: block;
  }

  .fallback-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border-radius: 8px;
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.3));
  }

  details.section {
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.28));
    border-radius: 8px;
    background: var(--card-background-color, rgba(128, 128, 128, 0.04));
    overflow: hidden;
  }

  details.section > summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 11px 14px;
    cursor: pointer;
    font-size: 0.94rem;
    font-weight: 500;
    list-style: none;
    user-select: none;
  }

  details.section > summary::-webkit-details-marker {
    display: none;
  }

  .summary-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .summary-chevron {
    display: inline-block;
    transition: transform 0.15s ease;
    font-size: 0.78rem;
    color: var(--secondary-text-color, #9ca3af);
  }

  details.section[open] .summary-chevron {
    transform: rotate(90deg);
  }

  .summary-badge {
    font-size: 0.72rem;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.35));
    color: var(--secondary-text-color, #9ca3af);
    white-space: nowrap;
  }

  .section-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0 12px 12px;
    border-top: 1px solid var(--divider-color, rgba(128, 128, 128, 0.2));
    padding-top: 12px;
  }

  .section-note {
    margin: 0;
    font-size: 0.78rem;
    color: var(--secondary-text-color, #9ca3af);
    line-height: 1.4;
  }

  .section-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .row-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border-radius: 6px;
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.25));
    background: var(--secondary-background-color, rgba(128, 128, 128, 0.06));
  }

  .row-inline {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    align-items: end;
  }

  .row-header {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .row-header input {
    flex: 1 1 auto;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-weight: 600;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .field label {
    font-size: 0.74rem;
    color: var(--secondary-text-color, #9ca3af);
  }

  .color-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  input[type="text"],
  input[type="number"],
  select,
  textarea {
    width: 100%;
    min-width: 0;
    padding: 6px 8px;
    border-radius: 4px;
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.4));
    background: var(--card-background-color, #1f2937);
    color: var(--primary-text-color, #f3f4f6);
    font-size: 0.85rem;
    font-family: inherit;
  }

  input[type="text"].mono,
  textarea.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
  }

  textarea {
    resize: vertical;
    min-height: 54px;
    line-height: 1.4;
  }

  input[type="color"] {
    flex: 0 0 34px;
    width: 34px;
    height: 30px;
    padding: 1px;
    border-radius: 4px;
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.4));
    background: transparent;
    cursor: pointer;
  }

  ha-entity-picker {
    display: block;
    width: 100%;
  }

  button.btn {
    padding: 6px 11px;
    border-radius: 5px;
    border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.4));
    background: var(--card-background-color, rgba(128, 128, 128, 0.1));
    color: var(--primary-text-color, #f3f4f6);
    font-size: 0.8rem;
    cursor: pointer;
    white-space: nowrap;
  }

  button.btn:hover {
    border-color: var(--primary-color, #38bdf8);
  }

  button.btn-primary {
    border-color: var(--primary-color, #38bdf8);
    color: var(--primary-color, #38bdf8);
  }

  button.btn-danger {
    color: #f87171;
    border-color: rgba(248, 113, 113, 0.45);
  }

  .empty-hint {
    font-size: 0.8rem;
    color: var(--secondary-text-color, #9ca3af);
    margin: 0;
  }

  @media (max-width: 460px) {
    .row-inline {
      grid-template-columns: minmax(0, 1fr);
    }
  }
`;

function toColorInputValue(color, fallback = "#6b7280") {
  if (typeof color !== "string") {
    return fallback;
  }
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{8}$/.test(trimmed)) {
    return trimmed.slice(0, 7).toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3,4}$/.test(trimmed)) {
    return (
      "#" +
      trimmed[1] +
      trimmed[1] +
      trimmed[2] +
      trimmed[2] +
      trimmed[3] +
      trimmed[3]
    ).toLowerCase();
  }
  return fallback;
}

function clonePlain(obj) {
  if (obj === null || typeof obj !== "object") {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(clonePlain);
  }
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = clonePlain(v);
  }
  return out;
}

class FaceIfCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = { type: `custom:${CARD_TYPE}` };
    this._hass = null;
    this._rendered = false;
    this._internalSection = null;
  }

  setConfig(config) {
    this._config = clonePlain(config || { type: `custom:${CARD_TYPE}` });
    if (!this._rendered) {
      this._buildDom();
    }
    const skipSection = this._internalSection;
    this._internalSection = null;
    this._syncForm();
    if (skipSection !== "faces") {
      this._renderFacesList();
    }
    if (skipSection !== "status") {
      this._renderStatusList();
    }
    this._updateSectionBadges();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._els) {
      return;
    }
    if (this._els.haForm) {
      this._els.haForm.hass = hass;
    }
    if (this._els.statusList) {
      for (const picker of this._els.statusList.querySelectorAll("ha-entity-picker")) {
        picker.hass = hass;
      }
    }
  }

  _emitConfig(nextConfig, internalSection = null) {
    this._config = clonePlain(nextConfig);
    this._internalSection = internalSection;
    this._updateSectionBadges();
    const ev = new CustomEvent("config-changed", {
      detail: { config: clonePlain(this._config) },
      bubbles: true,
      composed: true,
    });
    this.dispatchEvent(ev);
  }

  _buildDom() {
    const root = this.shadowRoot;
    root.innerHTML = "";

    const style = document.createElement("style");
    style.textContent = EDITOR_STYLES;
    root.appendChild(style);

    const container = document.createElement("div");
    container.className = "editor-root";

    // Main native HA form
    const haForm = document.createElement("ha-form");
    haForm.schema = EDITOR_FORM_SCHEMA;
    haForm.computeLabel = (s) => EDITOR_LABELS[s.name] || s.title || s.name || "";
    haForm.computeHelper = (s) => EDITOR_HELPERS[s.name] || "";
    haForm.hass = this._hass;
    haForm.addEventListener("value-changed", (ev) => this._handleFormChanged(ev));
    container.appendChild(haForm);

    // Faces section
    const facesSec = this._createSection("顔文字設定 (faces)");
    const facesNote = document.createElement("p");
    facesNote.className = "section-note";
    facesNote.textContent =
      "各状態の顔文字・色・アニメーションを編集できます。編集した項目のみ YAML に保存されます。";
    facesSec.body.appendChild(facesNote);

    const facesList = document.createElement("div");
    facesList.style.display = "flex";
    facesList.style.flexDirection = "column";
    facesList.style.gap = "8px";
    facesSec.body.appendChild(facesList);

    const facesActions = document.createElement("div");
    facesActions.className = "section-actions";
    const addFaceBtn = document.createElement("button");
    addFaceBtn.type = "button";
    addFaceBtn.className = "btn btn-primary";
    addFaceBtn.textContent = "＋ 状態を追加";
    addFaceBtn.addEventListener("click", () => this._addFaceRow());
    const resetFacesBtn = document.createElement("button");
    resetFacesBtn.type = "button";
    resetFacesBtn.className = "btn";
    resetFacesBtn.textContent = "すべてデフォルトに戻す";
    resetFacesBtn.addEventListener("click", () => {
      const next = clonePlain(this._config);
      delete next.faces;
      this._emitConfig(next, null);
      this._renderFacesList();
    });
    facesActions.appendChild(addFaceBtn);
    facesActions.appendChild(resetFacesBtn);
    facesSec.body.appendChild(facesActions);
    container.appendChild(facesSec.details);

    // Status entities section
    const statusSec = this._createSection("状態エンティティバッジ (status_entities)");
    const statusNote = document.createElement("p");
    statusNote.className = "section-note";
    statusNote.textContent =
      "複数エンティティを監視して一致状態に絵文字バッジを表示します。";
    statusSec.body.appendChild(statusNote);

    const statusList = document.createElement("div");
    statusList.style.display = "flex";
    statusList.style.flexDirection = "column";
    statusList.style.gap = "8px";
    statusSec.body.appendChild(statusList);

    const statusActions = document.createElement("div");
    statusActions.className = "section-actions";
    const addStatusBtn = document.createElement("button");
    addStatusBtn.type = "button";
    addStatusBtn.className = "btn btn-primary";
    addStatusBtn.textContent = "＋ エンティティを追加";
    addStatusBtn.addEventListener("click", () => this._addStatusRow());
    statusActions.appendChild(addStatusBtn);
    statusSec.body.appendChild(statusActions);
    container.appendChild(statusSec.details);

    root.appendChild(container);

    this._els = {
      haForm,
      facesBadge: facesSec.badge,
      facesList,
      statusBadge: statusSec.badge,
      statusList,
    };
    this._rendered = true;
  }

  _createSection(titleText) {
    const details = document.createElement("details");
    details.className = "section";

    const summary = document.createElement("summary");
    const left = document.createElement("span");
    left.className = "summary-left";
    const chevron = document.createElement("span");
    chevron.className = "summary-chevron";
    chevron.textContent = "▸";
    const title = document.createElement("span");
    title.textContent = titleText;
    left.appendChild(chevron);
    left.appendChild(title);

    const badge = document.createElement("span");
    badge.className = "summary-badge";

    summary.appendChild(left);
    summary.appendChild(badge);

    const body = document.createElement("div");
    body.className = "section-body";

    details.appendChild(summary);
    details.appendChild(body);
    return { details, badge, body };
  }

  _syncForm() {
    const cfg = this._config;
    const hideEmpty =
      cfg.hide_empty_message === true || cfg.keep_message_space === false;
    const data = {
      entity: cfg.entity || "",
      name: cfg.name || "",
      show_name: Boolean(cfg.show_name),
      show_state: cfg.show_state !== false,
      show_indicator: cfg.show_indicator !== false,
      layout:
        typeof cfg.layout === "string" &&
        cfg.layout.trim().toLowerCase() === "horizontal"
          ? "horizontal"
          : typeof cfg.message_position === "string" &&
              ["right", "side", "horizontal"].includes(
                cfg.message_position.trim().toLowerCase()
              )
            ? "horizontal"
            : "vertical",
      font_family: cfg.font_family || "",
      overlay: Boolean(cfg.overlay),
      overlay_trigger: normalizeOverlayTrigger(cfg.overlay_trigger),
      overlay_states: Array.isArray(cfg.overlay_states)
        ? cfg.overlay_states.join(", ")
        : typeof cfg.overlay_states === "string"
          ? cfg.overlay_states
          : "",
      message_entity: cfg.message_entity || "",
      message_attribute: cfg.message_attribute || "",
      message_prefix: cfg.message_prefix || "",
      max_message_lines:
        Number.isInteger(cfg.max_message_lines) && cfg.max_message_lines > 0
          ? cfg.max_message_lines
          : 0,
      hide_empty_message: hideEmpty,
      tap_action:
        cfg.tap_action && typeof cfg.tap_action === "object"
          ? clonePlain(cfg.tap_action)
          : { action: "more-info" },
    };
    this._els.haForm.data = data;
  }

  _handleFormChanged(ev) {
    ev.stopPropagation();
    const val = ev.detail?.value;
    if (!val || typeof val !== "object") {
      return;
    }

    const next = clonePlain(this._config);
    const stringFields = [
      "entity",
      "name",
      "font_family",
      "message_entity",
      "message_attribute",
      "message_prefix",
    ];
    for (const key of stringFields) {
      if (typeof val[key] === "string" && val[key].length > 0) {
        next[key] = val[key];
      } else {
        delete next[key];
      }
    }

    next.show_name = Boolean(val.show_name);
    next.show_state = val.show_state !== false;
    next.show_indicator = val.show_indicator !== false;
    next.layout = val.layout === "horizontal" ? "horizontal" : "vertical";
    delete next.message_position;

    if (val.overlay) {
      next.overlay = true;
    } else {
      delete next.overlay;
    }

    const overlayTrigger = normalizeOverlayTrigger(val.overlay_trigger);
    if (overlayTrigger !== "active") {
      next.overlay_trigger = overlayTrigger;
    } else {
      delete next.overlay_trigger;
    }

    const overlayStates = normalizeOverlayStates(val.overlay_states);
    if (overlayStates.length > 0) {
      next.overlay_states = overlayStates;
    } else {
      delete next.overlay_states;
    }

    if (val.hide_empty_message) {
      next.hide_empty_message = true;
      delete next.keep_message_space;
    } else {
      delete next.hide_empty_message;
      delete next.keep_message_space;
    }

    const maxLines = Number(val.max_message_lines);
    if (Number.isFinite(maxLines) && Math.floor(maxLines) > 0) {
      next.max_message_lines = Math.floor(maxLines);
    } else {
      delete next.max_message_lines;
    }

    if (val.tap_action && typeof val.tap_action === "object") {
      next.tap_action = clonePlain(val.tap_action);
    } else {
      delete next.tap_action;
    }

    this._emitConfig(next, "form");
  }

  _updateSectionBadges() {
    if (!this._els) {
      return;
    }
    const faceKeys =
      this._config.faces && typeof this._config.faces === "object"
        ? Object.keys(this._config.faces)
        : [];
    this._els.facesBadge.textContent =
      faceKeys.length > 0 ? `カスタム ${faceKeys.length}件` : "デフォルト";

    const statusCount = Array.isArray(this._config.status_entities)
      ? this._config.status_entities.length
      : 0;
    this._els.statusBadge.textContent = `${statusCount}件`;
  }

  /* ---- faces editor ---- */

  _getEditableFaceKeys() {
    const ordered = [...CORE_EDITOR_FACE_KEYS];
    const userFaces =
      this._config.faces && typeof this._config.faces === "object"
        ? this._config.faces
        : {};
    for (const key of Object.keys(userFaces)) {
      if (!ordered.includes(key)) {
        ordered.push(key);
      }
    }
    return ordered;
  }

  _renderFacesList() {
    const list = this._els.facesList;
    list.innerHTML = "";
    const merged = buildFacesMap(this._config.faces);
    const userFaces =
      this._config.faces && typeof this._config.faces === "object"
        ? this._config.faces
        : {};
    const keys = this._getEditableFaceKeys();

    for (const stateKey of keys) {
      const entry = merged[stateKey] || normalizeFaceEntry(DEFAULT_FACES.idle, null);
      const isCustomKey = !Object.prototype.hasOwnProperty.call(
        DEFAULT_FACES,
        stateKey
      );
      const isOverridden = Object.prototype.hasOwnProperty.call(
        userFaces,
        stateKey
      );
      list.appendChild(
        this._buildFaceRow(stateKey, entry, isCustomKey, isOverridden)
      );
    }
  }

  _buildFaceRow(initialKey, entry, isCustomKey, isOverridden) {
    let currentKey = initialKey;
    const isFramesInitial = Array.isArray(entry.frames) && entry.frames.length > 0;

    const card = document.createElement("div");
    card.className = "row-card";

    // Header: state key + delete/reset
    const header = document.createElement("div");
    header.className = "row-header";

    const keyInput = document.createElement("input");
    keyInput.type = "text";
    keyInput.value = initialKey;
    keyInput.placeholder = "状態名 (例: happy)";
    keyInput.setAttribute("aria-label", "状態名");

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = isCustomKey ? "btn btn-danger" : "btn";
    delBtn.textContent = isCustomKey ? "削除" : "リセット";
    delBtn.disabled = !isCustomKey && !isOverridden;

    header.appendChild(keyInput);
    header.appendChild(delBtn);
    card.appendChild(header);

    // Mode + Animation
    const topGrid = document.createElement("div");
    topGrid.className = "row-inline";

    const modeField = this._createField("表示モード");
    const modeSelect = document.createElement("select");
    const optText = document.createElement("option");
    optText.value = "text";
    optText.textContent = "単一テキスト";
    const optFrames = document.createElement("option");
    optFrames.value = "frames";
    optFrames.textContent = "フレームアニメ";
    modeSelect.appendChild(optText);
    modeSelect.appendChild(optFrames);
    modeSelect.value = isFramesInitial ? "frames" : "text";
    modeField.wrap.appendChild(modeSelect);

    const animField = this._createField("アニメーション");
    const animSelect = document.createElement("select");
    for (const anim of [
      "none",
      "breathe",
      "pulse",
      "blink",
      "bounce",
      "shake",
      "float",
    ]) {
      const opt = document.createElement("option");
      opt.value = anim;
      opt.textContent = anim;
      animSelect.appendChild(opt);
    }
    animSelect.value = entry.animation || "none";
    animField.wrap.appendChild(animSelect);

    topGrid.appendChild(modeField.wrap);
    topGrid.appendChild(animField.wrap);
    card.appendChild(topGrid);

    // Single text input
    const textField = this._createField("顔文字テキスト");
    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.className = "mono";
    textInput.value = entry.text || (entry.frames ? entry.frames[0] || "" : "");
    textInput.placeholder = "( - _ - )";
    textField.wrap.appendChild(textInput);
    textField.wrap.hidden = isFramesInitial;
    card.appendChild(textField.wrap);

    // Frames inputs
    const framesGrid = document.createElement("div");
    framesGrid.className = "row-inline";
    framesGrid.hidden = !isFramesInitial;

    const framesField = this._createField("フレーム（1行に1フレーム）");
    const framesArea = document.createElement("textarea");
    framesArea.className = "mono";
    framesArea.value = isFramesInitial
      ? entry.frames.join("\n")
      : `${textInput.value || "( ^ o ^ )"}\n( ^ - ^ )`;
    framesField.wrap.appendChild(framesArea);

    const intervalField = this._createField("切替間隔 (ms)");
    const intervalInput = document.createElement("input");
    intervalInput.type = "number";
    intervalInput.min = String(MIN_FRAME_INTERVAL_MS);
    intervalInput.step = "20";
    intervalInput.value = String(entry.interval || DEFAULT_FRAME_INTERVAL_MS);
    intervalField.wrap.appendChild(intervalInput);

    framesGrid.appendChild(framesField.wrap);
    framesGrid.appendChild(intervalField.wrap);
    card.appendChild(framesGrid);

    // Color + optional label
    const bottomGrid = document.createElement("div");
    bottomGrid.className = "row-inline";

    const colorField = this._createField("カラー");
    const colorWrap = document.createElement("div");
    colorWrap.className = "color-wrap";
    const colorPicker = document.createElement("input");
    colorPicker.type = "color";
    colorPicker.value = toColorInputValue(entry.color);
    const colorText = document.createElement("input");
    colorText.type = "text";
    colorText.className = "mono";
    colorText.value = entry.color || "#6b7280";
    colorWrap.appendChild(colorPicker);
    colorWrap.appendChild(colorText);
    colorField.wrap.appendChild(colorWrap);

    const labelField = this._createField("状態ラベル上書き（任意）");
    const labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.value = entry.label || "";
    labelInput.placeholder = "例: しゃべり中";
    labelField.wrap.appendChild(labelInput);

    bottomGrid.appendChild(colorField.wrap);
    bottomGrid.appendChild(labelField.wrap);
    card.appendChild(bottomGrid);

    const commitRow = (newKeyOverride) => {
      const next = clonePlain(this._config);
      const nextFaces =
        next.faces && typeof next.faces === "object"
          ? clonePlain(next.faces)
          : {};

      const targetKey = (
        newKeyOverride !== undefined ? newKeyOverride : keyInput.value
      ).trim();
      if (!targetKey) {
        return;
      }

      if (targetKey !== currentKey) {
        delete nextFaces[currentKey];
        currentKey = targetKey;
      }

      const faceObj = {
        animation: animSelect.value,
        color: colorText.value.trim() || "#6b7280",
      };
      if (modeSelect.value === "frames") {
        const lines = framesArea.value
          .split("\n")
          .map((l) => l.replace(/\r$/, ""))
          .filter((l) => l.length > 0);
        faceObj.frames = lines.length > 0 ? lines : [textInput.value || "( - _ - )"];
        faceObj.interval = normalizeInterval(
          intervalInput.value,
          DEFAULT_FRAME_INTERVAL_MS
        );
      } else {
        faceObj.text = textInput.value;
      }
      if (labelInput.value.trim()) {
        faceObj.label = labelInput.value.trim();
      }

      nextFaces[targetKey] = faceObj;
      next.faces = nextFaces;
      delBtn.disabled = false;
      this._emitConfig(next, "faces");
    };

    keyInput.addEventListener("change", () => {
      commitRow(keyInput.value);
    });
    modeSelect.addEventListener("change", () => {
      const isF = modeSelect.value === "frames";
      textField.wrap.hidden = isF;
      framesGrid.hidden = !isF;
      commitRow();
    });
    textInput.addEventListener("input", () => commitRow());
    framesArea.addEventListener("input", () => commitRow());
    intervalInput.addEventListener("input", () => commitRow());
    animSelect.addEventListener("change", () => commitRow());
    colorPicker.addEventListener("input", () => {
      colorText.value = colorPicker.value;
      commitRow();
    });
    colorText.addEventListener("input", () => {
      if (/^#[0-9a-fA-F]{6}$/.test(colorText.value.trim())) {
        colorPicker.value = colorText.value.trim();
      }
      commitRow();
    });
    labelInput.addEventListener("input", () => commitRow());

    delBtn.addEventListener("click", () => {
      const next = clonePlain(this._config);
      if (next.faces && typeof next.faces === "object") {
        delete next.faces[currentKey];
        if (Object.keys(next.faces).length === 0) {
          delete next.faces;
        }
      }
      this._emitConfig(next, null);
      this._renderFacesList();
    });

    return card;
  }

  _addFaceRow() {
    const next = clonePlain(this._config);
    const nextFaces =
      next.faces && typeof next.faces === "object"
        ? clonePlain(next.faces)
        : {};
    let idx = 1;
    let key = `custom_${idx}`;
    while (
      Object.prototype.hasOwnProperty.call(nextFaces, key) ||
      Object.prototype.hasOwnProperty.call(DEFAULT_FACES, key)
    ) {
      idx += 1;
      key = `custom_${idx}`;
    }
    nextFaces[key] = {
      text: "( ・∀・ )",
      animation: "none",
      color: "#a78bfa",
    };
    next.faces = nextFaces;
    this._emitConfig(next, null);
    this._renderFacesList();
  }

  /* ---- status_entities editor ---- */

  _renderStatusList() {
    const list = this._els.statusList;
    list.innerHTML = "";
    const items = Array.isArray(this._config.status_entities)
      ? this._config.status_entities
      : [];
    if (items.length === 0) {
      const p = document.createElement("p");
      p.className = "empty-hint";
      p.textContent = "追加の監視エンティティはありません。";
      list.appendChild(p);
      return;
    }
    items.forEach((rawItem, index) => {
      list.appendChild(this._buildStatusRow(rawItem, index));
    });
  }

  _buildStatusRow(rawItem, index) {
    const isObj = rawItem && typeof rawItem === "object";
    const entityVal = isObj ? String(rawItem.entity || "") : String(rawItem || "");
    const badgeVal = isObj && typeof rawItem.badge === "string" ? rawItem.badge : "";
    const stateVal = isObj
      ? Array.isArray(rawItem.states)
        ? rawItem.states.join(", ")
        : rawItem.state !== undefined && rawItem.state !== null
          ? String(rawItem.state)
          : ""
      : "";
    const labelVal = isObj && typeof rawItem.label === "string" ? rawItem.label : "";

    const card = document.createElement("div");
    card.className = "row-card";

    const header = document.createElement("div");
    header.className = "row-header";

    const useEntityPicker = Boolean(customElements.get("ha-entity-picker"));
    let entityControl;
    if (useEntityPicker) {
      entityControl = document.createElement("ha-entity-picker");
      entityControl.hass = this._hass;
      entityControl.value = entityVal;
      entityControl.allowCustomEntity = true;
      entityControl.style.flex = "1 1 auto";
    } else {
      entityControl = document.createElement("input");
      entityControl.type = "text";
      entityControl.className = "mono";
      entityControl.value = entityVal;
      entityControl.placeholder = "binary_sensor.vacuum";
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger";
    delBtn.textContent = "削除";

    header.appendChild(entityControl);
    header.appendChild(delBtn);
    card.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "row-inline";

    const badgeField = this._createField("バッジ");
    const badgeInput = document.createElement("input");
    badgeInput.type = "text";
    badgeInput.value = badgeVal;
    badgeInput.placeholder = "🧹";
    badgeField.wrap.appendChild(badgeInput);

    const stateField = this._createField("一致状態（カンマ区切り可）");
    const stateInput = document.createElement("input");
    stateInput.type = "text";
    stateInput.className = "mono";
    stateInput.value = stateVal;
    stateInput.placeholder = "on, open";
    stateField.wrap.appendChild(stateInput);

    grid.appendChild(badgeField.wrap);
    grid.appendChild(stateField.wrap);
    card.appendChild(grid);

    const labelField = this._createField("ラベル / ツールチップ（任意）");
    const labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.value = labelVal;
    labelInput.placeholder = "掃除中";
    labelField.wrap.appendChild(labelInput);
    card.appendChild(labelField.wrap);

    const colorVal =
      isObj && typeof rawItem.color === "string" && rawItem.color.trim()
        ? rawItem.color.trim()
        : "";

    const commit = (entityOverride) => {
      const next = clonePlain(this._config);
      const arr = Array.isArray(next.status_entities)
        ? clonePlain(next.status_entities)
        : [];
      const entity = (
        entityOverride !== undefined ? entityOverride : entityControl.value || ""
      ).trim();
      const badge = badgeInput.value.trim();
      const stateRaw = stateInput.value.trim();
      const label = labelInput.value.trim();

      const obj = { entity };
      if (badge) obj.badge = badge;
      if (stateRaw) {
        const parts = stateRaw
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean);
        if (parts.length === 1) {
          obj.state = parts[0];
        } else if (parts.length > 1) {
          obj.states = parts;
        }
      }
      if (label) obj.label = label;
      if (colorVal) obj.color = colorVal;
      arr[index] = obj;
      next.status_entities = arr;
      this._emitConfig(next, "status");
    };

    if (useEntityPicker) {
      entityControl.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        commit(ev.detail?.value || "");
      });
    } else {
      entityControl.addEventListener("input", () => commit());
    }
    badgeInput.addEventListener("input", () => commit());
    stateInput.addEventListener("input", () => commit());
    labelInput.addEventListener("input", () => commit());
    delBtn.addEventListener("click", () => {
      const next = clonePlain(this._config);
      const arr = Array.isArray(next.status_entities)
        ? clonePlain(next.status_entities)
        : [];
      arr.splice(index, 1);
      if (arr.length === 0) {
        delete next.status_entities;
      } else {
        next.status_entities = arr;
      }
      this._emitConfig(next, null);
      this._renderStatusList();
    });

    return card;
  }

  _addStatusRow() {
    const next = clonePlain(this._config);
    const arr = Array.isArray(next.status_entities)
      ? clonePlain(next.status_entities)
      : [];
    arr.push({ entity: "", badge: "✨", state: "on" });
    next.status_entities = arr;
    this._emitConfig(next, null);
    this._renderStatusList();
  }

  _createField(labelText) {
    const wrap = document.createElement("div");
    wrap.className = "field";
    const label = document.createElement("label");
    label.textContent = labelText;
    wrap.appendChild(label);
    return { wrap, label };
  }
}

if (!customElements.get(CARD_TYPE)) {
  customElements.define(CARD_TYPE, FaceIfCard);
}

if (!customElements.get(CARD_EDITOR_TYPE)) {
  customElements.define(CARD_EDITOR_TYPE, FaceIfCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: "Face IF Card",
    description:
      "Kaomoji-based AI assistant and home status interface card for Home Assistant.",
    preview: true,
  });
}

console.info(
  `%c FACE-IF-CARD %c v${CARD_VERSION} `,
  "color: #111827; background: #4ade80; font-weight: 700; padding: 2px 4px; border-radius: 3px 0 0 3px;",
  "color: #f3f4f6; background: #1f2937; font-weight: 500; padding: 2px 4px; border-radius: 0 3px 3px 0;"
);
