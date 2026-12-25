/**
 * A drawn map (core/Looks.js `marks`): colours of its device marks, lit rooms
 * and room names. `--dm-paper`, `--dm-ink`, `--dm-lit-share` and
 * `--dm-lit-edge` come from core/DrawnMap.js, `--dm-u` is the map units per screen pixel.
 */
export const LOOK_STYLES = `
    .dm-drawn .room-polygon, .dm-drawn .room-polygon.dm-selected { filter: none; }
    .dm-drawn .room-polygon.dm-lit {
        --dm-lit: color-mix(in srgb, var(--dm-lamp) calc(var(--dm-lit-share) * var(--dm-glow-opacity)), var(--dm-paper));   /* as much light as a glow has */
        fill: var(--dm-lit);
        stroke: var(--dm-lit);
        stroke-width: var(--dm-lit-edge);
    }
    .dm-drawn .dm-mark, .dm-drawn .dm-mark-hit, .dm-drawn .room-label { scale: var(--dm-u, 1); }
    .dm-drawn .room-label { font-weight: 700; fill: var(--dm-room-label, var(--dm-ink)); fill-opacity: 1; stroke-width: 3px; }
    .dm-drawn .dm-presence-dot :is(circle, text) { scale: calc(var(--dm-pin-scale) * var(--dm-dot, 1)); }
    .dm-mark circle { fill: var(--dm-paper); stroke: color-mix(in srgb, var(--dm-ink) 65%, var(--dm-paper)); stroke-width: 1.5; }
    .dm-mark :is(path, line) { fill: none; stroke: var(--dm-ink); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; filter: none; }
    .dm-mark path { stroke-width: 2.1; }
    .dm-drawn .dm-mark text { filter: none; }
    .dm-mark text { font-size: 14px; font-weight: 600; fill: color-mix(in srgb, var(--dm-ink) 78%, var(--dm-paper)); stroke: var(--dm-paper); stroke-width: 3px; paint-order: stroke; }
    .dm-mark .dm-mark-gone { display: none; }
    .dm-mark.dm-lamp-on circle { fill: var(--dm-lamp); stroke: var(--dm-lamp); }
    .dm-mark.dm-lamp-on path { stroke: var(--dm-on-lamp); }
    .dm-mark.dm-active circle { fill: var(--dm-ink); stroke: var(--dm-ink); }
    .dm-mark.dm-active path { stroke: var(--dm-paper); }
    .dm-mark.dm-fault circle { fill: var(--dm-danger); stroke: var(--dm-danger); }
    .dm-mark.dm-fault path { stroke: var(--dm-paper); }
    .dm-mark.dm-gone { opacity: 0.45; }
    .dm-mark.dm-gone .dm-mark-gone { display: inline; }

    /* From above: the lit picture under the map's walls, windows, marks and names. */
    .dm-above { --dm-paper: #ffffff; --dm-ink: #20272b; --dm-wall: #3b4247; --dm-wall-window: #dfe6ea; }
    .dm-above.dm-night { --dm-paper: #161b20; --dm-ink: #f1efea; --dm-wall: #06080a; --dm-wall-window: #1c262f; }
    .dm-above-picture { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; pointer-events: none; opacity: 0; transition: opacity 0.25s var(--dm-ease); }
    .dm-above-picture.dm-ready { opacity: 1; }
    .dm-above .dm-stage > svg { position: relative; }
    .dm-above .dm-room-plate, .dm-above .dm-furniture:not([data-kind="window"]) { display: none; }
    .dm-above .dm-walls path { stroke: var(--dm-wall); }
    .dm-above .room-label { fill: var(--dm-ink); stroke: var(--dm-paper); }
    .dm-above .room-polygon.dm-lit { fill: transparent; stroke: none; }
`;
