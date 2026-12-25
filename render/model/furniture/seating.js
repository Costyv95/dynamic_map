import { corners, parts } from '../solids.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function chair(s, w = 0.44, d = w) {
    s.box('wood', w, 0.05, d, 0, 0.43, 0);
    for (const [a, b] of corners) s.round('wood', 0.017, 0.013, 0.43, a * w * 0.42, 0, b * d * 0.42);
    s.box('wood', w, 0.3, 0.035, 0, 0.55, -d * 0.46);
    for (const a of [-1, 1]) s.round('wood', 0.015, 0.015, 0.4, a * w * 0.42, 0.45, -d * 0.46);
}

function sofa(s, w, d, { seats } = {}) {
    const arm = clamp(d * 0.2, 0.12, w * 0.18), back = d * 0.25, count = seats || clamp(Math.round((w - 2 * arm) / 0.85), 1, 5);
    s.box('fabric', w, 0.22, d, 0, 0.08, 0, 0.06);
    s.box('fabric', w, 0.72, back, 0, 0.08, -d / 2 + back / 2, 0.09);
    for (const a of [-1, 1]) s.box('fabric', arm, 0.5, d, a * (w / 2 - arm / 2), 0.08, 0, 0.08);
    const seat = (w - 2 * arm) / count;
    for (const x of parts(w - 2 * arm, count)) {
        s.box('cushion', seat - 0.02, 0.18, d - back, x, 0.28, back / 2, 0.06);
        s.box('cushion', seat - 0.06, 0.36, 0.16, x, 0.44, -d / 2 + back + 0.07, 0.07);
    }
}

export const seating = {
    sofa,
    armchair: (s, w, d) => sofa(s, w, d, { seats: 1 }),
    chair,
    office_chair(s, w, d) {
        s.round('black', 0.26, 0.28, 0.04, 0, 0.05, 0);
        s.round('black', 0.03, 0.03, 0.36, 0, 0.08, 0);
        s.box('fabric', w * 0.82, 0.09, d * 0.72, 0, 0.43, 0.03, 0.04);
        s.box('fabric', w * 0.74, 0.52, 0.07, 0, 0.54, -d * 0.36, 0.04);
    },
    bed(s, w, d) {
        s.box('wood', w, 0.24, d, 0, 0.04, 0, 0.03);
        s.box('wood', w, 0.92, 0.08, 0, 0, -d / 2 + 0.04, 0.03);
        s.box('linen', w - 0.1, 0.2, d - 0.14, 0, 0.28, 0.04, 0.07);
        for (const x of w > 1.2 ? [-w * 0.23, w * 0.23] : [0]) s.box('pillow', w > 1.2 ? w * 0.4 : w * 0.7, 0.14, 0.44, x, 0.46, -d / 2 + 0.38, 0.065);
        s.box('duvet', w - 0.04, 0.12, d * 0.62, 0, 0.43, d * 0.18, 0.055);
        s.box('linen', w - 0.03, 0.13, 0.22, 0, 0.44, -d * 0.13, 0.055);
    }
};
