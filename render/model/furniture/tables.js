import { corners, parts } from '../solids.js';
import { chair } from './seating.js';

const legs = (s, w, d, h, thick) => { for (const [a, b] of corners) s.box('wood', thick, h, thick, a * (w / 2 - 0.1), 0, b * (d / 2 - 0.1), 0.015); };

export const tables = {
    table(s, w, d, { round } = {}) {
        if (round) {
            s.round('wood', 0.5, 0.5, 0.05, 0, 0.36, 0).scale.set(w, 1, d);
            s.round('wood', 0.05, 0.18, 0.36, 0, 0, 0);
            return;
        }
        s.box('wood', w, 0.05, d, 0, 0.36, 0);
        for (const a of [-1, 1]) s.box('wood', w * 0.8, 0.34, 0.06, 0, 0.01, a * d * 0.32);
    },
    dining_table(s, w, d, { per_side } = {}) {
        // The box holds the chairs too, as in shared/FurnitureKinds.js.
        const seat = Math.min(0.5, Math.max(0.2, Math.min(w, d) * 0.26)), tw = w - seat * 1.2, td = d - seat * 1.2;
        s.box('wood', tw, 0.05, td, 0, 0.7, 0, 0.025);
        legs(s, tw, td, 0.7, 0.07);
        for (const x of parts(tw, per_side || Math.max(1, Math.floor(tw / (seat * 1.5))))) {
            s.part(x, -td / 2 - seat * 0.12, 0, c => chair(c, seat));
            s.part(x, td / 2 + seat * 0.12, Math.PI, c => chair(c, seat));
        }
        s.part(-tw / 2 - seat * 0.12, 0, Math.PI / 2, c => chair(c, seat));
        s.part(tw / 2 + seat * 0.12, 0, -Math.PI / 2, c => chair(c, seat));
        s.round('porcelain', 0.13, 0.07, 0.09, 0, 0.75, 0);
    },
    desk(s, w, d) {
        s.box('wood', w, 0.04, d, 0, 0.71, 0, 0.015);
        legs(s, w, d, 0.71, 0.05);
        const screen = Math.min(0.62, w * 0.5);
        s.box('black', screen, 0.34, 0.04, 0, 0.86, -d * 0.28, 0.012);
        s.box('black', 0.22, 0.012, 0.18, 0, 0.752, -d * 0.28);
        s.box('white', screen * 0.72, 0.02, 0.13, 0, 0.752, d * 0.12);
    }
};
