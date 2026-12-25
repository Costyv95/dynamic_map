import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Camera } from '../core/Camera.js';

const SVG = 'http://www.w3.org/2000/svg';
let svg, badge, host, camera;

/** A pointer event as the browser sends it; jsdom has no layout, so the svg is a 500 px square. */
const fire = (type, x, y, { target = svg, id = 1, isPrimary = id === 1, button = 0, bubbles = type !== 'pointerleave' } = {}) => {
    const e = new MouseEvent(type, { bubbles, clientX: x, clientY: y, button });
    Object.defineProperties(e, { pointerId: { value: id }, isPrimary: { value: isPrimary } });
    target.dispatchEvent(e);
};

describe('the camera of the card (bindPointers)', () => {
    beforeEach(() => {
        svg = document.createElementNS(SVG, 'svg');
        badge = svg.appendChild(document.createElementNS(SVG, 'g'));
        svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 500 });
        const full = { x: 0, y: 0, w: 1000, h: 1000 };
        host = { vb: { x: 200, y: 200, w: 500, h: 500 }, defaultVb: full, imgW: 1000, updateViewBox: vi.fn(), onManualCameraStart: vi.fn(), onCameraReset: vi.fn() };
        camera = new Camera(svg, host, { bindPointers: true });
    });
    afterEach(() => camera.destroy());

    it('pans with a drag, and tells a drag from a tap', () => {
        fire('pointerdown', 100, 100); fire('pointermove', 102, 101);
        expect(host._cameraDragged).toBe(false);
        expect(host.vb.x).toBe(200);
        fire('pointermove', 150, 80);
        expect(host._cameraDragged).toBe(true);
        expect(host.vb).toMatchObject({ x: 150, y: 220 });
        fire('pointerup', 150, 80); fire('pointermove', 300, 300);
        expect(host.vb).toMatchObject({ x: 150, y: 220 });
        fire('pointerdown', 10, 10);
        expect(host._cameraDragged).toBe(false);   // the next tap is a tap again
    });

    it('ends a drag on a badge that keeps its pointerup, and goes on across one', () => {
        badge.addEventListener('pointerup', e => e.stopPropagation());
        fire('pointerdown', 100, 100, { target: badge });
        fire('pointerleave', 110, 100, { target: badge });
        fire('pointermove', 150, 100);
        expect(host.vb.x).toBe(150);
        fire('pointerup', 150, 100, { target: badge }); fire('pointermove', 200, 100);
        expect(host.vb.x).toBe(150);
    });

    it('ends a drag that leaves the map, and leaves the right button alone', () => {
        fire('pointerdown', 100, 100, { button: 2 }); fire('pointermove', 150, 100);
        expect(host.vb.x).toBe(200);
        fire('pointerdown', 100, 100); fire('pointerleave', 501, 100); fire('pointermove', 150, 100);
        expect(host.vb.x).toBe(200);
    });

    it('keeps the click that ends a drag from the room under it', () => {
        const tapped = vi.fn(), click = () => badge.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        badge.addEventListener('click', tapped);
        fire('pointerdown', 100, 100, { target: badge }); fire('pointermove', 150, 100); fire('pointerup', 150, 100); click();
        expect(tapped).not.toHaveBeenCalled();
        fire('pointerdown', 100, 100, { target: badge }); fire('pointerup', 100, 100); click();
        expect(tapped).toHaveBeenCalledTimes(1);
    });

    it('pinches round the point between the fingers, and snaps back when zoomed out', () => {
        fire('pointerdown', 200, 250); fire('pointerdown', 300, 250, { id: 2 });
        fire('pointermove', 150, 250); fire('pointermove', 350, 250, { id: 2 });
        expect(host.vb).toEqual({ x: 325, y: 325, w: 250, h: 250 });
        fire('pointermove', 245, 250); fire('pointermove', 255, 250, { id: 2 });
        expect(host.vb).toEqual(host.defaultVb);
        expect(host.onCameraReset).toHaveBeenCalled();
    });

    it('does not take one finger for a pinch after a pointerup that never came', () => {
        fire('pointerdown', 200, 250); fire('pointerdown', 300, 250, { id: 2 });
        fire('pointerdown', 100, 100, { id: 3, isPrimary: true }); fire('pointermove', 150, 100, { id: 3 });
        expect(host.vb).toMatchObject({ x: 150, w: 500 });
    });

    it('lets go of the svg', () => {
        camera.destroy();
        fire('pointerdown', 100, 100); fire('pointermove', 150, 100);
        svg.dispatchEvent(new WheelEvent('wheel', { deltaY: -200 }));
        expect(host.updateViewBox).not.toHaveBeenCalled();
    });
});
