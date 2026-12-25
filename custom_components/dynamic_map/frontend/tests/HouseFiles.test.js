import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sha256 } from '../shared/Sha256.js';
import { movedHouseFiles, readHouseFile, saveHouseFiles } from '../shared/HouseFiles.js';
import { ApiManager } from '../shared/ApiManager.js';
import { setHass } from '../shared/HassApi.js';
import { setDataFetch } from '../shared/DataUrl.js';
import { fakeHouse } from './fakeHouse.js';

const ROOMS = 'rooms_floor1.json', SHORTCUTS = 'shortcuts_floor1.json', CONFIG = 'config_floor1.json';

describe('a file version', () => {
    it('is the sha256 of its bytes, whatever their length', () => {
        for (const text of ['', 'abc', 'Küche 🛋', ...[55, 56, 63, 64, 65, 119, 120, 1000, 100_003].map(n => 'x'.repeat(n))]) {
            expect(sha256(new TextEncoder().encode(text))).toBe(createHash('sha256').update(text).digest('hex'));
        }
    });
});

describe('saving the house', () => {
    let house;
    const through = (url, init) => globalThis.fetch(url, init);
    beforeEach(() => {
        house = fakeHouse({ [ROOMS]: [{ id: 'r1', name: 'Küche' }], [SHORTCUTS]: [{ id: 's1' }], [CONFIG]: { walls: [], name: 'Up' } });
        setHass(house.hass); setDataFetch(house.hass.fetchWithAuth);
    });
    afterEach(() => { setHass({ fetchWithAuth: through }); setDataFetch(through); });

    it('sends only what changed, and the next save builds on the last one', async () => {
        const data = await ApiManager.fetchFloorData(1);
        await ApiManager.saveFloor(1, data.rooms, [{ id: 's1', _open: true, name: 'Lamp' }], { name: 'Up', walls: [] });
        expect(house.saves).toEqual([{ [SHORTCUTS]: [{ id: 's1', name: 'Lamp' }] }]);   // same content in another key order is no change
        await ApiManager.saveFloor(1, [], [{ id: 's1', name: 'Lamp' }], { name: 'Up', walls: [] });
        expect(house.saves[1]).toEqual({ [ROOMS]: [] });
        await ApiManager.saveFloor(1, [], [{ id: 's1', name: 'Lamp' }], { name: 'Up', walls: [] });
        expect(house.saves.length).toBe(2);
    });

    it('never overwrites a save made in between, and knows which file moved', async () => {
        await ApiManager.fetchFloorData(1);
        house.put(ROOMS, [{ id: 'theirs' }]);
        await expect(ApiManager.saveFloor(1, [], [{ id: 'mine' }], { walls: [] })).rejects.toThrow('Someone else');
        expect(house.read(ROOMS)).toEqual([{ id: 'theirs' }]);
        expect(house.read(SHORTCUTS)).toEqual([{ id: 's1' }]);
        expect(await movedHouseFiles([ROOMS, SHORTCUTS])).toEqual([ROOMS]);
        expect(await ApiManager.floorMoved(1)).toBe(true);
    });

    it('does not save what it could not read', async () => {
        await expect(saveHouseFiles({ 'rooms_floor7.json': [] })).rejects.toThrow('was not loaded');
        house.hass.fetchWithAuth.mockResolvedValueOnce({ ok: false, status: 502 });
        await expect(readHouseFile('outside.json')).rejects.toThrow('502');
    });

    it('makes a new floor and deletes one with its old picture', async () => {
        await ApiManager.fetchFloorData(2);
        await ApiManager.saveFloor(2, [], [], { canvas: { w: 1, h: 1 } });
        expect(house.read('config_floor2.json')).toEqual({ canvas: { w: 1, h: 1 } });
        house.put('bg_floor2.png', 'picture');
        await ApiManager.deleteFloor(2);
        expect((await ApiManager.fetchFloors()).floors).toEqual([1]);
    });

    it('keeps two saves made at once in order', async () => {
        await ApiManager.fetchFloorData(1);
        await Promise.all([1, 2].map(n => ApiManager.saveFloor(1, [{ id: `r${n}` }], [], {})));
        expect(house.read(ROOMS)).toEqual([{ id: 'r2' }]);
    });
});
