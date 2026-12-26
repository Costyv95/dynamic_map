import { isPhone } from '../EditorCanvas.js';

const SLOP_PX = 6;

/** On a phone the sheet's head is its handle: the sheet follows the finger and settles at the nearest of its three heights. */
export function bindSheetDrag(inspector) {
    const { head, body, root } = inspector;
    let grab = null;
    head.addEventListener('pointerdown', (e) => {
        if (!isPhone() || e.target.closest('button:not(.dm-head-title)')) return;
        grab = { y: e.clientY, h: body.getBoundingClientRect().height, id: e.pointerId, moved: false };
    });
    head.addEventListener('pointermove', (e) => {
        if (!grab) return;
        const dy = e.clientY - grab.y;
        if (!grab.moved) {
            if (Math.abs(dy) < SLOP_PX) return;
            grab.moved = true;
            head.setPointerCapture?.(grab.id);
            root.classList.add('dm-dragging');
        }
        root.style.setProperty('--sheet', `${Math.max(0, Math.round(grab.h - dy))}px`);
    });
    const settle = (e) => {
        const was = grab;
        grab = null;
        if (!was?.moved) return;
        root.classList.remove('dm-dragging');
        const all = root.parentElement.getBoundingClientRect().height, h = was.h - (e.clientY - was.y), flick = Math.abs(e.clientY - was.y) > 24;
        const up = e.clientY < was.y;
        inspector.setSheet(h < all * 0.2 && !(up && flick) ? 'peek' : h > all * 0.55 || (up && inspector.sheet === 'half') ? 'full' : 'half');
        head.addEventListener('click', (c) => c.stopPropagation(), { capture: true, once: true });   // the end of a drag is no tap
        setTimeout(() => head.dispatchEvent(new Event('click')), 0);   // and where it brought none, the next tap counts
    };
    head.addEventListener('pointerup', settle);
    head.addEventListener('pointercancel', settle);
}

/** Beside the map: drag the panel's left edge to change its width (remembered). */
export function bindWidthDrag({ root, resizer, app }) {
    const appRoot = root.closest('.dm-app') || root.parentElement, KEY = 'dm_inspector_w', LEAST = 300;
    const saved = parseInt(localStorage.getItem(KEY));
    if (saved >= LEAST) appRoot.style.setProperty('--dm-inspector-w', `${saved}px`);
    let start = null;
    resizer.addEventListener('pointerdown', (e) => {
        start = { x: e.clientX, w: root.getBoundingClientRect().width };
        resizer.setPointerCapture(e.pointerId);
        e.preventDefault();
    });
    resizer.addEventListener('pointermove', (e) => {
        if (!start) return;
        appRoot.style.setProperty('--dm-inspector-w', `${Math.round(Math.max(LEAST, Math.min(window.innerWidth * 0.6, start.w - (e.clientX - start.x))))}px`);
    });
    resizer.addEventListener('pointerup', (e) => {
        if (!start) return;
        start = null;
        resizer.releasePointerCapture(e.pointerId);
        localStorage.setItem(KEY, String(Math.round(root.getBoundingClientRect().width)));
        app.canvas.layout();
    });
}
