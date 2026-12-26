import * as THREE from 'three';
import { buildReal } from '../../../../render/model/real.js';
import { findOpenings, standing, straights } from '../shared/Openings.js';
import { readPlan } from '../../../../render/model/plan.js';

/** A 10 x 6 m floor, 1 unit = 1 cm: a room on the left, a terrace on the right, a wall with a door between them. */
const pct = (x, y) => [x / 10, y / 10];
const UNIT = 24;   // map units of a scale of 1 (shared/ShortcutGeometry.js)
const piece = (id, furniture, x, y, w, h, rotation = 0, furniture_opts) => ({
    id, name: id, type: 'generic', position: pct(x, y), scaleX: w / UNIT, scaleY: h / UNIT, rotation, config: { furniture, furniture_opts }
});
const floor = (model = {}, shortcuts = []) => ({
    config: { canvas: { w: 1000, h: 1000 }, metres_per_unit: 0.01, name: 'Test', model: { open_air: ['out'], ...model }, walls: [
        { id: 'around', thickness: 20, points: [pct(0, 0), pct(1000, 0), pct(1000, 600), pct(0, 600), pct(0, 0)] },
        { id: 'between', thickness: 20, points: [pct(500, 0), pct(500, 600)] }
    ] },
    rooms: [
        { id: 'in', name: 'Room', polygon: [pct(10, 10), pct(490, 10), pct(490, 590), pct(10, 590)] },
        { id: 'out', name: 'Terrace', polygon: [pct(510, 10), pct(990, 10), pct(990, 590), pct(510, 590)] }
    ],
    shortcuts
});
// Its swing is in the room; the opening, on the right edge of the square, lies in the wall at x = 500.
const DOOR = piece('d', 'door', 440, 300, 100, 100, 270);
const WINDOW = piece('w', 'window', 200, 0, 200, 20);

/** What a ray from `from` towards `to` meets on the way, by the kind and id of its node. */
function hits(files, from, to) {
    const { scene } = buildReal(files, 2);
    scene.updateMatrixWorld(true);
    const a = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(a);
    return [...new Set(new THREE.Raycaster(a, way.clone().normalize(), 0, way.length()).intersectObject(scene, true).map(h => h.object.parent.name))];
}
const node = (files, name) => buildReal(files, 2).scene.getObjectByName(name);

describe('openings', () => {
    it('puts a door on the wall it is drawn beside, and cuts the wall there', () => {
        const plan = readPlan(floor({}, [DOOR])), [door] = findOpenings(plan);
        expect(door.at.map(Math.round)).toEqual([500, 300]);
        expect(door.thickness).toBe(20);
        const wall = straights(plan.walls).find(s => s.wall === 'between');
        expect(standing(wall, [door]).map(p => p.map(Math.round))).toEqual([[-10, 250], [350, 610]]);
    });

    it('leaves the walls across it and further away whole', () => {
        const plan = readPlan(floor({}, [DOOR])), [door] = findOpenings(plan);
        for (const s of straights(plan.walls).filter(w => w.wall === 'around')) expect(standing(s, [door])).toHaveLength(1);
    });
});

describe('lamps', () => {
    it('stands a lamp without a device in the 3D file, unlit', () => {
        const lamp = { ...piece('l', undefined, 250, 300, 30, 30), kind: 'floor_lamp', config: {} };
        const { power } = node(floor({}, [lamp]), 'lamp_l').userData;
        expect(power).toBe(0);
        expect(node(floor({}, [{ ...lamp, entity_id: 'light.l', type: 'light' }]), 'lamp_l').userData.power).toBeGreaterThan(0);
    });
});

describe('measured heights', () => {
    const box = (sc) => new THREE.Box3().setFromObject(node(floor({}, [sc]), `furniture_${sc.id}`));
    const at = (kind, more) => ({ ...piece('x', undefined, 250, 300, 100, 40), kind, config: {}, ...more });

    it.each(['wardrobe', 'shelf', 'cabinet', 'sofa', 'plant', 'piano', 'printer_3d', 'fridge'])('makes a %s as tall as it was measured', (kind) => {
        const { min, max } = box(at(kind, { tall: 1.6 }));
        expect(min.y).toBeLessThan(0.2);     // a sofa stands on feet
        expect(max.y).toBeCloseTo(1.6, 1);
    });

    it('hangs a wall shelf where it hangs, books and all', () => {
        const { min, max } = box(at('shelf', { tall: 0.3, above: 1.5 }));
        expect(min.y).toBeCloseTo(1.5, 1);
        expect(max.y).toBeGreaterThan(1.8);
        expect(max.y).toBeLessThan(2.15);
    });

    it('takes the top of a desk for its height, not the screen on it', () => {
        expect(box(at('desk', { tall: 0.75 })).max.y).toBeCloseTo(box(at('desk')).max.y, 5);
    });
});

describe('a floor as a real place', () => {
    it('lets you walk through a door, under what is above it', () => {
        expect(hits(floor(), [4, 1, 3.2], [6, 1, 3.2])).toEqual(['wall_between']);
        expect(hits(floor({}, [DOOR]), [4, 1, 3.2], [6, 1, 3.2])).toEqual([]);
        expect(hits(floor({}, [DOOR]), [4, 2.3, 3.2], [6, 2.3, 3.2])).toEqual(['door_d']);
    });

    it('has glass in a window, and wall under it', () => {
        expect(hits(floor({}, [WINDOW]), [2, 1.5, 1], [2, 1.5, -1])).toEqual(['window_w']);
        expect(node(floor({}, [WINDOW]), 'window_w').children.map(m => m.material.name)).toContain('glass');
        expect(hits(floor({}, [WINDOW]), [2, 0.5, 1], [2, 0.5, -1])).toEqual(['window_w']);
        expect(hits(floor({}, [WINDOW]), [4, 1.5, 1], [4, 1.5, -1])).toEqual(['wall_around']);
    });

    it('closes rooms at the top, and leaves a terrace open behind a parapet, its corners too', () => {
        expect(hits(floor(), [2, 1, 3], [2, 5, 3])).toEqual(['ceiling_in']);
        expect(hits(floor(), [7, 1, 3], [7, 5, 3])).toEqual([]);
        expect(hits(floor(), [7, 0.8, 1], [7, 0.8, -1])).toEqual(['wall_around']);
        expect(hits(floor(), [7, 1.2, 1], [7, 1.2, -1])).toEqual([]);
        expect(hits(floor(), [10, 5, 0], [10, 1.2, 0])).toEqual([]);
        expect(hits(floor(), [4, 2.3, 3], [6, 2.3, 3])).toEqual(['wall_between']);
    });

    it('opens the way between two floors where the stairs are', () => {
        const stairs = [piece('s', 'stairs', 200, 300, 300, 100)];
        const up = hits(floor({}, stairs), [2, 2.45, 3], [2, 5, 3]);
        expect(up).not.toContain('ceiling_in');
        expect(hits(floor({}, stairs), [2, 1, 3], [2, -2, 3])).toContain('room_in');
        expect(hits(floor({ stairs: 'down' }, stairs), [2, 1, 3], [2, -2, 3])).toEqual([]);
        expect(node(floor({ stairs: 'down' }, stairs), 'furniture_s')).toBeUndefined();
    });

    it('stands where the house puts it: zero, turn and height', () => {
        const at = (model) => { const { scene } = buildReal(floor(model, [WINDOW]), 2); scene.updateMatrixWorld(true); return scene.getObjectByName('window_w').getWorldPosition(new THREE.Vector3()).toArray().map(v => Math.round(v * 100) / 100 + 0); };
        expect(at({ zero: [0, 0] })).toEqual([2, 0, 0]);
        expect(at({ zero: [100, 200], up: -2.6 })).toEqual([1, -2.6, -2]);
        expect(at({ zero: [0, 0], turn: 90 })).toEqual([0, 0, 2]);   // clockwise from above: right becomes down
    });

    it('says what it is made of and what is only estimated', () => {
        const { scene, about } = buildReal(floor({ ceiling: 2.4 }, [DOOR]), 2);
        expect(about).toMatchObject({ floor: 2, metres_per_unit: 0.01, scale_from: 'config', placed: false, heights: { ceiling: 2.4, parapet: 1 } });
        expect(about.estimated).toMatch(/height/);
        expect(scene.getObjectByName('room_out').userData).toEqual({ kind: 'room', id: 'out', name: 'Terrace', open_air: true });
    });
});
