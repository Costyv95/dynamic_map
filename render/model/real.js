/**
 * One floor as a real place: true sizes, real colours, every room, wall, door,
 * window, lamp and piece of furniture a node of its own. This is the 3D file
 * of the floor (glb.js), for whoever wants to walk or fly through the house.
 *
 * `model` in config_floorN.json puts the floors of one house together:
 *   zero      the point of the drawing (map units) that is the house's 0, 0
 *   turn      how far the drawing is turned, in degrees, clockwise from above
 *   up        height of this floor in metres
 *   ceiling, slab, parapet   heights in metres (shell.js, HEIGHTS)
 *   open_air  ids of the rooms under the sky
 *   stairs    'down' when they lead to the floor below: a hole here, the steps there
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { readPlan } from './plan.js';
import { makeMaterials } from './materials.js';
import { makeFurniture } from './furniture/index.js';
import { findLamps } from './lamps.js';
import { mergeByMaterial } from './merge.js';
import { HEIGHTS, makeShell } from './shell.js';
import { solids } from './solids.js';

const TALL = 2.1, SHADE = 0.09;
const IN_SHELL = ['door', 'double_door', 'window'];

/** A group as one node with one mesh per material, its place kept on the node. */
function node({ kind, id, group, about }) {
    const out = new THREE.Group(), scale = group.scale.clone();
    out.position.copy(group.position);
    out.quaternion.copy(group.quaternion);
    group.position.set(0, 0, 0);
    group.quaternion.identity();
    group.scale.copy(scale);
    out.name = `${kind}_${id}`;
    out.userData = { kind, id, ...about };
    for (const [material, geometry] of mergeByMaterial(group)) {
        const mesh = new THREE.Mesh(mergeVertices(geometry), material);
        mesh.name = `${out.name}_${material.name}`;
        out.add(mesh);
    }
    return out;
}

function lampParts(plan, furniture, material) {
    const stands = new THREE.Group();
    stands.add(...furniture.map(f => f.group.clone()));
    stands.updateMatrixWorld(true);
    return findLamps(plan, stands, { unlinked: true }).map(({ id, power, points }) => {
        const group = new THREE.Group(), s = solids(group, material), [x, y, z] = points[0];
        group.position.set(x, y, z);
        for (const p of points) s.ball('shade', points.length > 1 ? SHADE / 2 : SHADE, p[0] - x, p[1] - y, p[2] - z);
        return { kind: 'lamp', id, group, about: { power, points: points.map(p => [p[0] - x, p[1] - y, p[2] - z]) } };
    });
}

/** { scene, about }: `about` says what is measured and what is estimated. */
export function buildReal(files, floor) {
    const plan = readPlan(files), model = files.config.model || {}, material = makeMaterials({ real: true });
    const heights = Object.fromEntries(Object.entries(HEIGHTS).map(([k, v]) => [k, Number(model[k]) > 0 ? Number(model[k]) : v]));
    const down = model.stairs === 'down', sizes = { tall: Math.min(TALL, heights.ceiling - 0.05), rise: heights.ceiling + heights.slab, smooth: 1 };
    const furniture = plan.frames.filter(f => f.kind && !IN_SHELL.includes(f.kind) && !(down && f.kind === 'stairs'))
        .map(f => ({ kind: 'furniture', id: f.sc.id, group: makeFurniture(f, plan, material, sizes), about: { what: f.kind, name: f.sc.name } }));
    const lamps = lampParts(plan, furniture, material), shell = makeShell(plan, material, { heights, openAir: new Set(model.open_air || []), stairs: model.stairs });

    const scene = new THREE.Scene(), house = new THREE.Group(), zero = model.zero || [plan.box.x, plan.box.y];
    house.name = `floor_${floor}`;
    house.userData = { kind: 'floor', id: floor, name: files.config.name };
    for (const part of [...shell, ...furniture, ...lamps]) house.add(node(part));
    house.rotation.y = -(Number(model.turn) || 0) * Math.PI / 180;
    house.position.set(...plan.at(...zero)).negate().applyEuler(house.rotation).setY(Number(model.up) || 0);
    scene.add(house);
    return { scene, about: {
        floor, metres_per_unit: plan.scale, scale_from: Number(files.config.metres_per_unit) > 0 ? 'config' : 'the width of its doors',
        placed: !!model.zero, up: Number(model.up) || 0, heights, estimated: 'every height, and what `scale_from` says of the sizes'
    } };
}
