import { GLYPHS } from './Glyphs.js';

/** The line icons of the map's own controls, in the same 24 x 24 stroke as the devices' (Glyphs.js). */
const PATHS = {
    search: 'M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M16 16l4.5 4.5',
    menu: 'M4 7h16M4 12h16M4 17h16',
    edit: 'M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z',
    scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 7.5l4 2.2v4.6l-4 2.2l-4-2.2V9.7zM8 9.7l4 2.3l4-2.3M12 12v4.5',
    pin: 'M12 21c4-4.5 6-7.8 6-11a6 6 0 1 0-12 0c0 3.2 2 6.5 6 11zM10 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
    bulb: GLYPHS.bulb.d,
    thermometer: 'M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0z',
    broom: 'M14 3l-3 8M7 11h9l1.5 9h-12zM10 16v4M13.5 16v4'
};

/** An icon's markup, in the current text colour; the control that shows it carries the words. */
export function icon(name, size = 22) {
    return `<svg class="dm-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
}
