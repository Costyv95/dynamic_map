import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EditorApp } from '../editor.js';   // here, not in a test: loading it takes longer than a test may on a busy host
import { SHELL } from '../editor/Shell.js';
import { setHass } from '../shared/HassApi.js';
import { fakeHouse } from './fakeHouse.js';

/**
 * Boots the real editor entry (its shell + editor.js) in jsdom with a
 * mocked backend, then drives it through its public objects. This is the
 * test ADR 012 asked for: it exercises the wiring, not a hand-built state.
 */

const ROOMS = [{ id: 'r1', name: 'Living', polygon: [[10, 10], [60, 10], [60, 50], [10, 50]], color: '#336699', entity_id: 'light.l' }];
const SHORTCUTS = [
    { id: 's1', name: 'Lamp', type: 'light', entity_id: 'light.l', position: [30, 30], config: { shape: 'circle', color: '#f59e0b' } },
    { id: 's2', name: 'Sofa', type: 'generic', position: [50, 40], scaleX: 3, scaleY: 2, config: { shape: 'rect', decor: true, transparent: true } }
];
const CONFIG = { rotation_mode: 'auto', walls: [{ id: 'w1', points: [[10, 60], [60, 60]], thickness: 8 }] };

const ROOMS1 = 'rooms_floor1.json', SHORTCUTS1 = 'shortcuts_floor1.json', CONFIG1 = 'config_floor1.json';
let house;

/** Images never load in jsdom: fire onerror so the editor uses fallback sizes. */
function noImages() {
    vi.spyOn(global, 'Image').mockImplementation(function () {
        const img = { naturalWidth: 0, naturalHeight: 0 };
        Object.defineProperty(img, 'src', { set() { setTimeout(() => img.onerror && img.onerror(), 0); } });
        return img;
    });
}

async function boot() {
    document.body.innerHTML = SHELL;
    localStorage.clear();   // no stale drafts between tests
    house = fakeHouse({ [ROOMS1]: ROOMS, [SHORTCUTS1]: SHORTCUTS, [CONFIG1]: CONFIG });
    setHass(house.hass);
    noImages();
    const app = new EditorApp();
    await app.loadFloor(1);
    return app;
}

describe('editor boot through the real entry point', () => {
    let app;
    beforeEach(async () => { app = await boot(); });
    // A test that leaves the floor dirty leaves a 400 ms draft timer behind; on a
    // loaded host it fired after the next test's localStorage.clear() and the next
    // floor load waited forever on "Restore unsaved edits?" (30 s timeouts).
    afterEach(() => { clearTimeout(app._draftTimer); vi.restoreAllMocks(); setHass({ fetchWithAuth: (url, init) => globalThis.fetch(url, init) }); });

    it('mounts the card scene: rooms, walls, decor and badges land in the SVG', () => {
        const svg = document.querySelector('svg.dm-editor-svg');
        expect(svg).toBeTruthy();
        expect(svg.querySelectorAll('polygon.room-polygon').length).toBe(1);
        expect(svg.querySelectorAll('.dm-walls path').length).toBe(1);
        expect(svg.querySelectorAll('.dm-decor-layer .shortcut-group').length).toBe(1);
        expect(svg.querySelectorAll('.shortcut-group').length).toBe(2);
        expect(svg.querySelector('.dm-edit-overlay')).toBeTruthy();
        expect(svg.getAttribute('viewBox')).toMatch(/^[-\d.]+ [-\d.]+ [\d.]+ [\d.]+$/);
    });

    it('never binds tap actions on badges in the editor', () => {
        const badge = app.canvas.shortcutElements.s1;
        expect(badge.mapContext.interactive).toBe(false);
        const hass = { states: {}, callService: vi.fn() };
        app.canvas.setHass(hass);
        badge.group.dispatchEvent(new Event('pointerdown'));
        badge.group.dispatchEvent(new Event('pointerup'));
        expect(hass.callService).not.toHaveBeenCalled();
    });

    it('selecting a badge draws its handles in the overlay', () => {
        app.state.selectedShortcutIdx = 0;
        app.canvas.refresh();
        const overlay = document.querySelector('.dm-edit-overlay');
        const handles = () => [...overlay.querySelectorAll('[data-handle]')].map(h => h.dataset.handle).sort();
        expect(handles()).toEqual(expect.arrayContaining(['NE', 'ROT', 'SE', 'SW']));
        expect(handles()).not.toContain('N');   // a lamp is too small for handles on its sides: a finger would hit the wrong one
        app.state.setActiveLayer('decor');
        app.state.selectedShortcutIdx = 1;
        app.canvas.refresh();
        expect(handles()).toContain('ROT');
    });

    it('wall drawing renders its preview through the real state -> overlay path (ADR 012)', () => {
        app.state.setActiveLayer('walls');
        app.state.drawingWall = [[10, 10], [40, 10]];
        app.state.wallCursor = { x: 600, y: 100 };
        app.canvas.refresh();
        const overlay = document.querySelector('.dm-edit-overlay');
        expect(overlay.querySelectorAll('polyline').length).toBe(1);
        expect(overlay.querySelectorAll('line').length).toBe(1);
        expect(overlay.querySelectorAll('circle').length).toBe(2);
    });

    it('previewing a state re-renders the badge with that state forced', () => {
        const sc = app.state.shortcuts[0];
        sc.config.states = [{ id: 'on', name: 'On', state_entity: 'light.l', operator: '==', value: 'on', color: '#00ff00' }];
        app.state.selectedShortcutIdx = 0;
        app.state.previewStateIdx = 0;
        app.canvas.refresh();
        const badge = app.canvas.shortcutElements.s1;
        expect(badge.forcedState).toBe(sc.config.states[0]);
        expect(badge.shape.getAttribute('fill')).toBe('#00ff00');
    });

    it('live hass drives the preview once the bridge hands it over', () => {
        app.setHass({ states: { 'light.l': { state: 'on', attributes: {} } } });
        const badge = app.canvas.shortcutElements.s1;
        expect(badge._glowVisible).toBe(true);
    });

    it('adding a shortcut rebuilds the scene; undo removes it again', () => {
        app.state.shortcuts.push({ id: 's3', name: 'New', type: 'generic', position: [20, 20], config: {} });
        app.state.saveState();
        app.canvas.refresh();
        expect(document.querySelectorAll('.shortcut-group').length).toBe(3);
        app.state.undo();
        expect(document.querySelectorAll('.shortcut-group').length).toBe(2);
    });

    it('the save carries the floor config with walls', async () => {
        await app.save();
        expect(house.read(CONFIG1)).toMatchObject({ walls: CONFIG.walls, rotation_mode: 'auto' });
    });

    it('an undo after a save is unsaved, and its draft is written (#1738)', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            app.state.shortcuts = app.state.shortcuts.filter(s => s.id !== 's1');
            app.state.saveState();
            await app.save();
            expect(app.dirty.dirty).toBe(false);
            app.state.undo();
            expect(app.state.shortcuts.map(s => s.id)).toEqual(['s1', 's2']);
            expect(app.dirty.dirty).toBe(true);
            vi.advanceTimersByTime(500);
            expect(JSON.parse(localStorage.getItem('dm_draft_floor_1')).shortcuts.map(s => s.id)).toEqual(['s1', 's2']);
            app.state.redo();
            expect(app.dirty.dirty).toBe(true);
        } finally { vi.useRealTimers(); }
    });

    it('an edit made while a save is in flight stays unsaved, with its draft (#1738)', async () => {
        app.state.shortcuts[0].position = [70, 70];
        app.state.saveState();
        const save = house.hass.callService.getMockImplementation();
        let release;
        house.hass.callService.mockImplementation((...call) => new Promise(r => { release = () => r(save(...call)); }));
        const saving = app.save();
        await vi.waitFor(() => expect(release).toBeTypeOf('function'));
        app.state.shortcuts[0].position = [80, 80];                 // drag the lamp mid-save
        app.state.saveState();
        localStorage.setItem('dm_draft_floor_1', JSON.stringify({ ts: 1, shortcuts: [] }));   // stands in for the debounced draft
        release();
        await saving;
        expect(app.dirty.dirty).toBe(true);
        expect(localStorage.getItem('dm_draft_floor_1')).not.toBe(null);
    });

    it('changing the card rotation under More marks the floor unsaved (#1738)', () => {
        expect(app.dirty.dirty).toBe(false);
        app.ui.show('more');
        document.querySelector('#inspector [data-value="vertical"]').click();
        expect(app.dirty.dirty).toBe(true);
    });

    it('a second save while one is in flight is ignored (held Ctrl+S, #1739)', async () => {
        const save = vi.spyOn(app, 'save');
        await Promise.all([app.saveWithFeedback(), app.saveWithFeedback()]);
        expect(save).toHaveBeenCalledTimes(1);
        await app.saveWithFeedback();
        expect(save).toHaveBeenCalledTimes(2);   // the next save runs again
    });

    it('a plain save clears the draft and the dirty flag', async () => {
        app.state.shortcuts[0].position = [70, 70];
        app.state.saveState();
        localStorage.setItem('dm_draft_floor_1', JSON.stringify({ ts: 1, shortcuts: [] }));
        await app.save();
        expect(house.read(SHORTCUTS1)[0].position).toEqual([70, 70]);
        expect(app.dirty.dirty).toBe(false);
        expect(localStorage.getItem('dm_draft_floor_1')).toBe(null);
    });

    const dialogButton = (text) => vi.waitFor(() => {
        const b = [...document.querySelectorAll('.dm-dialog-host button')].find(x => x.textContent === text);
        expect(b).toBeTruthy();
        return b;
    });
    const rename = (name) => { app.state.shortcuts[0].name = name; app.state.saveState(); };

    it('a save over someone else\'s is refused; loading theirs keeps mine as a draft (#7665)', async () => {
        rename('Mine');
        house.put(SHORTCUTS1, [{ ...SHORTCUTS[0], name: 'Theirs' }]);
        const saving = app.saveWithFeedback();
        (await dialogButton('Load their version')).click();
        const restore = await dialogButton('Restore');
        expect(document.querySelector('.dm-dialog-host').textContent).toContain('changed since');
        expect(house.read(SHORTCUTS1)[0].name).toBe('Theirs');
        restore.click();
        await saving;
        expect([app.state.shortcuts[0].name, app.dirty.dirty]).toEqual(['Mine', true]);
        await app.save();   // on their version now, and asked for
        expect(house.read(SHORTCUTS1)[0].name).toBe('Mine');
    });

    it('follows a save made elsewhere while nothing is edited, and only says so while something is (#7665)', async () => {
        house.put(SHORTCUTS1, [{ ...SHORTCUTS[0], name: 'Theirs' }]);
        await app.loadData();
        expect(app.state.shortcuts.map(x => x.name)).toEqual(['Theirs']);
        rename('Mine');
        house.put(SHORTCUTS1, SHORTCUTS);
        await app.loadData();
        expect(app.state.shortcuts[0].name).toBe('Mine');
        expect(document.querySelector('.dm-toast').textContent).toContain('Someone else');
    });

    it('offers the host\'s own list of entities as soon as it comes, and the map\'s again without it (#7665)', () => {
        const hass = { states: { 'light.a': { entity_id: 'light.a', attributes: {} } }, areas: {}, fetchWithAuth: vi.fn() };
        const ids = () => app.state.allEntities.map(({ id }) => id);
        app.setHass(hass);
        expect(ids()).toEqual(['light.a']);
        app.setHass({ ...hass, entityList: [{ id: 'light.a', name: 'A' }, { id: 'light.b', name: 'B' }] });
        expect(ids()).toEqual(['light.a', 'light.b']);
        app.setHass(hass);
        expect(ids()).toEqual(['light.a']);
    });

    it('a save that waits for an approval says so, and one that is refused keeps the edits (#7665)', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            rename('Mine');
            let refuse;
            house.hass.callService.mockImplementation(() => new Promise((_, reject) => { refuse = () => reject(new Error('Not approved')); }));
            setHass({ ...house.hass, saveHint: 'Approve this on your phone' });
            const saving = app.saveWithFeedback(), button = app.ui.toolbar.saveBtn;
            expect([button.disabled, button.textContent]).toEqual([true, 'Saving…']);
            await vi.advanceTimersByTimeAsync(60_000);
            expect(document.querySelector('.dm-toast.dm-visible').textContent).toBe('Approve this on your phone');
            refuse();
            await saving;
            expect(document.querySelector('.dm-toast').textContent).toBe('Save failed: Not approved');
            expect([button.disabled, app.dirty.dirty, app.state.shortcuts[0].name]).toEqual([false, true, 'Mine']);
        } finally { vi.useRealTimers(); }
    });

    it('its own save is no news, also while it is on its way (#7665)', async () => {
        const load = vi.spyOn(app, 'loadFloor');
        rename('Mine');
        await Promise.all([app.save(), app.loadData()]);
        await app.loadData();
        expect(load).not.toHaveBeenCalled();
    });

    it('a floor that did not load is not shown as empty, so it cannot be saved empty (#7665)', async () => {
        house.hass.fetchWithAuth.mockResolvedValue({ ok: false, status: 502 });
        await app.loadFloor(1);
        expect(app.state.shortcuts.length).toBe(2);
    });

    it('switchFloor loads the floor on the first call even when it equals the state default', async () => {
        document.body.innerHTML = SHELL;
        localStorage.clear();
        const fresh = new EditorApp();
        expect(fresh.state.activeFloor).toBe('2');
        fresh.setFloors([1, 2]);
        house.put('rooms_floor2.json', ROOMS); house.put('shortcuts_floor2.json', SHORTCUTS);
        await fresh.switchFloor(2);
        expect(fresh.loadedFloor).toBe(2);
        expect(fresh.state.shortcuts.length).toBe(2);
        await fresh.switchFloor(2);   // same floor again: no reload, no prompt
    });
});
