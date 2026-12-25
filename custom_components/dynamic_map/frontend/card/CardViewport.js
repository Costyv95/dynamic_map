import { computeViewport } from '../core/Viewport.js';
import { applyViewport } from '../core/MapScene.js';
import { hideRoomPanel } from './RoomPanel.js';
import { updateRoomAlerts } from './RoomAlerts.js';
import { orientPresence } from './PresenceLayer.js';
import { placeRoomNames } from '../core/DrawnMap.js';

/**
 * Phones, and tablets held upright (the wall Redmi is ~800x1280), get
 * bottom sheets instead of floating side panels: a 300px panel would
 * cover the map's corner there, while a full-width sheet leaves the
 * focused room visible above it.
 */
export function isSheetLayout(width, height) {
    if (!(width > 0)) return false;
    return width < 600 || (width < 900 && height > width);
}

/** Fit the rooms into the card (rotation, flips, viewBox) and re-layout what depends on it. */
export function applyAutoCrop(host) {
    host.focusedRoomId = null;
    host.syncFocusPill();
    hideRoomPanel(host);
    const rect = host.getBoundingClientRect();
    host.isNarrow = isSheetLayout(rect.width, rect.height);
    if (host.renderRoot) host.renderRoot.classList.toggle('dm-narrow', host.isNarrow);
    const vp = computeViewport({
        rooms: host.rooms, imgW: host.imgW, imgH: host.imgH,
        screenW: rect.width, screenH: rect.height,
        rotationMode: host.rotationMode, flips: host.flips
    });
    host.viewport = vp;
    host.isRotated = vp.isRotated;
    host.activeMode = vp.activeMode;
    host.mapScaleX = vp.scaleX;
    host.mapScaleY = vp.scaleY;
    host.transformCenter = { cx: vp.cx, cy: vp.cy };
    if (host.rooms.length) applyViewport(host, vp);
    orientPresence(host);
    host.vb = { ...vp.vb };
    host.defaultVb = { ...vp.vb };
    host._pxWidth = rect.width;
    host.updateViewBox();
    placeRoomNames(host);
    // Shortcut layouts resolve per-orientation props at render time:
    // when the mode flips, rebuild them now instead of waiting for the
    // next hass tick.
    if (host._lastAppliedMode !== host.activeMode && host.shortcutElements && host._hass) {
        for (const id in host.shortcutElements) host.shortcutElements[id].updateState(host._hass);
        host.applyShortcutTransforms(vp.scaleX, vp.scaleY);
    }
    host._lastAppliedMode = host.activeMode;
    if (host._hass) updateRoomAlerts(host, host._hass);   // badge size follows the on-screen scale
}
