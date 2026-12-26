import { shortcutFrame } from './ShortcutGeometry.js';
import { drawnKind } from './ObjectKinds.js';

/**
 * Doors and windows as holes in the walls. A wall is saved unbroken; every look
 * (core/MapScene.js, render/model) cuts it where an opening is now, so moving,
 * adding or deleting a door is all there is to do. On the map a door is the square its
 * leaf swings in, with the opening along its lower edge; a window is the hole
 * itself (frontend/shared/Furniture.js). Sizes along the map are in map units,
 * heights in metres; `furniture_opts` of the piece may give `sill` and `head`.
 */
const HEIGHTS = { door: { sill: 0, head: 2.05 }, double_door: { sill: 0, head: 2.05 }, window: { sill: 0.9, head: 2.2 } };
const NEAR = 36;              // map units a door may be drawn beside its wall (about 25 cm)
const PARALLEL = 0.97;        // cosine of the angle between a door and its wall

const turned = ([x, y], degrees) => { const a = degrees * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };

/** Where a map object lies and which way it is turned, in map units. */
export function placed(sc, view) {
    const f = shortcutFrame(sc, view);
    return { sc, kind: drawnKind(sc), opts: sc.config?.furniture_opts || {}, x: f.x, y: f.y, w: f.w, d: f.h, turn: f.rotation || 0 };
}

/** The straight pieces of the walls: { wall, a, dir, length, thickness }. */
export function straights(walls) {
    return walls.flatMap(({ id, points, thickness }) => points.slice(1).map((b, i) => {
        const a = points[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return { wall: id, a, dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length], length, thickness };
    })).filter(s => s.length > 0);
}

/** Where a point lies seen along a straight: `t` along it, `off` beside it. */
export const along = ({ a, dir }, [x, y]) => ({ t: (x - a[0]) * dir[0] + (y - a[1]) * dir[1], off: Math.abs((y - a[1]) * dir[0] - (x - a[0]) * dir[1]) });

/** { frame, kind, at, dir, width, thickness, sill, head }: `at` is the middle, on the middle of the wall. */
export function findOpenings(plan) {
    const pieces = straights(plan.walls);
    return plan.frames.filter(f => HEIGHTS[f.kind]).map(frame => {
        const edge = turned([0, frame.kind === 'window' ? 0 : frame.d / 2], frame.turn), dir = turned([1, 0], frame.turn);
        const drawn = [frame.x + edge[0], frame.y + edge[1]];
        const walls = pieces.map(s => ({ s, ...along(s, drawn), same: Math.abs(s.dir[0] * dir[0] + s.dir[1] * dir[1]) }))
            .filter(({ s, t, off, same }) => same > PARALLEL && off < s.thickness / 2 + NEAR && t > -frame.w && t < s.length + frame.w)
            .map(w => ({ ...w, past: w.t < 0 || w.t > w.s.length }))
            .sort((p, q) => p.past - q.past || p.off - q.off);   // the wall it stands in before one that only runs in line with it
        const wall = walls[0];
        const at = wall ? [wall.s.a[0] + wall.s.dir[0] * wall.t, wall.s.a[1] + wall.s.dir[1] * wall.t] : drawn;
        const { sill, head } = { ...HEIGHTS[frame.kind], ...frame.opts };
        return { frame, kind: frame.kind, at, dir, width: frame.w, thickness: wall ? wall.s.thickness : frame.kind === 'window' ? frame.d : 18, sill, head };
    });
}

/** Where the openings go through a straight, as [from, to] along it. */
const holes = (straight, openings) => openings.filter(({ at, dir }) => along(straight, at).off <= straight.thickness / 2
    && Math.abs(straight.dir[0] * dir[0] + straight.dir[1] * dir[1]) >= PARALLEL).map(({ at, width }) => { const { t } = along(straight, at); return [t - width / 2, t + width / 2]; });

/** What is left of a straight, as [from, to] along it: its ends reach half a thickness further (the corners), the openings are cut out. */
export function standing(straight, openings) {
    const half = straight.thickness / 2;
    let left = [[-half, straight.length + half]];
    for (const [from, to] of holes(straight, openings)) {
        left = left.flatMap(([a, b]) => (to <= a || from >= b ? [[a, b]] : [[a, from], [to, b]].filter(([p, q]) => q - p > 0.5)));
    }
    return left;
}

/**
 * What is left of a wall as lines to stroke with butt ends: its corners stay
 * whole, its own ends reach half a thickness further, the openings are left out.
 */
export function wallLines(wall, openings) {
    const pieces = straights([wall]), half = wall.thickness / 2, lines = [];
    let line = [];
    const close = () => { if (line.length > 1) lines.push(line); line = []; };
    pieces.forEach((s, i) => {
        const point = (t) => [s.a[0] + s.dir[0] * t, s.a[1] + s.dir[1] * t];
        const start = i ? 0 : -half, end = s.length + (i === pieces.length - 1 ? half : 0);
        let at = start;
        if (!i) line = [point(start)];
        for (const [from, to] of holes(s, openings).sort((p, q) => p[0] - q[0])) {
            if (to <= at || from >= end) continue;
            if (from > at) line.push(point(from));
            close();
            at = Math.min(to, end);
            line = [point(at)];
        }
        if (end > at) line.push(point(end));
    });
    close();
    return lines;
}
