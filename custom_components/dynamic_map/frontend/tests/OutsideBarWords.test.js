import { describe, it, expect, vi } from 'vitest';
import { buildOutsideBar, hiddenReadings, outsideItemView } from '../card/chrome/OutsideBar.js';
import { cardHost } from './cardHost.js';

describe('the outside row', () => {
    it('words the weather condition', () => {
        const v = outsideItemView({ entity_id: 'weather.home' }, { state: 'partlycloudy', attributes: {} });
        expect(v.label).toBe('');
        expect(v.value).toBe('Partly cloudy');
    });
    it('keeps an unknown condition readable', () => {
        expect(outsideItemView({ entity_id: 'weather.home' }, { state: 'dust_storm', attributes: { temperature: 9 } }))
            .toMatchObject({ value: '9°', label: 'dust storm' });
    });
    it('names a reading by its name, and by its icon only when it has none', () => {
        const st = { state: '89.24', attributes: { unit_of_measurement: '%' } };
        expect(outsideItemView({ entity_id: 'sensor.h', name: 'Humidity', icon: '💧' }, st)).toEqual({ value: '89.2 %', label: 'Humidity', icon: '', dead: false });
        expect(outsideItemView({ entity_id: 'sensor.h', icon: '💧' }, st)).toMatchObject({ label: '', icon: '💧' });
    });

    it('hands what the row cut off to the menu', () => {
        const st = (state) => ({ state, attributes: {} });
        const host = cardHost({ outsideItems: ['a', 'b', 'c'].map(k => ({ entity_id: `sensor.${k}`, name: k })), _hass: { states: { 'sensor.a': st('1'), 'sensor.b': st('2'), 'sensor.c': st('3') } } });
        buildOutsideBar(host);
        [0, 0, 44].forEach((top, i) => Object.defineProperty(host.outsideBar.children[i], 'offsetTop', { value: top }));
        const asked = vi.fn();
        host.addEventListener('hass-more-info', e => asked(e.detail.entityId));
        const hidden = hiddenReadings(host);
        expect(hidden.map(r => [r.label, r.value])).toEqual([['c', '3']]);
        hidden[0].run();
        expect(asked).toHaveBeenCalledWith('sensor.c');
    });
});
