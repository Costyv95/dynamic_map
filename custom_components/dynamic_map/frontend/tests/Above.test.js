import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '../custom-svg-map.js';
import { aboveKey, readAbove } from '../shared/Above.js';
import { dayShare, isDark, lightNow } from '../core/AboveLight.js';
import { pictureMatrix } from '../card/AboveLayer.js';
import { computeViewport, mapPointToView } from '../core/Viewport.js';
import { canDrawAbove } from '../core/AboveCanvas.js';
import { forgetFloors } from '../card/FloorData.js';

// jsdom has no graphics: the canvas is stood in for, and says what it was given.
const drawn = vi.hoisted(() => ({ light: [], closed: 0, lose: null, able: true, fails: false }));
vi.mock('../core/AboveCanvas.js', () => ({
    canDrawAbove: () => drawn.able,
    AboveCanvas: class {
        constructor(about, onLost) { this.about = about; this.canvas = document.createElement('canvas'); this.canvas.className = 'dm-above-picture'; drawn.lose = onLost; }
        async load() { if (drawn.fails) throw new Error('no memory'); this.gl = {}; }
        draw(light) { drawn.light.push(light); }
        close() { drawn.closed++; this.canvas.remove(); }
    }
}));

const ROOMS = [{ id: 'a', name: 'Kitchen', polygon: [[10, 10], [90, 10], [90, 90], [10, 90]] }];
const SHORTCUTS = [
    { id: 'lamp', name: 'Lamp', type: 'light', entity_id: 'light.a', position: [50, 50], scale: 1, config: { image: '/dynamic_map_data/icons/obj_ceiling_light.svg' } },
    { id: 'sofa', position: [30, 30], scaleX: 8, scaleY: 4, config: { decor: true, furniture: 'sofa' } },
    { id: 'gap', position: [50, 90], scaleX: 5, scaleY: 1, config: { decor: true, furniture: 'window' } }
];
const CONFIG = { canvas: { w: 1000, h: 800 }, walls: [{ points: [[10, 10], [90, 10]], thickness: 20 }] };
const FLOOR = { config: CONFIG, rooms: ROOMS, shortcuts: SHORTCUTS };
const LIGHTS = [{ id: 'sky', peak: 0.8 }, { id: 'sun', peak: 1 }, { id: 'lamp', peak: 0.5 }];
const ABOUT = { key: aboveKey(FLOOR), box: { x: 80, y: 60, w: 840, h: 680 }, light: { w: 10, h: 10, cols: 2 }, lights: LIGHTS };
const copy = (v) => JSON.parse(JSON.stringify(v));
const states = (lamp, elevation = 30) => ({ states: { 'light.a': lamp, 'sun.sun': { state: 'x', attributes: { elevation } } } });
const OFF = { state: 'off', attributes: {} };

describe('the key of a floor\'s pictures', () => {
    it('changes with what is drawn, and with nothing else', () => {
        const other = copy(FLOOR);
        other.rooms[0].name = 'Galley';
        other.shortcuts[0].config.actions = [{ tap: 'toggle' }];
        other.config.name = 'Ground';
        other.shortcuts.push({ id: 'x', type: 'sensor', position: [1, 1] });
        expect(aboveKey(other)).toBe(aboveKey(FLOOR));
        for (const change of [f => { f.rooms[0].polygon[0] = [11, 10]; }, f => { f.shortcuts[1].scaleX = 9; }, f => { f.shortcuts[0].position = [51, 50]; }, f => { f.config.walls[0].thickness = 18; }]) {
            const moved = copy(FLOOR);
            change(moved);
            expect(aboveKey(moved)).not.toBe(aboveKey(FLOOR));
        }
    });
});

describe('the light there is now', () => {
    const of = (lamp, elevation) => lightNow(LIGHTS, SHORTCUTS, states(lamp, elevation));

    it('has sky and sun by day, a little blue sky at night, and a lamp only while it is on', () => {
        const day = of(OFF, 30), night = of(OFF, -20);
        expect(day[1][0]).toBeCloseTo(0.3);
        expect(night[1]).toEqual([0, 0, 0]);
        expect(night[0][2]).toBeGreaterThan(night[0][0]);
        expect(night[0][2]).toBeLessThan(day[0][2] / 4);
        expect(day[2]).toEqual([0, 0, 0]);
    });

    it("takes a lamp's own colour and brightness, and warm light when it tells neither", () => {
        const [r, g, b] = of({ state: 'on', attributes: { rgb_color: [255, 0, 0], brightness: 255 } })[2];
        expect([r, g, b]).toEqual([0.5, 0, 0]);
        expect(of({ state: 'on', attributes: { rgb_color: [255, 0, 0], brightness: 64 } })[2][0]).toBeLessThan(r / 4);
        const plain = of({ state: 'on', attributes: {} })[2];
        expect(plain[0]).toBeGreaterThan(plain[1]);
        expect(plain[1]).toBeGreaterThan(plain[2]);
    });

    it('is day in a house without a sun entity', () => {
        expect(dayShare({ states: {} })).toBe(1);
        expect(isDark(states(OFF, -20))).toBe(true);
    });
});

it('lays the picture where the map is, turned, mirrored and zoomed', () => {
    for (const [screenW, screenH, flips] of [[1200, 700], [400, 800], [400, 800, { vertical: { h: true, v: false }, horizontal: { h: true, v: true } }]]) {
        const vp = computeViewport({ rooms: ROOMS, imgW: 1000, imgH: 800, screenW, screenH, flips });
        for (const vb of [vp.vb, { x: vp.vb.x + 40, y: vp.vb.y + 20, w: vp.vb.w / 3, h: vp.vb.h / 3 }]) {
            const [a, b, c, d, e, f] = pictureMatrix(vp, vb, { w: screenW, h: screenH }, ABOUT.box);
            const at = { x: 130, y: 210 }, p = mapPointToView(vp, ABOUT.box.x + at.x, ABOUT.box.y + at.y);
            expect(a * at.x + c * at.y + e).toBeCloseTo((p.x - vb.x) / vb.w * screenW, 3);
            expect(b * at.x + d * at.y + f).toBeCloseTo((p.y - vb.y) / vb.h * screenH, 3);
        }
    }
});

describe('the look on the card', () => {
    let card, files;
    const lastLight = () => drawn.light.at(-1);
    async function open() {
        localStorage.setItem('dm-look', 'above');
        card = document.createElement('custom-svg-map');
        card.getBoundingClientRect = () => ({ width: 1000, height: 800, left: 0, top: 0 });
        document.body.appendChild(card);
        card.setConfig({ floors: [1] });
        await vi.waitFor(() => expect(card.shortcutElements).toBeTruthy());
        card.hass = { ...states(OFF), callService: vi.fn() };
    }
    beforeEach(() => {
        Object.assign(drawn, { light: [], closed: 0, able: true, fails: false });
        localStorage.clear();
        forgetFloors();
        files = { rooms_floor1: ROOMS, shortcuts_floor1: SHORTCUTS, config_floor1: CONFIG, outside: [], quick_actions: [], above_floor1_lights: ABOUT };
        vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
        vi.stubGlobal('fetch', vi.fn(async (url) => {
            const name = Object.keys(files).find(k => String(url).includes(`${k}.json`));
            return { ok: !!name || /\.webp/.test(url), json: async () => copy(files[name] ?? null), blob: async () => new Blob([]) };
        }));
    });
    afterEach(() => { card?.remove(); vi.unstubAllGlobals(); });

    it('shows the lit picture under the walls and marks, and follows a lamp', async () => {
        await open();
        await vi.waitFor(() => expect(card.shadowRoot.querySelector('.dm-above-picture.dm-ready')).toBeTruthy());
        expect(card.look.id).toBe('above');
        expect(card.renderRoot.classList.contains('dm-night')).toBe(false);
        expect(lastLight()[2]).toEqual([0, 0, 0]);
        const before = drawn.light.length;
        card.hass = { ...states(OFF), callService: vi.fn() };
        expect(drawn.light.length).toBe(before);   // nothing changed, nothing drawn
        card.hass = { ...states({ state: 'on', attributes: {} }, -20), callService: vi.fn() };
        await vi.waitFor(() => expect(lastLight()[2][0]).toBeCloseTo(0.5));
        expect(card.renderRoot.classList.contains('dm-night')).toBe(true);
    });

    it('draws the map while the floor has no pictures of itself as it is now', async () => {
        files.above_floor1_lights = { ...ABOUT, key: 'of an older floor' };
        await open();
        expect(card.look.id).toBe('drawing');
        expect(card.shadowRoot.querySelector('.dm-above-picture')).toBeNull();
        files.above_floor1_lights = ABOUT;   // they arrive: the integration tells the card to read again
        card.loadData();
        await vi.waitFor(() => expect(card.look.id).toBe('above'));
    });

    it('draws the map on a screen that cannot show the picture', async () => {
        drawn.fails = true;
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        await open();
        await vi.waitFor(() => expect(card.look.id).toBe('drawing'));
    });

    it('draws the map when the theme prints no light', async () => {
        const real = window.getComputedStyle;
        vi.stubGlobal('getComputedStyle', (el) => { const s = real(el); return new Proxy(s, { get: (t, k) => (k === 'getPropertyValue' ? (n) => (n === '--dm-glow-opacity' ? '0' : t.getPropertyValue(n)) : t[k]) }); });
        await open();
        expect(card.look.id).toBe('drawing');
    });

    it('lets the graphics card go when the card is taken away, and builds the picture again when it is back or was lost', async () => {
        await open();
        await vi.waitFor(() => expect(card.shadowRoot.querySelector('.dm-ready')).toBeTruthy());
        card.remove();
        expect(card.shadowRoot.querySelector('.dm-above-picture')).toBeNull();
        document.body.appendChild(card);
        await vi.waitFor(() => expect(card.shadowRoot.querySelector('.dm-ready')).toBeTruthy());
        drawn.lose();
        await vi.waitFor(() => expect(card.shadowRoot.querySelectorAll('.dm-above-picture.dm-ready').length).toBe(1));
        expect(card.look.id).toBe('above');
    });

    it('reads no pictures of a floor drawn from an old picture file', async () => {
        expect(canDrawAbove()).toBe(true);
        expect(await readAbove(1, { ...FLOOR, config: {} })).toBeNull();
    });
});
