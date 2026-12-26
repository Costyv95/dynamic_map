import { floorCanvas, floorBackgroundMode } from '../shared/FloorPlan.js';
import { SVG_NS, buildScene, buildWalls, applyViewport } from '../core/MapScene.js';
import { computeViewport, viewPointToMap, labelTransform, DEFAULT_FLIPS } from '../core/Viewport.js';
import { updateRoomStyles } from '../core/RoomStyles.js';
import { Camera } from '../core/Camera.js';
import { MapGeometry } from '../shared/MapGeometry.js';
import { EditOverlay } from './EditOverlay.js';
import { applyRoomLabel, roomBox } from '../core/RoomLabels.js';
import { deviceFace, faceId, hasFace } from '../shared/DeviceFace.js';
import { readFloorTone } from '../shared/Theme.js';

/** A phone-sized screen (the editor's narrow layout). */
export function isPhone() {
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
}

/**
 * The editor's map: the card's own SVG scene (core/MapScene) inside an
 * <svg>, plus the EditOverlay on top. It is the scene host / mapContext
 * for the badges (non-interactive, live hass optional) and exposes the
 * per-floor view settings the sidebar edits: rotationMode, flips,
 * backgroundColor, backgroundMode, activeMode (the simulated layout being
 * edited) and linkOrientations.
 */
export class EditorCanvas {
    constructor(container, state) {
        this.container = container;
        this.state = state;
        this.svgNS = SVG_NS;
        this.svg = document.createElementNS(SVG_NS, 'svg');
        this.svg.classList.add('dm-editor-svg');
        this.svg.style.cssText = 'width: 100%; height: 100%; display: block; touch-action: none;';
        this.mapRoot = document.createElementNS(SVG_NS, 'g');
        this.mapRoot.id = 'map-root';
        this.overlay = new EditOverlay(SVG_NS);
        this.svg.appendChild(this.mapRoot);
        this.svg.appendChild(this.overlay.root);
        container.appendChild(this.svg);

        // Scene-host / mapContext fields read by MapScene and MapShortcut.
        this.interactive = false;
        this.skipUnchanged = false;
        this.rooms = []; this.walls = []; this.shortcuts = [];
        this.shortcutElements = {};
        this.imgW = 1000; this.imgH = 1000;
        this.bgUrl = '';
        this._hass = null;
        this.activeMode = 'horizontal';
        this.isRotated = false;
        this.rotationMode = 'auto';
        this.flips = DEFAULT_FLIPS();
        this.backgroundColor = null;
        this.backgroundMode = 'image';
        this.linkOrientations = true;
        this.vb = { x: 0, y: 0, w: 1000, h: 1000 };
        this.defaultVb = { ...this.vb };
        this.camera = new Camera(this.svg, this, { maxOut: 2.5 });
        if (typeof ResizeObserver === 'function') {
            this._resize = new ResizeObserver(() => this.layout());
            this._resize.observe(container);
        }
    }

    getActiveMode() { return this.activeMode; }
    isPointInPolygon(point, vs) { return MapGeometry.isPointInPolygon(point, vs); }
    get floorBgColor() { return this.backgroundColor; }
    get floorBgMode() { return this.backgroundMode; }

    setHass(hass) {
        this._hass = hass;
        this.refreshAll();
    }

    /** Load a floor: geometry from the state manager, background by URL. */
    loadFloor({ bgUrl, imgW, imgH, config }) {
        this.bgUrl = bgUrl;
        this.imgW = imgW || 1000;
        this.imgH = imgH || 1000;
        const c = config || {};
        this.floorConfig = c;
        this.canvasSize = floorCanvas(c);
        this.rotationMode = c.rotation_mode || 'auto';
        this.flips = c.flips || DEFAULT_FLIPS();
        this.backgroundColor = c.background_color || null;
        this.backgroundMode = floorBackgroundMode(c);
        this.rebuild();
    }

    /** Rebuild the whole scene from the state manager's arrays. */
    rebuild() {
        while (this.mapRoot.firstChild) this.mapRoot.removeChild(this.mapRoot.firstChild);
        this.rooms = this.state.rooms;
        this.walls = this.state.walls;
        this.shortcuts = this.state.shortcuts.flatMap(sc => (hasFace(sc) ? [sc, deviceFace(sc, this._hass)] : [sc]));
        this.wallsLayer = null;
        this.floorTone = readFloorTone(this.container);   // the host's colours, as on its map
        buildScene(this, { bgUrl: this.bgUrl });
        this._builtIds = this.builtIds();
        this.layout();
    }

    /** What the scene is made of: another one needs a rebuild. */
    builtIds() { return this.state.shortcuts.map(sc => (hasFace(sc) ? `${sc.id}+${sc.entity_id}` : sc.id)).join('|'); }

    /**
     * Size the SVG like the screen being simulated (a phone-shaped frame
     * for the vertical layout, the full pane otherwise).
     */
    sizeForLayout() {
        const rect = this.container.getBoundingClientRect();
        // On a phone the screen already is the phone: no frame, use the whole pane.
        const portrait = this.activeMode === 'vertical' && !isPhone();
        this.svg.classList.toggle('dm-phone-sim', portrait);
        if (portrait && rect.width > 0 && rect.height > 0) {
            const w = Math.min(rect.width, rect.height * 0.5625);
            this.svg.style.width = `${Math.floor(w)}px`;
            this.svg.style.height = `${Math.floor(Math.min(rect.height, w / 0.5625))}px`;
        } else {
            this.svg.style.width = '100%';
            this.svg.style.height = '100%';
        }
        const r = this.svg.getBoundingClientRect();
        return { width: r.width || rect.width, height: r.height || rect.height };
    }

    /** Viewport for the simulated layout, then refresh. */
    layout() {
        const rect = this.sizeForLayout();
        const vp = computeViewport({
            rooms: this.state.rooms, imgW: this.imgW, imgH: this.imgH,
            screenW: rect.width, screenH: rect.height,
            rotationMode: this.activeMode === 'vertical' ? 'vertical' : 'horizontal', flips: this.flips
        });
        this.viewport = vp;
        this.isRotated = vp.isRotated;
        this.mapScaleX = vp.scaleX;
        this.mapScaleY = vp.scaleY;
        this.vb = { ...vp.vb };
        this.defaultVb = { ...vp.vb };
        this.updateViewBox();
        this.container.style.background = this.backgroundMode === 'fit' ? '' : (this.backgroundColor || '');
        this.refresh();
    }

    /** Move the map just enough that what is chosen shows, above the lowest `covered` pixels. */
    reveal(covered = 0) {
        const all = [...this.overlay.root.querySelectorAll('.dm-chosen')].map(g => g.getBoundingClientRect());
        if (!all.length || !this.viewport) return;
        const pane = this.container.getBoundingClientRect(), scale = this.pxPerUnit(), GAP = 12;
        const shift = (from, to, low, high) => (to > high - GAP ? Math.min(to - high + GAP, from - low - GAP) : from < low + GAP ? from - low - GAP : 0) / scale;
        const dx = shift(Math.min(...all.map(r => r.left)), Math.max(...all.map(r => r.right)), pane.left, pane.right);
        const dy = shift(Math.min(...all.map(r => r.top)), Math.max(...all.map(r => r.bottom)), pane.top, pane.bottom - covered);
        if (!dx && !dy) return;
        this.vb.x += dx;
        this.vb.y += dy;
        this.updateViewBox();
    }

    /** The middle of what is in sight, in percent of the floor: where something new lands. */
    middle(covered = 0) {
        const r = this.container.getBoundingClientRect(), at = this.clientToMap(r.left + r.width / 2, r.top + (r.height - covered) / 2);
        return this.toPercent(at.x, at.y).map(v => (Number.isFinite(v) ? Math.round(Math.max(2, Math.min(98, v)) * 100) / 100 : 50));
    }

    calculateAutoCrop() { this.layout(); }
    resizeCanvas() { this.layout(); }

    updateViewBox() {
        this.svg.setAttribute('viewBox', `${this.vb.x} ${this.vb.y} ${this.vb.w} ${this.vb.h}`);
    }

    /** Screen pixels per map unit at the current zoom. */
    pxPerUnit() { return this.camera.scale(); }

    /** Client coordinates to map pixels (through the viewBox and the map transform). */
    clientToMap(clientX, clientY) {
        const v = this.camera.screenToView(clientX, clientY);
        return this.viewport ? viewPointToMap(this.viewport, v.x, v.y) : v;
    }

    /** Map pixels to percent of the floor image. */
    toPercent(x, y) { return [(x / this.imgW) * 100, (y / this.imgH) * 100]; }

    /**
     * Cheap update after an edit: room geometry, walls, badge positions,
     * the selected badge's look, layer dimming and the overlay. Falls back
     * to a rebuild when shortcuts were added or removed.
     */
    refresh() {
        if (!this.viewport) return;
        if (this.builtIds() !== this._builtIds || this.state.rooms !== this.rooms || this.state.walls !== this.walls) {
            this.rebuild();
            return;
        }
        this.refreshRooms();
        this.refreshWalls();
        this.refreshShortcut(this.state.selectedShortcutIdx);
        (this.state.selectedExtra || []).forEach(i => this.refreshShortcut(i));
        this.applyLayerState();
        this.overlay.setTransform(this.viewport.transform);
        this.overlay.render({
            state: this.state, host: this, imgW: this.imgW, imgH: this.imgH,
            pxPerUnit: this.pxPerUnit(), vp: this.viewport, hass: this._hass
        });
    }

    refreshRooms() {
        const polys = this.mapRoot.querySelectorAll('polygon.room-polygon');
        polys.forEach((poly, idx) => {
            const room = this.rooms[idx];
            if (!room) return;
            poly.setAttribute('points', room.polygon.map(pt => `${(pt[0] / 100) * this.imgW},${(pt[1] / 100) * this.imgH}`).join(' '));
        });
        this.mapRoot.querySelectorAll('.room-label').forEach(label => {
            const room = this.rooms.find(r => String(r.id) === label.dataset.roomId);
            if (!room) return;
            const { cx, cy, w, h } = roomBox(room, this.imgW, this.imgH);
            label.setAttribute('x', cx);
            applyRoomLabel(label, room.name || '', w, h, this.imgW * 0.017, cx, cy, this.svgNS);
            label.rawCx = cx; label.rawCy = cy;
            const t = labelTransform(this.viewport, cx, cy);
            if (t) label.setAttribute('transform', t); else label.removeAttribute('transform');
        });
        this.focusedRoomId = null;
        updateRoomStyles(this);
        this.state.selectedRooms.forEach(i => {
            const p = polys[i];
            if (p) p.classList.add('dm-selected');
        });
    }

    refreshWalls() {
        if (this.wallsLayer) this.wallsLayer.remove();
        this.wallsLayer = null;
        buildWalls(this);
        if (this.wallsLayer && this.decorLayer) this.mapRoot.insertBefore(this.wallsLayer, this.decorLayer);
    }

    /** Re-render one badge (property edits, preview state) and reposition all. */
    refreshShortcut(idx) {
        const sc = this.state.shortcuts[idx];
        const obj = sc && this.shortcutElements[sc.id];
        if (obj) {
            const st = this.state.previewStateIdx !== -1 ? sc.config?.states?.[this.state.previewStateIdx] : null;
            obj.config = sc.config || {};
            obj.forcedState = st || null;
            obj.invalidate();
            obj.updateState(this._hass || {});
            const face = this.shortcutElements[faceId(sc)];
            if (face) { Object.assign(face.sc, deviceFace(sc, this._hass)); face.config = face.sc.config; face.invalidate(); face.updateState(this._hass || {}); }
        }
        applyViewport(this, this.viewport);
    }

    /** Re-render every badge (hass changed, floor settings changed). */
    refreshAll() {
        Object.values(this.shortcutElements).forEach(obj => {
            obj.forcedState = null;
            obj.invalidate();
            obj.updateState(this._hass || {});
        });
        this.refresh();
    }

    /** Dim layers other than the active one and make only it clickable. */
    applyLayerState() {
        const active = this.state.activeLayer || 'objects';
        const editing = this.state.isEditMode;
        Object.values(this.shortcutElements).forEach(obj => {
            const layer = obj.sc.face_of || (obj.sc.config && obj.sc.config.decor) ? 'decor' : 'objects';
            const on = layer === active;
            obj.group.style.opacity = (editing && !on) ? '0.35' : '';
            obj.group.style.pointerEvents = on && !obj.sc.face_of ? 'all' : 'none';   // a tap on the device picks its object
        });
        if (this.wallsLayer) {
            const on = active === 'walls';
            this.wallsLayer.style.opacity = (editing && !on) ? '0.35' : '';
            this.wallsLayer.style.pointerEvents = on ? 'all' : 'none';
            this.wallsLayer.querySelectorAll('path').forEach(p => { p.style.cursor = 'pointer'; });
        }
        this.mapRoot.querySelectorAll('polygon.room-polygon').forEach(p => {
            p.style.cursor = active === 'walls' ? 'crosshair' : 'pointer';
        });
    }

    destroy() {
        if (this._resize) this._resize.disconnect();
        this.camera.destroy();
        this.svg.remove();
    }
}
