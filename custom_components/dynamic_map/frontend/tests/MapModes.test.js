import { describe, it, expect, vi } from 'vitest';
import { buildModeTabs } from '../card/chrome/ModeTabs.js';
import { buildFloorTabs, loadFloorNames } from '../card/chrome/FloorTabs.js';
import { buildModeLayers } from '../card/modes/ModeLayers.js';
import { initMapMode, modeTint, setMapMode, updateMode } from '../card/modes/MapModes.js';
import { roomCorner } from '../core/RoomLabels.js';
import { cardHost } from './cardHost.js';

const temp = (state) => ({ state, attributes: { device_class: 'temperature' } });
const box = (x) => [[x, 10], [x + 30, 10], [x + 30, 40], [x, 40]];
const ROOMS = [{ id: 'a', name: 'Living', area_id: 'living', polygon: box(10) }, { id: 'b', name: 'Hall', area_id: 'hall', polygon: box(50) }];
const HASS = () => ({
    states: { 'sensor.living': temp('23.6'), 'sensor.tablet_battery_temperature': temp('36'), 'sensor.chip': temp('60'), 'sensor.crumbs_house_chores': { state: '11', attributes: { areas: {} } } },
    entities: { 'sensor.living': { area_id: 'living' }, 'sensor.tablet_battery_temperature': { area_id: 'hall' }, 'sensor.chip': { area_id: 'hall', entity_category: 'diagnostic' } },
    devices: {}
});
function open(hass = HASS(), config = {}) {
    const host = cardHost({ rooms: ROOMS, config, _hass: hass, updateRoomStyles: vi.fn(), onRoomTap: vi.fn() });
    initMapMode(host);
    buildModeTabs(host);
    buildModeLayers(host);
    return host;
}
const tabs = (host) => [...host.modeTabs.children].filter(b => !b.hidden).map(b => b.textContent);
const badges = (host) => [...host.roomBadges.children].map(g => [g.dataset.roomId, g.textContent]);

describe('the modes at the foot', () => {
    it('offers what the house has, counts late chores, and is no choice when lights are all there is', () => {
        const host = open();
        expect(tabs(host)).toEqual(['Lights', 'Climate', 'Chores 11']);
        updateMode(host, { states: {} });
        expect([tabs(host), host.modeTabs.hidden]).toEqual([['Lights'], true]);
        expect(tabs(open(HASS(), { chores: false }))).toEqual(['Lights', 'Climate']);
        expect(open(HASS(), { mode_toggle: false }).modeTabs).toBeNull();
        expect(open(HASS(), { default_mode: 'climate' }).mapMode).toBe('climate');
    });

    it('Climate colours and badges the rooms with a reading of their own, never by a battery or a chip', () => {
        const host = open(), told = vi.fn();
        host.addEventListener('dm-mode-change', e => told(e.detail.mode));
        host.modeTabs.children[1].click();
        expect(told).toHaveBeenCalledWith('climate');
        expect([host.renderRoot.dataset.mode, host.renderRoot.classList.contains('dm-wash')]).toEqual(['climate', true]);
        expect(ROOMS.map(r => modeTint(host, host._hass, r))).toEqual([expect.stringMatching(/^rgb/), null]);
        expect(badges(host)).toEqual([['a', '24°']]);
        host.roomBadges.firstChild.dispatchEvent(new Event('click'));
        expect(host.onRoomTap).toHaveBeenCalledWith(ROOMS[0]);
        host._hass.states['sensor.living'] = temp('unavailable');
        updateMode(host, host._hass);
        expect([badges(host), host.tempLegend.classList.contains('dm-empty')]).toEqual([[], true]);
        setMapMode(host, 'lights');
        expect(host.renderRoot.classList.contains('dm-wash')).toBe(false);
    });

    it('a badge stays in its own room when the room is an L', () => {
        const L = { polygon: [[0, 0], [40, 0], [40, 60], [100, 60], [100, 100], [0, 100]] };
        expect(roomCorner({ polygon: box(10) }, 1000, 1000, 20)).toEqual({ x: 380, y: 120 });
        const p = roomCorner(L, 1000, 1000, 20);
        expect(p.x < 400 || p.y > 600).toBe(true);
    });
});

describe('the floors', () => {
    it('shows the number of a floor without a name, and the names when they come', async () => {
        const host = cardHost({ config: { floors: [1, 2] }, activeFloor: 1, loadData: vi.fn() });
        host.floorLabel = (n) => (host._floorNames || {})[n] || `Floor ${n}`;
        buildFloorTabs(host);
        const [one, two] = host.frame.floors.querySelectorAll('button');
        expect([one.textContent, one.querySelector('.dm-floor-word').textContent, one.getAttribute('aria-pressed')]).toEqual(['Floor 1', 'Floor ', 'true']);
        await loadFloorNames(host, { callApi: async () => ({ names: { 2: 'Terrace' } }) });
        expect([two.textContent, two.querySelector('.dm-floor-word')]).toEqual(['Terrace', null]);
        one.click(); two.click();
        expect([host.activeFloor, host.loadData.mock.calls.length]).toEqual([2, 1]);
    });
});
