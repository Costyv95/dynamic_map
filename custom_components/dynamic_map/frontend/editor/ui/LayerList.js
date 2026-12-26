import { el, glyph } from './dom.js';
import { layerOf } from './binding.js';
import { furniturePicture } from './AddPanel.js';
import { drawnKind, kindOf, OBJECT_KINDS } from '../../shared/ObjectKinds.js';
import { iconPath } from '../../shared/Icons.js';
import { glyphFor } from '../../shared/Glyphs.js';
import { roomOfBadge } from '../../card/BadgeRoom.js';
import { SVG_NS } from '../../core/MapScene.js';

const FIND_FROM = 12;   // so many need a search field
const ELSEWHERE = 'Not in a room';

/** A thing as it is on the map: its drawing, or the line icon of its device. */
function picture(sc) {
    const kind = drawnKind(sc);
    if (kind) return furniturePicture(kind, 40, 32);
    const svg = glyph('plug', 24), path = document.createElementNS(SVG_NS, 'path'), lamp = /light|lamp|lantern/.test(kindOf(sc) || '');
    path.setAttribute('d', glyphFor(sc.config?.image || kindOf(sc), sc.entity_id, lamp)?.d || iconPath('plug'));
    svg.replaceChildren(path);
    return svg;
}

/** The things of a layer by room, to pick one that is hard to tap. */
export function renderLayerList(ctx, layer) {
    const { state } = ctx;
    const things = state.shortcuts.map((sc, idx) => ({ sc, idx, name: sc.name || OBJECT_KINDS[kindOf(sc)]?.label || 'Unnamed', room: roomOfBadge(state.rooms, sc)?.name || ELSEWHERE }))
        .filter(({ sc }) => layerOf(sc) === layer);
    if (!things.length) return el('div.dm-empty', {}, layer === 'decor' ? 'No furniture on this floor yet.' : 'No devices on this floor yet.');
    const rooms = [...new Set(things.map(t => t.room))].sort((a, b) => (a === ELSEWHERE) - (b === ELSEWHERE) || a.localeCompare(b));
    const list = el('div.dm-groups');
    const show = (text) => {
        const words = text.toLowerCase().split(/\s+/).filter(Boolean);
        const found = things.filter(t => words.every(w => `${t.name} ${t.room}`.toLowerCase().includes(w)));
        list.replaceChildren(...rooms.map(room => [room, found.filter(t => t.room === room).sort((a, b) => a.name.localeCompare(b.name))]).filter(([, all]) => all.length).map(([room, all]) =>
            el('div.dm-group', {}, el('h4', {}, room), el('div.dm-list', {}, all.map(({ sc, idx, name }) =>
                el('button.dm-list-item', { type: 'button', onClick: () => { state.selectedShortcutIdx = idx; state.selectedRooms = []; ctx.select(); } },
                    el('span.dm-pic', {}, picture(sc)), el('span', {}, name)))))));
        if (!found.length) list.replaceChildren(el('div.dm-empty', {}, 'Nothing here has that name.'));
    };
    show('');
    return [things.length < FIND_FROM ? null : el('input', { type: 'search', placeholder: 'Find by name or room', 'aria-label': 'Find by name or room', onInput: (e) => show(e.target.value) }), list];
}
