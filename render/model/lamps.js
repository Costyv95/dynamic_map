/**
 * Where the light comes from: every lamp of a floor as points in metres, with
 * how much it gives. The map does not say how high a lamp hangs, so its
 * picture's name decides (KINDS, the first that fits); `above`
 * (metres) on the object says better.
 */
import * as THREE from 'three';
import { isLamp } from '/fe/shortcuts/ShortcutMark.js';
import { isLampKind } from '/fe/shared/Glyphs.js';
import { intoRoom } from './plan.js';

const KINDS = [   // height in metres, power beside a ceiling lamp's 1.4, size of the source in metres
    { match: /pendant/, height: 1.55, power: 0.8, size: 0.12 },
    { match: /tube/, height: 2.1, power: 1.0, size: 0.06, line: true },
    { match: /string|fairy|twinkly/, height: 1.6, power: 0.3, size: 0.06, line: true },
    { match: /strip/, height: 0.95, power: 0.5, size: 0.05, line: true },
    { match: /lantern/, height: 1.9, power: 1.0, size: 0.1 },
    { match: /ceiling|geometric/, height: 2.1, power: 1.4, size: 0.28 },
    { match: /floor_lamp/, height: 1.5, power: 0.5, size: 0.12 },
    { match: /lamp|flamingo/, height: 1.05, power: 0.3, size: 0.07 }
];
const OTHER = { height: 1.8, power: 0.8, size: 0.15 };
const FROM_WALL = 0.1, POINT_EVERY = 0.45, ABOVE = 0.08;

export const lampKind = (picture) => KINDS.find(k => k.match.test(String(picture || '').split('/').pop().toLowerCase())) || OTHER;

function spread(frame, kind, plan) {
    const long = Math.max(frame.w, frame.d), short = Math.min(frame.w, frame.d);
    if (!kind.line && long < short * 2) return [[frame.x, frame.y]];
    const n = Math.max(2, Math.min(9, Math.round(plan.m(long) / POINT_EVERY)));
    const turn = (frame.turn + (frame.w >= frame.d ? 0 : 90)) * Math.PI / 180;
    return Array.from({ length: n }, (_, i) => {
        const t = ((i + 0.5) / n - 0.5) * long;
        return [frame.x + Math.cos(turn) * t, frame.y + Math.sin(turn) * t];
    });
}

/** `solid` is everything that stands on the floor: a lamp drawn on a shelf stands on it, not in it. `unlinked`: also the lamps no device is linked to, which give no light. */
export function findLamps(plan, solid, { unlinked = false } = {}) {
    const down = new THREE.Raycaster();
    const top = ([x, , z]) => {
        down.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0));
        const hit = down.intersectObject(solid, true)[0];
        return hit ? hit.point.y : 0;
    };
    return plan.frames.filter(f => isLamp(f.sc) || (unlinked && isLampKind(f.sc.kind))).map(f => {
        const kind = lampKind(f.sc.config?.image || f.sc.kind), height = Number(f.sc.above) || kind.height;
        const points = spread(f, kind, plan).map(p => {
            const [x, , z] = plan.at(...intoRoom(p, plan.rooms, FROM_WALL / plan.scale));
            return [x, Math.max(height, top([x, 0, z]) + ABOVE), z];
        });
        return { id: f.sc.id, power: isLamp(f.sc) ? kind.power : 0, size: kind.size, points };
    });
}
