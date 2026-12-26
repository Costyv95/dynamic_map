/**
 * The house itself at its real height: floors, ceilings, walls with their
 * doors and windows. What the map does not know (heights, how thick a floor
 * is) is estimated here, until the scan of the house (#7666) measures it.
 */
import * as THREE from 'three';
import { findOpenings, standing, straights } from '/fe/shared/Openings.js';
import { solids } from './solids.js';
import { inside } from './plan.js';

export const HEIGHTS = { ceiling: 2.5, slab: 0.25, parapet: 1 };
const TOP = 0.05;             // a ceiling is a thin plate: the floor above has its own
const LOOK_M = 0.15;          // how far beside a wall its room is looked for
const PIECE_M = 0.1;
const LEAF = 0.045, BAR = 0.05;

const shapeOf = (points) => new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
const box = (points) => [0, 1].map(i => [Math.min(...points.map(p => p[i])), Math.max(...points.map(p => p[i]))]);

/** The stairs of a floor as a hole [x, z][] in the plate `points`, kept off its edge, or null where they do not meet. */
function wellIn(points, frame, plan) {
    const a = frame.turn * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), [xs, zs] = box(points), rim = 0.01;
    const w = plan.m(frame.w * c + frame.d * s) / 2, d = plan.m(frame.w * s + frame.d * c) / 2, [x, , z] = plan.at(frame.x, frame.y);
    if (!inside([x, z], points)) return null;
    const [x0, x1] = [Math.max(x - w, xs[0] + rim), Math.min(x + w, xs[1] - rim)], [z0, z1] = [Math.max(z - d, zs[0] + rim), Math.min(z + d, zs[1] - rim)];
    return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

/** A plate of the room's shape, reaching under the walls around it; its top is at `top`. */
function plate(plan, room, name, material, top, thick, wells) {
    const group = new THREE.Group(), s = solids(group, material), pad = plan.m(plan.pad), p = room.points.map(q => { const [x, , z] = plan.at(...q); return [x, z]; });
    const shape = shapeOf(p);
    for (const well of wells.map(f => wellIn(p, f, plan)).filter(Boolean)) shape.holes.push(new THREE.Path(shapeOf(well).getPoints()));
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2), material(name));
    mesh.position.y = top - thick;
    group.add(mesh);
    p.forEach(([ax, az], i) => {
        const [bx, bz] = p[(i + 1) % p.length], length = Math.hypot(bx - ax, bz - az);
        if (length < 0.02) return;
        // Beside the room, not over it, and a hair thinner, so it never flickers through the room's own.
        const turn = Math.atan2(bz - az, bx - ax), side = inside([(ax + bx) / 2 - Math.sin(turn) * 0.02, (az + bz) / 2 + Math.cos(turn) * 0.02], p) ? -1 : 1;
        s.part((ax + bx) / 2 - Math.sin(turn) * side * pad / 2, (az + bz) / 2 + Math.cos(turn) * side * pad / 2, -turn, q => q.box(name, length, thick - 0.004, pad, 0, top - thick + 0.002, 0, 0));
    });
    return group;
}

/** How high a wall is at a point: a parapet beside open air only, null where no room is near (a corner). */
function heightAt(plan, openAir, heights, [x, y], [dx, dy], thickness) {
    const out = thickness / 2 + LOOK_M / plan.scale;
    const beside = [1, -1].map(k => plan.rooms.find(r => inside([x - dy * out * k, y + dx * out * k], r.points))).filter(Boolean);
    if (!beside.length) return null;
    return beside.every(r => openAir.has(r.room.id)) ? heights.parapet : heights.ceiling;
}

/** [from, to] in runs of one height; a stretch without one goes with the stretch beside it. */
function runs([from, to], heightOf, step) {
    const n = Math.max(1, Math.ceil((to - from) / step)), out = [];
    for (let i = 0; i < n; i++) {
        const a = from + (to - from) * i / n, b = from + (to - from) * (i + 1) / n, height = heightOf((a + b) / 2), last = out.at(-1);
        if (last && (last.height === height || height === null || last.height === null)) Object.assign(last, { to: b, height: height ?? last.height });
        else out.push({ from: a, to: b, height });
    }
    return out;
}

function door(o, plan, s, height) {
    const w = plan.m(o.width), t = plan.m(o.thickness);
    if (height > o.head) s.box('plaster', w, height - o.head, t, 0, o.head, 0, 0);
    // The leaves stand open, as on the map: the way through is free.
    const deep = plan.m(o.frame.d), hinges = o.kind === 'double_door' ? [-1, 1] : [o.frame.opts.mirror ? 1 : -1];
    for (const side of hinges) s.box('white', LEAF, o.head - 0.02, deep / (hinges.length === 2 ? 2 : 1), side * (w / 2 - LEAF / 2), 0.01, -deep / (hinges.length === 2 ? 4 : 2), 0);
}

function window(o, plan, s, height) {
    const w = plan.m(o.width), t = plan.m(o.thickness), high = o.head - o.sill;
    if (o.sill > 0) s.box('plaster', w, o.sill, t, 0, 0, 0, 0);
    if (height > o.head) s.box('plaster', w, height - o.head, t, 0, o.head, 0, 0);
    s.box('glass', w - BAR * 2, high - BAR * 2, 0.02, 0, o.sill + BAR, 0, 0);
    for (const y of [o.sill, o.head - BAR]) s.box('white', w, BAR, BAR, 0, y, 0, 0);
    for (const side of [-1, 1]) s.box('white', BAR, high - BAR * 2, BAR, side * (w - BAR) / 2, o.sill + BAR, 0, 0);
}

/** [{ kind, id, group, about }]: each group stands at its place on the floor, in metres. */
export function makeShell(plan, material, { heights, openAir, stairs }) {
    const parts = [], wells = plan.frames.filter(f => f.kind === 'stairs'), put = (kind, id, group, about) => parts.push({ kind, id, group, about });
    for (const { room, points } of plan.rooms) {
        const open = openAir.has(room.id), about = { name: room.name, open_air: open };
        put('room', room.id, plate(plan, { points }, open ? 'stone' : 'oak', material, 0, heights.slab, stairs === 'down' ? wells : []), about);
        if (!open) put('ceiling', room.id, plate(plan, { points }, 'white', material, heights.ceiling + TOP, TOP, stairs === 'down' ? [] : wells), { room: room.id });
    }
    const openings = findOpenings(plan), walls = new Map();
    for (const straight of straights(plan.walls)) {
        if (!walls.has(straight.wall)) walls.set(straight.wall, new THREE.Group());
        const { a, dir, thickness } = straight, on = (t) => [a[0] + dir[0] * t, a[1] + dir[1] * t], s = solids(walls.get(straight.wall), material);
        const heightOf = (t) => heightAt(plan, openAir, heights, on(Math.max(0, Math.min(straight.length, t))), dir, thickness);
        for (const piece of standing(straight, openings)) {
            for (const { from, to, height } of runs(piece, heightOf, PIECE_M / plan.scale)) {
                const [x, , z] = plan.at(...on((from + to) / 2));
                s.part(x, z, -Math.atan2(dir[1], dir[0]), q => q.box('plaster', plan.m(to - from), height ?? heights.ceiling, plan.m(thickness), 0, 0, 0, 0));
            }
        }
    }
    for (const [id, group] of walls) put('wall', id, group, {});
    for (const o of openings) {
        const group = new THREE.Group();
        group.position.set(...plan.at(...o.at));
        group.rotation.y = -Math.atan2(o.dir[1], o.dir[0]);
        (o.kind === 'window' ? window : door)(o, plan, solids(group, material), heightAt(plan, openAir, heights, o.at, o.dir, o.thickness) ?? heights.ceiling);
        put(o.kind === 'window' ? 'window' : 'door', o.frame.sc.id, group, { name: o.frame.sc.name, width: plan.m(o.width), sill: o.sill, head: o.head });
    }
    return parts;
}
