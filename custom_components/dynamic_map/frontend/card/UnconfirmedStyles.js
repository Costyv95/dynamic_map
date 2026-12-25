/** Things nobody agreed to yet (Unconfirmed.js): the dashed outline, its "?" and the question over the foot of the map. */
export const UNCONFIRMED_STYLES = `
    .dm-unconfirmed rect { fill: color-mix(in srgb, var(--dm-accent) 12%, transparent); stroke: var(--dm-accent); stroke-width: 2px; stroke-dasharray: 6 4; vector-effect: non-scaling-stroke; pointer-events: none; }
    .dm-unconfirmed-ask { cursor: pointer; }
    .dm-unconfirmed-ask circle { fill: var(--dm-accent); stroke: var(--dm-surface); stroke-width: 2px; vector-effect: non-scaling-stroke; }
    .dm-unconfirmed-ask .dm-tap { fill: transparent; stroke: none; }
    .dm-unconfirmed-ask text { fill: var(--dm-on-accent); font-weight: 700; pointer-events: none; }
    .dm-unconfirmed-ask:focus-visible { outline: none; }
    .dm-unconfirmed-ask:focus-visible circle:not(.dm-tap) { stroke: var(--dm-text); stroke-width: 3px; }
    .dm-ask {
        position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 40; box-sizing: border-box;
        width: max-content; max-width: calc(100% - 20px); display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 16px;
        background: var(--dm-glass-strong); color: var(--dm-text); border: 1px solid var(--dm-glass-border); border-radius: var(--dm-radius-lg);
        box-shadow: var(--dm-shadow); backdrop-filter: var(--dm-blur); -webkit-backdrop-filter: var(--dm-blur); font-family: var(--dm-font); font-size: 14px;
    }
    .dm-ask > div { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; margin-right: 8px; overflow-wrap: anywhere; }
    .dm-ask span { color: var(--dm-muted); font-size: 13px; }
    .dm-ask button { flex: none; min-width: 44px; min-height: 44px; padding: 0 16px; border: 0; border-radius: var(--dm-radius-md); background: var(--dm-fill); color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
    .dm-ask .dm-ask-yes { background: var(--dm-accent); color: var(--dm-on-accent); }
    .dm-ask .dm-ask-close { padding: 0; background: none; color: var(--dm-muted); }
    .dm-ask button:disabled { opacity: 0.5; cursor: default; }
    .dm-ask button:focus-visible { outline: 2px solid var(--dm-text); outline-offset: 2px; }
`;
