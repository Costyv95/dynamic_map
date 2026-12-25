import { shortcutFrame, writeFrame, isUpright } from './ShortcutGeometry.js';
import { drawnKind } from './ObjectKinds.js';

/**
 * Objects that belong together: a part names what it is a part of (`part_of`),
 * and goes where that goes. objects.py has the same rules for the agents and
 * the scan; tests/fixtures/object_ops.json holds both to them.
 */

/** `ids` with all their parts, and the parts' parts. */
export function withParts(objects, ids) {
    const all = new Set(ids);
    for (let before = -1; before !== all.size;) {
        before = all.size;
        objects.forEach(o => { if (all.has(o.part_of)) all.add(o.id); });
    }
    return all;
}

/** Turn objects by `degrees` (clockwise) as one, around the middle of what they cover. A badge that stays upright only moves. */
export function turnTogether(objects, degrees, opts) {
    const frames = objects.map(o => ({ o, f: shortcutFrame(o, { ...opts, mode: opts.mode === 'both' ? 'horizontal' : opts.mode }) }));
    const mid = (key) => (Math.min(...frames.map(({ f }) => f[key])) + Math.max(...frames.map(({ f }) => f[key]))) / 2;
    const cx = mid('x'), cy = mid('y'), a = degrees * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    frames.forEach(({ o, f }) => {
        const dx = f.x - cx, dy = f.y - cy, turns = !!drawnKind(o) || !isUpright(o);
        writeFrame(o, { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos, ...(turns ? { rotation: (((f.rotation + degrees) % 360) + 360) % 360 } : {}) }, opts);
    });
}
