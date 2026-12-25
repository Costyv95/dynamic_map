/**
 * The ways to draw the map, one list. A look is only drawing rules over the
 * same rooms, walls, furniture and devices; taps, chores, people and alerts do
 * not know about it. The person picks one on the map and each screen keeps its
 * own; `look` in the card's config is the first one shown.
 *
 * Rules (all optional; without them the map is drawn from its pictures):
 *   floor       the floor's grey, before the host's tone
 *   wall        { scale, color } of every wall; `scale` is also the windows'
 *   furniture   greys of the furniture (shared/Furniture.js)
 *   marks       devices are line icons of one size on screen (ShortcutMark.js),
 *               rooms are flat and lit by the lamps in them
 *   above       the floor's lit picture lies under all this (card/AboveLayer.js)
 *   instead     the look shown while the floor or the screen cannot have this one
 */
import { styleLook } from './DrawnMap.js';
import { canDrawAbove } from './AboveCanvas.js';
import { readColorToken, readFloorTone } from '../shared/Theme.js';

export const LOOKS = [
    { id: 'pictures', label: 'Pictures' },
    {
        id: 'drawing', label: 'Drawing', marks: true, floor: '#ffffff',
        wall: { scale: 0.62, color: '#000000' },
        furniture: { fill: '#ffffff', line: '#868686', soft: '#ebebeb' }
    },
    {
        id: 'above', label: 'From above', marks: true, above: true, instead: 'drawing',
        wall: { scale: 1 }, furniture: { fill: 'var(--dm-wall-window)', line: 'var(--dm-wall)' }
    }
];

const KEY = 'dm-look';
const byId = (id) => LOOKS.find(l => l.id === id);

/** This screen's own choice, or null (none yet, or the browser keeps nothing). */
function remembered() {
    try { return byId(localStorage.getItem(KEY)); } catch (e) { return null; }
}

export function currentLook(host) {
    return byId(host._lookId) || remembered() || byId(host.config && host.config.look) || LOOKS[0];
}

const FAINT_GLOW = 0.3;   // a theme that prints a lamp fainter than this has no light to show

/** Whether this screen and its theme can show lit pictures. */
export function canShowAbove(host) {
    const glow = host instanceof Element ? parseFloat(getComputedStyle(host).getPropertyValue('--dm-glow-opacity')) : 1;
    return !host._aboveFailed && canDrawAbove() && !(glow < FAINT_GLOW);
}

/** The look a floor is drawn in: the one picked, or its stand-in while the floor has no pictures (`above`). */
export function lookFor(host, above) {
    const look = currentLook(host);
    return look.above && !above ? byId(look.instead) : look;
}

export function chooseLook(host, id) {
    if (!byId(id) || currentLook(host).id === id) return;
    host._lookId = id;
    try { localStorage.setItem(KEY, id); } catch (e) { /* kept for this page only */ }
    host.loadData();
}

/** The floor's two colours: the host's, else (for a look that draws in ink) its surface and text. */
export function lookTone(host, look = currentLook(host)) {
    const tone = readFloorTone(host);
    if (tone || !look.marks || !(host instanceof Element)) return tone;
    const paper = readColorToken(host, '--dm-surface'), ink = readColorToken(host, '--dm-text');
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
    if (JSON.stringify(lookTone(host)) !== JSON.stringify(host.floorTone || null)) host.loadData();
    else if (host.look && host.look.marks) styleLook(host);   // the same floor under another text colour
}
