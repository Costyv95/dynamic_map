import { computeSensorPill } from '../shared/SensorPill.js';
import { glyphFor } from '../shared/Glyphs.js';
import { isUnavailable } from './ShortcutAvailability.js';

/**
 * A device on a drawn map (core/Looks.js `marks`): one round line icon, or a
 * sensor's plain reading. Drawn in screen pixels under `--dm-u`, the map units
 * per pixel (core/DrawnMap.js), so it is as big on a phone as on the wall.
 * Colours are CSS (card/LookStyles.js) on the classes set here.
 */
export const MARK_R = 15;
const TAP_R = 26;   // at least 44 px across, on a phone too

const RESTING = ['off', 'standby', 'idle', 'paused', 'docked', 'closed', 'unavailable', 'unknown', ''];

/** A device that gives light: it lights its room (core/DrawnMap.js) and its mark is the lamp's colour. */
export function isLamp(sc) {
    const cfg = sc.config || {};
    if (cfg.decor || cfg.glow === false) return false;
    return cfg.glow === true || sc.type === 'light' || /^light\./.test(sc.entity_id || '');
}

export const markEntity = (sc) => sc.entity_id || (sc.config || {}).state_entity || null;

const isSensor = (sc) => sc.type === 'sensor' || !!((sc.config || {}).states || []).some(s => s.display_entity);

function el(host, tag, attrs, parent) {
    const node = document.createElementNS(host.svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent.appendChild(node);
    return node;
}

function build(host) {
    const g = host.contentGroup;
    g.classList.add('dm-mark');
    if (host.hitbox) { host.hitbox.setAttribute('r', TAP_R); host.hitbox.classList.add('dm-mark-hit'); }
    if (isSensor(host.sc)) return { text: el(host, 'text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g) };
    el(host, 'circle', { r: MARK_R }, g);
    const glyph = glyphFor(host.config.image || `obj_${host.sc.kind}`, markEntity(host.sc), isLamp(host.sc));
    el(host, 'path', { d: glyph.d, transform: 'translate(-9.6 -9.6) scale(.8)' }, g);
    el(host, 'line', { x1: -10, y1: 10, x2: 10, y2: -10, class: 'dm-mark-gone' }, g);
    return { glyph };
}

export function renderMark(host, hass) {
    const mark = host._mark = host._mark || build(host);
    const gone = isUnavailable(host, hass);
    const entity = markEntity(host.sc);
    const state = (entity && hass && hass.states && hass.states[entity] || {}).state || '';
    const active = !gone && !RESTING.includes(state);
    const lamp = mark.glyph && mark.glyph.lamp;
    const cls = host.contentGroup.classList;
    cls.toggle('dm-gone', gone);
    cls.toggle('dm-lamp-on', active && !!lamp);
    cls.toggle('dm-active', active && !lamp && state !== 'error');
    cls.toggle('dm-fault', state === 'error');
    if (mark.text) {
        mark.text.textContent = computeSensorPill({
            sc: host.sc, state: host.activeState, hass, displayOverride: host.displayOverride || null
        }).value.replace(/(\d\.\d)\d+/, '$1');
    }
}
