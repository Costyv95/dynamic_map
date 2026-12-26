import { dataFetch, dataUrl } from './DataUrl.js';
import { sha256 } from './Sha256.js';
import { isLamp } from '../shortcuts/ShortcutMark.js';
import { withFaces } from './DeviceFace.js';
import { drawnKind } from './ObjectKinds.js';

/**
 * The From above look's pictures of a floor, drawn by render/ and kept with the
 * house's files. Its colours without light, and one grey picture per light
 * (sky, sun, each lamp) on one sheet; core/AboveCanvas.js adds them up.
 *
 *   above_floorN_lights.json { key, made_by, box: {x, y, w, h} in map units,
 *                              light: {w, h, cols}, lights: [{ id, peak }] }
 *   above_floorN_color.webp  the box
 *   above_floorN_light.webp  the sheet: `cols` across, each w x h, sqrt(light / peak)
 */
export const aboveFiles = (floor) => ({ about: `above_floor${floor}_lights.json`, color: `above_floor${floor}_color.webp`, light: `above_floor${floor}_light.webp` });

const pick = (from, keys) => Object.fromEntries(keys.filter(k => from[k] !== undefined && from[k] !== null).map(k => [k, from[k]]));

/** What the pictures depend on, as one hash: a renamed room or a new button on a menu needs no new picture. */
export function aboveKey({ config, rooms, shortcuts }) {
    const place = ['id', 'position', 'scale', 'scaleX', 'scaleY', 'rotation'];
    return sha256(new TextEncoder().encode(JSON.stringify([
        config.canvas, config.metres_per_unit || 0,
        (config.walls || []).map(w => pick(w, ['points', 'thickness'])),
        (rooms || []).map(r => pick(r, ['polygon', 'color'])),
        withFaces(shortcuts).filter(s => drawnKind(s) || isLamp(s))
            .map(s => ({ ...pick(s, place), ...pick({ ...s.config, furniture: drawnKind(s), above: s.above, tall: s.tall }, ['furniture', 'furniture_opts', 'image', 'above', 'tall']) }))
    ])));
}

/** The floor's pictures if they are of the floor as it is now, else null. */
export async function readAbove(floor, files) {
    if (!files.config || !files.config.canvas) return null;
    try {
        const res = await dataFetch(dataUrl(aboveFiles(floor).about));
        const about = res.ok ? await res.json() : null;
        return about && about.key === aboveKey(files) ? { ...about, floor } : null;
    } catch (e) { return null; }
}

const kept = new Map();   // key -> Promise<{ color, light }> of blobs: a floor seen before is there at once

/** Both pictures of `about` as blobs. */
export function readAbovePictures({ key, floor }) {
    if (!kept.has(key)) {
        const names = aboveFiles(floor), load = async (name) => {
            const res = await dataFetch(dataUrl(`${name}?v=${key.slice(0, 12)}`));
            if (!res.ok) throw new Error(`${name} did not load (HTTP ${res.status})`);
            return res.blob();
        };
        const job = Promise.all([load(names.color), load(names.light)]).then(([color, light]) => ({ color, light }));
        job.catch(() => kept.delete(key));
        kept.set(key, job);
    }
    return kept.get(key);
}
