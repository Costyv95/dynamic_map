import { afterEach, describe, expect, it, vi } from 'vitest';
import { updateUnconfirmed } from '../card/Unconfirmed.js';
import { setHass } from '../shared/HassApi.js';
import { setDataFetch } from '../shared/DataUrl.js';
import { cardHost } from './cardHost.js';
import { fakeHouse } from './fakeHouse.js';

const FILE = 'shortcuts_floor1.json';
const SOFA = { id: 'sofa', name: 'Sofa', kind: 'sofa', position: [50, 50] };
const LAMP = { id: 'lamp', name: 'Floor lamp', kind: 'floor_lamp', position: [40, 50], scaleX: 3, scaleY: 3, source: 'agent', unconfirmed: true };
const BULB = { id: 'bulb', name: 'Bulb', part_of: 'lamp', position: [40, 50] };
const through = (url, init) => globalThis.fetch(url, init);

function setup({ may = true, things = [SOFA, LAMP, BULB] } = {}) {
    const house = fakeHouse({ [FILE]: things });
    setDataFetch(house.hass.fetchWithAuth);
    const host = cardHost({ shortcuts: things, activeFloor: 1, activeMode: 'horizontal', _hass: house.hass, _editorUrl: may ? '/editor.js' : null, loadData: vi.fn() });
    updateUnconfirmed(host);
    return { house, host, chip: host.mapRoot.querySelector('.dm-unconfirmed-ask'), dialog: () => host.renderRoot.querySelector('.dm-ask') };
}
const press = (host, cls) => host.renderRoot.querySelector(cls).click();
const tap = (chip) => chip.dispatchEvent(new MouseEvent('click', { bubbles: true }));

afterEach(() => { setHass({ fetchWithAuth: through }); setDataFetch(through); });

describe('a thing nobody agreed to yet', () => {
    it('is outlined for everybody, and asked about only where one may edit', () => {
        expect(setup().host.mapRoot.querySelectorAll('.dm-unconfirmed').length).toBe(1);
        const { host, chip } = setup({ may: false });
        expect(host.mapRoot.querySelectorAll('.dm-unconfirmed rect').length).toBe(1);
        expect(chip).toBeNull();
    });

    it('stays when kept, without the mark', async () => {
        const { house, host, chip, dialog } = setup();
        tap(chip);
        expect(dialog().textContent).toContain('Floor lamp');
        press(host, '.dm-ask-yes');
        await vi.waitFor(() => expect(host.loadData).toHaveBeenCalled());
        const { unconfirmed, ...sure } = LAMP;
        expect(house.read(FILE)).toEqual([SOFA, sure, BULB]);
        expect(dialog()).toBeNull();
    });

    it('goes with its parts when removed, on the file as it is now', async () => {
        const { house, host, chip } = setup();
        house.put(FILE, [{ ...SOFA, name: 'Theirs' }, LAMP, BULB]);
        tap(chip);
        press(host, '.dm-ask-no');
        await vi.waitFor(() => expect(host.loadData).toHaveBeenCalled());
        expect(house.read(FILE)).toEqual([{ ...SOFA, name: 'Theirs' }]);
    });

    it('says when it could not be saved, and can be tried again', async () => {
        const { house, host, chip, dialog } = setup();
        house.hass.callService.mockRejectedValueOnce(new Error('the phone said no'));
        tap(chip);
        press(host, '.dm-ask-yes');
        await vi.waitFor(() => expect(dialog().textContent).toContain('Not saved: the phone said no'));
        expect(dialog().querySelector('.dm-ask-yes').disabled).toBe(false);
    });

    it('asks about a device the rule linked: right keeps it, undo takes only that device off', async () => {
        const linked = { ...LAMP, unconfirmed: undefined, entity_id: 'light.new', entities: ['light.old'], matched: { entity_id: 'light.new', why: 'both are in Office', unconfirmed: true } };
        for (const [button, left] of [['.dm-ask-yes', { entity_id: 'light.new', entities: ['light.old'], matched: { entity_id: 'light.new', why: 'both are in Office' } }],
            ['.dm-ask-no', { entity_id: 'light.old' }]]) {
            const { house, host, chip, dialog } = setup({ things: [SOFA, linked, BULB] });
            tap(chip);
            expect(dialog().textContent).toContain('both are in Office');
            press(host, button);
            await vi.waitFor(() => expect(host.loadData).toHaveBeenCalled());
            const { unconfirmed, matched, entity_id, entities, ...rest } = linked;
            expect(house.read(FILE)).toEqual([SOFA, { ...rest, ...left }, BULB]);
        }
    });

    it('loses its mark, and an open question, once somebody else settled it', () => {
        const { host, chip, dialog } = setup();
        tap(chip);
        host.shortcuts = [SOFA];
        updateUnconfirmed(host);
        expect(host.mapRoot.querySelector('.dm-unconfirmed')).toBeNull();
        expect(dialog()).toBeNull();
    });
});
