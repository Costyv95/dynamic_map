import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiManager } from '../shared/ApiManager.js';
import { setHass } from '../shared/HassApi.js';

describe('ApiManager', () => {
    beforeEach(() => {
        global.fetch = vi.fn();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('fetchVacuumRooms', () => {
        it('should return fallback rooms when fetch fails entirely', async () => {
            global.fetch.mockRejectedValue(new Error('Network error'));
            
            const rooms = await ApiManager.fetchVacuumRooms('vacuum.test');
            
            expect(rooms.length).toBe(10); // Rooms 16 to 25
            expect(rooms[0].segId).toBe(16);
            expect(rooms[9].segId).toBe(25);
        });

        it('should correctly parse segment IDs from vacuum attributes', async () => {
            setHass({ fetchWithAuth: global.fetch, states: { 'vacuum.test': { attributes: { rooms: { 16: 'Kitchen', 17: 'Living Room' } } } } });

            const rooms = await ApiManager.fetchVacuumRooms('vacuum.test');
            
            expect(rooms.length).toBe(2);
            expect(rooms.some(r => r.name === 'Kitchen' && r.segId === 16)).toBe(true);
            expect(rooms.some(r => r.name === 'Living Room' && r.segId === 17)).toBe(true);
        });
    });
});

describe('ApiManager and its host', () => {
    const through = (url, init) => globalThis.fetch(url, init);
    afterEach(() => ApiManager.setHass({ fetchWithAuth: through }));   // as tests/setup.js has it

    it('reads through the host, and says so when there is none or its sign-in ended', async () => {
        const fetchWithAuth = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, floors: [1] }) }));
        ApiManager.setHass({ fetchWithAuth });
        expect((await ApiManager.fetchFloors()).floors).toEqual([1]);
        expect(fetchWithAuth.mock.calls[0][0]).toBe('/api/dynamic_map/floors');
        ApiManager.setHass(null);
        await expect(ApiManager.fetchFloors()).rejects.toThrow('not connected');
        ApiManager.setHass({ fetchWithAuth: async () => ({ ok: false, status: 401 }) });
        await expect(ApiManager.fetchFloors()).rejects.toThrow('sign in again');
    });
});
