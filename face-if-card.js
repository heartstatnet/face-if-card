/**
 * face-if-card - Kaomoji-based AI assistant & home status card for Home Assistant
 *
 * Zero dependencies, single-file ES module Web Component.
 * Designed for wall-mounted tablets (Fully Kiosk Browser, HA Companion App, Desktop).
 */

const CARD_TYPE = "face-if-card";
const CARD_VERSION = "1.0.0";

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

const DEFAULT_MOOD_BADGES = {
  hot: "🔥",
  cold: "❄️",
  cleaning: "🧹",
  sleep: "💤",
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

const IGNORED_MOOD_STATES = new Set([
  "",
  "unknown",
  "unavailable",
  "none",
  "null",
  "off",
  "normal",
  "idle",
]);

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
 * Build mood badges dictionary supporting string and object forms.
 */
function buildMoodBadgesMap(userBadges) {
  const merged =
    userBadges && typeof userBadges === "object"
      ? { ...DEFAULT_MOOD_BADGES, ...userBadges }
      : { ...DEFAULT_MOOD_BADGES };
  const map = {};
  for (const [rawKey, value] of Object.entries(merged)) {
    if (value === null || value === undefined || value === false) {
      continue;
    }
    if (typeof value === "string" && value.trim()) {
      map[rawKey] = {
        badge: value.trim(),
        label: rawKey,
        color: null,
      };
    } else if (typeof value === "object" && typeof value.badge === "string" && value.badge.trim()) {
      map[rawKey] = {
        badge: value.badge.trim(),
        label:
          typeof value.label === "string" && value.label.trim()
            ? value.label.trim()
            : rawKey,
        color:
          typeof value.color === "string" && value.color.trim()
            ? value.color.trim()
            : null,
      };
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
    this._moodBadges = null;
    this._primaryEntity = undefined;

    this._activeFrameKey = null;
    this._activeFrames = null;
    this._activeInterval = DEFAULT_FRAME_INTERVAL_MS;
    this._frameIndex = 0;
    this._frameTimer = null;

    this._lastSignature = null;
    this._resizeObserver = null;
    this._rendered = false;

    this._onTap = this._handleTap.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
  }

  static getStubConfig() {
    return {
      name: "AI Assistant",
      show_name: false,
      show_state: true,
      mood_badges: { ...DEFAULT_MOOD_BADGES },
    };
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
      mood_entity:
        typeof config.mood_entity === "string" ? config.mood_entity.trim() : "",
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
    this._moodBadges = buildMoodBadgesMap(config.mood_badges);
    this._primaryEntity =
      this._config.entity ||
      this._config.message_entity ||
      this._config.mood_entity ||
      undefined;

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
    }
  }

  disconnectedCallback() {
    this._stopFrameTimer();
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
    root.appendChild(card);

    this._els = {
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

    const isClickable = cfg.tap_action?.action !== "none";
    els.card.classList.toggle("clickable", isClickable);
    if (isClickable) {
      els.card.setAttribute("role", "button");
      els.card.setAttribute("tabindex", "0");
    } else {
      els.card.removeAttribute("role");
      els.card.removeAttribute("tabindex");
    }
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

    const collectFromMoodState = (raw) => {
      if (raw === undefined || raw === null) {
        return;
      }
      const str = String(raw).trim();
      if (!str || IGNORED_MOOD_STATES.has(str.toLowerCase())) {
        return;
      }
      const direct = lookupCaseInsensitive(this._moodBadges, str);
      if (direct) {
        pushBadge(direct);
        return;
      }
      if (str.includes(",")) {
        for (const token of str.split(",")) {
          const trimmed = token.trim();
          if (!trimmed || IGNORED_MOOD_STATES.has(trimmed.toLowerCase())) {
            continue;
          }
          const matched = lookupCaseInsensitive(this._moodBadges, trimmed);
          if (matched) {
            pushBadge(matched);
          }
        }
      }
    };

    if (cfg.mood_entity && hass?.states) {
      const moodObj = hass.states[cfg.mood_entity];
      if (moodObj) {
        collectFromMoodState(moodObj.state);
      }
    }

    if (cfg.status_entities.length > 0 && hass?.states) {
      for (const item of cfg.status_entities) {
        if (typeof item === "string") {
          const obj = hass.states[item.trim()];
          if (obj) {
            collectFromMoodState(obj.state);
          }
        } else if (item && typeof item === "object" && typeof item.entity === "string") {
          const obj = hass.states[item.entity.trim()];
          if (!obj) {
            continue;
          }
          const val = String(obj.state ?? "");
          if (typeof item.badge === "string" && item.badge.trim()) {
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
          } else {
            collectFromMoodState(val);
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
    if (!this._config || this._config.tap_action?.action === "none") {
      return;
    }
    event.stopPropagation();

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
    if (!this._config || this._config.tap_action?.action === "none") {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this._handleTap(event);
    }
  }
}

if (!customElements.get(CARD_TYPE)) {
  customElements.define(CARD_TYPE, FaceIfCard);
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
