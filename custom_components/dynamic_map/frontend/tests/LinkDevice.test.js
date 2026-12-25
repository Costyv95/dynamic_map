import { describe, it, expect, beforeEach } from 'vitest';
import { objectsFor, openAddDevice } from '../editor/ui/LinkDevice.js';
import { EditorStateManager } from '../editor/EditorStateManager.js';

const ROOMS = [
    { id: 'living', name: 'Living', area_id: 'living', polygon: [[0, 0], [50, 0], [50, 100], [0, 100]] },
    { id: 'office', name: 'Office', area_id: 'office', polygon: [[50, 0], [100, 0], [100, 100], [50, 100]] }
];
const thing = (id, kind, x, more = {}) => ({ id, name: id, kind, type: 'generic', position: [x, 50], scaleX: 4, scaleY: 2, config: { decor: true, autoRotate: true }, ...more });
const OBJECTS = [thing('office unit', 'tv_unit', 80), thing('sofa', 'sofa', 20), thing('unit', 'tv_unit', 30), thing('taken', 'tv_unit', 35, { entity_id: 'light.x' }), thing('bed', 'bed', 90)];
const HASS = { entities: { 'media_player.tv': { device_id: 'd' } }, devices: { d: { area_id: 'living' } }, states: { 'media_player.tv': { state: 'on', attributes: { friendly_name: 'Big TV' } } } };

function ctx() {
    const state = new EditorStateManager(() => {}, () => {});
    Object.assign(state, { rooms: ROOMS, shortcuts: JSON.parse(JSON.stringify(OBJECTS)) });
    return { state, canvas: { _hass: HASS, imgW: 1000, imgH: 1000 }, app: { attachAutocomplete: (i) => i }, select: () => {} };
}
const answer = (label) => [...document.querySelectorAll('.dm-dialog-foot button')].find(b => b.textContent === label).click();

describe('adding a device to the house (#7744)', () => {
    beforeEach(() => { document.body.innerHTML = ''; });

    it('offers free objects of its room first, the fitting one before the others', () => {
        expect(objectsFor('media_player.tv', { shortcuts: OBJECTS, rooms: ROOMS }, HASS).map(o => o.sc.id)).toEqual(['unit', 'sofa', 'office unit']);
    });

    it('offers what is called like the device before the rest', () => {
        const objects = [thing('Bed', 'bed', 90), thing('Counter', 'counter', 80), thing('Cooler', 'fridge', 20)];
        const hass = { states: { 'switch.plug_3': { state: 'on', attributes: { friendly_name: 'Fridge plug' } } } };
        expect(objectsFor('switch.plug_3', { shortcuts: objects, rooms: ROOMS }, hass)[0].sc.name).toBe('Cooler');
    });

    it('goes on the object picked: nothing is added, and the object is selected', async () => {
        const c = ctx(), done = openAddDevice(c, 'media_player.tv');
        const radios = [...document.querySelectorAll('.dm-object-choice input')];
        expect(radios.map(r => r.value)).toEqual(['new', 'unit', 'sofa', 'office unit']);
        radios[1].click();
        answer('Add');
        await done;
        expect(c.state.shortcuts).toHaveLength(5);
        expect(c.state.shortcuts[2].entity_id).toBe('media_player.tv');
        expect([c.state.activeLayer, c.state.selectedShortcutIdx]).toEqual(['decor', 2]);
    });

    it('or becomes a new object in its room', async () => {
        const c = ctx(), done = openAddDevice(c, 'media_player.tv');
        answer('Add');
        await done;
        expect(c.state.shortcuts[5]).toMatchObject({ name: 'Big TV', entity_id: 'media_player.tv', parent: 'living' });
        expect(c.state.shortcuts[5].position[0]).toBeLessThan(50);
    });

    it('changes nothing when cancelled', async () => {
        const c = ctx(), done = openAddDevice(c, 'media_player.tv');
        answer('Cancel');
        await done;
        expect(c.state.shortcuts).toEqual(OBJECTS);
    });
});
