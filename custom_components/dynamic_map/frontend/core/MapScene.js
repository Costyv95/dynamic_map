import { ShortcutFactory } from '../shortcuts/ShortcutFactory.js';
import { MapGeometry } from '../shared/MapGeometry.js';
import { labelTransform } from './Viewport.js';
import { WALL_DEFAULT_THICKNESS, WALL_DEFAULT_COLOR } from '../shared/WallGeometry.js';
import { findOpenings, placed, wallLines } from '../shared/Openings.js';
import { applyRoomLabel, roomBox } from './RoomLabels.js';
import { toneColor } from '../card/FloorTone.js';
import { platePad } from '../shared/FloorPlan.js';
import { setDataHref } from '../shared/DataUrl.js';
import { shortcutFrame } from '../shared/ShortcutGeometry.js';
import { OBJECT_KINDS, drawnKind } from '../shared/ObjectKinds.js';

/**
 * The one SVG scene for a floor, built into a "scene host": an object (the
 * card element, or the editor's host) carrying `svgNS`, `mapRoot`,
 * `rooms`, `walls`, `shortcuts`, `imgW`, `imgH`, `floorBgMode`,
 * `floorBgColor` and `_hass`; with `floorTone` (card/FloorTone.js) the floor
 * colours are drawn in the host's tone, and `floorToned` says the picture
 * already is. Shortcuts also read `activeMode`,
 * `isRotated`, `showOverlay`, `interactive` and `skipUnchanged` from it.
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

function polygonPoints(host, polygon) {
    return polygon.map(pt => `${(pt[0] / 100) * host.imgW},${(pt[1] / 100) * host.imgH}`).join(' ');
}

/** Background image with optional colour underlay, or the 'fit' plate. */
export function buildBackground(host, bgUrl) {
    const svgNS = host.svgNS;
    if (host.floorBgMode === 'fit') {
        host.mapRoot.appendChild(buildRoomPlate(host));
        return;
    }
    if (host.floorBgColor) {
        // Underlay in the floor colour: shows around the plan and through
        // any transparent parts of the background image.
        const underlay = document.createElementNS(svgNS, 'rect');
        underlay.setAttribute('width', host.imgW.toString());
        underlay.setAttribute('height', host.imgH.toString());
        underlay.setAttribute('fill', toneColor(host.floorTone, host.floorBgColor));
        underlay.classList.add('dm-bg-underlay');
        host.mapRoot.appendChild(underlay);
    }
    const image = document.createElementNS(svgNS, 'image');
    setDataHref(image, bgUrl);
    image.setAttribute('width', host.imgW.toString());
    image.setAttribute('height', host.imgH.toString());
    image.setAttribute('preserveAspectRatio', 'none');
    image.classList.add('dm-bg-image');
    host.mapRoot.appendChild(image);
}

/**
 * Background plate for 'fit' mode: the room polygons in the floor colour
 * with a fat round-joined stroke, so adjacent rooms merge into one padded,
 * rounded silhouette of the layout.
 */
export function buildRoomPlate(host) {
    const plate = document.createElementNS(host.svgNS, 'g');
    plate.classList.add('dm-room-plate');
    const color = toneColor(host.floorTone, host.floorBgColor || '#1e293b');
    const pad = platePad(host.walls, host.imgW, host.imgH) * ((host.look && host.look.wall) ? host.look.wall.scale : 1);
    host.rooms.forEach(room => {
        const poly = document.createElementNS(host.svgNS, 'polygon');
        poly.setAttribute('points', polygonPoints(host, room.polygon));
        poly.setAttribute('fill', color);
        poly.setAttribute('stroke', color);
        poly.setAttribute('stroke-width', (pad * 2).toString());
        poly.setAttribute('stroke-linejoin', 'round');
        poly.setAttribute('pointer-events', 'none');
        plate.appendChild(poly);
    });
    return plate;
}

export function roomLabelCenter(host, room) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    room.polygon.forEach(pt => {
        const px = (pt[0] / 100) * host.imgW;
        const py = (pt[1] / 100) * host.imgH;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
    });
    return { cx: minX + (maxX - minX) / 2, cy: minY + (maxY - minY) / 2 };
}

/** A drawn map's room name: core/DrawnMap.js gives it its words, size and place once the view is known. */
function drawnLabel(host, room) {
    const at = document.createElementNS(host.svgNS, 'g'), text = document.createElementNS(host.svgNS, 'text');
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'central');
    text.classList.add('room-label');
    text.dataset.roomId = room.id;
    text.rawCx = text.rawCy = 0;
    at.appendChild(text);
    return at;
}

/** Room polygons (with data-room-id) and their upright labels. */
export function buildRooms(host, onRoomTap) {
    const svgNS = host.svgNS;
    // Labels live in their own layer so decor (furniture) never covers them.
    host.labelsLayer = document.createElementNS(svgNS, 'g');
    host.labelsLayer.classList.add('dm-room-labels');
    host.labelsLayer.style.pointerEvents = 'none';
    // Ink-on-floor labels in the floor's tone; --dm-room-label overrides.
    host.labelsLayer.style.setProperty('--dm-room-label-auto', toneColor(host.floorTone, '#0f172a'));
    host.labelsLayer.style.setProperty('--dm-room-label-halo-auto', toneColor(host.floorTone, host.floorBgColor || '#eeeeee'));
    host.rooms.forEach(room => {
        const polygon = document.createElementNS(svgNS, 'polygon');
        polygon.setAttribute('points', polygonPoints(host, room.polygon));
        polygon.setAttribute('stroke-width', (host.imgW * 0.002).toString());
        polygon.classList.add('room-polygon');
        polygon.dataset.roomId = room.id;
        if (onRoomTap) {
            polygon.addEventListener('click', (e) => {
                e.stopPropagation();
                onRoomTap(room);
            });
        }
        host.mapRoot.appendChild(polygon);
        if (room.name && host.look && host.look.marks) host.labelsLayer.appendChild(drawnLabel(host, room));
        else if (room.name) {
            const { cx, cy, w, h } = roomBox(room, host.imgW, host.imgH);
            const text = document.createElementNS(svgNS, 'text');
            text.setAttribute('x', cx);
            text.setAttribute('text-anchor', 'middle');
            text.setAttribute('dominant-baseline', 'central');
            text.setAttribute('font-weight', '600');
            applyRoomLabel(text, room.name, w, h, host.imgW * 0.017, cx, cy, svgNS);
            text.classList.add('room-label');
            text.dataset.roomId = room.id;
            text.rawCx = cx;   // kept for counter-rotation under a viewport
            text.rawCy = cy;
            host.labelsLayer.appendChild(text);
        }
    });
    host.mapRoot.appendChild(host.labelsLayer);
}

/**
 * Walls from config_floorN.json: one stroked path each so corners join
 * cleanly. Above rooms, below decor/shortcuts, never intercept a tap.
 */
export function buildWalls(host) {
    if (!host.walls || !host.walls.length || !host.mapRoot) return;
    const layer = document.createElementNS(host.svgNS, 'g');
    layer.classList.add('dm-walls');
    layer.style.pointerEvents = 'none';
    const rule = (host.look && host.look.wall) || {};
    const walls = host.walls.map(({ id, points = [], thickness }) => ({ id, points: points.map(([x, y]) => [(x / 100) * host.imgW, (y / 100) * host.imgH]),
        thickness: (Number(thickness) > 0 ? thickness : WALL_DEFAULT_THICKNESS) * (rule.scale || 1) }));
    const openings = findOpenings({ walls, frames: (host.shortcuts || []).map(sc => placed(sc, { mode: host.activeMode, imgW: host.imgW, imgH: host.imgH, hass: host._hass })) });
    host.walls.forEach((wall, idx) => {
        const lines = wallLines(walls[idx], openings);
        if (!lines.length) return;
        const path = document.createElementNS(host.svgNS, 'path');
        path.setAttribute('d', lines.map(line => `M ${line.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')}`).join(' '));
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', toneColor(host.floorTone, rule.color || wall.color || WALL_DEFAULT_COLOR));
        path.setAttribute('stroke-width', walls[idx].thickness);
        path.setAttribute('stroke-linecap', 'butt');   // wallLines reaches out to the corners itself
        path.setAttribute('stroke-linejoin', 'miter');
        path.dataset.wallIdx = String(idx);
        layer.appendChild(path);
    });
    if (host.labelsLayer && host.labelsLayer.parentNode === host.mapRoot) host.mapRoot.insertBefore(layer, host.labelsLayer);
    else host.mapRoot.appendChild(layer);
    host.wallsLayer = layer;
}

/**
 * Draw order: largest first, so a big object (a light strip's area, a rug) sits under the
 * small badges it overlaps and never hides or steals their taps. A rug is under everything,
 * also under a smaller desk. Ties keep the saved order.
 */
export function drawOrder(shortcuts) {
    const area = (sc) => {
        try { const f = shortcutFrame(sc); return Math.abs(f.w * f.h) || 0; } catch (e) { return 0; }
    };
    return shortcuts.map((sc, i) => ({ sc, i, a: OBJECT_KINDS[drawnKind(sc)]?.flat ? Infinity : area(sc) }))
        .sort((p, q) => (q.a === p.a ? p.i - q.i : q.a - p.a)).map(p => p.sc);
}

/**
 * Decor sub-layer plus interactive shortcuts. Decor always renders beneath
 * badges regardless of array order; within each layer, largest first (drawOrder).
 * Fills host.shortcutElements.
 */
export function buildShortcuts(host) {
    host.shortcutElements = {};
    host.decorLayer = document.createElementNS(host.svgNS, 'g');
    host.decorLayer.classList.add('dm-decor-layer');
    if (host.decorTones) host.decorLayer.classList.add('dm-toned');
    // Below the room labels (which sit right after the walls), above walls.
    if (host.labelsLayer && host.labelsLayer.parentNode === host.mapRoot) host.mapRoot.insertBefore(host.decorLayer, host.labelsLayer);
    else host.mapRoot.appendChild(host.decorLayer);
    drawOrder(host.shortcuts).forEach(sc => {
        const obj = ShortcutFactory.create(sc, host.svgNS, host.imgW, host.imgH, host);
        host.shortcutElements[sc.id] = obj;
        const parent = (sc.config && sc.config.decor) ? host.decorLayer : host.mapRoot;
        parent.appendChild(obj.render());
        // Decor reads no entity, so it draws before hass arrives.
        if (host._hass || (sc.config && sc.config.decor)) obj.updateState(host._hass || null);
    });
}

/** Keep badges and pictures upright and readable while the map is turned or flipped. What is drawn from its size (a bed, a door) turns and flips with the map: undoing that would stand it backwards. */
export function applyShortcutTransforms(host, scaleX, scaleY) {
    if (!host.shortcutElements) return;
    const flipped = scaleX !== 1 || scaleY !== 1;
    Object.values(host.shortcutElements).forEach(obj => {
        const autoRotate = obj.getIsAutoRotateActive && obj.getIsAutoRotateActive();
        let str = '';
        if (flipped && !drawnKind(obj.sc || {})) str += `scale(${scaleX}, ${scaleY}) `;
        if (host.isRotated && !autoRotate) str += 'rotate(-90) ';
        if (obj.setTransformStr) obj.setTransformStr(str.trim());
        if (obj.updateCoordinates) obj.updateCoordinates();
    });
}

/** Put the viewport's rotation/flip on the root and keep labels upright. */
export function applyViewport(host, vp) {
    if (vp.transform) host.mapRoot.setAttribute('transform', vp.transform);
    else host.mapRoot.removeAttribute('transform');
    host.mapRoot.querySelectorAll('.room-label').forEach(label => {
        const t = labelTransform(vp, label.rawCx, label.rawCy);
        if (t) label.setAttribute('transform', t);
        else label.removeAttribute('transform');
    });
    applyShortcutTransforms(host, vp.transform ? vp.scaleX : 1, vp.transform ? vp.scaleY : 1);
}

/** Build the whole scene into host.mapRoot (must be empty). */
export function buildScene(host, { bgUrl, onRoomTap }) {
    buildBackground(host, bgUrl);
    buildRooms(host, onRoomTap);
    buildWalls(host);
    buildShortcuts(host);
}

export const sceneGeometry = { isPointInPolygon: MapGeometry.isPointInPolygon };
