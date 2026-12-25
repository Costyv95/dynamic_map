import { corners } from '../solids.js';

const block = (s, w, d) => s.box('white', w, 0.86, d, 0, 0, 0, 0.01);

function sink(s, x, z) {
    s.box('steel', 0.5, 0.012, 0.38, x, 0.895, z);
    s.box('line', 0.42, 0.006, 0.3, x, 0.906, z);
    s.round('steel', 0.015, 0.015, 0.2, x, 0.9, z - 0.21);
}

export const kitchenBath = {
    counter(s, w, d) { block(s, w, d); s.box('stone', w + 0.01, 0.04, d + 0.02, 0, 0.86, 0, 0.008); },
    sink(s, w, d) { block(s, w, d); s.box('stone', w, 0.04, d, 0, 0.86, 0, 0.008); sink(s, 0, 0.02); },
    hob(s, w, d) {
        block(s, w, d);
        s.box('black', w * 0.96, 0.045, d * 0.92, 0, 0.86, 0, 0.01);
        for (const [a, b] of corners) s.round('steel', w * 0.13, w * 0.13, 0.006, a * w * 0.22, 0.905, b * d * 0.22);
    },
    washer(s, w, d) { block(s, w, d); s.box('line', w * 0.9, 0.006, 0.06, 0, 0.86, d * 0.36); },
    bathtub(s, w, d) {
        // Four rims around a floor, so light falls into it.
        const rim = 0.09;
        for (const a of [-1, 1]) { s.box('porcelain', w, 0.56, rim, 0, 0, a * (d - rim) / 2, 0.03); s.box('porcelain', rim, 0.56, d, a * (w - rim) / 2, 0, 0, 0.03); }
        s.box('porcelain', w - rim, 0.16, d - rim, 0, 0, 0);
        s.box('steel', 0.05, 0.14, 0.05, w / 2 - 0.05, 0.56, 0);
    },
    shower(s, w, d) { s.box('porcelain', w, 0.05, d, 0, 0, 0); s.round('steel', 0.05, 0.05, 0.01, 0, 0.05, 0); s.box('line', w, 0.004, 0.03, 0, 1.2, d / 2); },
    toilet(s, w, d) {
        s.box('porcelain', w, 0.78, d * 0.26, 0, 0, -d / 2 + d * 0.13, 0.04);
        s.round('porcelain', w * 0.42, w * 0.3, 0.42, 0, 0, d * 0.12).scale.z = 1.25;
        s.round('white', w * 0.43, w * 0.43, 0.03, 0, 0.42, d * 0.12).scale.z = 1.25;
    },
    washbasin(s, w, d) {
        s.box('white', w, 0.8, d, 0, 0, 0, 0.03);
        s.round('porcelain', w * 0.34, w * 0.28, 0.1, 0, 0.8, 0.02).scale.z = d / w;
        s.round('line', w * 0.27, w * 0.27, 0.004, 0, 0.9, 0.02).scale.z = d / w;
        s.round('steel', 0.014, 0.014, 0.2, 0, 0.8, -d * 0.4);
    }
};
