/**
 * The look of the map and its editor: every `--dm-*` token with its default,
 * declared once for both (card/CardStyles.js, dynamic-map-panel.js). Defaults
 * follow the Home Assistant theme; a host (Portal, the house app's page) sets
 * its own values on the element, which beats these :host values. THEME.md is
 * the list for hosts.
 */
import { parseColor } from './Color.js';

export const THEME_TOKENS = `
    --dm-accent: var(--primary-color, #0ea5e9);
    --dm-on-accent: #ffffff;
    --dm-surface: var(--card-background-color, #ffffff);
    --dm-text: var(--primary-text-color, #1e293b);
    --dm-muted: var(--secondary-text-color, #64748b);
    --dm-border: var(--divider-color, #e2e8f0);
    --dm-glass: color-mix(in srgb, var(--card-background-color, #ffffff) 72%, transparent);
    --dm-glass-strong: color-mix(in srgb, var(--card-background-color, #ffffff) 94%, transparent);
    --dm-glass-border: color-mix(in srgb, var(--divider-color, #94a3b8) 45%, transparent);
    --dm-blur: blur(14px) saturate(1.4);
    --dm-shadow: 0 8px 28px rgba(0, 0, 0, 0.18);
    --dm-hover: rgba(127, 127, 127, 0.14);
    --dm-fill: rgba(127, 127, 127, 0.16);
    --dm-fill-strong: rgba(127, 127, 127, 0.3);
    --dm-success: #10b981;
    --dm-warning: #d97706;
    --dm-danger: var(--error-color, #ef4444);
    --dm-info: #0ea5e9;
    --dm-radius-pill: 999px;
    --dm-radius-lg: 18px;
    --dm-radius-md: 12px;
    --dm-radius-sm: 8px;
    --dm-font: var(--primary-font-family, var(--paper-font-body1_-_font-family, Roboto, sans-serif));
    --dm-font-size: 13px;
    --dm-font-size-sm: 11px;
    --dm-ease: ease;
    --dm-duration: 0.2s;
    /* Smallest tap target; raised on touch screens below. */
    --dm-tap: 36px;
    /* Filter on the floor itself: its picture, the colour under it, and the 'fit' room plate
       (e.g. a dark host: invert(.9) hue-rotate(180deg)). */
    --dm-floor-filter: none;
    /* Filter on decor (furniture drawings). Device icons are left alone: their colours are state. */
    --dm-object-filter: none;
    /* The floor's own colours instead of a filter: white -> paper, black -> ink (FloorTone.js). */
    --dm-floor-paper: ;
    --dm-floor-ink: ;
    /* How the things on the floor are printed: a person's dot and its initial, a lamp's glow,
       a sensor's reading, a device's picture. */
    --dm-pin-scale: 1;
    --dm-pin-filter: none;
    --dm-pin-ink-filter: none;
    --dm-glow-opacity: 1;
    --dm-reading-filter: none;
    --dm-picture-filter: none;
    /* Long-press menus and the room-selection bar: a dark HUD by default. */
    --dm-hud-bg: rgba(15, 23, 42, 0.92);
    --dm-hud-text: #ffffff;
    --dm-hud-muted: #94a3b8;
    --dm-hud-border: rgba(255, 255, 255, 0.15);
    --dm-hud-fill: rgba(255, 255, 255, 0.1);
    --dm-hud-fill-strong: rgba(255, 255, 255, 0.2);
    --dm-hud-accent: #38bdf8;
    --dm-hud-shadow: 0 16px 36px rgba(0, 0, 0, 0.5);
`;

const resolved = new Map();   // a colour's text -> [r, g, b] | null

/** Any CSS colour the browser knows (color-mix(), oklch(), a name) as [r, g, b]: painted on one pixel. */
function paintColor(el, text) {
    const probe = document.createElement('i');
    probe.style.cssText = 'display: none';
    probe.style.color = text;
    if (!probe.style.color) return null;   // not a colour
    (el.shadowRoot || el).appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    const plain = parseColor(color);
    if (plain) return plain;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

/** A colour token of `el` as [r, g, b], or null when it is unset or no colour. */
export function readColorToken(el, name) {
    const text = getComputedStyle(el).getPropertyValue(name).trim();
    if (!text) return null;
    if (!resolved.has(text)) resolved.set(text, parseColor(text) || paintColor(el, text));
    return resolved.get(text);
}

/** The host's own floor colours, or null when it did not set both paper and ink. */
export function readFloorTone(el) {
    if (typeof Element === 'undefined' || !(el instanceof Element)) return null;
    const paper = readColorToken(el, '--dm-floor-paper'), ink = readColorToken(el, '--dm-floor-ink');
    return paper && ink ? { paper, ink } : null;
}

const CHECK_MS = 5000;

/**
 * Redraw when the host's theme gave the floor other colours (night falls, a
 * look is picked): the tone is baked into the drawing, everything else is CSS.
 * Called on every state change; it looks at most every few seconds.
 */
export function followFloorTone(host, now = Date.now()) {
    if (!host.isConnected || !host.svg || now - (host._toneCheckedAt || 0) < CHECK_MS) return;
    host._toneCheckedAt = now;
    if (JSON.stringify(readFloorTone(host)) !== JSON.stringify(host.floorTone || null)) host.loadData();
}
