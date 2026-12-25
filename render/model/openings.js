/**
 * Doors and windows as holes in the walls. On the map a door is the square its
 * leaf swings in, with the opening along its lower edge; a window is the hole
 * itself (frontend/shared/Furniture.js). Sizes along the map are in map units,
 * heights in metres; `furniture_opts` of the piece may give `sill` and `head`.
 */
const HEIGHTS = { door: { sill: 0, head: 2.05 }, double_door: { sill: 0, head: 2.05 }, window: { sill: 0.9, head: 2.2 } };
const NEAR_M = 0.25;          // how far beside a wall its door may be drawn
const PARALLEL = 0.97;        // cosine of the angle between a door and its wall

const turned = ([x, y], degrees) => { const a = degrees * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };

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
            .filter(({ s, t, off, same }) => same > PARALLEL && off < s.thickness / 2 + NEAR_M / plan.scale && t > -frame.w && t < s.length + frame.w)
            .sort((p, q) => p.off - q.off);
        const wall = walls[0];   // a hole left between two walls lies on the line of both
        const at = wall ? [wall.s.a[0] + wall.s.dir[0] * wall.t, wall.s.a[1] + wall.s.dir[1] * wall.t] : drawn;
        const { sill, head } = { ...HEIGHTS[frame.kind], ...frame.opts };
        return { frame, kind: frame.kind, at, dir, width: frame.w, thickness: wall ? wall.s.thickness : frame.kind === 'window' ? frame.d : 18, sill, head };
    });
}

/** What is left of a straight, as [from, to] along it: its ends reach half a thickness further (the corners), the openings are cut out. */
export function standing(straight, openings) {
    const half = straight.thickness / 2;
    let left = [[-half, straight.length + half]];
    for (const o of openings) {
        const { t, off } = along(straight, o.at), same = Math.abs(straight.dir[0] * o.dir[0] + straight.dir[1] * o.dir[1]);
        if (same < PARALLEL || off > half) continue;
        const from = t - o.width / 2, to = t + o.width / 2;
        left = left.flatMap(([a, b]) => (to <= a || from >= b ? [[a, b]] : [[a, from], [to, b]].filter(([p, q]) => q - p > 0.5)));
    }
    return left;
}
