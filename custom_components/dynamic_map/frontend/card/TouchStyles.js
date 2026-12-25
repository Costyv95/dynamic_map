/**
 * Touch screens (wall tablet, phone): every control grows to the --dm-tap
 * target (44px under a coarse pointer), and the long-press menu becomes a
 * bottom sheet on narrow cards. Desktop layout is untouched. Appended to
 * CARD_STYLES.
 */
export const TOUCH_STYLES = `
    .dm-render-root { -webkit-tap-highlight-color: transparent; }
    /* The map owns its gestures (core/Camera.js): one finger pans, two pinch; the browser would cancel them to scroll. */
    .dm-stage > svg { touch-action: none; }
    @media (pointer: coarse) {
        .dm-focus-pill { min-height: var(--dm-tap); box-sizing: border-box; }
        .dm-focus-pill .dm-pill-x { width: 32px; height: 32px; }
        .dm-search input { font-size: 16px; padding: 14px 16px; }
        .dm-search-row { min-height: var(--dm-tap); }
        .dm-rp-close { width: var(--dm-tap); height: var(--dm-tap); }
        .dm-rp-row { min-height: var(--dm-tap); font-size: 14px; }
        .dm-rp-scene, .dm-rp-btn, .dm-rp-alloff { min-height: var(--dm-tap); padding: 0 16px; font-size: var(--dm-font-size); }
        .dm-rp-stepper { gap: 8px; }
        .dm-rp-stepper button { width: var(--dm-tap); height: var(--dm-tap); font-size: 18px; }
        .dm-rp-switch { width: 46px; height: 28px; }
        .dm-rp-thumb { width: 24px; height: 24px; }
        .dm-rp-row.dm-on .dm-rp-thumb { left: 20px; }
        .dm-rp-slider { height: 32px; }
        .dm-rp-handle { width: 56px; height: 6px; margin-top: 10px; }
        .dm-ov-btn, .dm-ov-toggle, .dm-rs-btn, .dm-rs-select { min-height: var(--dm-tap); }
        .dm-ov-switch { width: 46px; height: 28px; }
        .dm-ov-switch .dm-ov-thumb { width: 24px; height: 24px; }
        .dm-ov-switch.dm-on .dm-ov-thumb { left: 20px; }
        .dm-ov-range { height: 32px; }
        .dm-ov-range.dm-ov-warmth { height: 12px; margin: 10px 0; }
        .dm-ov-warmth::-webkit-slider-thumb { width: 28px; height: 28px; }
    }
    /* Narrow cards: the long-press menu docks to the bottom edge like the room panel. */
    .dm-render-root.dm-narrow .dm-overlay.dm-sheet {
        left: 8px !important; right: 8px; top: auto !important; bottom: 8px; transform: none !important;
        max-width: none; width: auto; max-height: 60%; overflow-y: auto;
        border-radius: var(--dm-radius-lg); animation: dm-sheet-in 0.22s var(--dm-ease);
    }
    .dm-render-root.dm-narrow .dm-overlay.dm-sheet.dm-visual {
        left: 50% !important; right: auto; transform: translateX(-50%) !important; animation: none;
    }
    @keyframes dm-sheet-in { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }
    @media (prefers-reduced-motion: reduce) {
        .dm-render-root * { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
    }
`;
