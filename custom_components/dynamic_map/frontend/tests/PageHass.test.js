import { describe, expect, it, vi } from 'vitest';
import { dashboardCard, registries } from '../page/hass.js';

describe('the house page\'s hass', () => {
    it('gives the card the registries by id, as Home Assistant\'s page does', () => {
        const { entities, devices, areas } = registries(
            { entity_categories: { 1: 'diagnostic' }, entities: [{ ei: 'light.a', ai: 'kitchen', di: 'd1', en: 'A', pl: 'zha' }, { ei: 'sensor.b', pl: 'sun', ec: 1, hb: true }] },
            [{ id: 'd1', area_id: 'kitchen' }], [{ area_id: 'kitchen', name: 'Kitchen' }]);
        expect(entities['light.a']).toMatchObject({ entity_id: 'light.a', area_id: 'kitchen', device_id: 'd1', hidden: false });
        expect(entities['sensor.b']).toMatchObject({ area_id: null, hidden: true, entity_category: 'diagnostic' });
        expect([devices.d1.area_id, areas.kitchen.name]).toEqual(['kitchen', 'Kitchen']);
    });

    it('uses the card settings of the first dashboard that has the map', async () => {
        const card = { type: 'custom:custom-svg-map', default_floor: 2 };
        const sendMessagePromise = vi.fn(async ({ type, url_path }) => {
            if (type === 'lovelace/dashboards/list') return [{ url_path: 'a' }, { url_path: 'floor' }];
            if (url_path === null) throw new Error('not stored');
            return url_path === 'floor' ? { views: [{ sections: [{ cards: [card] }] }] } : { views: [{ cards: [{ type: 'tile' }] }] };
        });
        expect(await dashboardCard({ sendMessagePromise })).toEqual(card);
        expect(await dashboardCard({ sendMessagePromise: async () => { throw new Error('refused'); } })).toBeNull();
    });
});
