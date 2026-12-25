/** The drawn pictures as the three files the card reads (frontend/shared/Above.js). */
const BRIGHTEST = 0.997;      // a strip on the wall may burn out: the rest of the room needs the range
const QUALITY = 0.9;

export function base64(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
}

const toFile = async (canvas) => base64(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: QUALITY })).arrayBuffer()));

const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

export function packColor({ w, h, rgba }) {
    const canvas = new OffscreenCanvas(w, h), g = canvas.getContext('2d'), image = g.createImageData(w, h), px = image.data;
    for (let i = 0; i < rgba.length; i += 4) {
        const a = rgba[i + 3];
        for (let c = 0; c < 3; c++) px[i + c] = a > 0.001 ? 255 * Math.min(1, srgb(rgba[i + c] / a)) : 0;
        px[i + 3] = 255 * Math.min(1, a);
    }
    g.putImageData(image, 0, 0);
    return toFile(canvas);
}

/** All lights on one grey sheet, `cols` across, each stored as the square root of its share of `peak`. */
export class LightSheet {
    constructor(count, w, h) {
        this.w = w; this.h = h;
        this.cols = Math.ceil(Math.sqrt(count * h / w));
        this.canvas = new OffscreenCanvas(this.cols * w, Math.ceil(count / this.cols) * h);
        this.g = this.canvas.getContext('2d');
        this.lights = [];
    }
    add({ id, values }) {
        const { w, h, cols, g } = this, i = this.lights.length, image = g.createImageData(w, h), px = image.data;
        const lit = values.filter(v => v > 1e-5).sort(), peak = lit.length ? lit[Math.floor((lit.length - 1) * BRIGHTEST)] : 1;
        for (let p = 0; p < values.length; p++) {
            px[p * 4] = px[p * 4 + 1] = px[p * 4 + 2] = 255 * Math.sqrt(Math.min(1, Math.max(0, values[p]) / peak));
            px[p * 4 + 3] = 255;
        }
        g.putImageData(image, (i % cols) * w, Math.floor(i / cols) * h);
        this.lights.push({ id, peak: Number(peak.toPrecision(4)) });
    }
    file() { return toFile(this.canvas); }
}
