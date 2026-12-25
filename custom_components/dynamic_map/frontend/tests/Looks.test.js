import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '../custom-svg-map.js';
import { LOOKS, currentLook, followFloorTone } from '../core/Looks.js';
import { placeLabel } from '../core/LabelPlacement.js';
import { glyphFor } from '../shared/Glyphs.js';
import { forgetFloors } from '../card/FloorData.js';

const ROOMS = [
    { id: 'a', name: 'Kitchen', color: '#cd7b0a', polygon: [[0, 0], [50, 0], [50, 100], [0, 100]] },
    { id: 'b', name: 'Office', polygon: [[50, 0], [100, 0], [100, 100], [50, 100]] }
];
const at = (id, x, y, rest) => ({ id, name: id, position: [x, y], scale: 1, ...rest });
const SHORTCUTS = [
    at('lamp', 25, 50, { type: 'light', entity_id: 'light.kitchen', rotation: 30, config: { image: '/dynamic_map_data/icons/obj_pendant_lights.svg' } }),
    at('robot', 40, 20, { type: 'vacuum', entity_id: 'vacuum.saros', config: { image: '/dynamic_map_data/icons/obj_robot_vacuum.svg' } }),
    at('temp', 75, 30, { type: 'sensor', config: { temperature_entity: 'sensor.t', humidity_entity: 'sensor.h' } }),
    at('gap', 50, 90, { config: { decor: true, furniture: 'window' } })
];
const FILES = {
    rooms_floor1: ROOMS, shortcuts_floor1: SHORTCUTS, outside: [], quick_actions: [],
    config_floor1: { canvas: { w: 1000, h: 800 }, background_color: '#eeeeee', walls: [{ points: [[0, 0], [100, 0]], thickness: 20, color: '#8973dd' }] }
};
const states = (over = {}) => ({
    'light.kitchen': { state: 'off', attributes: {} }, 'vacuum.saros': { state: 'docked', attributes: {} },
    'sensor.t': { state: '23.77', attributes: {} }, 'sensor.h': { state: '41', attributes: {} }, ...over
});

let card;
async function open(config = {}) {
    card = document.createElement('custom-svg-map');
    card.getBoundingClientRect = () => ({ width: 1000, height: 800, left: 0, top: 0 });
    document.body.appendChild(card);
    card.setConfig({ floors: [1], ...config });
    await vi.waitFor(() => expect(card.shortcutElements).toBeTruthy());
    show();
    return card;
}
const show = (over) => { card.hass = { states: states(over), callService: vi.fn() }; };
const $ = (css) => card.shadowRoot.querySelector(css);
const pick = (look) => {
    $('.dm-menu-btn').click();
    [...$('.dm-menu').querySelectorAll('.dm-seg-btn')].find(b => b.textContent === look).click();
};
const mark = (id) => card.shortcutElements[id].contentGroup;
const room = (id) => $(`.room-polygon[data-room-id="${id}"]`);

beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    localStorage.clear();
    forgetFloors();
    vi.stubGlobal('fetch', vi.fn(async (url) => {
        const name = Object.keys(FILES).find(k => String(url).includes(k));
        return { ok: !!name, json: async () => JSON.parse(JSON.stringify(FILES[name] || null)) };
    }));
});
afterEach(() => { card?.remove(); vi.unstubAllGlobals(); });

describe('looks', () => {
    it("shows the pictures first, the config's look when it names one, and this screen's choice above both", async () => {
        expect(currentLook({ config: {} }).id).toBe('pictures');
        expect(currentLook({ config: { look: 'drawing' } }).id).toBe('drawing');
        expect(currentLook({ config: { look: 'nonsense' } }).id).toBe('pictures');
        localStorage.setItem('dm-look', 'pictures');
        expect(currentLook({ config: { look: 'drawing' } }).id).toBe('pictures');
    });

    it('a look picked in the menu is drawn and the screen keeps it', async () => {
        await open();
        const lamp = card.shortcutElements.lamp;
        expect($('.dm-drawn')).toBeNull();
        pick('Drawing');
        await vi.waitFor(() => expect(card.shortcutElements.lamp).not.toBe(lamp));
        expect($('.dm-drawn')).not.toBeNull();
        expect(localStorage.getItem('dm-look')).toBe('drawing');
        expect(LOOKS.map(l => l.label)).toContain('Drawing');
    });

    it('a browser that keeps nothing still switches', async () => {
        const block = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
        await open();
        pick('Drawing');
        await vi.waitFor(() => expect($('.dm-drawn')).not.toBeNull());
        block.mockRestore();
    });
});

describe('the Drawing look', () => {
    beforeEach(() => open({ look: 'drawing' }));

    it('draws no pictures, no room washes and thinner walls in ink, windows as thick as the wall', () => {
        expect($('image')).toBeNull();
        expect(room('a').getAttribute('fill')).toBe('rgba(0, 0, 0, 0)');
        expect(Number($('.dm-walls path').getAttribute('stroke-width'))).toBeCloseTo(20 * 0.62);
        expect($('.dm-walls path').getAttribute('stroke')).not.toBe('#8973dd');
        expect(Number($('.dm-furniture rect').getAttribute('height'))).toBeCloseTo(24 * 0.62, 0);
    });

    it('a room is lit while a lamp in it is on, and only that room', () => {
        expect(room('a').classList.contains('dm-lit')).toBe(false);
        show({ 'light.kitchen': { state: 'on', attributes: {} } });
        expect(room('a').classList.contains('dm-lit')).toBe(true);
        expect(room('b').classList.contains('dm-lit')).toBe(false);
        expect(mark('lamp').classList.contains('dm-lamp-on')).toBe(true);
        expect(card.shadowRoot.querySelector('.dm-light-glow')).toBeNull();
        show();
        expect(room('a').classList.contains('dm-lit')).toBe(false);
    });

    it("writes in the theme's text colour, or one that reads when the floor is as dark as the text", async () => {
        const ink = () => $('.dm-drawn').style.getPropertyValue('--dm-ink');
        const theme = async (css) => {
            card.style.cssText = css;
            followFloorTone(card, Date.now() + 60000 * ++looked);
            await vi.waitFor(() => expect(card.floorTone.paper).toEqual([18, 24, 38]));
        };
        let looked = 0;
        const night = '--dm-floor-paper: #121826; --dm-floor-ink: #8590a6; ';
        await theme(night + '--dm-text: #e8ebf2');
        await vi.waitFor(() => expect(ink()).toBe('var(--dm-text)'));
        await theme(night + '--dm-text: #1a1a1a');
        await vi.waitFor(() => expect(ink()).toBe('#ffffff'));
    });

    it('marks say working, faulty and unavailable', () => {
        const has = (c) => mark('robot').classList.contains(c);
        expect(has('dm-active')).toBe(false);
        show({ 'vacuum.saros': { state: 'cleaning', attributes: {} } });
        expect(has('dm-active')).toBe(true);
        show({ 'vacuum.saros': { state: 'error', attributes: {} } });
        expect([has('dm-active'), has('dm-fault')]).toEqual([false, true]);
        show({ 'vacuum.saros': { state: 'unavailable', attributes: {} } });
        expect([has('dm-active'), has('dm-gone')]).toEqual([false, true]);
    });

    it('a sensor is its reading, and a tap still turns it to the other one', () => {
        expect(mark('temp').textContent).toBe('23.7°');
        card.shortcutElements.temp.onClick();
        expect(mark('temp').textContent).toBe('41%');
    });

    it('a mark stands upright and keeps its size on screen; a zoom makes it grow less than the map', () => {
        expect(card.shortcutElements.lamp.group.getAttribute('transform')).not.toContain('rotate(30)');
        const unit = () => Number(card.svg.style.getPropertyValue('--dm-u'));
        const rest = unit();
        expect(rest).toBeCloseTo(card.defaultVb.w / 1000, 3);
        card.vb = { ...card.defaultVb, w: card.defaultVb.w / 4, h: card.defaultVb.h / 4 };
        card.updateViewBox();
        expect(unit()).toBeGreaterThan(rest / 4);
        expect(unit()).toBeLessThan(rest);
    });

    it('names every room', () => {
        expect([...card.shadowRoot.querySelectorAll('.room-label')].map(t => t.textContent)).toEqual(['Kitchen', 'Office']);
    });
});

describe('where a room name goes', () => {
    const SQUARE = [[0, 0], [200, 0], [200, 200], [0, 200]];
    it('the middle of an empty room', () => {
        const [x, y] = placeLabel(SQUARE, 60, 20, []);
        expect(Math.hypot(x - 100, y - 100)).toBeLessThan(12);
    });
    it('beside a device in the middle, still inside', () => {
        const device = { x: 60, y: 60, w: 80, h: 80, cost: 6 };
        const [x, y] = placeLabel(SQUARE, 60, 20, [device]);
        expect(Math.abs(y - 100) >= 49 || Math.abs(x - 100) >= 69).toBe(true);
        expect(x).toBeGreaterThanOrEqual(30); expect(y).toBeGreaterThanOrEqual(10);
    });
    it('in the leg of an L-shaped room, not in its notch', () => {
        const [x, y] = placeLabel([[0, 0], [60, 0], [60, 140], [200, 140], [200, 200], [0, 200]], 50, 20, []);
        expect(x < 60 || y > 140).toBe(true);
    });
    it('the middle when the name is bigger than the room', () => {
        expect(placeLabel([[0, 0], [20, 0], [20, 10], [0, 10]], 60, 20, [])).toEqual([10, 5]);
    });
});

it('a device takes the icon of its picture, else of its kind', () => {
    const id = (...a) => glyphFor(...a).id;
    expect(id('/icons/obj_xiaomi_ust_projector.svg', 'media_player.x')).toBe('projector');
    expect(id('/icons/obj_living_room_g3_83inch_flat_tv_stand.svg', 'media_player.x')).toBe('tv');
    expect(id('', 'media_player.x')).toBe('tv');
    expect(id('/icons/obj_mobile_c_unit_for_indoors.svg', 'climate.x')).toBe('air');
    expect(id('/icons/obj_water_pump.svg', 'switch.x')).toBe('water');
    expect(id('/icons/obj_led_strip_tile.svg', 'switch.terrace', true)).toBe('bulb');
    expect(id(undefined, 'switch.x')).toBe('power');
    expect([id('obj_floor_lamp'), id('obj_ceiling_light'), id('obj_plug')]).toEqual(['bulb', 'bulb', 'power']);
    expect(glyphFor('/icons/obj_christmas_tree.svg', 'binary_sensor.x').lamp).toBe(true);
});
