/** Card stylesheet: the rooms and what floats over them, on the tokens of shared/Theme.js. */
import { ROOM_PANEL_STYLES } from './RoomPanelStyles.js';
import { OVERLAY_STYLES } from './OverlayStyles.js';
import { TOUCH_STYLES } from './TouchStyles.js';
import { SEARCH_STYLES } from './SearchStyles.js';
import { CALIBRATE_STYLES } from './CalibrateStyles.js';
import { UNCONFIRMED_STYLES } from './UnconfirmedStyles.js';
import { LOOK_STYLES } from './LookStyles.js';
import { CHROME_STYLES } from './chrome/ChromeStyles.js';
import { MODE_STYLES } from './modes/ModeStyles.js';
import { THEME_TOKENS } from '../shared/Theme.js';

export const CARD_STYLES = `
    :host {
        display: block;
        width: 100%;
        height: 100%;
        min-height: 70vh; /* Fallback for non-panel views */
        position: relative;
        ${THEME_TOKENS}
        font-family: var(--dm-font);
    }
    @media (pointer: coarse) {
        :host { --dm-tap: 44px; }
    }
    .dm-render-root {
        position: absolute;
        inset: 0;
        background: var(--dm-surface);
        overflow: hidden;
    }
    .dm-focus-pill {
        position: absolute;
        top: calc(var(--dm-top-h) + 10px);
        left: 50%;
        transform: translate(-50%, -12px);
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px 8px 18px;
        background: var(--dm-glass);
        border: 1px solid var(--dm-glass-border);
        border-radius: var(--dm-radius-pill);
        box-shadow: var(--dm-shadow);
        backdrop-filter: var(--dm-blur); -webkit-backdrop-filter: var(--dm-blur);
        color: var(--dm-text);
        font-size: var(--dm-font-size);
        font-weight: 600;
        font-family: inherit;
        letter-spacing: 0.02em;
        cursor: pointer;
        z-index: 11;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.25s ease, transform 0.25s ease;
    }
    .dm-focus-pill.dm-visible {
        opacity: 1;
        pointer-events: auto;
        transform: translate(-50%, 0);
    }
    .dm-focus-pill .dm-pill-x {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        font-size: 12px;
        background: var(--dm-fill);
        transition: background var(--dm-duration) var(--dm-ease);
    }
    .dm-bg-image, .dm-bg-underlay, .dm-room-plate, .room-polygon { filter: var(--dm-floor-filter); }
    .dm-presence-dot :is(circle, text) { scale: var(--dm-pin-scale); }
    .dm-presence-dot circle { filter: var(--dm-pin-filter); }
    .dm-presence-dot text { filter: var(--dm-pin-ink-filter); }
    .dm-light-glow { opacity: var(--dm-glow-opacity); }
    .shortcut-group :is(text, line) { filter: var(--dm-reading-filter); }
    .shortcut-group image, .dm-oi-icon { filter: var(--dm-picture-filter); }
    .dm-decor-layer { filter: var(--dm-object-filter); }
    .dm-decor-layer.dm-toned { filter: none; }
    .room-polygon {
        cursor: pointer;
        stroke-linejoin: round;
        transition: fill 0.3s ease, stroke 0.3s ease, filter 0.3s ease, opacity 0.35s ease;
    }
    .room-polygon.dm-on { filter: drop-shadow(0 0 10px var(--dm-room-glow, transparent)); }
    .room-polygon.dm-selected { filter: drop-shadow(0 0 8px var(--dm-accent)); }
    .room-polygon.dm-dimmed { opacity: 0.4; }
    .room-label {
        pointer-events: none;
        user-select: none;
        letter-spacing: 0.01em;
        fill: var(--dm-room-label, var(--dm-room-label-auto, #0f172a)); fill-opacity: 0.82;
        paint-order: stroke; stroke-width: 4px; stroke-linejoin: round; stroke-opacity: 0.85;
        stroke: var(--dm-room-label-halo, var(--dm-room-label-halo-auto, #eeeeee));
        transition: opacity 0.35s ease;
    }
    .room-label.dm-dimmed { opacity: 0.35; }
    .dm-error { color: var(--dm-danger); padding: 20px; font-size: 14px; }
    .dm-room-alert circle { filter: drop-shadow(0 1px 2px rgba(0,0,0,0.35)); }
    /* Hover only where a pointer can hover, so touch never leaves rows stuck highlighted. */
    @media (hover: hover) {
        .dm-focus-pill:hover .dm-pill-x { background: var(--dm-fill-strong); }
        .room-polygon:hover:not(.dm-selected, .dm-on, .dm-lit) { filter: brightness(1.2); }
        .dm-search-row:hover { background: var(--dm-hover); }
        .dm-room-alert:hover circle { stroke-width: 3; }
    }
` + CHROME_STYLES + MODE_STYLES + ROOM_PANEL_STYLES + SEARCH_STYLES + CALIBRATE_STYLES + UNCONFIRMED_STYLES + OVERLAY_STYLES + LOOK_STYLES + TOUCH_STYLES;
