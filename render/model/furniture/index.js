/**
 * Furniture in 3D, one maker per kind of shared/FurnitureKinds.js, in the same
 * box: w across, d deep, the back at -d/2, metres. The card draws `window`
 * itself, crisp on the wall (core/Looks.js), so it has none here.
 */
import * as THREE from 'three';
import { solids } from '../solids.js';
import { seating } from './seating.js';
import { tables } from './tables.js';
import { storage } from './storage.js';
import { kitchenBath } from './kitchen_bath.js';
import { house } from './house.js';

export const MAKERS = { ...seating, ...tables, ...storage, ...kitchenBath, ...house };
export const FLAT = ['window'];

/** One piece as a group standing at its place, or null for what only the card draws. */
export function makeFurniture(frame, plan, material, sizes) {
    if (FLAT.includes(frame.kind)) return null;
    const group = new THREE.Group();
    group.name = `${frame.kind}:${frame.sc.id}`;
    group.position.set(...plan.at(frame.x, frame.y));
    group.rotation.y = -frame.turn * Math.PI / 180;
    if (frame.opts.mirror) group.scale.x = -1;
    (MAKERS[frame.kind] || MAKERS.cabinet)(solids(group, material, sizes), plan.m(frame.w), plan.m(frame.d), frame.opts);
    return group;
}
