import { describe, it, expect } from 'vitest';
import OPS from './fixtures/object_ops.json';
import { withParts, turnTogether } from '../shared/ObjectParts.js';
import { shortcutFrame } from '../shared/ShortcutGeometry.js';
import { EditorStateManager } from '../editor/EditorStateManager.js';
import { ShortcutTool } from '../editor/tools/ShortcutTool.js';

const SIZE = { imgW: OPS.canvas.w, imgH: OPS.canvas.h };
const floor = () => JSON.parse(JSON.stringify(OPS.objects));
const at = (o) => { const f = shortcutFrame(o, SIZE); return [f.x, f.y, f.rotation].map(v => Math.round(v * 10) / 10); };

describe('objects that belong together (the same cases as objects.py)', () => {
    OPS.cases.forEach(c => it(c.what, () => {
        const objects = floor();
        if (c.with_parts) { expect([...withParts(objects, c.with_parts)]).toEqual(c.are); return; }
        turnTogether(objects.filter(o => c.turn.includes(o.id)), c.by, { ...SIZE, mode: 'both' });
        expect(Object.fromEntries(objects.filter(o => c.turn.includes(o.id)).map(o => [o.id, at(o)]))).toEqual(c.at);
    }));

    it('ends on parts that name each other', () => {
        expect(withParts([{ id: 'a', part_of: 'b' }, { id: 'b', part_of: 'a' }], ['a']).size).toBe(2);
    });
});

describe('parts in the editor', () => {
    const editor = (selected) => {
        const state = new EditorStateManager(() => {}, () => {});
        Object.assign(state, { shortcuts: floor(), selectedShortcutIdx: selected, activeLayer: 'decor' });
        return state;
    };

    it('drags the parts along, and only the parts', () => {
        const state = editor(0), canvas = { activeMode: 'horizontal', ...SIZE };
        const tool = new ShortcutTool(canvas, state);
        tool.onDown({}, { kind: 'shortcut', id: 'unit' }, { x: 200, y: 200 });
        tool.onMove({ altKey: true }, { x: 230, y: 190 });
        expect(state.shortcuts.map(at)).toEqual([[230, 190, 0], [230, 210, 0], [330, 210, 0], [600, 200, 350]]);
    });

    it('a copy is a whole of its own', () => {
        const state = editor(0);
        expect(state.duplicateSelection().name).toBe('Shelf unit copy');
        const [unit, board, lamp] = state.shortcuts.slice(4);
        expect([unit.part_of, board.part_of, lamp.part_of]).toEqual([undefined, unit.id, board.id]);
        expect(state.selectionIndices()).toEqual([4]);
    });

    it('deletes the parts with it', () => {
        const state = editor(1);
        state.deleteSelection();
        expect(state.shortcuts.map(o => o.id)).toEqual(['unit', 'sofa']);
    });
});
