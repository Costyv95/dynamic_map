/**
 * The card's frame, the same for every look and host: one row on top, the map,
 * one foot. The controls sit beside the map, never on it, so no room is covered.
 *
 *   top    [floors] ........ [outside] [tools: search, menu]
 *   stage  the map; what floats (room panel, menus) is placed over it
 *   foot   [modes] ......... [actions]     narrow cards: actions above modes
 *
 * Each control fills its own slot of `host.frame`. The rows keep their height
 * while they are empty (ChromeStyles.js), so the map never jumps when one fills.
 */
const SLOTS = { top: ['floors', 'outside', 'tools'], foot: ['modes', 'actions'] };

function row(name, frame) {
    const el = document.createElement('div');
    el.className = `dm-${name}`;
    for (const slot of SLOTS[name]) {
        frame[slot] = document.createElement('div');
        frame[slot].className = `dm-slot-${slot}`;
        el.appendChild(frame[slot]);
    }
    return el;
}

export function buildFrame(host) {
    const frame = { stage: document.createElement('div') };
    frame.stage.className = 'dm-stage';
    host.renderRoot.replaceChildren(row('top', frame), frame.stage, row('foot', frame));
    host.frame = frame;
}

/** The map's own rectangle on screen; the card's while it has no size yet. */
export function stageRect(host) {
    const own = host.frame && host.frame.stage.getBoundingClientRect();
    return own && own.width > 0 && own.height > 0 ? own : host.getBoundingClientRect();
}

/** Put a mode's own control in the foot: it shows only while the map is in that mode. */
export function addAction(host, mode, el) {
    el.dataset.mode = mode;
    host.frame.actions.appendChild(el);
}
