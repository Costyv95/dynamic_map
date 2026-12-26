import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// Same module instance as the panel uses (query string is part of module identity).
import '../dynamic-map-panel.js';
import { ApiManager } from '../shared/ApiManager.js';
import { fakeHouse } from './fakeHouse.js';

/**
 * The HA custom panel element: mounts the editor shell in its shadow root,
 * routes API calls through hass.fetchWithAuth and feeds hass to the preview.
 */
const ROOMS = [{ id: 'r1', name: 'Living', polygon: [[10, 10], [60, 10], [60, 50], [10, 50]] }];
const SHORTCUTS = [{ id: 's1', name: 'Lamp', type: 'light', entity_id: 'light.l', position: [30, 30], config: {} }];

// Poll for the loaded editor rather than sleeping a fixed time: on a busy host a
// 50 ms sleep was too short (#1537).
const WAIT = { timeout: 10000, interval: 10 };
const loaded = (el) => vi.waitFor(() => {
    expect(el.app?.canvas?.shortcutElements?.s1).toBeTruthy();
    expect(el.shadowRoot.querySelector('#toolbar button')).toBeTruthy();
}, WAIT);

describe('dynamic-map-panel', () => {
    let hass, fetchWithAuth;
    beforeEach(async () => {
        document.body.innerHTML = '';
        localStorage.clear();
        ({ hass } = fakeHouse({ 'rooms_floor1.json': ROOMS, 'shortcuts_floor1.json': SHORTCUTS }, { states: { 'light.l': { entity_id: 'light.l', state: 'on', attributes: {} } } }));
        fetchWithAuth = hass.fetchWithAuth;
        vi.spyOn(global, 'Image').mockImplementation(function () {
            const img = { naturalWidth: 0, naturalHeight: 0 };
            Object.defineProperty(img, 'src', { set() { setTimeout(() => img.onerror && img.onerror(), 0); } });
            return img;
        });
    });
    afterEach(() => { ApiManager.setHass(null); vi.restoreAllMocks(); });

    it('mounts the editor shell in its shadow root and uses hass for API calls', async () => {
        const el = document.createElement('dynamic-map-panel');
        el.hass = hass;
        document.body.appendChild(el);
        await loaded(el);
        expect(el.shadowRoot.querySelector('#toolbar button')).toBeTruthy();
        expect(el.shadowRoot.querySelector('svg.dm-editor-svg')).toBeTruthy();
        expect(el.shadowRoot.querySelector('link[rel="stylesheet"]').getAttribute('href')).toContain('editor.css');
        expect(fetchWithAuth).toHaveBeenCalledWith(expect.stringContaining('/api/dynamic_map/floors'), expect.anything());
        expect(ApiManager.connected).toBe(true);
    });

    it('feeds hass into the preview so badges show live state', async () => {
        const el = document.createElement('dynamic-map-panel');
        document.body.appendChild(el);
        el.hass = hass;
        await loaded(el);
        const badge = el.app.canvas.shortcutElements.s1;
        expect(badge).toBeTruthy();
        expect(badge._glowVisible).toBe(true);
        expect(el.app.ui.toolbar.menuBtn).toBeTruthy();
        el.remove();
        expect(ApiManager.connected).toBe(false);
    });

    it('opened from the map it leads back there, after asking about unsaved edits', async () => {
        const el = document.createElement('dynamic-map-panel');
        Object.assign(el, { hosted: true, floor: 1, hass });
        const closed = vi.fn();
        el.addEventListener('dm-close', closed);
        document.body.appendChild(el);
        await loaded(el);
        const back = el.app.ui.toolbar.menuBtn;
        expect(back.getAttribute('title')).toBe('Back to the map');
        el.app.state.shortcuts[0].name = 'Mine'; el.app.state.saveState();
        back.click();
        const leave = await vi.waitFor(() => { const b = [...el.shadowRoot.querySelectorAll('.dm-dialog-host button')].find(x => x.textContent === 'Leave'); expect(b).toBeTruthy(); return b; });
        expect(closed).not.toHaveBeenCalled();
        leave.click();
        await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
        el.remove();   // the edits stay, even those of the last moment
        expect(JSON.parse(localStorage.getItem('dm_draft_floor_1')).shortcuts[0].name).toBe('Mine');
    });

    it('opened to scan it asks at once, and leads back to the map when the dialog closes', async () => {
        const el = document.createElement('dynamic-map-panel'), left = vi.fn();
        const scan = { minutes: async () => 14, recordings: async () => [], onChange: () => () => {}, start: vi.fn(async () => ({ cancelled: true })) };
        Object.assign(el, { hosted: true, floor: 1, scan, scanning: true, hass });
        el.addEventListener('dm-close', left);
        document.body.appendChild(el);
        const film = () => [...el.shadowRoot.querySelectorAll('.dm-dialog button')].find(b => b.textContent === 'Film');
        await vi.waitFor(() => expect(film()).toBeTruthy(), WAIT);
        expect(el.shadowRoot.querySelector('.dm-dialog option').value).toBe('1');
        expect(left).not.toHaveBeenCalled();
        film().click();
        await vi.waitFor(() => expect(left).toHaveBeenCalledTimes(1), WAIT);
        expect(scan.start).toHaveBeenCalledWith(1);
        el.remove();
    });

    it('a removed panel stops listening to keys, and a newer install marks the running class stale', async () => {
        const el = document.createElement('dynamic-map-panel');
        document.body.appendChild(el);
        el.hass = hass;
        await loaded(el);
        const app = el.app;
        app.state.selectedShortcutIdx = 0;
        el.remove();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
        expect(app.state.shortcuts.length).toBe(1);   // stale router is detached
        // Re-importing the panel under a new version cannot redefine the element: it patches the old class instead.
        globalThis.__DM_PANEL_VERSION = '9.9.9';
        await import('../dynamic-map-panel.js?v=9.9.9');
        delete globalThis.__DM_PANEL_VERSION;
        const again = document.createElement('dynamic-map-panel');
        document.body.appendChild(again);
        again.hass = hass;
        await vi.waitFor(() => expect(again.shadowRoot.querySelector('.dm-reload-bar')).toBeTruthy(), WAIT);
        const bar = again.shadowRoot.querySelector('.dm-reload-bar');
        expect(bar.textContent).toContain('older one');
        again.remove();
    });
});
