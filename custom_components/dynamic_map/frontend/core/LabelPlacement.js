import { MapGeometry } from '../shared/MapGeometry.js';

/**
 * Where a room's name goes on a drawn map: the spot inside the room that
 * covers the fewest devices, then the least furniture, then lies nearest the
 * middle. Everything is in one space where text is upright (the view), rects
 * are { x, y, w, h } from their top left. Pure, so the same floor always reads
 * the same.
 */
const STEPS = 14;

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
    * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

const inside = (polygon, r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]
    .every(p => MapGeometry.isPointInPolygon(p, polygon));

/** Centre [x, y] for a w x h label; `obstacles` are rects with a `cost` per covered area. */
export function placeLabel(polygon, w, h, obstacles) {
    const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
    const box = { x: Math.min(...xs), y: Math.min(...ys) };
    box.w = Math.max(...xs) - box.x; box.h = Math.max(...ys) - box.y;
    const mid = [box.x + box.w / 2, box.y + box.h / 2];
    const near = obstacles.filter(o => overlap(o, box) > 0);
    let best = null;
    for (let i = 0; i <= STEPS; i++) {
        for (let j = 0; j <= STEPS; j++) {
            const x = box.x + w / 2 + (box.w - w) * i / STEPS, y = box.y + h / 2 + (box.h - h) * j / STEPS;
            const rect = { x: x - w / 2, y: y - h / 2, w, h };
            const off = Math.hypot((x - mid[0]) / (box.w || 1), (y - mid[1]) / (box.h || 1));
            const covered = near.reduce((sum, o) => sum + overlap(rect, o) * o.cost, 0) / (w * h);
            const score = covered + off * 0.4 + (inside(polygon, rect) ? 0 : 3);
            if (!best || score < best.score) best = { score, x, y };
        }
    }
    return box.w > w && box.h > h ? [best.x, best.y] : mid;
}
