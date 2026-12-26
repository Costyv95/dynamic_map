import { el, field, section, textInput, select, colorInput } from './dom.js';
import { renderAreaImport } from './AreaImport.js';

/** The rooms of this floor, to pick one. */
export function renderRoomsOverview(ctx) {
    const { state } = ctx;
    return [
        state.rooms.length ? el('div.dm-list', {}, state.rooms.map((r, idx) => el('button.dm-list-item', { type: 'button', onClick: () => { state.selectedRooms = [idx]; ctx.select(); } },
            el('span.dm-swatch-dot', { style: { background: r.color || '#64748b' } }), el('span', {}, r.name || 'Unnamed room')))) : el('div.dm-empty', {}, 'No rooms on this floor yet.'),
        el('p.dm-hint', {}, 'Tap a room to change its outline: drag a corner, or tap an edge to add one.')
    ];
}

export function renderRoomPanel(ctx) {
    const { state, app } = ctx;
    if (state.selectedRooms.length >= 2) return el('p.dm-hint', {}, 'The first room keeps its name, area and colour.');
    const room = state.rooms[state.selectedRooms[0]];
    if (!room) return renderRoomsOverview(ctx);
    const areas = [{ value: '', label: 'None' }, ...(state.haAreas || []).map(a => ({ value: a.id, label: a.name }))];
    const commit = () => { state.saveState(); state.requestDrawCallback(); ctx.syncLists(); };

    const entityInput = textInput({ value: room.entity_id || '', placeholder: 'None. Type a name to find one',
        onInput: (v) => { room.entity_id = v; }, onChange: commit });
    const entityField = app.attachAutocomplete(entityInput);

    return [
        section('Room', [
            field('Name', textInput({ value: room.name || '', placeholder: 'e.g. Living room',
                onInput: (v) => { room.name = v; state.requestDrawCallback(); }, onChange: commit })),
            field('Home Assistant area', select(areas, room.area_id || '', (v) => {
                room.area_id = v;
                const area = (state.haAreas || []).find(a => a.id === v);
                if (area && area.default_light && !room.entity_id) { room.entity_id = area.default_light; entityInput.value = area.default_light; }
                commit();
            }), { hint: 'Its devices, lights and people show in this room.' }),
            field('Main light', entityField, { hint: 'The room fills with its colour while this is on.' }),
            field('Colour', colorInput(room.color || '#333333',
                (v) => { room.color = v; localStorage.setItem('lastRoomColor', v); state.requestDrawCallback(); },
                (v) => { if (v) room.color = v; commit(); }))
        ], { key: 'room' }),
        renderAreaImport(ctx, room)
    ];
}

/** The two chosen rooms as one; the first keeps its name and settings. */
export function joinRooms(state) {
    if (state.selectedRooms.length !== 2 || !window.PolyBool) return;
    const [i, j] = state.selectedRooms, first = state.rooms[i], second = state.rooms[j];
    const { regions } = window.PolyBool.union({ regions: [first.polygon], inverted: false }, { regions: [second.polygon], inverted: false });
    if (!regions.length) return;
    first.polygon = regions[0];
    first.name = first.name || second.name;
    state.rooms.splice(j, 1);
    state.selectedRooms = [state.rooms.indexOf(first)];
    state.saveState();
}
