/** Room panel (glass sheet listing the area's devices) — appended to CARD_STYLES. */
import { CHORES_STYLES } from './chores/ChoresStyles.js';
export const ROOM_PANEL_STYLES = `
    /* Room panel: opens with a room's zoom, lists the area's devices. */
    .dm-room-panel {
        position: absolute; right: 14px; bottom: calc(var(--dm-foot-h) + 14px); width: min(300px, calc(100% - 28px)); max-height: min(60%, 420px);
        display: flex; flex-direction: column; background: var(--dm-surface); border: 1px solid var(--dm-glass-border);
        border-radius: var(--dm-radius-lg); box-shadow: var(--dm-shadow);
        color: var(--dm-text); font-size: var(--dm-font-size); z-index: 12; opacity: 0; pointer-events: none; transform: translateY(12px);
        transition: opacity 0.25s ease, transform 0.25s ease; overflow: hidden;
    }
    .dm-room-panel.dm-visible { opacity: 1; pointer-events: auto; transform: translateY(0); }
    .dm-rp-head { display: flex; flex: none; align-items: center; gap: 8px; padding: 6px 6px 6px 16px; border-bottom: 1px solid var(--dm-glass-border); }
    .dm-rp-title { font-size: 16px; font-weight: 700; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dm-rp-count { flex: 1; font-size: 13px; color: var(--dm-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .dm-rp-close { flex: none; display: grid; place-items: center; width: 40px; height: 40px; padding: 0; border: none; border-radius: var(--dm-radius-md); background: none; color: inherit; cursor: pointer; }
    .dm-rp-list { overflow-y: auto; padding: 6px; display: flex; flex-direction: column; gap: 2px; overscroll-behavior: contain; }
    .dm-rp-empty { padding: 14px 16px; color: var(--dm-muted); font-size: 13px; line-height: 1.4; }
    .dm-rp-row { display: flex; flex: none; align-items: center; gap: 12px; box-sizing: border-box; min-height: 44px; padding: 4px 10px; border-radius: var(--dm-radius-md); cursor: pointer; transition: background 0.15s; }
    .dm-rp-icon { flex: none; color: var(--dm-muted); }
    .dm-rp-row.dm-on .dm-rp-icon { color: var(--dm-accent); }
    .dm-rp-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dm-rp-value { color: var(--dm-muted); font-variant-numeric: tabular-nums; white-space: nowrap; font-size: 13px; }
    .dm-rp-row.dm-on .dm-rp-value { color: var(--dm-accent); font-weight: 600; }
    .dm-rp-row.dm-rp-unavailable { opacity: 0.55; }
    .dm-rp-trend { display: block; padding: 6px 16px 4px; color: var(--dm-accent); border-bottom: 1px solid var(--dm-glass-border); }
    .dm-rp-trend-head { display: flex; justify-content: space-between; align-items: baseline; min-height: 14px; }
    .dm-rp-trend svg { display: block; width: 100%; height: 34px; touch-action: none; cursor: crosshair; }
    .dm-rp-trend-label { font-size: var(--dm-font-size-sm); font-weight: 600; color: var(--dm-muted); white-space: nowrap; }
    .dm-rp-trend-readout { font-size: var(--dm-font-size-sm); font-weight: 700; color: var(--dm-accent); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .dm-rp-tick { stroke: var(--dm-glass-border); stroke-width: 1; stroke-dasharray: 2 3; }
    .dm-rp-cursor { stroke: var(--dm-accent); stroke-width: 1.2; }
    .dm-rp-axis { position: relative; height: 13px; margin-top: 2px; font-size: 10px; color: var(--dm-muted); font-variant-numeric: tabular-nums; }
    .dm-rp-axis span { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
    .dm-rp-axis span.dm-first { transform: none; }
    .dm-rp-axis span.dm-last { transform: translateX(-100%); }
    .dm-rp-scenes { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 10px 4px; }
    .dm-rp-scene { min-height: 36px; padding: 4px 14px; border: none; border-radius: var(--dm-radius-md); background: var(--dm-fill); color: inherit; cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; transition: background 0.2s, transform 0.15s; }
    .dm-rp-scene.dm-fired { background: var(--dm-accent); color: var(--dm-on-accent); transform: scale(0.96); }
    .dm-rp-row.dm-rp-dim { flex-wrap: wrap; row-gap: 0; padding-top: 8px; }
    .dm-rp-slider { -webkit-appearance: none; appearance: none; flex: 0 0 calc(100% - 34px); order: 10; box-sizing: border-box; margin: 0 0 0 34px; height: 32px; background: none; cursor: pointer; min-width: 0; touch-action: pan-y; }
    .dm-rp-slider::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(to right, var(--dm-accent) var(--level), var(--dm-fill-strong) var(--level)); }
    .dm-rp-slider::-moz-range-track { height: 6px; border-radius: 3px; background: linear-gradient(to right, var(--dm-accent) var(--level), var(--dm-fill-strong) var(--level)); }
    .dm-rp-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 22px; height: 22px; margin-top: -8px; border: none; border-radius: 50%; background: var(--dm-accent); box-shadow: 0 0 0 3px var(--dm-surface); }
    .dm-rp-slider::-moz-range-thumb { width: 22px; height: 22px; border: none; border-radius: 50%; background: var(--dm-accent); box-shadow: 0 0 0 3px var(--dm-surface); }
    .dm-rp-row:not(.dm-on) .dm-rp-slider::-webkit-slider-thumb { background: var(--dm-muted); }
    .dm-rp-alloff { flex: none; min-height: 36px; padding: 2px 14px; border: none; border-radius: var(--dm-radius-md); background: var(--dm-fill); color: inherit; cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; white-space: nowrap; }
    .dm-rp-alloff[hidden] { display: none; }
    .dm-rp-row.dm-rp-unavailable .dm-rp-value { font-weight: 400; }
    .dm-rp-switch { width: 34px; height: 20px; border-radius: var(--dm-radius-pill); background: var(--dm-fill-strong); position: relative; flex: none; transition: background 0.2s; }
    .dm-rp-row.dm-on .dm-rp-switch { background: var(--dm-accent); }
    .dm-rp-thumb { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--dm-on-accent); transition: left 0.2s; }
    .dm-rp-row.dm-on .dm-rp-thumb { left: 16px; }
    .dm-rp-btn { min-height: 36px; padding: 2px 14px; border: none; border-radius: var(--dm-radius-md); background: var(--dm-fill); color: inherit; cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; }
    .dm-rp-stepper { display: flex; gap: 4px; }
    .dm-rp-stepper button { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: none; border-radius: var(--dm-radius-md); background: var(--dm-fill); color: inherit; cursor: pointer; }
    /* Phone: a bottom sheet that leaves the room visible above it (38% of the card, all of the map expanded). */
    .dm-rp-handle { display: none; }
    .dm-render-root.dm-narrow .dm-room-panel { left: 0; right: 0; bottom: var(--dm-foot-h); width: auto; max-height: 38%; border-width: 1px 0; border-radius: var(--dm-radius-lg) var(--dm-radius-lg) 0 0; box-shadow: 0 -4px 20px rgb(0 0 0 / 14%); transform: translateY(24px); }
    .dm-render-root.dm-narrow .dm-room-panel.dm-visible { transform: translateY(0); }
    .dm-render-root.dm-narrow .dm-room-panel.dm-expanded { max-height: calc(100% - var(--dm-top-h) - var(--dm-foot-h) - 8px); }
    .dm-render-root.dm-narrow .dm-rp-handle { display: block; flex: none; height: 20px; margin-bottom: -8px; cursor: pointer; touch-action: none; }
    .dm-rp-handle::before { content: ''; display: block; width: 36px; height: 4px; margin: 8px auto 0; border-radius: 2px; background: var(--dm-fill-strong); }
    .dm-render-root.dm-narrow .dm-rp-scenes { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .dm-render-root.dm-narrow .dm-rp-scene { flex: none; }
    .dm-render-root.dm-room-panel-open .dm-focus-pill { opacity: 0; pointer-events: none; }
    /* Hover only where a pointer can hover, so touch never leaves rows stuck highlighted. */
    @media (hover: hover) {
        .dm-rp-row:hover { background: var(--dm-hover); }
        .dm-rp-scene:hover { background: var(--dm-fill-strong); }
        .dm-rp-alloff:hover { background: var(--dm-fill-strong); }
    }
    /* Attention rows (open doors, leaks, unavailable devices) at the top of the panel. */
    .dm-rp-attention { padding: 6px 6px 0; display: flex; flex-direction: column; gap: 2px; border-bottom: 1px solid var(--dm-glass-border); padding-bottom: 6px; }
    .dm-rp-subhead { padding: 6px 10px 2px; font-size: 13px; font-weight: 600; color: var(--dm-muted); }
    .dm-rp-alert .dm-rp-value { font-weight: 600; }
    .dm-rp-alert-open .dm-rp-value { color: var(--dm-warning); }
    .dm-rp-alert-danger .dm-rp-value { color: var(--dm-danger); }
    .dm-rp-alert-unavailable { opacity: 0.75; }
` + CHORES_STYLES;
