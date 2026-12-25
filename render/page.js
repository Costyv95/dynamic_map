/** Runs in the browser render.mjs opens: one floor's files in, its pictures or its 3D file out. */
import { buildFloor } from './model/build.js';
import { drawColor, drawLights } from './light.js';
import { floorGlb } from './glb.js';
import { LightSheet, base64, packColor } from './pack.js';

const COLOR_DENSITY = 1.3, LIGHT_DENSITY = 0.6;   // pixels per map unit

window.renderFloor = async (files) => {
    const floor = buildFloor(files), color = await packColor(drawColor(floor, COLOR_DENSITY));
    let sheet = null;
    for (const light of drawLights(floor, LIGHT_DENSITY)) {
        sheet = sheet || new LightSheet(floor.lamps.length + 2, light.w, light.h);
        sheet.add(light);
        console.info(`${light.id} ${Math.round(performance.now() / 1000)} s`);
        await new Promise(r => setTimeout(r));   // let the browser breathe between lights
    }
    const { w, h, cols, lights } = sheet;
    return { about: { box: floor.plan.box, light: { w, h, cols }, lights }, color, light: await sheet.file() };
};
window.modelFloor = async (files, floor, made) => base64(await floorGlb(files, floor, made));
window.ready = true;
