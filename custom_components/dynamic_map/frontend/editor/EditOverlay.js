import { shortcutFrame, badgeTransform, screenRotation } from '../shared/ShortcutGeometry.js';
import { resizeCursorFor, HANDLE_DIRS } from './HitTest.js';
import { WALL_DEFAULT_THICKNESS, WALL_DEFAULT_COLOR } from '../shared/WallGeometry.js';
import { suggestedProxies } from './ProxySuggest.js';
import { iconPath } from '../shared/Icons.js';

const ACCENT = '#0ea5e9';
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
// On screen, whatever the zoom. A handle is drawn small, so it hides little, and is taken hold of in a wider
// circle; round a small thing the handles move outwards until each has room (`spread`).
const DOT_PX = TOUCH ? 7 : 5;
const GRAB_PX = TOUCH ? 20 : 8;
const APART_PX = GRAB_PX * 2;       // between the middles of two handles
const ROT_STEM_PX = TOUCH ? 34 : 18;
const PROXY_PX = TOUCH ? 17 : 11;   // proxy marker radius
const PROXY_COLOR = '#7c3aed';

/** How far outside a side of `size` its handles stand, and whether one fits between them. */
function spread(size, k) {
    const out = Math.max(TOUCH ? 8 * k : 0, (APART_PX * k - size) / 2);
    return { out, between: size + 2 * out >= 2 * APART_PX * k };
}

/**
 * The editing layer: an SVG group that shares the map root's transform so
 * everything is drawn in map pixels, with handle sizes scaled by 1/zoom so
 * they stay constant on screen. Rebuilt on every render(); elements carry
 * data-handle attributes the tools use to know what was grabbed.
 */
export class EditOverlay {
    constructor(svgNS) {
        this.svgNS = svgNS;
        this.root = document.createElementNS(svgNS, 'g');
        this.root.classList.add('dm-edit-overlay');
    }

    el(tag, attrs = {}, parent = this.root) {
        const e = document.createElementNS(this.svgNS, tag);
        for (const k in attrs) e.setAttribute(k, attrs[k]);
        parent.appendChild(e);
        return e;
    }

    /** A round handle at x, y: `data` says what it is (HitTest.js). `chosen`: the one tapped last. */
    handle(x, y, k, data, { cursor = 'move', chosen = false } = {}, parent = this.root) {
        const g = this.el('g', { ...data, style: `cursor: ${cursor};` }, parent);
        this.el('circle', { cx: x, cy: y, r: GRAB_PX * k, fill: 'transparent' }, g);
        this.el('circle', { cx: x, cy: y, r: DOT_PX * k, fill: chosen ? ACCENT : '#ffffff', stroke: chosen ? '#ffffff' : ACCENT, 'stroke-width': 2 * k }, g);
    }

    setTransform(transform) {
        if (transform) this.root.setAttribute('transform', transform);
        else this.root.removeAttribute('transform');
    }

    /** ctx: { state, host, imgW, imgH, pxPerUnit, vp, hass } */
    render(ctx) {
        while (this.root.firstChild) this.root.removeChild(this.root.firstChild);
        const { state } = ctx;
        const k = 1 / Math.max(ctx.pxPerUnit, 1e-6);
        this.renderRooms(ctx, k);
        this.renderGuides(ctx, k);
        this.renderDrawingPolygon(ctx, k);
        this.renderSplitLine(ctx, k);
        if (state.activeLayer === 'walls') this.renderWalls(ctx, k);
        else if (state.activeLayer === 'proxies') this.renderProxies(ctx, k);
        else this.renderShortcuts(ctx, k);
    }

    toPx(ctx, pt) {
        return [(pt[0] / 100) * ctx.imgW, (pt[1] / 100) * ctx.imgH];
    }

    renderRooms(ctx, k) {
        const { state } = ctx;
        state.selectedRooms.forEach(idx => {
            const room = state.rooms[idx];
            if (!room || !room.polygon) return;
            const pts = room.polygon.map(p => this.toPx(ctx, p));
            this.el('polygon', {
                points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: ACCENT, class: 'dm-chosen',
                'stroke-width': 2.5 * k, 'stroke-dasharray': `${6 * k} ${4 * k}`, 'pointer-events': 'none'
            });
            if (!state.isEditMode || state.selectedRooms.length !== 1) return;
            // Edge hit-lines (insert a corner) then corner handles on top.
            pts.forEach((a, i) => {
                const b = pts[(i + 1) % pts.length];
                this.el('line', {
                    x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: 'rgba(0,0,0,0)', 'stroke-width': 14 * k,
                    'data-handle': 'edge', 'data-room-idx': idx, 'data-edge-idx': i, style: 'cursor: copy;'
                });
            });
            pts.forEach((p, i) => this.handle(p[0], p[1], k, { 'data-handle': 'vertex', 'data-room-idx': idx, 'data-vertex-idx': i }, { chosen: isCorner(state, 'vertex', i) }));
        });
    }

    /** Dashed alignment lines while a drag snaps to a badge or room. */
    renderGuides(ctx, k) {
        const guides = ctx.state.snapGuides;
        if (!guides || !guides.length) return;
        guides.forEach(g => {
            const color = g.kind === 'badge' ? '#f472b6' : ACCENT;
            const attrs = g.axis === 'x'
                ? { x1: g.value, y1: 0, x2: g.value, y2: ctx.imgH }
                : { x1: 0, y1: g.value, x2: ctx.imgW, y2: g.value };
            this.el('line', { ...attrs, stroke: color, 'stroke-width': 1 * k, 'stroke-dasharray': `${5 * k} ${4 * k}`, 'pointer-events': 'none', opacity: 0.9 });
        });
    }

    renderDrawingPolygon(ctx, k) {
        const poly = ctx.state.drawingPolygon;
        if (!poly || !poly.length) return;
        const pts = poly.map(p => this.toPx(ctx, p));
        if (pts.length > 1) {
            this.el('polyline', {
                points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: ACCENT,
                'stroke-width': 2 * k, 'stroke-dasharray': `${8 * k} ${6 * k}`, 'pointer-events': 'none'
            });
        }
        pts.forEach((p, i) => this.el('circle', {
            cx: p[0], cy: p[1], r: 7 * k, fill: i === 0 ? ACCENT : '#ffffff', stroke: ACCENT,
            'stroke-width': 2 * k, 'pointer-events': 'none'
        }));
    }

    renderSplitLine(ctx, k) {
        const { state } = ctx;
        if (!state.isSplitting || !state.splitStart || !state.splitEnd) return;
        this.el('line', {
            x1: state.splitStart.x, y1: state.splitStart.y, x2: state.splitEnd.x, y2: state.splitEnd.y,
            stroke: ACCENT, 'stroke-width': 2 * k, 'pointer-events': 'none'
        });
    }

    renderWalls(ctx, k) {
        const { state } = ctx;
        const sel = state.walls[state.selectedWallIdx];
        if (sel && sel.points.length) {
            const pts = sel.points.map(p => this.toPx(ctx, p));
            this.el('polyline', {
                points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: ACCENT, class: 'dm-chosen',
                'stroke-width': 1.5 * k, 'stroke-dasharray': `${6 * k} ${4 * k}`, 'pointer-events': 'none'
            });
            pts.forEach((p, i) => this.handle(p[0], p[1], k, { 'data-handle': 'wall-vertex', 'data-wall-idx': state.selectedWallIdx, 'data-vertex-idx': i }, { chosen: isCorner(state, 'wall-vertex', i) }));
        }
        const drawing = state.drawingWall;
        if (!drawing) return;
        const pts = drawing.map(p => this.toPx(ctx, p));
        if (pts.length >= 2) {
            this.el('polyline', {
                points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: WALL_DEFAULT_COLOR,
                'stroke-width': state.lastWallThickness || WALL_DEFAULT_THICKNESS, 'stroke-linecap': 'square',
                'stroke-linejoin': 'miter', 'pointer-events': 'none'
            });
        }
        if (pts.length >= 1 && state.wallCursor) {
            const last = pts[pts.length - 1];
            this.el('line', {
                x1: last[0], y1: last[1], x2: state.wallCursor.x, y2: state.wallCursor.y, stroke: ACCENT,
                'stroke-width': 2 * k, 'stroke-dasharray': `${6 * k} ${4 * k}`, 'pointer-events': 'none'
            });
        }
        pts.forEach(p => this.el('circle', { cx: p[0], cy: p[1], r: 4 * k, fill: ACCENT, 'pointer-events': 'none' }));
    }

    /** Proxies layer: a draggable marker with its name for every placed proxy. */
    renderProxies(ctx, k) {
        const { state } = ctx;
        const r = PROXY_PX * k;
        [...suggestedProxies(state.knownProxies, state.proxies, state.rooms), ...state.proxies].forEach(p => {
            if (!Array.isArray(p.position)) return;
            const [x, y] = this.toPx(ctx, p.position);
            const selected = p.id === state.selectedProxyId;
            const known = state.knownProxies.find(q => q.id === p.id);
            const g = this.el('g', { 'data-handle': 'proxy', 'data-proxy-id': p.id, style: 'cursor: move;',
                ...(p.suggested ? { opacity: 0.55, 'stroke-dasharray': `${3 * k} ${2 * k}` } : {}) });
            this.el('circle', { cx: x, cy: y, r, fill: known && !known.online ? '#94a3b8' : PROXY_COLOR,
                stroke: selected ? ACCENT : '#ffffff', 'stroke-width': (selected ? 3 : 2) * k }, g);
            this.el('path', { d: iconPath('antenna'), transform: `translate(${x - r * 0.66} ${y - r * 0.66}) scale(${r * 0.055})`, fill: 'none', stroke: '#ffffff',
                'stroke-width': 2, 'stroke-linecap': 'round', 'pointer-events': 'none' }, g);
            const label = this.el('text', { x, y: y + r + 12 * k, 'text-anchor': 'middle', 'font-size': 11 * k, fill: '#1e293b',
                'paint-order': 'stroke', stroke: '#ffffff', 'stroke-width': 3 * k, 'pointer-events': 'none' }, g);
            label.textContent = ((known && known.name) || p.name || p.id) + (p.suggested ? ' · drag to its spot' : '');
        });
    }

    renderShortcuts(ctx, k) {
        const { state, vp } = ctx;
        const isRotated = !!(vp && vp.isRotated);
        const flipX = vp ? vp.scaleX : 1, flipY = vp ? vp.scaleY : 1;
        const mode = ctx.host.activeMode || 'horizontal';
        state.shortcuts.forEach((sc, idx) => {
            const layer = (sc.config && sc.config.decor) ? 'decor' : 'objects';
            if (layer !== state.activeLayer) return;
            const selected = idx === state.selectedShortcutIdx;
            const extra = !selected && (state.selectedExtra || []).includes(idx);
            const previewState = selected && state.previewStateIdx !== -1 ? sc.config?.states?.[state.previewStateIdx] : null;
            const frame = shortcutFrame(sc, { mode, state: previewState || null, imgW: ctx.imgW, imgH: ctx.imgH, hass: ctx.hass });
            const cfg = sc.config || {};
            const invisible = cfg.transparent && !cfg.icon && !cfg.image && sc.type !== 'sensor';
            if (!selected && !extra && !(state.isEditMode && invisible)) return;
            const g = this.el('g', { transform: badgeTransform(frame, { isRotated, flipX, flipY }) });
            const box = { x: -frame.w / 2, y: -frame.h / 2, width: frame.w, height: frame.h };
            if (extra) {
                this.el('rect', { ...box, fill: 'none', stroke: ACCENT, 'stroke-width': 1.5 * k, 'stroke-dasharray': `${4 * k} ${3 * k}`, 'pointer-events': 'none' }, g);
                return;
            }
            if (!selected) {
                // Invisible on the dashboard by design; hint its footprint.
                this.el('rect', { ...box, fill: 'none', stroke: 'rgba(100, 116, 139, 0.55)', 'stroke-width': 1.5 * k,
                    'stroke-dasharray': `${6 * k} ${4 * k}`, 'pointer-events': 'none' }, g);
                return;
            }
            this.el('rect', { ...box, fill: 'none', stroke: ACCENT, 'stroke-width': 2 * k, 'pointer-events': 'none', class: 'dm-chosen' }, g);
            if (state.arm === 'several') return;
            this.renderHandles(g, frame, k, screenRotation(frame, isRotated), flipX, flipY);
        });
    }

    renderHandles(g, frame, k, theta, fx, fy) {
        const across = spread(frame.w, k), down = spread(frame.h, k);
        const pad = { 'data-pad-x': across.out, 'data-pad-y': down.out }, hw = frame.w / 2 + across.out, hh = frame.h / 2 + down.out;
        Object.entries(HANDLE_DIRS).forEach(([name, [dx, dy]]) => {
            if ((!dx && !across.between) || (!dy && !down.between)) return;
            this.handle(dx * hw, dy * hh, k, { 'data-handle': name, ...pad }, { cursor: resizeCursorFor(dx, dy, theta, fx, fy) }, g);
        });
        const stem = ROT_STEM_PX * k;
        this.el('line', { x1: 0, y1: -hh, x2: 0, y2: -hh - stem, stroke: ACCENT, 'stroke-width': 1.5 * k, 'pointer-events': 'none' }, g);
        this.handle(0, -hh - stem, k, { 'data-handle': 'ROT' }, { cursor: 'grab', chosen: true }, g);
    }
}

const isCorner = (state, handle, idx) => state.corner?.handle === handle && state.corner.idx === idx;
