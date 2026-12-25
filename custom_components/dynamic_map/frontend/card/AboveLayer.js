import { AboveCanvas } from '../core/AboveCanvas.js';
import { isDark, lightNow } from '../core/AboveLight.js';
import { mapPointToView } from '../core/Viewport.js';
import { readAbovePictures } from '../shared/Above.js';

/**
 * The From above look on the card: the lit picture of the floor under the
 * map's own drawing (walls, windows, marks, names), moved with it and
 * redrawn when a light changes. `host.above` is the floor's `about`
 * (shared/Above.js), set by card/FloorData.js while the look is shown.
 */
const FADE_MS = 260, MAX_LOST = 3;

/** CSS matrix that lays the picture's box (one CSS px a map unit) where the map is on screen. */
export function pictureMatrix(vp, vb, px, box) {
    const s = Math.min(px.w / vb.w, px.h / vb.h), ox = (px.w - vb.w * s) / 2, oy = (px.h - vb.h * s) / 2;
    const to = (x, y) => { const p = mapPointToView(vp, x, y); return [(p.x - vb.x) * s + ox, (p.y - vb.y) * s + oy]; };
    const o = to(box.x, box.y), x = to(box.x + 1, box.y), y = to(box.x, box.y + 1);
    return [x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1], o[0], o[1]];
}

export function placeAbove(host) {
    if (!host._above || !host.viewport || !host.vb || !host._pxWidth) return;
    const m = pictureMatrix(host.viewport, host.vb, { w: host._pxWidth, h: host._pxHeight }, host._above.about.box);
    host._above.canvas.style.transform = `matrix(${m.map(v => v.toFixed(5)).join(', ')})`;
}

export function closeAbove(host) {
    if (host._aboveFrame) cancelAnimationFrame(host._aboveFrame);
    host._above?.close();
    host._above = host._aboveShown = host._aboveGoal = host._aboveFrame = null;
}

/** Follow the house: night or day for the marks, and the light itself, faded in. */
export function updateAbove(host, hass) {
    if (!host.above || !hass) return;
    host.renderRoot.classList.toggle('dm-night', isDark(hass));
    if (!host._above?.gl) return;
    const goal = lightNow(host.above.lights, host.shortcuts, hass);
    if (JSON.stringify(goal) === JSON.stringify(host._aboveGoal)) return;
    const from = host._aboveShown;
    host._aboveGoal = goal;
    if (host._aboveFrame) cancelAnimationFrame(host._aboveFrame);
    const start = performance.now(), step = (now) => {
        const t = from ? Math.min(1, Math.max(0, now - start) / FADE_MS) : 1;
        host._aboveShown = t < 1 ? goal.map((c, i) => c.map((v, j) => from[i][j] + (v - from[i][j]) * t)) : goal;
        host._above.draw(host._aboveShown);
        host._aboveFrame = t < 1 ? requestAnimationFrame(step) : null;
    };
    step(start);
}

/** This screen cannot show the picture: its stand-in look from now on. */
function giveUp(host) {
    host._aboveFailed = true;
    closeAbove(host);
    host.loadData();
}

/** The graphics card took the canvas (a phone does that to a page left open): build it again, but not for ever. */
function lost(host) {
    host._aboveLost = (host._aboveLost || 0) + 1;
    if (host._aboveLost > MAX_LOST) giveUp(host); else buildAbove(host);
}

/** Put the floor's picture under the map. */
export function buildAbove(host) {
    closeAbove(host);
    if (!host.above) return;
    const above = host._above = new AboveCanvas(host.above, () => lost(host));
    const { w, h } = host.above.box;
    above.canvas.style.cssText = `width: ${w}px; height: ${h}px;`;
    host.frame.stage.prepend(above.canvas);
    placeAbove(host);
    readAbovePictures(host.above).then(pictures => above.load(pictures)).then(() => {
        if (host._above !== above) return;
        updateAbove(host, host._hass);
        above.canvas.classList.add('dm-ready');
    }).catch(e => {
        if (host._above !== above) return;
        console.warn('[custom-svg-map] The From above picture did not load, drawing the map instead', e);
        giveUp(host);
    });
}
