/**
 * The frame round the map and the controls in it (Frame.js): flat, in the
 * host's surface and text colours, so it takes on any theme. Every control is at
 * least 44 px. Appended to CARD_STYLES.
 */
export const CHROME_STYLES = `
    .dm-render-root { --dm-top-h: 60px; --dm-foot-h: 60px; --dm-control: 44px; display: flex; flex-direction: column; }
    .dm-stage { position: relative; flex: 1; min-height: 0; overflow: hidden; background: var(--dm-stage, none); }
    .dm-top, .dm-foot {
        position: relative; z-index: 11; flex: none; box-sizing: border-box; display: flex; align-items: center; gap: 12px;
        padding: 0 14px; background: var(--dm-surface); color: var(--dm-text); font-size: var(--dm-font-size);
    }
    .dm-top { height: var(--dm-top-h); }
    .dm-foot { height: var(--dm-foot-h); justify-content: space-between; }
    .dm-slot-floors, .dm-slot-tools, .dm-slot-modes { flex: none; display: flex; align-items: center; }
    .dm-slot-outside, .dm-slot-actions { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: flex-end; }
    .dm-slot-actions { gap: 14px; }
    :where(.dm-top, .dm-foot, .dm-menu) button { font: inherit; color: inherit; border: none; background: none; cursor: pointer; border-radius: var(--dm-radius-md); }
    .dm-render-root :is(.dm-top, .dm-foot, .dm-menu) :is(button, .dm-seg)[hidden] { display: none; }
    .dm-render-root :is(.dm-top, .dm-foot, .dm-menu) button:focus-visible { outline: 2px solid var(--dm-accent); outline-offset: -2px; }
    .dm-icon { flex: none; display: block; }

    /* One of a few: floors, modes, looks, people. */
    .dm-seg { display: flex; align-items: center; gap: 2px; }
    .dm-render-root .dm-seg .dm-seg-btn {
        display: inline-flex; align-items: center; justify-content: center; gap: 8px; box-sizing: border-box; min-width: var(--dm-control); height: var(--dm-control);
        padding: 0 14px; font-weight: 600; color: var(--dm-muted); white-space: nowrap; transition: background var(--dm-duration) var(--dm-ease);
    }
    .dm-render-root .dm-seg .dm-seg-btn[aria-pressed="true"], .dm-render-root .dm-seg .dm-seg-btn[aria-checked="true"] { background: var(--dm-fill); color: var(--dm-text); font-weight: 700; }
    .dm-floors .dm-seg-btn:not([aria-pressed="true"]) .dm-floor-word, .dm-narrow .dm-floor-word { display: none; }
    .dm-floor-word { white-space: pre; }
    .dm-render-root :is(.dm-floors, .dm-chores-who) .dm-seg-btn { gap: 0; }
    .dm-count { color: var(--dm-danger); font-weight: 700; font-variant-numeric: tabular-nums; white-space: pre; }
    .dm-tool { width: var(--dm-control); height: var(--dm-control); padding: 0; display: grid; place-items: center; }

    /* Outside: items that do not fit wrap onto a line that is cut off (hiddenReadings puts them in the menu). */
    .dm-outside-bar { display: flex; flex-wrap: wrap; justify-content: flex-end; min-width: 0; height: var(--dm-control); overflow: clip; }
    .dm-outside-item { display: flex; align-items: center; gap: 6px; box-sizing: border-box; min-width: var(--dm-control); max-width: 100%; height: var(--dm-control); padding: 0 8px; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .dm-outside-item > [hidden] { display: none; }
    .dm-outside-label { order: -1; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--dm-muted); }
    .dm-oi-text { font-weight: 600; }
    .dm-weather .dm-oi-text { font-size: 1.4em; font-weight: 700; }
    .dm-weather .dm-outside-label { order: 1; }
    .dm-outside-item.dm-unavailable { opacity: 0.45; }

    /* The foot's right side: what the mode it belongs to can do. */
    ${['lights', 'climate', 'chores'].map(mode => `.dm-render-root:not([data-mode="${mode}"]) .dm-slot-actions > [data-mode="${mode}"]`).join(', ')} { display: none; }
    .dm-quick-actions { display: flex; align-items: center; gap: 6px; flex: 0 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: none; }
    .dm-render-root .dm-quick-actions .dm-quick-chip { flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: var(--dm-control); padding: 0 16px; background: var(--dm-fill); font-weight: 600; white-space: nowrap; }
    .dm-render-root .dm-quick-actions .dm-quick-chip.dm-main { background: var(--dm-text); color: var(--dm-surface); font-weight: 700; }
    .dm-render-root .dm-quick-actions .dm-quick-chip.dm-on { background: var(--dm-accent); color: var(--dm-on-accent); }
    .dm-render-root .dm-quick-actions .dm-quick-chip.dm-armed { background: var(--dm-danger); color: var(--dm-surface); }
    .dm-quick-chip:active, .dm-quick-chip.dm-fired { transform: scale(0.97); }
    .dm-quick-chip.dm-unavailable { opacity: 0.45; }
    .dm-alert-legend { display: flex; align-items: center; gap: 12px; min-width: 0; min-height: var(--dm-control); padding: 0 8px; font-weight: 600; overflow: hidden; }
    .dm-render-root .dm-foot .dm-alert-legend { color: var(--dm-muted); }
    .dm-al-item { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
    .dm-al-dot { flex: none; width: 9px; height: 9px; border-radius: 50%; }

    .dm-menu {
        position: absolute; z-index: 35; top: calc(var(--dm-top-h) - 4px); right: 10px; box-sizing: border-box; width: min(320px, calc(100% - 20px)); max-height: calc(100% - var(--dm-top-h) - 8px); overflow-y: auto; overscroll-behavior: contain;
        display: flex; flex-direction: column; padding: 8px; background: var(--dm-surface); color: var(--dm-text); border: 1px solid var(--dm-glass-border); border-radius: var(--dm-radius-lg);
        box-shadow: var(--dm-shadow); font-size: var(--dm-font-size);
    }
    .dm-menu-head, .dm-menu-scrim { display: none; }
    .dm-menu-row { display: flex; align-items: center; gap: 14px; flex: none; width: 100%; min-height: 48px; padding: 0 10px; font-weight: 600; text-align: left; }
    .dm-render-root .dm-menu .dm-menu-row.dm-failed { color: var(--dm-danger); }
    .dm-menu-choice { display: flex; flex-direction: column; gap: 6px; padding: 10px; }
    .dm-menu :is(.dm-menu-choice, .dm-menu-readings) > span { color: var(--dm-muted); font-size: 13px; font-weight: 600; }
    .dm-menu-row + .dm-menu-choice { border-top: 1px solid var(--dm-glass-border); margin-top: 6px; padding-top: 14px; }
    .dm-menu-choice .dm-seg { gap: 0; padding: 3px; border-radius: calc(var(--dm-radius-md) + 3px); background: var(--dm-fill); }
    .dm-render-root .dm-menu-choice .dm-seg-btn { flex: 1 1 auto; min-width: 0; padding: 0 8px; }
    .dm-render-root .dm-menu-choice .dm-seg-btn[aria-pressed="true"] { background: var(--dm-surface); box-shadow: 0 1px 2px rgb(0 0 0 / 16%); }
    .dm-menu-readings { border-top: 1px solid var(--dm-glass-border); margin-top: 6px; padding-top: 12px; }
    .dm-menu-readings > span { display: block; padding: 0 10px 2px; }
    .dm-menu-readings .dm-menu-row { justify-content: space-between; min-height: var(--dm-control); }
    .dm-menu-readings .dm-menu-row span:first-child { font-weight: 500; }
    .dm-menu-readings .dm-menu-row span:last-child { font-variant-numeric: tabular-nums; }

    /* Narrow cards (phones, the wall tablet held upright): the actions get a line of their own above the modes. */
    .dm-render-root.dm-narrow { --dm-top-h: 56px; --dm-foot-h: 112px; }
    .dm-narrow .dm-top { padding: 0 6px; gap: 4px; }
    .dm-narrow .dm-foot { flex-direction: column-reverse; align-items: stretch; justify-content: flex-start; gap: 4px; padding: 4px 8px; }
    .dm-narrow :is(.dm-slot-modes, .dm-modes) { width: 100%; }
    .dm-narrow .dm-modes { max-width: 480px; margin: 0 auto; }
    .dm-render-root.dm-narrow .dm-modes .dm-seg-btn { flex: 1; height: 56px; flex-direction: column; gap: 2px; }
    .dm-narrow .dm-slot-actions { flex: none; height: var(--dm-control); gap: 8px; }
    .dm-narrow .dm-slot-actions > :is(.dm-alert-legend, .dm-chores-legend) { margin-right: auto; }
    /* and the menu comes up from the foot, where the thumb is. */
    .dm-narrow .dm-menu-scrim { display: block; position: absolute; inset: 0; z-index: 34; background: rgb(0 0 0 / 36%); }
    .dm-render-root.dm-narrow .dm-menu {
        inset: auto 0 0; margin: 0 auto; width: min(560px, 100%); max-height: 88%; padding: 6px 10px calc(14px + env(safe-area-inset-bottom)); border-width: 0;
        border-radius: var(--dm-radius-lg) var(--dm-radius-lg) 0 0; animation: dm-sheet-in 0.22s var(--dm-ease);
    }
    .dm-narrow .dm-menu-head { display: flex; flex: none; align-items: center; justify-content: space-between; padding-left: 10px; font-size: 17px; font-weight: 700; }
    @media (max-width: 599px) {
        .dm-render-root .dm-outside-bar { column-gap: 12px; }
        .dm-render-root .dm-outside-item { padding: 0; gap: 5px; }
        .dm-outside-label { font-size: 0.92em; }
        .dm-whole { display: none; }
        .dm-narrow :is(.dm-slot-actions, .dm-chores-legend) { gap: 6px; }
        .dm-render-root.dm-narrow .dm-foot .dm-cl-floor { padding: 0 10px; }
        .dm-render-root .dm-floors .dm-seg-btn { padding: 0 8px; }
        .dm-render-root .dm-chores-who .dm-seg-btn span { display: none; }
    }
    @media (max-height: 480px) { .dm-render-root:not(.dm-narrow) { --dm-top-h: 48px; --dm-foot-h: 48px; } }
    @media (hover: hover) {
        .dm-render-root :is(.dm-top, .dm-foot, .dm-menu) :is(.dm-tool, .dm-outside-item, .dm-menu-row, .dm-seg-btn:not([aria-pressed="true"], [aria-checked="true"])):hover { background: var(--dm-hover); }
    }
`;
