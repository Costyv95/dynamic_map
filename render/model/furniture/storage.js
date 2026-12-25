import { parts } from '../solids.js';

/** Low enough that the room behind it stays visible to the lamps; real height only in the 3D file. */
export const TALL = 1.7;

export const storage = {
    cabinet(s, w, d) { s.box('white', w, 0.72, d, 0, 0.02, 0, 0.015); s.box('oak', w + 0.01, 0.03, d + 0.01, 0, 0.74, 0, 0.01); },
    wardrobe(s, w, d, { doors } = {}) {
        s.box('white', w, TALL, d, 0, 0, 0, 0.01);
        const count = doors || Math.max(1, Math.round(w / 0.5));
        for (let i = 1; i < count; i++) s.box('line', 0.012, 0.008, d, -w / 2 + w / count * i, TALL, 0);
    },
    shelf(s, w, d, { bays } = {}) {
        const count = bays || Math.max(1, Math.round(w / 0.45));
        for (const y of [0.02, 0.4, 0.8]) s.box('wood', w, 0.03, d, 0, y, 0);
        for (let i = 0; i <= count; i++) s.box('wood', 0.025, 0.8, d, -w / 2 + w / count * i, 0.02, 0);
        // Books on top, a gap now and then; the same shelf is always filled the same way.
        const n = Math.floor((w - 0.16) / 0.055);
        parts(w - 0.16, Math.max(1, n)).forEach((x, i) => { if (i * 7 % 11 > 2) s.box('cushion', 0.036, 0.18 + (i * 5 % 7) * 0.014, d * 0.6, x, 0.83, 0); });
    },
    fridge(s, w, d) { s.box('steel', w, TALL, d, 0, 0, 0, 0.03); s.box('line', w * 0.9, 0.006, 0.012, 0, TALL, d * 0.4); },
    tv_unit(s, w, d) { s.box('wood', w, 0.38, d, 0, 0.04, 0); s.box('black', Math.min(w * 0.82, 1.86), 0.72, 0.05, 0, 0.46, -d * 0.18, 0.01); }
};
