import { MapGeometry } from '../shared/MapGeometry.js';
import { OverlayManager } from './OverlayManager.js';
import { buildRoomPlate, buildWalls, applyShortcutTransforms } from '../core/MapScene.js';
import { updateRoomStyles } from '../core/RoomStyles.js';
import { buildAmbientTint, updateAmbientTint } from './AmbientTint.js';
import { buildPresenceLayer, updatePresence } from './PresenceLayer.js';
import { updateOutsideBar } from './chrome/OutsideBar.js';
import { syncFocusPill, onRoomTap, zoomToRoom, zoomOutToDefault, animateViewBox } from './RoomFocus.js';
import { loadFloorNames } from './chrome/FloorTabs.js';
import { toneColor } from './FloorTone.js';
import { updateRoomPanel, showRoomPanel } from './RoomPanel.js';
import { updateQuickActions } from './chrome/QuickActions.js';
import { updateRoomAlerts } from './RoomAlerts.js';
import { updateUnconfirmed } from './Unconfirmed.js';
import { modeTint, setMapMode, updateMode } from './modes/MapModes.js';

/**
 * Card methods that simply forward to the scene/feature modules with the
 * card as host. Mixed into CustomSvgMap.prototype so tests and modules can
 * keep calling (and mocking) them on the element.
 */
export const cardDelegates = {
    buildRoomPlate() { return buildRoomPlate(this); },
    buildWalls() { buildWalls(this); },
    buildAmbientTint() { buildAmbientTint(this); },
    updateAmbientTint(hass) { updateAmbientTint(this, hass); },
    buildPresenceLayer() { buildPresenceLayer(this); },
    updatePresence(hass) { updatePresence(this, hass); },
    updateOutsideBar(hass) { updateOutsideBar(this, hass); },
    onRoomTap(room) { onRoomTap(this, room); },
    /** Alert badge tap: zoom to the room and list what needs attention, whatever the room's tap action. */
    onAlertTap(room) {
        if (this.isSelectingRooms) { onRoomTap(this, room); return; }
        if (this.focusedRoomId !== room.id) zoomToRoom(this, room);
        showRoomPanel(this, room, true);
    },
    zoomToRoom(room) { zoomToRoom(this, room); },
    zoomOutToDefault() { zoomOutToDefault(this); },
    animateViewBox(target, duration) { animateViewBox(this, target, duration); },
    syncFocusPill() { syncFocusPill(this); },
    updateRoomStyles() { updateRoomStyles(this); },
    applyShortcutTransforms(sx, sy) { applyShortcutTransforms(this, sx, sy); },
    getPolygonCenter(polygon) { return MapGeometry.getPolygonCenter(polygon); },
    isPointInPolygon(point, vs) { return MapGeometry.isPointInPolygon(point, vs); },
    getRandomPointInPolygon(polygon) { return MapGeometry.getRandomPointInPolygon(polygon); },
    showOverlay(shortcut, actions, event) { OverlayManager.showActionMenu(this, shortcut, actions, event); },
    showRoomSelectionUI() { OverlayManager.showRoomSelectionUI(this); },
    getCardSize() { return 3; },
    /** Resolves after the next buildSVG (floor switch from search). */
    whenBuilt() { return new Promise(r => { (this._buildWaiters = this._buildWaiters || []).push(r); }); },
    /** The room's colour in the map's mode, or null (modes/MapModes.js). */
    roomTint(room) { return modeTint(this, this._hass, room); },
    /** 'lights', 'climate' or 'chores'. */
    setMapMode(mode) { setMapMode(this, mode); },
    refreshRoomPanel() { updateRoomPanel(this, this._hass); },
    loadFloorNames(hass) { return loadFloorNames(this, hass); },
    /** Everything that follows hass besides the badges and room fills. */
    updateLiveFeatures(hass) {
        updateOutsideBar(this, hass);
        updateAmbientTint(this, hass);
        updatePresence(this, hass);
        updateRoomPanel(this, hass);
        updateQuickActions(this, hass);
        updateRoomAlerts(this, hass);
        updateUnconfirmed(this);
        updateMode(this, hass);
    },
    /** Paint the letterbox around the map in the floor colour ('fit' keeps the card surface). */
    applyFloorBackground() {
        const paint = this.floorBgMode === 'fit' ? null : toneColor(this.floorTone, this.floorBgColor);
        this.renderRoot.style.setProperty('--dm-stage', paint || '');
    }
};
