/** Climate and Chores on the map (MapModes.js): the rooms carry the colours, the devices step back. Appended to CARD_STYLES. */
export const MODE_STYLES = `
    .dm-room-badge { cursor: pointer; }
    .dm-room-badge circle { stroke: rgb(255 255 255 / 90%); filter: drop-shadow(0 1px 2px rgb(0 0 0 / 35%)); }
    .dm-room-badge text { pointer-events: none; }
    .dm-wash .shortcut-group { opacity: 0.18; pointer-events: none; transition: opacity var(--dm-duration) var(--dm-ease); }
    .dm-wash .dm-decor-layer .shortcut-group { opacity: 1; }
    .dm-wash[data-mode="climate"] .shortcut-group:is([data-domain="climate"], [data-domain="fan"], [data-domain="humidifier"]) { opacity: 1; pointer-events: auto; }
    .dm-wash :is(.dm-room-alerts, .dm-ambient-tint) { display: none; }
    /* The glow sets an inline display, so hide it by visibility. */
    .dm-wash .dm-light-glow { visibility: hidden; }
    .dm-temp-legend { color: var(--dm-muted); font-weight: 600; white-space: nowrap; }
    .dm-tl-scale { display: flex; align-items: center; gap: 8px; font-variant-numeric: tabular-nums; }
    .dm-tl-bar { width: 110px; height: 8px; border-radius: 4px; }
    .dm-temp-legend:not(.dm-empty) .dm-tl-none, .dm-temp-legend.dm-empty .dm-tl-scale { display: none; }
`;
