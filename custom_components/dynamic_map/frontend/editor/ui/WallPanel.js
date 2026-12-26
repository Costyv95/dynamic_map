import { el, field, numberInput, colorInput } from './dom.js';
import { WALL_DEFAULT_THICKNESS, WALL_DEFAULT_COLOR } from '../../shared/WallGeometry.js';

const thicknessOf = (wall) => Number(wall.thickness) || WALL_DEFAULT_THICKNESS;

/** A wall `by` thicker; the next one drawn is like it. One undo step. */
export function bumpWall(state, wall, by) {
    wall.thickness = Math.max(1, Math.min(60, thicknessOf(wall) + by));
    state.lastWallThickness = wall.thickness;
    state.saveState();
}

/** The chosen wall, or the walls of this floor to pick one. */
export function renderWallPanel(ctx) {
    const { state } = ctx, wall = state.walls[state.selectedWallIdx];
    if (wall) {
        const commit = () => { state.saveState(); state.requestDrawCallback(); };
        return [
            field('Thickness', numberInput({ value: thicknessOf(wall), min: 1, max: 60, onChange: (v) => { if (v >= 1) { bumpWall(state, wall, v - thicknessOf(wall)); ctx.select(); } } }), { hint: 'In map units.' }),
            field('Colour', colorInput(wall.color || WALL_DEFAULT_COLOR, (v) => { wall.color = v; state.requestDrawCallback(); }, (v) => { if (v) { wall.color = v; state.lastWallColor = v; } commit(); })),
            el('p.dm-hint', {}, 'Drag the wall to move it, or a corner to reshape it.')
        ];
    }
    return state.walls.length ? el('div.dm-list', {}, state.walls.map((w, idx) => el('button.dm-list-item', { type: 'button', onClick: () => { state.selectedWallIdx = idx; ctx.select(); } },
        el('span', {}, `Wall ${idx + 1}`), el('span.dm-hint', {}, `${w.points.length} corners, ${thicknessOf(w)} thick`))))
        : el('div.dm-empty', {}, 'No walls on this floor yet.');
}
