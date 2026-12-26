import { parts } from '../solids.js';

export const storage = {
    cabinet(s, w, d) { s.box('white', w, 0.72, d, 0, 0.02, 0, 0.015); s.box('oak', w + 0.01, 0.03, d + 0.01, 0, 0.74, 0, 0.01); },
    wardrobe(s, w, d, { doors } = {}) {
        s.box('white', w, s.tall, d, 0, 0, 0, 0.01);
        const count = doors || Math.max(1, Math.round(w / 0.5));
        for (let i = 1; i < count; i++) s.box('line', 0.012, 0.008, d, -w / 2 + w / count * i, s.tall, 0);
    },
    shelf(s, w, d, { bays } = {}) {
        const count = bays || Math.max(1, Math.round(w / 0.45)), top = (s.own || 0.83) - 0.03, boards = Math.max(1, Math.round(top / 0.4));
        for (let i = 0; i <= boards; i++) s.box('wood', w, 0.03, d, 0, top / boards * i, 0);
        for (let i = 0; i <= count; i++) s.box('wood', 0.025, top, d, -w / 2 + w / count * i, 0.02, 0);
        if (top > 1.5) return;
        // Books on top, a gap now and then; the same shelf is always filled the same way.
        const n = Math.floor((w - 0.16) / 0.055);
        parts(w - 0.16, Math.max(1, n)).forEach((x, i) => { if (i * 7 % 11 > 2) s.box('cushion', 0.036, 0.18 + (i * 5 % 7) * 0.014, d * 0.6, x, top + 0.03, 0); });
    },
    piano(s, w, d) {
        s.box('dark', w, 0.62, d * 0.5, 0, 0, -d * 0.25);
        s.box('dark', w, 0.14, d, 0, 0.6, 0);
        s.box('white', w * 0.92, 0.015, d * 0.34, 0, 0.74, d * 0.28, 0.004);
        for (const x of parts(w * 0.92, Math.max(5, Math.round(w / 0.035)))) s.box('black', 0.011, 0.012, d * 0.2, x, 0.752, d * 0.21, 0.003);
    },
    printer_3d(s, w, d) {
        s.box('dark', w, 0.08, d, 0, 0, 0);
        s.box('black', w * 0.64, 0.02, d * 0.64, 0, 0.1, 0);
        for (const a of [-1, 1]) s.box('dark', 0.03, 0.42, 0.04, a * (w / 2 - 0.015), 0.08, 0);
        s.box('steel', w, 0.03, 0.03, 0, 0.3, 0);
        s.box('black', 0.07, 0.09, 0.07, 0, 0.26, 0.02);
        s.box('dark', w, 0.03, 0.04, 0, 0.47, 0);
    },
    fridge(s, w, d) { s.box('steel', w, s.tall, d, 0, 0, 0, 0.03); s.box('line', w * 0.9, 0.006, 0.012, 0, s.tall, d * 0.4); },
    tv_unit(s, w, d) { s.box('wood', w, 0.38, d, 0, 0.04, 0); s.box('black', Math.min(w * 0.82, 1.86), 0.72, 0.05, 0, 0.46, -d * 0.18, 0.01); }
};
