/** Boxes and rounds standing on something: x and z are the middle, y is the underside, sizes in metres. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** How a picture is drawn: cut low, so the rooms stay visible. The 3D file has its own (shell.js). */
export const CUT = { tall: 1.7, rise: 1.2, smooth: 2 };

/** `sizes`: `own` how tall this very piece was measured, `tall` a wardrobe's height, `rise` how high a flight of stairs goes, `smooth` the steps of a rounded edge. */
export function solids(group, material, sizes = CUT) {
    const add = (geometry, name, x, y, z) => {
        const mesh = new THREE.Mesh(geometry, material(name));
        mesh.position.set(x, y, z);
        group.add(mesh);
        return mesh;
    };
    return {
        group,
        ...sizes,
        box(name, w, h, d, x, y, z, r = 0.02) {
            const round = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
            return add(round > 0.006 && sizes.smooth ? new RoundedBoxGeometry(w, h, d, sizes.smooth, round) : new THREE.BoxGeometry(w, h, d), name, x, y + h / 2, z);
        },
        /** `top` and `foot` are radii. */
        round: (name, top, foot, h, x, y, z) => add(new THREE.CylinderGeometry(top, foot, h, 24), name, x, y + h / 2, z),
        ball: (name, r, x, y, z) => add(new THREE.SphereGeometry(r, 14, 10), name, x, y, z),
        /** A smaller piece of furniture in this one, turned by `turn` radians. */
        part(x, z, turn, draw) {
            const g = new THREE.Group();
            g.position.set(x, 0, z);
            g.rotation.y = turn;
            group.add(g);
            draw(solids(g, material, sizes));
        }
    };
}

export const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
/** `count` middles of equal parts of a length centred on 0. */
export const parts = (length, count) => Array.from({ length: count }, (_, i) => -length / 2 + length / count * (i + 0.5));
