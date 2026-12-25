import { parseColor } from '../shared/Color.js';
import { markEntity } from '../shortcuts/ShortcutMark.js';

/**
 * How much of each light there is right now, for the From above look: the sky
 * and the sun by the sun's height, a lamp by its own colour and brightness.
 * Plain numbers in, plain numbers out: [r, g, b] in linear light per light.
 */
const linear = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const tint = (rgb, much) => { const c = rgb.map(linear), top = Math.max(...c) || 1; return c.map(v => v / top * much); };

const DAY = { sky: tint([244, 247, 255], 0.84), sun: tint([255, 241, 218], 0.3) };
const NIGHT_SKY = tint([143, 166, 214], 0.13);
const WARM = [255, 181, 102];       // a lamp that does not say its colour
const HIGH = 8, LOW = -7;           // the sun's height, degrees, where the day is full and where it is gone
const DARK = 0.45;                  // less day than this and the map's marks and names turn light

/** 0 at night to 1 by day; a house without a sun entity has day. */
export function dayShare(hass) {
    const height = Number(hass?.states?.['sun.sun']?.attributes?.elevation ?? NaN);
    return Number.isFinite(height) ? Math.max(0, Math.min(1, (height - LOW) / (HIGH - LOW))) : 1;
}
export const isDark = (hass) => dayShare(hass) < DARK;

function lampLight(sc, hass) {
    const state = sc && hass?.states?.[markEntity(sc)];
    if (!state || state.state !== 'on') return [0, 0, 0];
    const { brightness, rgb_color } = state.attributes || {};
    const rgb = Array.isArray(rgb_color) ? rgb_color : parseColor(rgb_color) || WARM;
    return tint(rgb, brightness === undefined || brightness === null ? 1 : Math.pow(brightness / 255, 1.4));
}

/** One [r, g, b] per entry of `lights` (shared/Above.js), its `peak` counted in. */
export function lightNow(lights, shortcuts, hass) {
    const day = dayShare(hass), byId = new Map(shortcuts.map(sc => [sc.id, sc]));
    return lights.map(({ id, peak }) => {
        const c = id === 'sky' ? DAY.sky.map((v, i) => NIGHT_SKY[i] + (v - NIGHT_SKY[i]) * day * day)
            : id === 'sun' ? DAY.sun.map(v => v * day * day)
                : lampLight(byId.get(id), hass);
        return c.map(v => v * peak);
    });
}
