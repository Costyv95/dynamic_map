import { el, clear, button, glyph, iconButton } from './dom.js';
import { layer } from '../Layers.js';
import { layerOf } from './binding.js';
import { OBJECT_KINDS, drawnKind, kindOf } from '../../shared/ObjectKinds.js';
import { roomOfBadge } from '../../card/BadgeRoom.js';
import { WALL_DEFAULT_THICKNESS } from '../../shared/WallGeometry.js';
import { bumpWall } from './WallPanel.js';
import { joinRooms } from './RoomPanel.js';
import { turnTogether } from '../../shared/ObjectParts.js';
import { isUpright } from '../../shared/ShortcutGeometry.js';

/**
 * The top of the sheet, always in sight: what is being edited, and what can be
 * done with it now, as buttons. Everything a mouse does with a key held down
 * (draw, split, join, pick several, take a corner out) is here too, so a
 * finger can.
 *
 *   { title, sub, add: { label, run }, actions: [{ icon, label, run, on, danger, main, disabled }], close }
 */
export function headFor(ctx, panel) {
    const { state, app } = ctx;
    const clearAll = () => { state.clearSelection(); ctx.select(); };
    if (panel === 'more') return { title: 'More', sub: app.floorLabel(state.activeFloor) };
    if (panel === 'add') return { title: 'Add furniture', sub: 'It lands in the middle of what you see', close: () => app.ui.show(null) };
    return busy(ctx) || chosenThings(ctx, clearAll) || chosenWall(ctx, clearAll) || chosenRooms(ctx, clearAll) || overview(ctx);
}

/** Something is being drawn or placed: what the next tap does, and how to stop. */
function busy({ state, app }) {
    const { roomTool, wallTool } = app.router;
    const drawing = (title, points, enough, tool) => ({
        title, sub: points.length ? `${points.length} corner${points.length === 1 ? '' : 's'}. Tap the map for the next one` : 'Tap the map where it starts',
        actions: [
            { icon: 'undo', label: 'Last corner', disabled: !points.length, run: () => { points.pop(); app.redraw(); } },
            { icon: 'close', label: 'Cancel', run: () => tool.cancel() },
            { icon: 'check', label: 'Finish', main: true, disabled: points.length < enough, run: () => tool.finish() }
        ]
    });
    const waiting = (title, sub) => ({ title, sub, actions: [{ icon: 'close', label: 'Cancel', run: () => { state.arm = null; state.placingProxy = null; app.redraw(); } }] });
    if (state.placingProxy) return waiting(state.placingProxy.name || 'Bluetooth proxy', 'Tap where it sits on the map');
    if (state.drawingWall) return drawing('Draw a wall', state.drawingWall, 2, wallTool);
    if (state.drawingPolygon) return drawing('Draw a room', state.drawingPolygon, 3, roomTool);
    if (state.arm === 'split') return waiting('Split the room', 'Draw a line across it');
    if (state.arm === 'join') return waiting('Join with another room', 'Tap the other room');
    return null;
}

function chosenThings(ctx, close) {
    const { state, canvas, app } = ctx, all = state.selectionIndices().map(i => state.shortcuts[i]);
    if (!all.length) return null;
    const [sc] = all, several = state.arm === 'several', kind = OBJECT_KINDS[kindOf(sc)]?.label, room = roomOfBadge(state.rooms, sc)?.name;
    const turn = () => {
        turnTogether(state.movingIndices().map(i => state.shortcuts[i]), 90, { mode: canvas.linkOrientations === false ? canvas.activeMode : 'both', imgW: canvas.imgW, imgH: canvas.imgH, hass: canvas._hass });
        state.saveState(); app.redraw();
    };
    return {
        title: all.length > 1 ? `${all.length} things` : sc.name || kind || 'Thing',
        sub: several ? 'Tap things to add or remove them' : all.length > 1 ? 'They move and turn together' : [kind !== sc.name && kind, room].filter(Boolean).join(' · ') || layer(layerOf(sc)).title,
        actions: [
            { icon: 'turn', label: 'Turn', run: turn, disabled: all.length === 1 && !drawnKind(sc) && isUpright(sc) },
            { icon: 'copy', label: 'Duplicate', run: () => { state.duplicateSelection(); ctx.select(); } },
            { icon: 'several', label: several ? 'Done' : 'Pick more', on: several, run: () => { state.arm = several ? null : 'several'; app.redraw(); } },
            { icon: 'trash', label: 'Delete', danger: true, run: () => app.deleteSelected() }
        ],
        close
    };
}

function chosenWall({ state, app }, close) {
    const wall = state.activeLayer === 'walls' && state.walls[state.selectedWallIdx];
    if (!wall) return null;
    const bump = (by) => () => { bumpWall(state, wall, by); app.redraw(); };
    return {
        title: `Wall ${state.selectedWallIdx + 1}`, sub: `${Number(wall.thickness) || WALL_DEFAULT_THICKNESS} thick, ${wall.points.length} corners`,
        actions: [
            { icon: 'minus', label: 'Thinner', run: bump(-1) },
            { icon: 'plus', label: 'Thicker', run: bump(1) },
            cornerOut(state, app, wall.points, 2, 'wall-vertex'),
            { icon: 'trash', label: 'Delete', danger: true, run: () => app.deleteSelected() }
        ],
        close
    };
}

function chosenRooms({ state, app }, close) {
    if (!state.selectedRooms.length) return null;
    const rooms = state.selectedRooms.map(i => state.rooms[i]).filter(Boolean), [room] = rooms;
    if (rooms.length > 1) {
        return {
            title: rooms.map(r => r.name || 'Room').join(' and '), sub: 'Make them one room', close,
            actions: [{ icon: 'close', label: 'Cancel', run: close }, { icon: 'join', label: 'Join', main: true, disabled: rooms.length !== 2, run: () => { joinRooms(state); app.redraw(); } }]
        };
    }
    if (!room) return null;
    const area = (state.haAreas || []).find(a => a.id === room.area_id)?.name;
    const arm = (what) => () => { state.arm = what; state.corner = null; app.redraw(); };
    return {
        title: room.name || 'Room', sub: !room.area_id ? 'Room without an area' : area && area !== room.name ? `Room, area ${area}` : 'Room',
        actions: !state.isEditMode ? null : [
            { icon: 'split', label: 'Split', run: arm('split') },
            { icon: 'join', label: 'Join', disabled: state.rooms.length < 2, run: arm('join') },
            cornerOut(state, app, room.polygon, 3, 'vertex'),
            { icon: 'trash', label: 'Delete', danger: true, run: () => app.deleteSelected() }
        ],
        close
    };
}

/** Take out the corner that was tapped last, while enough stay. */
const cornerOut = (state, app, points, least, handle) => ({
    icon: 'minus', label: 'Drop corner', title: 'Tap a corner on the map, then take it out here',
    disabled: state.corner?.handle !== handle || points.length <= least,
    run: () => { points.splice(state.corner.idx, 1); state.corner = null; state.saveState(); app.redraw(); }
});

function overview({ state, app }) {
    const { id, title, add } = layer(state.activeLayer);
    const count = { rooms: state.rooms.length, walls: state.walls.length, proxies: state.proxies.length }[id] ?? state.shortcuts.filter(sc => layerOf(sc) === id).length;
    return { title, sub: `${count || 'None'} on this floor`, add: add && { label: 'Add', title: add, run: () => app.add() } };
}

/** Draws `head` into `root`; `sheet` = { open, toggle } on a phone. */
export function drawHead(root, head, sheet) {
    const action = (a) => el(`button.dm-act${a.danger ? '.danger' : ''}${a.main ? '.primary' : ''}`, {
        type: 'button', onClick: a.run, disabled: a.disabled, title: a.title, 'aria-pressed': a.on === undefined ? undefined : String(a.on)
    }, glyph(a.icon), el('span', {}, a.label));
    clear(root);
    root.append(...[
        el('div.dm-head-row', {},
            el('button.dm-head-title', { type: 'button', 'aria-expanded': String(sheet.open), onClick: sheet.toggle },
                el('strong', {}, head.title), el('span.dm-hint', {}, head.sub)),
            head.add ? button(head.add.label, head.add.run, { icon: 'plus', title: head.add.title }) : null,
            iconButton(sheet.open ? 'down' : 'up', sheet.open ? 'Show the map' : 'Show the details', sheet.toggle, { kind: 'dm-sheet-toggle' }),
            head.close ? iconButton('close', 'Close', head.close) : null),
        head.actions ? el('div.dm-acts', { role: 'toolbar', 'aria-label': 'What to do with it' }, head.actions.map(action)) : null
    ].filter(Boolean));
}
