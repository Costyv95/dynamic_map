import { el, section } from './dom.js';
import { SVG_NS } from '../../core/MapScene.js';
import { drawFurniture } from '../../shared/Furniture.js';
import { OBJECT_KINDS } from '../../shared/ObjectKinds.js';

const GROUPS = [['furniture', 'Furniture'], ['opening', 'Doors and windows']];
const COLORS = { fill: 'var(--dm-surface)', line: 'currentColor', soft: 'var(--dm-fill)', floor: 'var(--dm-surface)' };

/** A thing of this kind as the map draws it, at its usual proportions, in a box of `w` x `h` pixels. */
export function furniturePicture(kind, w = 64, h = 44) {
    const [kw, kd] = OBJECT_KINDS[kind].size, scale = Math.min((w - 4) / kw, (h - 4) / kd);
    const svg = document.createElementNS(SVG_NS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: `${-w / 2} ${-h / 2} ${w} ${h}`, width: w, height: h, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    svg.appendChild(drawFurniture(SVG_NS, { kind, width: kw * scale, height: kd * scale, colors: COLORS }));
    return svg;
}

/** Everything that can be put on the floor; a tap puts it in the middle of what is in sight. */
export function renderAddPanel({ app }) {
    return GROUPS.map(([group, title]) => section(title, el('div.dm-kinds', {}, Object.entries(OBJECT_KINDS).filter(([, k]) => k.group === group).map(([kind, { label }]) =>
        el('button.dm-kind', { type: 'button', onClick: () => app.addDecor(kind) }, furniturePicture(kind), el('span', {}, label)))), { key: `add-${group}` }));
}
