import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EditorApp } from '../editor.js';   // here, not in a test: loading it takes longer than a test may on a busy host
import { SHELL } from '../editor/Shell.js';
import { layoutsDiffer, copyLayout } from '../editor/ui/SizePanel.js';
import { applyRawJson } from '../editor/ui/RawJsonDialog.js';
import { stripRuntimeKeys } from '../shared/ApiManager.js';
import { setHass } from '../shared/HassApi.js';
import { fakeHouse } from './fakeHouse.js';

const ROOMS = [{ id: 'r1', name: 'Living', polygon: [[10, 10], [60, 10], [60, 50], [10, 50]], color: '#336699' }];
const SHORTCUTS = [
    { id: 's1', name: 'Lamp', type: 'light', entity_id: 'light.l', position: [30, 30], scaleX: 2, scaleY: 2, config: { shape: 'rect', proportional: false, color: '#f59e0b', states: [{ id: 'on', name: 'On', state_entity: 'light.l', operator: '==', value: 'on', color: '#00ff00' }] } },
    { id: 's2', name: 'Sofa', type: 'generic', position: [50, 40], config: { shape: 'rect', decor: true, transparent: true } }
];

async function boot() {
    document.body.innerHTML = SHELL;
    localStorage.clear();   // no stale drafts between tests
    setHass(fakeHouse({ 'rooms_floor1.json': ROOMS, 'shortcuts_floor1.json': SHORTCUTS, 'config_floor1.json': { rotation_mode: 'auto', walls: [] } }).hass);
    vi.spyOn(global, 'Image').mockImplementation(function () {
        const img = { naturalWidth: 0, naturalHeight: 0 };
        Object.defineProperty(img, 'src', { set() { setTimeout(() => img.onerror && img.onerror(), 0); } });
        return img;
    });
    const app = new EditorApp();
    app.setFloors([1, 2]);
    await app.loadFloor(1);
    return app;
}

const inspector = () => document.getElementById('inspector');
const tab = (id) => document.querySelector(`#layers [data-tab="${id}"]`);
const act = (label) => [...inspector().querySelectorAll('.dm-act')].find(b => b.textContent === label);
const labels = () => [...inspector().querySelectorAll('.dm-field-label')].map(l => l.textContent.trim());

describe('editor UI', () => {
    let app;
    beforeEach(async () => { app = await boot(); });
    // A draft timer left behind writes into the next test, whose boot then waits on "Restore them?" (as in EditorBoot).
    afterEach(() => { clearTimeout(app._draftTimer); vi.restoreAllMocks(); setHass({ fetchWithAuth: (url, init) => globalThis.fetch(url, init) }); });

    it('has the floors on top, and a tab per layer with the open one marked', () => {
        expect([...document.querySelectorAll('#toolbar [data-floor]')].map(b => b.dataset.floor)).toEqual(['1', '2']);
        const open = () => [...document.querySelectorAll('#layers [aria-current]')].map(t => t.dataset.tab);
        expect([...document.querySelectorAll('#layers button')].map(t => t.textContent)).toEqual(['Devices', 'Furniture', 'Rooms', 'Walls', 'More']);
        expect(open()).toEqual(['objects']);
        tab('walls').click();
        expect(open()).toEqual(['walls']);
        tab('more').click();
        expect(open()).toEqual(['more']);
        expect(inspector().textContent).toContain('Turn the map');
        tab('more').click();
        expect(open()).toEqual(['walls']);
    });

    it('every tool is a button in the sheet, so a finger can use it too', () => {
        const words = () => [...inspector().querySelectorAll('.dm-act')].map(b => b.textContent);
        app.state.selectedShortcutIdx = 0;
        app.ui.refresh();
        expect(words()).toEqual(['Turn', 'Duplicate', 'Pick more', 'Delete']);
        tab('rooms').click();
        app.state.selectedRooms = [0];
        app.ui.refresh();
        expect(words()).toEqual(['Split', 'Join', 'Drop corner', 'Delete']);
        expect(act('Drop corner').disabled).toBe(true);   // until one is tapped
        app.state.corner = { handle: 'vertex', idx: 3 };
        app.ui.refresh();
        act('Drop corner').click();
        expect(app.state.rooms[0].polygon).toHaveLength(3);
    });

    it('deleting offers to undo it', () => {
        app.state.selectedShortcutIdx = 0;
        app.ui.refresh();
        act('Delete').click();
        expect(app.state.shortcuts.map(s => s.id)).toEqual(['s2']);
        const toast = document.querySelector('.dm-toast');
        expect(toast.textContent).toContain('Deleted Lamp.');
        toast.querySelector('button').click();
        expect(app.state.shortcuts.map(s => s.id)).toEqual(['s1', 's2']);
    });

    it('new furniture is picked from drawings and lands on its own layer', () => {
        tab('decor').click();
        app.add();
        const sofa = [...inspector().querySelectorAll('button')].find(b => /^Sofa/.test(b.textContent));
        expect(sofa.querySelector('svg')).toBeTruthy();
        sofa.click();
        expect(app.state.shortcuts).toHaveLength(3);
        expect(app.state.shortcuts[2]).toMatchObject({ kind: 'sofa', config: { decor: true } });
        expect(app.state.selectedShortcutIdx).toBe(2);
    });

    it('lists the layer items when nothing is selected and opens the object panel on selection', () => {
        expect(inspector().textContent).toContain('Lamp');
        app.state.selectedShortcutIdx = 0;
        app.ui.refresh();
        expect(labels()).toEqual(expect.arrayContaining(['Name', 'Device', 'Kind', 'Width', 'Height', 'Angle (°)', 'Moves and sizes count for']));
        expect(inspector().querySelector('input').value).toBe('Lamp');
    });

    it('the rooms layer turns on room editing and shows the room panel for a selection', () => {
        tab('rooms').click();
        expect(app.state.isEditMode).toBe(true);
        expect(inspector().querySelector('[title="Draw a room"]')).toBeTruthy();
        app.state.selectedRooms = [0];
        app.ui.refresh();
        expect(labels()).toEqual(expect.arrayContaining(['Name', 'Home Assistant area', 'Colour']));
    });

    it('editing the width writes the scale for both layouts and updates the badge', () => {
        app.state.selectedShortcutIdx = 0;
        app.ui.refresh();
        const width = [...inspector().querySelectorAll('.dm-field')].find(f => f.querySelector('.dm-field-label').textContent.trim() === 'Width').querySelector('input');
        width.value = '96';
        width.dispatchEvent(new Event('change'));
        const sc = app.state.shortcuts[0];
        expect(sc.scaleX).toEqual({ horizontal: 4, vertical: 4 });
        expect(app.canvas.shortcutElements.s1.shape.getAttribute('width')).toBe('96');
    });

    it('unlinking layouts from the size panel switches the write mode and shows the copy button', () => {
        app.state.selectedShortcutIdx = 0;
        app.ui.refresh();
        inspector().querySelector('[data-value="vertical"]').click();
        expect(app.canvas.linkOrientations).toBe(false);
        expect(app.canvas.activeMode).toBe('vertical');
        expect(inspector().textContent).toMatch(/Use this place and size on .+ too/);
    });

    it('previewing a state shows the editing badge and override markers', () => {
        app.state.selectedShortcutIdx = 0;
        app.ui.refresh();
        [...inspector().querySelectorAll('button')].find(b => b.textContent.includes('Preview')).click();
        expect(app.state.previewStateIdx).toBe(0);
        expect(inspector().textContent).toContain('Editing how it looks when "On"');
        expect(inspector().querySelectorAll('.dm-badge.dm-inherit').length).toBeGreaterThan(0);
        expect(app.canvas.shortcutElements.s1.shape.getAttribute('fill')).toBe('#00ff00');
    });

    it('a wall is drawn by taps, with the way back, out and on in the sheet', () => {
        tab('walls').click();
        expect(app.state.drawingWall).toBeNull();   // opening the layer draws nothing yet
        app.add();
        expect([act('Last corner').disabled, act('Finish').disabled]).toEqual([true, true]);
        app.router.wallTool.onClick({}, { x: 100, y: 100 });
        app.router.wallTool.onClick({}, { x: 100, y: 500 });
        expect(inspector().textContent).toContain('2 corners');
        act('Last corner').click();
        expect(act('Finish').disabled).toBe(true);
        app.router.wallTool.onClick({}, { x: 100, y: 700 });
        act('Finish').click();
        expect(app.state.walls).toHaveLength(1);
        expect(inspector().textContent).toContain('Wall 1');
        app.add();
        act('Cancel').click();
        expect([app.state.drawingWall, app.state.walls.length]).toEqual([null, 1]);
    });
});

describe('size panel helpers', () => {
    it('detects diverged layouts and copies one leg onto the other', () => {
        const sc = { position: { horizontal: [1, 1], vertical: [2, 2] }, scaleX: 2 };
        expect(layoutsDiffer(sc)).toBe(true);
        copyLayout(sc, 'horizontal', 'vertical');
        expect(sc.position.vertical).toEqual([1, 1]);
        expect(layoutsDiffer(sc)).toBe(false);
    });
});

describe('raw JSON and runtime keys', () => {
    it('lifts top-level keys out of a pasted config block', () => {
        const sc = { id: 'x', config: {} };
        applyRawJson(sc, { type: 'light', entity_id: 'light.a', color: '#fff' });
        expect(sc.type).toBe('light');
        expect(sc.config).toEqual({ color: '#fff' });
        applyRawJson(sc, { config: { icon: '💡' }, scaleX: 3 });
        expect(sc.config).toEqual({ icon: '💡' });
        expect(sc.scaleX).toBe(3);
    });

    it('stripRuntimeKeys drops _expanded and friends at any depth', () => {
        const out = stripRuntimeKeys([{ id: 'a', _expanded: true, config: { actions: [{ type: 'TOGGLE', _expanded: false }] } }]);
        expect(out).toEqual([{ id: 'a', config: { actions: [{ type: 'TOGGLE' }] } }]);
    });
});
