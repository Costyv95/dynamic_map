import { describe, it, expect, vi } from 'vitest';
import { withFaces, faceId, hasFace } from '../shared/DeviceFace.js';
import { aboveKey } from '../shared/Above.js';
import { buildShortcuts, SVG_NS } from '../core/MapScene.js';
import { roomIsLit } from '../core/DrawnMap.js';
import { LOOKS } from '../core/Looks.js';
import { indexFloor } from '../card/SearchIndex.js';
import { OBJECT_KINDS, drawnKind } from '../shared/ObjectKinds.js';

const FRIDGE = { id: 'fridge', name: 'Fridge', kind: 'fridge', type: 'generic', position: [40, 40], scaleX: 4, scaleY: 3, config: { shape: 'rect', decor: true, autoRotate: true, proportional: false, actions: [], states: [] } };
const ROOM = { id: 'r', name: 'Kitchen', polygon: [[0, 0], [100, 0], [100, 100], [0, 100]] };
const on = (entity, state = 'on') => ({ states: { [entity]: { entity_id: entity, state, attributes: {} } }, callService: vi.fn() });

function scene(objects, hass, look = LOOKS[0]) {
    const host = { svgNS: SVG_NS, mapRoot: document.createElementNS(SVG_NS, 'g'), rooms: [ROOM], walls: [], imgW: 1000, imgH: 1000, activeMode: 'horizontal', look, _hass: hass };
    host.shortcuts = withFaces(objects, hass);
    buildShortcuts(host);
    return host;
}
const tap = (obj) => ['pointerdown', 'pointerup'].forEach(t => obj.group.dispatchEvent(new MouseEvent(t, { clientX: 5, clientY: 5 })));

describe('a device on a piece of furniture (#7744)', () => {
    it('draws the furniture as before and the device\'s badge on it', () => {
        const host = scene([{ ...FRIDGE, entity_id: 'switch.fridge' }], on('switch.fridge'));
        expect(host.shortcutElements[faceId(FRIDGE)].group.querySelector('.dm-furniture')).toBeNull();
        expect(Object.keys(host.shortcutElements)).toEqual(['fridge', faceId(FRIDGE)]);
        expect(host.shortcutElements.fridge.group.querySelector('.dm-furniture')).toBeTruthy();
        expect(host.shortcutElements.fridge.group.style.pointerEvents).toBe('none');
        expect(host.shortcutElements[faceId(FRIDGE)].group.parentNode).toBe(host.mapRoot);
    });

    it('shows the state in every look, and a tap works the device', () => {
        const linked = [{ ...FRIDGE, entity_id: 'switch.fridge' }];
        const colour = (state) => scene(linked, on('switch.fridge', state)).shortcutElements[faceId(FRIDGE)].bgGroup.innerHTML;
        expect(colour('on')).not.toBe(colour('off'));
        const mark = (state) => scene(linked, on('switch.fridge', state), LOOKS[1]).shortcutElements[faceId(FRIDGE)].contentGroup.classList.contains('dm-active');
        expect([mark('on'), mark('off')]).toEqual([true, false]);
        const hass = on('switch.fridge'), host = scene(linked, hass);
        tap(host.shortcutElements[faceId(FRIDGE)]);
        expect(hass.callService).toHaveBeenCalled();
    });

    it('a door contact shows a door, other contacts the icon of their domain', () => {
        const icon = (device_class) => withFaces([{ ...FRIDGE, entity_id: 'binary_sensor.x' }], { states: { 'binary_sensor.x': { state: 'on', attributes: { device_class } } } })[1].config.icon;
        expect([icon('door'), icon('window'), icon(undefined)]).toEqual(['🚪', '🪟', '🔔']);
    });

    it('a tap never unlocks a door', () => {
        const hass = on('lock.front', 'locked');
        const host = scene([{ ...FRIDGE, id: 'door', kind: 'door', entity_id: 'lock.front' }], hass);
        tap(host.shortcutElements['door~device']);
        expect(hass.callService).not.toHaveBeenCalled();
    });

    it('a light in a cabinet lights its room', () => {
        const host = scene([{ ...FRIDGE, kind: 'cabinet', entity_id: 'light.cabinet' }], on('light.cabinet'), LOOKS[1]);
        expect(roomIsLit(host, ROOM, on('light.cabinet'))).toBe(true);
        expect(roomIsLit(host, ROOM, on('light.cabinet', 'off'))).toBe(false);
    });

    it('a sensor shows its own reading and unit', () => {
        const hass = { states: { 'sensor.fridge': { state: '4.5', attributes: { unit_of_measurement: '°C' } } } };
        const host = scene([{ ...FRIDGE, entity_id: 'sensor.fridge' }], hass);
        expect(host.shortcutElements[faceId(FRIDGE)].group.textContent).toContain('4.5°C');
    });

    it('is one hit in the search', () => {
        const entries = indexFloor(1, { rooms: [], shortcuts: withFaces([{ ...FRIDGE, entity_id: 'switch.fridge' }]) }, on('switch.fridge'));
        expect(entries.map(e => e.name)).toEqual(['Fridge']);
        expect(entries[0].entity).toBe('switch.fridge');
    });

    it('leaves alone what has no device, and badges with a picture', () => {
        const lamp = { id: 'l', kind: 'floor_lamp', type: 'light', entity_id: 'light.l', position: [1, 1], config: { image: '/x/obj_lamp.svg' } };
        const all = [FRIDGE, lamp];
        expect(withFaces(all)).toEqual(all);
        expect(hasFace(lamp)).toBe(false);
    });
});

describe('what an object is', () => {
    it('is its kind; files from before the list name their drawing', () => {
        expect(drawnKind({ kind: 'sofa', config: {} })).toBe('sofa');
        expect(drawnKind({ config: { furniture: 'sofa' } })).toBe('sofa');
        expect(drawnKind({ kind: 'sofa', config: { image: '/my_sofa.svg' } })).toBe(null);
        expect(drawnKind({ kind: 'tv', config: {} })).toBe(null);
    });

    it('moving the kind out of the drawing needs no new From above picture', () => {
        const config = { canvas: { w: 1000, h: 1000 } }, rooms = [ROOM], { kind, ...rest } = FRIDGE;
        const old = { ...rest, config: { ...FRIDGE.config, furniture: 'fridge' } };
        expect(aboveKey({ config, rooms, shortcuts: [FRIDGE] })).toBe(aboveKey({ config, rooms, shortcuts: [old] }));
        expect(aboveKey({ config, rooms, shortcuts: [{ ...FRIDGE, kind: 'sofa' }] })).not.toBe(aboveKey({ config, rooms, shortcuts: [FRIDGE] }));
    });

    it('every kind has a name, a size and the devices it takes', () => {
        Object.entries(OBJECT_KINDS).forEach(([id, k]) => {
            expect(id).toMatch(/^[a-z][a-z0-9_]*$/);
            expect(k).toMatchObject({ label: expect.any(String), group: expect.stringMatching(/^(furniture|opening|device|clutter)$/), size: [expect.any(Number), expect.any(Number)], takes: expect.any(Array) });
        });
    });
});
