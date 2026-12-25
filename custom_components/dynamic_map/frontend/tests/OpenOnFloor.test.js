import { beforeEach, describe, expect, it, vi } from 'vitest';
import { discoverFloors } from '../editor/Discovery.js';
import { ApiManager } from '../shared/ApiManager.js';

describe('the floor the editor opens on', () => {
    const open = async (openOn) => {
        const app = { openOn, root: document.createElement('div'), setFloors: vi.fn(), switchFloor: vi.fn() };
        await discoverFloors(app);
        return app.switchFloor.mock.calls[0][0];
    };
    beforeEach(() => { localStorage.clear(); vi.spyOn(ApiManager, 'fetchFloors').mockResolvedValue({ success: true, floors: [1, 2, 3] }); });

    it('is the one the host shows, then the one edited last, then the top one', async () => {
        expect(await open()).toBe(3);
        localStorage.setItem('dm_editor_last_floor', '1');
        expect(await open()).toBe(1);
        expect(await open('2')).toBe(2);
        expect(await open(9)).toBe(1);
    });
});
