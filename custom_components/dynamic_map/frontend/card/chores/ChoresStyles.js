/** Chores mode: its legend, its marks on the furniture, its rows in the room panel — appended to ROOM_PANEL_STYLES. */
export const CHORES_STYLES = `
    .dm-chores-legend { display: flex; align-items: center; gap: 10px; min-width: 0; overflow-x: auto; scrollbar-width: none; font-weight: 600; color: var(--dm-muted); }
    .dm-chores-legend[hidden] { display: none; }
    .dm-cl-item > span:last-child::first-letter { text-transform: uppercase; }
    .dm-cl-item { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
    .dm-render-root .dm-foot .dm-cl-floor { min-height: var(--dm-control); padding: 0 12px; color: var(--dm-text); background: var(--dm-fill); }
    .dm-rp-subhead.dm-rp-link { cursor: pointer; text-decoration: underline dotted; text-underline-offset: 3px; }
    .dm-cl-dot { width: 9px; height: 9px; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(255,255,255,0.8); }
    /* Chore rows in the room panel. */
    .dm-chores-list { gap: 4px; }
    .dm-chore-row { display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: var(--dm-radius-md); background: var(--dm-fill); border-left: 3px solid var(--dm-success); }
    .dm-chore-row.dm-chore-overdue { border-left-color: var(--dm-danger); }
    .dm-chore-row.dm-chore-due { border-left-color: var(--dm-warning); }
    .dm-chore-main { display: flex; align-items: baseline; gap: 8px; }
    .dm-chore-title { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dm-chore-status { font-size: 12px; font-weight: 600; white-space: nowrap; color: var(--dm-muted); }
    .dm-chore-overdue .dm-chore-status { color: var(--dm-danger); }
    .dm-chore-due .dm-chore-status { color: var(--dm-warning); }
    .dm-chore-sub { font-size: 12px; color: var(--dm-muted); }
    .dm-chore-who { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
    .dm-chore-who:empty { display: none; }
    .dm-chore-done { min-height: var(--dm-tap, 32px); }
    .dm-chore-done:disabled { opacity: 0.55; cursor: default; }
    .dm-chore-done.dm-on { opacity: 1; background: var(--dm-success); color: white; }
    .dm-chore-error { font-size: 12px; color: var(--dm-danger); }
    /* Wide cards: the chores panel is a fixed column on the left; the camera frames the room beside it (RoomFocus).
       The doubled class outranks the phone-sheet rules, which also apply to the upright wall tablet. */
    .dm-render-root.dm-chores-dock .dm-room-panel.dm-room-panel {
        left: 0; top: var(--dm-top-h); bottom: var(--dm-foot-h); right: auto; width: var(--dm-dock-w, 300px); max-height: none;
        border-radius: 0; border-width: 0 1px 0 0; background: var(--dm-surface); backdrop-filter: none; -webkit-backdrop-filter: none;
        transform: translateX(-16px);
    }
    .dm-render-root.dm-chores-dock .dm-room-panel.dm-room-panel.dm-visible { transform: translateX(0); }
    .dm-render-root.dm-chores-dock .dm-rp-handle { display: none; }
    .dm-render-root.dm-chores-dock .dm-rp-head { padding-top: 12px; }
    .dm-render-root.dm-chores-dock .dm-chores-list { flex: 1; }
    /* ✓ on the furniture a chore is about (ChoreObjects). */
    .dm-chore-objects { display: none; }
    [data-mode="chores"] .dm-chore-objects { display: inline; }
    .dm-chore-obj { cursor: pointer; }
    .dm-chore-obj circle { filter: drop-shadow(0 1px 3px rgba(0,0,0,0.4)); transition: transform 0.15s; }
    .dm-chore-obj text { pointer-events: none; }
    .dm-chore-obj.dm-chore-ok { opacity: 0.85; }
    .dm-chore-obj.dm-busy { cursor: default; opacity: 0.7; }
`;
