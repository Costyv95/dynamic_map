/** A floor's 3D file: binary glTF 2.0, metres, y up. `asset.extras` says what it was made from (render.mjs) and what is estimated. */
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildReal } from './model/real.js';

export async function floorGlb(files, floor, made) {
    const { scene, about } = buildReal(files, floor), exporter = new GLTFExporter();
    exporter.register(writer => ({ afterParse: () => { writer.json.asset.extras = { ...made, ...about }; } }));
    return new Uint8Array(await exporter.parseAsync(scene, { binary: true, onlyVisible: false }));
}
