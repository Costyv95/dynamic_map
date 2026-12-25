import { toneColor } from '../card/FloorTone.js';
import { roomOfBadge } from '../card/BadgeRoom.js';
import { MARK_R, isLamp, markEntity } from '../shortcuts/ShortcutMark.js';
import { estimateTextWidth } from '../shared/SensorPill.js';
import { contrast, contrastText, parseColor } from '../shared/Color.js';
import { readColorToken } from '../shared/Theme.js';
import { drawnKind } from '../shared/ObjectKinds.js';
import { shortcutFrame } from '../shared/ShortcutGeometry.js';
import { WALL_DEFAULT_THICKNESS } from '../shared/WallGeometry.js';
import { applyRoomLabel } from './RoomLabels.js';
import { placeLabel } from './LabelPlacement.js';
import { mapPointToView, viewPointToMap } from './Viewport.js';

/**
 * What a look with `marks` (core/Looks.js) adds to the scene: its colours as
 * CSS variables, rooms lit by their lamps, and marks and room names that keep
 * their size on screen. `host` is the card.
 */
const LABEL_PX = 14, DOT_PX = 17;
const PHONE_PX = 600, PHONE_SIZE = 0.87;
const ZOOM_GROWTH = 0.6;   // zoomed in 4x, a mark is 2.3x as big, not 4x

const drawn = (host) => !!(host.look && host.look.marks);

/** The theme's text colour where it reads on the floor (a theme may put a dark floor on a light page), else one that does. */
function inkOn(host, paper) {
    const text = readColorToken(host, '--dm-text'), floor = parseColor(paper);
    return text && floor && contrast(text, floor) < 4.5 ? contrastText(paper) : 'var(--dm-text)';
}

/** Name the look on the root and hand its colours to CSS (card/LookStyles.js). */
export function styleLook(host) {
    const root = host.renderRoot, on = drawn(host);
    root.classList.toggle('dm-drawn', on);
    root.classList.toggle('dm-above', on && !!host.look.above);
    if (!on) return;
    host._roomLamps = null;
    if (host.look.above) {   // its colours follow the daylight, not the theme (card/LookStyles.js)
        for (const name of ['--dm-paper', '--dm-ink']) root.style.removeProperty(name);
        return;
    }
    const paper = toneColor(host.floorTone, '#ffffff');
    root.style.setProperty('--dm-paper', paper);
    root.style.setProperty('--dm-ink', inkOn(host, paper));
    const dark = host.floorTone && host.floorTone.paper.reduce((a, b) => a + b) < 384;
    root.style.setProperty('--dm-lit-share', dark ? '20%' : '36%');
    // Rooms end at the wall as saved; a thinner wall leaves a gap the light must fill.
    const thick = (host.walls || []).reduce((m, w) => Math.max(m, Number(w.thickness) || WALL_DEFAULT_THICKNESS), 0);
    root.style.setProperty('--dm-lit-edge', (thick * (1 - host.look.wall.scale)).toFixed(1));
}

/** The lamps in a room, by where they stand on the map. */
function roomLamps(host, room) {
    if (!host._roomLamps) {
        host._roomLamps = new Map();
        (host.shortcuts || []).filter(isLamp).forEach(sc => {
            const r = roomOfBadge(host.rooms, sc), entity = markEntity(sc);
            if (r && entity) host._roomLamps.set(r.id, [...(host._roomLamps.get(r.id) || []), entity]);
        });
    }
    return host._roomLamps.get(room.id) || [];
}

/** Whether a drawn room is lit: a lamp in it is on. Other looks light a room by its own entity. */
export function roomIsLit(host, room, hass) {
    return drawn(host) && !!hass && !!hass.states
        && roomLamps(host, room).some(id => hass.states[id] && hass.states[id].state === 'on');
}

/** Which rooms are lit, to restyle only when that changed. */
export const litSignature = (host, hass) => drawn(host)
    ? (host.rooms || []).map(r => (roomIsLit(host, r, hass) ? 1 : 0)).join('') : '';

/** Map units per screen pixel, kept on the svg as `--dm-u` for the marks, names and people. */
export function sizeMarks(host) {
    if (!drawn(host) || !host.svg || !host.vb || !host._pxWidth) return;
    const rest = host.defaultVb.w / host._pxWidth * (host._pxWidth < PHONE_PX ? PHONE_SIZE : 1);
    const u = rest * Math.pow(host.vb.w / host.defaultVb.w, ZOOM_GROWTH);
    host.svg.style.setProperty('--dm-u', u.toFixed(4));
    host.svg.style.setProperty('--dm-dot', (DOT_PX * u / (host.imgW * 0.024)).toFixed(4));
    host._unit = rest;
}

/** Rect in the view of a box centred on a map point; a quarter turn swaps its sides. */
function viewRect(vp, x, y, w, h, turned, cost) {
    const p = mapPointToView(vp, x, y), [a, b] = turned ? [h, w] : [w, h];
    return { x: p.x - a / 2, y: p.y - b / 2, w: a, h: b, cost };
}

function obstacles(host, vp) {
    const u = host._unit;
    return (host.shortcuts || []).map(sc => {
        const cfg = sc.config || {};
        const f = shortcutFrame(sc, { mode: host.activeMode, imgW: host.imgW, imgH: host.imgH });
        if (!cfg.decor) {
            const w = sc.type === 'sensor' ? 60 * u : (MARK_R + 3) * 2 * u;
            return viewRect(vp, f.x, f.y, w, (MARK_R + 3) * 2 * u, false, 6);
        }
        const turned = Math.abs(Math.sin((f.rotation || 0) * Math.PI / 180)) > 0.7;
        return viewRect(vp, f.x, f.y, f.w, f.h, turned !== !!vp.isRotated, drawnKind(sc) === 'door' ? 0.5 : 1);
    });
}

/** Put every room's name on its free spot, in screen-sized letters. */
export function placeRoomNames(host) {
    if (!drawn(host) || !host.labelsLayer || !host._unit) return;
    const vp = host.viewport, u = host._unit, blocks = obstacles(host, vp);
    host.labelsLayer.querySelectorAll('.room-label').forEach(text => {
        const room = host.rooms.find(r => r.id === text.dataset.roomId);
        if (!room) return;
        const pts = room.polygon.map(p => {
            const v = mapPointToView(vp, p[0] / 100 * host.imgW, p[1] / 100 * host.imgH);
            return [v.x, v.y];
        });
        const span = (i) => Math.max(...pts.map(p => p[i])) - Math.min(...pts.map(p => p[i]));
        applyRoomLabel(text, room.name, span(0) / u, span(1) / u, LABEL_PX, 0, 0, host.svgNS);
        const size = Number(text.getAttribute('font-size')), lines = text.querySelectorAll('tspan');
        const words = lines.length ? [...lines].map(l => l.textContent) : [room.name];
        const w = Math.max(...words.map(s => estimateTextWidth(s, size))) * u, h = words.length * size * 1.3 * u;
        const [vx, vy] = placeLabel(pts, w, h, blocks);
        const at = viewPointToMap(vp, vx, vy);
        text.parentNode.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
    });
}
