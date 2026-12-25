import { badgeRadius, uprightTransform } from './RoomAlerts.js';
import { canEdit } from './Editing.js';
import { withParts } from '../shared/ObjectParts.js';
import { setHass } from '../shared/HassApi.js';
import { readHouseFile, saveHouseFiles } from '../shared/HouseFiles.js';
import { shortcutFrame } from '../shared/ShortcutGeometry.js';

/**
 * Things an agent or a scan put on the map and nobody agreed to yet (#7745): a
 * dashed outline for everybody, and for a person who may edit a "?" on its
 * corner that asks whether it is there: Keep, or Remove (which takes it off again).
 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const WHO = { agent: 'Added by an assistant', scan: 'Found by the scan' };
const LEAST = 1.6;   // an outline is at least this many badge radii wide

const svg = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
};

function mark(host, sc, r, upright) {
    const f = shortcutFrame(sc, { mode: host.activeMode, imgW: host.imgW, imgH: host.imgH, hass: host._hass });
    const w = Math.max(f.w, LEAST * r) + r * 0.6, h = Math.max(f.h, LEAST * r) + r * 0.6;
    const g = svg('g', { class: 'dm-unconfirmed', transform: `translate(${f.x.toFixed(1)}, ${f.y.toFixed(1)})` });
    g.append(svg('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: r * 0.4, transform: `rotate(${f.rotation || 0})` }));
    if (!canEdit(host)) return g;
    const a = (f.rotation || 0) * Math.PI / 180, x = w / 2 * Math.cos(a) + h / 2 * Math.sin(a), y = w / 2 * Math.sin(a) - h / 2 * Math.cos(a);
    const chip = svg('g', { class: 'dm-unconfirmed-ask', role: 'button', tabindex: 0, 'aria-label': `${sc.name}: is it there?`, transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)})${upright}` });
    const text = svg('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': r * 1.3 });
    text.textContent = '?';
    chip.append(svg('circle', { class: 'dm-tap', r: r * 1.8 }), svg('circle', { r }), text);
    const open = (e) => { e.stopPropagation(); ask(host, sc); };
    chip.addEventListener('click', open);
    chip.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
    g.append(chip);
    return g;
}

/** Draw the marks again when the things, the way the map is held or the right to edit changed. */
export function updateUnconfirmed(host) {
    if (!host.mapRoot) return;
    const open = (host.shortcuts || []).filter(sc => sc.unconfirmed), r = badgeRadius(host), upright = uprightTransform(host);
    const now = `${canEdit(host)}|${upright}|${host.activeMode}|${r.toFixed(1)}|${open.map(sc => JSON.stringify([sc.id, sc.name, sc.position, sc.rotation, sc.scaleX, sc.scaleY])).join()}`;
    if (host._unconfirmed?.root === host.mapRoot && host._unconfirmed.now === now) return;
    if (host._unconfirmed && host._unconfirmed.root !== host.mapRoot) close(host);   // another floor, or drawn anew
    host._unconfirmed?.layer.remove();
    const layer = svg('g', { class: 'dm-unconfirmed-layer' });
    layer.append(...open.map(sc => mark(host, sc, r, upright)));
    host.mapRoot.append(layer);
    host._unconfirmed = { root: host.mapRoot, layer, now };
    if (host._asking && !open.some(sc => sc.id === host._asking.id)) close(host);
}

function close(host) {
    host._asking?.el.remove();
    host._asking = null;
}

/** "Floor lamp: is it there?" over the foot of the map. */
function ask(host, sc) {
    close(host);
    const el = document.createElement('div');
    el.className = 'dm-ask';
    el.setAttribute('role', 'dialog');
    const words = document.createElement('div'), name = document.createElement('strong'), said = document.createElement('span');
    name.textContent = sc.name || 'New thing';
    said.textContent = `${WHO[sc.source] || 'New'}. Is it there?`;
    words.append(name, said);
    const button = (label, cls, run) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = cls; b.textContent = label;
        b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
        return b;
    };
    const buttons = [button('Remove', 'dm-ask-no', () => settle(false)), button('Keep', 'dm-ask-yes', () => settle(true))];
    async function settle(keep) {
        buttons.forEach(b => { b.disabled = true; });
        said.textContent = host._hass.saveHint ?? 'Saving…';
        try {
            await answer(host, sc.id, keep);
            close(host);
            host.loadData();
        } catch (err) {
            said.textContent = `Not saved: ${err.message}`;
            buttons.forEach(b => { b.disabled = false; });
        }
    }
    el.append(words, ...buttons, button('✕', 'dm-ask-close', () => close(host)));
    el.lastChild.setAttribute('aria-label', 'Close');
    host.frame.stage.append(el);
    host._asking = { id: sc.id, el };
    buttons[1].focus({ preventScroll: true });
}

/** Keep it as a person's own from now on, or take it off with its parts; the same save as the editor's. */
export async function answer(host, id, keep) {
    const file = `shortcuts_floor${host.activeFloor}.json`;
    setHass(host._hass);
    const things = await readHouseFile(file) || [];
    if (!things.some(o => o.id === id)) return;
    const gone = keep ? new Set() : withParts(things, [id]);
    await saveHouseFiles({ [file]: things.filter(o => !gone.has(o.id)).map(o => {
        if (o.id !== id) return o;
        const { unconfirmed, ...sure } = o;
        return sure;
    }) });
}
