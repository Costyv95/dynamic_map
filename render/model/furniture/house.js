import { parts } from '../solids.js';

const STAIR_TOP = 1.2;

function leaves(s, r, x, y, z) {
    for (let i = 0; i < 7; i++) {
        const a = i * 2.4, q = i ? r * 0.55 : 0;
        s.ball('leaf', r * (0.62 - i * 0.03), x + Math.cos(a) * q, y + r * 0.5 + (i % 3) * r * 0.22, z + Math.sin(a) * q);
    }
}

export const house = {
    stairs(s, w, d, { steps, down } = {}) {
        const n = steps || Math.max(2, Math.round(w / 0.26)), dir = down ? -1 : 1;
        parts(w, n).forEach((x, i) => s.box('wood', w / n + 0.002, 0.04 + STAIR_TOP * (i + 1) / n, d, x * dir, 0, 0, 0.006));
    },
    fireplace(s, w, d) { s.box('stone', w, 0.05, d, 0, 0, 0); s.box('black', w * 0.8, 0.95, d * 0.8, 0, 0.05, 0, 0.04); s.round('steel', 0.08, 0.08, 0.6, 0, 1, -d * 0.2); },
    radiator(s, w, d) { for (const x of parts(w, Math.max(2, Math.round(w / 0.06)))) s.box('white', 0.045, 0.55, d, x, 0.1, 0, 0.015); },
    rug(s, w, d) { s.box('rug', w, 0.015, d, 0, 0.002, 0); },
    plant(s, w, d) { const r = Math.min(w, d) / 2; s.round('stone', r * 0.62, r * 0.48, 0.34, 0, 0, 0); leaves(s, r * 0.8, 0, 0.36, 0); },
    planter(s, w, d, { plants } = {}) {
        s.box('wood', w, 0.42, d, 0, 0, 0, 0.02);
        s.box('soil', w - 0.08, 0.02, d - 0.08, 0, 0.42, 0);
        const long = w >= d, across = Math.min(w, d), length = Math.max(w, d);
        for (const t of parts(length - 0.08, plants || Math.max(1, Math.round(length / across)))) leaves(s, across * 0.36, long ? t : 0, 0.42, long ? 0 : t);
    },
    grill(s, w, d) { s.box('black', w * 0.6, 0.95, d * 0.8, 0, 0, 0, 0.05); for (const a of [-1, 1]) s.box('steel', w * 0.19, 0.04, d * 0.7, a * w * 0.4, 0.82, 0); s.box('steel', w * 0.4, 0.03, 0.03, 0, 0.8, d * 0.44); },
    door(s, w, d) { s.box('white', 0.045, 1.2, d, -w / 2 + 0.03, 0.01, 0, 0.008); },
    double_door(s, w, d) { for (const a of [-1, 1]) s.box('white', 0.045, 1.2, d, a * (w / 2 - 0.03), 0.01, 0, 0.008); }
};
