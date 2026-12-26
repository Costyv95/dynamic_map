/**
 * One set of line icons (24 x 24, stroked in the current colour) for the
 * devices on a drawn map. A device takes the first glyph whose `match` fits
 * its picture's file name (or its kind, object_kinds.json), else the one for its entity's domain.
 */
export const GLYPHS = {
    bulb: { d: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.1 1.3 1.2 2.4h5.2c.1-1.1.5-1.8 1.2-2.4A6 6 0 0 0 12 3z' },
    tree: { d: 'M12 3l5 7h-2.5l4 6H5.5l4-6H7zM12 16v5', match: /tree/, lamp: true },
    robot: { d: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M10 9a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8 16h8', match: /vacuum|robo/ },
    projector: { d: 'M5 8h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM14 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0', match: /projector/ },
    tv: { d: 'M4.5 5h15A1.5 1.5 0 0 1 21 6.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5v-9A1.5 1.5 0 0 1 4.5 5zM9 20.5h6', match: /[_-]tv([_.-]|$)/ },
    tablet: { d: 'M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM10.5 16h3', match: /tablet/ },
    air: { d: 'M5 5h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM7 17c0 1.5-1 2-2 2M12 17v3M17 17c0 1.5 1 2 2 2', match: /c_unit|air_?con/ },
    water: { d: 'M12 3.5c3.5 4.200 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2-5.8 5.5-10z', match: /water|pump|valve/ },
    power: { d: 'M12 4v7M7.5 7a7 7 0 1 0 9 0' }
};

const LAMPS = /_(lamp|light|light_strip|string_lights|outdoor_lantern)$/;   // a lamp nobody linked yet, by its kind
const BY_DOMAIN = { light: 'bulb', vacuum: 'robot', media_player: 'tv', climate: 'air', fan: 'air', valve: 'water' };

/** A lamp by its kind, with a device or without. */
export const isLampKind = (kind) => LAMPS.test(`_${kind}`);

/** { id, d, lamp } for a device's picture path and entity id. */
export function glyphFor(picture, entityId, isLamp = false) {
    const file = String(picture || '').split('/').pop().toLowerCase();
    const byPicture = Object.keys(GLYPHS).find(k => GLYPHS[k].match && GLYPHS[k].match.test(file));
    const id = byPicture || (isLamp || (!entityId && LAMPS.test(file)) ? 'bulb' : BY_DOMAIN[String(entityId || '').split('.')[0]] || 'power');
    return { id, d: GLYPHS[id].d, lamp: isLamp || !!GLYPHS[id].lamp };
}
