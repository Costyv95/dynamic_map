/**
 * A floor's files in metres: the one place that knows how the drawing's units
 * become a real house. The map is seen from above, so x stays x, the drawing's
 * y becomes z, and y is height above the floor.
 */
import { shortcutFrame } from '/fe/shared/ShortcutGeometry.js';
import { withFaces } from '/fe/shared/DeviceFace.js';
import { drawnKind } from '/fe/shared/ObjectKinds.js';
import { platePad } from '/fe/shared/FloorPlan.js';
import { WALL_DEFAULT_THICKNESS } from '/fe/shared/WallGeometry.js';

const DOOR_M = 0.96;        // a door with its frame
const DEFAULT_SCALE = 0.0085;
const EDGE = 26;            // map units of nothing around the house, so its edge is never cut

const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];

/** Metres per map unit: the floor's own number, else what makes its doors as wide as doors are. */
export function metresPerUnit(config, frames) {
    if (Number(config.metres_per_unit) > 0) return Number(config.metres_per_unit);
    const doors = frames.filter(f => f.kind === 'door').map(f => f.w);
    return doors.length ? DOOR_M / median(doors) : DEFAULT_SCALE;
}

const span = (list) => Math.max(...list) - Math.min(...list);

/** An upright badge is saved for how the map is held; this is the way that needs no turning (core/Viewport.js: by the rooms, not the canvas). */
export const flatMode = (points) => (span(points.map(p => p[0])) > span(points.map(p => p[1])) ? 'horizontal' : 'vertical');

export function readPlan({ config, rooms, shortcuts }) {
    const { w: W, h: H } = config.canvas, pt = ([x, y]) => [x / 100 * W, y / 100 * H];
    const polygons = rooms.map(r => ({ room: r, points: r.polygon.map(pt) })), mode = flatMode(polygons.flatMap(p => p.points));
    const frame = (sc) => {
        const f = shortcutFrame(sc, { mode, imgW: W, imgH: H });
        return { sc, kind: drawnKind(sc), opts: sc.config?.furniture_opts || {}, x: f.x, y: f.y, w: f.w, d: f.h, turn: f.rotation || 0 };
    };
    const frames = withFaces(shortcuts).map(frame), scale = metresPerUnit(config, frames), pad = platePad(config.walls, W, H);
    const walls = (config.walls || []).map(w => ({ id: w.id, points: w.points.map(pt), thickness: Number(w.thickness) || WALL_DEFAULT_THICKNESS }));
    const xs = polygons.flatMap(p => p.points.map(q => q[0])), ys = polygons.flatMap(p => p.points.map(q => q[1])), out = pad * 2 + EDGE;
    const x0 = Math.floor(Math.min(...xs) - out), y0 = Math.floor(Math.min(...ys) - out);
    const box = { x: x0, y: y0, w: Math.ceil(Math.max(...xs) + out) - x0, h: Math.ceil(Math.max(...ys) + out) - y0 };
    return { scale, box, pad, rooms: polygons, walls, frames, m: (v) => v * scale, at: (x, y, up = 0) => [x * scale, up, y * scale] };
}

export function inside([x, y], points) {
    let yes = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i], [xj, yj] = points[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) yes = !yes;
    }
    return yes;
}

function nearestOn([x, y], [ax, ay], [bx, by]) {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return [ax + dx * t, ay + dy * t];
}

/** The point itself when it is in a room, else the nearest one `margin` units inside a room: a strip drawn on the wall lights the room. */
export function intoRoom(p, rooms, margin) {
    const edges = rooms.flatMap(({ points }) => points.map((a, i) => ({ a, b: points[(i + 1) % points.length], points })));
    const near = edges.map(e => { const q = nearestOn(p, e.a, e.b); return { q, points: e.points, d: Math.hypot(q[0] - p[0], q[1] - p[1]) }; }).sort((a, b) => a.d - b.d);
    if (!near.length || (rooms.some(r => inside(p, r.points)) && near[0].d >= margin)) return p;
    for (const { q, points } of near.slice(0, 4)) {
        for (let i = 0; i < 16; i++) {
            const a = i * Math.PI / 8, c = [q[0] + Math.cos(a) * margin * 1.05, q[1] + Math.sin(a) * margin * 1.05];
            const clear = edges.every(e => { const n = nearestOn(c, e.a, e.b); return e.points !== points || Math.hypot(n[0] - c[0], n[1] - c[1]) >= margin * 0.95; });
            if (inside(c, points) && clear) return c;
        }
    }
    return p;
}
