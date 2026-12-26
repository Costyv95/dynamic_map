/** A floor of the house as 3D: its ground, walls, furniture and lamps. */
import * as THREE from 'three';
import { readPlan } from './plan.js';
import { floorColor, makeMaterials } from './materials.js';
import { findOpenings, standing, straights } from '/fe/shared/Openings.js';
import { makeFurniture } from './furniture/index.js';
import { findLamps } from './lamps.js';
import { mergeByMaterial } from './merge.js';

const LOW = 1.25;    // walls as the daylight sees them: low, or every room would lie in the dark
const FULL = 2.6;    // walls as a lamp sees them: its light stays in the room

const flat = (points) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, , z]) => new THREE.Vector2(x, -z))));
    return g.rotateX(-Math.PI / 2);
};

/** The rooms' floors, on a plate that reaches under the walls and through the doorways. */
function ground(plan, material) {
    const group = new THREE.Group(), pad = plan.m(plan.pad);
    const put = (g, name, y) => { const m = new THREE.Mesh(g, material(name)); m.position.y += y; group.add(m); return m; };
    for (const { room, points } of plan.rooms) {
        const p = points.map(q => plan.at(...q));
        put(flat(p), floorColor(room), 0);
        p.forEach(([ax, , az], i) => {
            const [bx, , bz] = p[(i + 1) % p.length], length = Math.hypot(bx - ax, bz - az);
            const edge = put(new THREE.PlaneGeometry(length + pad * 2, pad * 2).rotateX(-Math.PI / 2), floorColor(), -0.004);
            edge.position.set((ax + bx) / 2, -0.004, (az + bz) / 2);
            edge.rotation.y = -Math.atan2(bz - az, bx - ax);
        });
    }
    return group;
}

function walls(plan, height, material) {
    const group = new THREE.Group();
    const openings = findOpenings(plan);
    for (const straight of straights(plan.walls)) {
        const { a, dir, thickness } = straight;
        for (const [from, to] of standing(straight, openings)) {
            const wall = new THREE.Mesh(new THREE.BoxGeometry(plan.m(to - from), height, plan.m(thickness)), material), mid = (from + to) / 2;
            wall.position.set(...plan.at(a[0] + dir[0] * mid, a[1] + dir[1] * mid, height / 2));
            wall.rotation.y = -Math.atan2(dir[1], dir[0]);
            group.add(wall);
        }
    }
    return group;
}

/**
 * { plan, lamps, painted, full }: `painted` maps each material to its geometry
 * (ground, low walls, furniture), `full` is the walls' geometry at full height.
 */
export function buildFloor(files, options = {}) {
    const plan = readPlan(files), material = makeMaterials(options), scene = new THREE.Group(), things = new THREE.Group();
    for (const frame of plan.frames) {
        const piece = frame.kind && makeFurniture(frame, plan, material);
        if (piece) things.add(piece);
    }
    scene.add(ground(plan, material), walls(plan, LOW, material('white')), things);
    scene.updateMatrixWorld(true);
    const lamps = findLamps(plan, things);
    const full = mergeByMaterial(walls(plan, FULL, material('white'))).get(material('white')) || null;
    return { plan, lamps, painted: mergeByMaterial(scene), full };
}
