import { MapGeometry } from '../shared/MapGeometry.js';
import { OverlayManager } from './OverlayManager.js';
import { buildRoomPlate, buildWalls, applyShortcutTransforms } from '../core/MapScene.js';
import { updateRoomStyles } from '../core/RoomStyles.js';
import { buildAmbientTint, updateAmbientTint } from './AmbientTint.js';
import { buildPresenceLayer, updatePresence } from './PresenceLayer.js';
import { buildOutsideBar, updateOutsideBar } from './OutsideBar.js';
import { syncFocusPill, onRoomTap, zoomToRoom, zoomOutToDefault, animateViewBox } from './RoomFocus.js';
import { roomTint } from './RoomTemperature.js';
import { MapBuilder } from './MapBuilder.js';
import { toneColor } from './FloorTone.js';
import { updateRoomPanel, showRoomPanel } from './RoomPanel.js';
import { updateQuickActions } from './QuickActions.js';
import { updateRoomAlerts } from './RoomAlerts.js';
import { choreTint } from './Chores.js';
import { setMapMode, updateChoresMode } from './ChoresMode.js';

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
    buildOutsideBar() { buildOutsideBar(this); },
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
    /** Room tint: chore level in Chores mode, else temperature (null unless room_temperature is on). */
    roomTint(room) { return this.mapMode === 'chores' ? choreTint(this, this._hass, room) : roomTint(this, this._hass, room); },
    /** 'lights' or 'chores' (see ChoresMode). */
    setMapMode(mode) { setMapMode(this, mode); },
    refreshRoomPanel() { updateRoomPanel(this, this._hass); },
    loadFloorNames(hass) { return MapBuilder.loadFloorNames(this, hass); },
    /** Everything that follows hass besides the badges and room fills. */
    updateLiveFeatures(hass) {
        updateOutsideBar(this, hass);
        updateAmbientTint(this, hass);
        updatePresence(this, hass);
        updateRoomPanel(this, hass);
        updateQuickActions(this, hass);
        updateRoomAlerts(this, hass);
        updateChoresMode(this, hass);
    },
    /** Paint the letterbox around the map in the floor colour ('fit' keeps the card surface). */
    applyFloorBackground() {
        const paint = this.floorBgMode === 'fit' ? null : toneColor(this.floorTone, this.floorBgColor);
        if (this.renderRoot) this.renderRoot.style.background = paint || '';
    }
};
