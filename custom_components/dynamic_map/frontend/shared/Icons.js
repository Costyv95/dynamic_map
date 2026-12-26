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
    broom: 'M14 3l-3 8M7 11h9l1.5 9h-12zM10 16v4M13.5 16v4',
    back: 'M19 12H5M11 6l-6 6l6 6',
    undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3',
    redo: 'M16 5l4 4l-4 4M20 9H10a5 5 0 0 0 0 10h3',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    close: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    up: 'M6 15l6-6l6 6',
    down: 'M6 9l6 6l6-6',
    next: 'M9 6l6 6l-6 6',
    more: 'M4 12a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M10.8 12a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M17.6 12a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0',
    trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
    copy: 'M9 9h11v11H9zM5.5 15H4V4h11v1.5',
    turn: 'M19 12a7 7 0 1 1-2.3-5.2M19 3.5V8h-4.5',
    several: 'M4 7l2 2l3-4M4 16l2 2l3-4M12.5 7H20M12.5 16H20',
    split: 'M12 3v4M12 10v4M12 17v4M8 6H4v12h4M16 6h4v12h-4',
    join: 'M4 4h10v10H4zM10 10h10v10H10z',
    sofa: 'M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M6 14v-1.5a1.5 1.5 0 0 0-3 0V17a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-4.5a1.5 1.5 0 0 0-3 0V14zM6 18v2M18 18v2',
    plug: 'M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0zM12 16.5V21',
    rooms: 'M4 4h16v16H4zM4 12h6M10 4v5M20 12h-4M14.5 20v-6',
    wall: 'M3 6h18v12H3zM3 10h18M3 14h18M9 6v4M15 6v4M6 10v4M12 10v4M18 10v4M9 14v4M15 14v4',
    antenna: 'M12 13v8M10 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8 15a5.6 5.6 0 0 1 0-8M16 7a5.6 5.6 0 0 1 0 8M5.3 17.7a9.5 9.5 0 0 1 0-13.4M18.7 4.3a9.5 9.5 0 0 1 0 13.4',
    floors: 'M12 4l9 4.5l-9 4.5l-9-4.5zM3 13l9 4.5l9-4.5',
    cloud: 'M7 18a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17 9.5a4.25 4.25 0 0 1 0 8.5z',
    bolt: 'M13 3L5 13.5h6L10 21l8-10.5h-6z',
    code: 'M8 7l-5 5l5 5M16 7l5 5l-5 5',
    keyboard: 'M3 7h18v10H3zM7 10.5h.01M10.5 10.5h.01M14 10.5h.01M17.5 10.5h.01M8 14h8',
    eye: 'M3 12c3-5 6-6.5 9-6.5S18 7 21 12c-3 5-6 6.5-9 6.5S6 17 3 12zM9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
    fan: 'M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M12 10.5C10 8 10 3.5 13 3.5S15.5 8 12.8 10.7M13.5 12c2.5-2 7-2 7 1s-4.5 2.5-7.2-.2M12 13.5c2 2.5 2 7-1 7s-2.5-4.5.2-7.2M10.5 12c-2.5 2-7 2-7-1s4.5-2.5 7.2.2',
    window: 'M5 3.5h14v17H5zM5 12h14M12 3.5v17',
    door: 'M6 20.5V3.5h12v17M3.5 20.5h17M14.5 12v1',
    lock: 'M6 11h12v9.5H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11M12 15v2',
    music: 'M9 18V5.5l10-2V16M4 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M14 16a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
    sun: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4',
    battery: 'M3 8h15v8H3zM21 10.5v3M6 11v2M9 11v2',
    person: 'M8.5 7.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M5 20.5c0-4 3-6.5 7-6.5s7 2.5 7 6.5',
    flame: 'M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5c.3 1.5 1 2.3 2 2.5c-.5-3.5 0-6.5 1.5-9z',
    alert: 'M12 4l9 16H3zM12 10v4.5M12 17.3v.01',
    unlinked: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M6 6l12 12',
    home: 'M4 11l8-7l8 7M6 9.5V20h12V9.5M10 20v-5.5h4V20',
    gauge: 'M4.5 17.5a8.5 8.5 0 1 1 15 0M12 14l4-4.5',
    play: 'M8 5.5v13l10.5-6.5z',
    pause: 'M8.5 5.5v13M15.5 5.5v13',
    water: GLYPHS.water.d,
    robot: GLYPHS.robot.d,
    power: GLYPHS.power.d,
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'
};

export const iconPath = (name) => PATHS[name];

/** An icon's markup, in the current text colour; the control that shows it carries the words. */
export function icon(name, size = 22) {
    return `<svg class="dm-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
}
