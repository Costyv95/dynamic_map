/**
 * Furniture in 3D, one maker per kind of shared/FurnitureKinds.js, in the same
 * box: w across, d deep, the back at -d/2, metres. A piece that was measured is as
 * tall as its `tall`, and one on a wall or on another piece hangs as high as its `above`. The card draws `window`
 * itself, crisp on the wall (core/Looks.js), so it has none here.
 */
import * as THREE from 'three';
import { CUT, solids } from '../solids.js';
import { seating } from './seating.js';
import { tables } from './tables.js';
import { storage } from './storage.js';
import { kitchenBath } from './kitchen_bath.js';
import { house } from './house.js';

export const MAKERS = { ...seating, ...tables, ...storage, ...kitchenBath, ...house };
export const FLAT = ['window'];
const AS_TOLD = ['shelf', 'wardrobe', 'fridge'];   // their makers build to `own` or `tall` themselves
const OPENINGS = ['door', 'double_door'];   // cut low in the pictures, and part of the wall in the 3D file

const TOP = { desk: 0.75, dining_table: 0.75, tv_unit: 0.42, sink: 0.9, washbasin: 0.9, bathtub: 0.56 };   // what `tall` means where something stands on it

/** Makes what was drawn from 0 up as tall as it was measured. */
function stretch(group, kind, tall) {
    const drawn = TOP[kind] || new THREE.Box3().setFromObject(group).max.y;
    if (drawn > 0 && Math.abs(tall / drawn - 1) > 0.01) group.scale.y = tall / drawn;
}

/** One piece as a group standing at its place, or null for what only the card draws. */
export function makeFurniture(frame, plan, material, sizes = CUT) {
    if (FLAT.includes(frame.kind)) return null;
    const group = new THREE.Group();
    group.name = `${frame.kind}:${frame.sc.id}`;
    const own = Number(frame.sc.tall) || 0, above = Number(frame.sc.above) || 0;
    (MAKERS[frame.kind] || MAKERS.cabinet)(solids(group, material, own ? { ...sizes, own, tall: own } : sizes), plan.m(frame.w), plan.m(frame.d), frame.opts);
    if (own && ![...AS_TOLD, ...OPENINGS].includes(frame.kind)) stretch(group, frame.kind, own);
    group.position.set(...plan.at(frame.x, frame.y, above));
    group.rotation.y = -frame.turn * Math.PI / 180;
    if (frame.opts.mirror) group.scale.x = -1;
    return group;
}
