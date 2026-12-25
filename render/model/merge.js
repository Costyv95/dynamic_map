/** Many small meshes as one geometry in world space: a floor is a few draws instead of thousands. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function worldGeometry(mesh) {
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(mesh.matrixWorld);
    if (mesh.matrixWorld.determinant() < 0) {   // a mirrored piece is inside out: turn its triangles over
        for (const { array } of Object.values(g.attributes)) {
            for (let i = 0; i < array.length; i += 9) for (let j = 0; j < 3; j++) [array[i + 3 + j], array[i + 6 + j]] = [array[i + 6 + j], array[i + 3 + j]];
        }
    }
    return g;
}

/** Map(material -> one geometry) of every mesh under `root`. */
export function mergeByMaterial(root) {
    root.updateMatrixWorld(true);
    const by = new Map();
    root.traverse(o => { if (o.isMesh) by.set(o.material, [...(by.get(o.material) || []), worldGeometry(o)]); });
    return new Map([...by].map(([material, list]) => [material, mergeGeometries(list)]));
}

export const mergeAll = (geometries) => mergeGeometries([...geometries]);
export const meshOf = (geometry, material) => { const m = new THREE.Mesh(geometry, material); m.frustumCulled = false; return m; };
