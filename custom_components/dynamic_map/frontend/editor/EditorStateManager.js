import { HistoryManager } from './HistoryManager.js';
import { withParts } from '../shared/ObjectParts.js';

export class EditorStateManager {
    constructor(updateUICallback, requestDrawCallback) {
        this.historyManager = new HistoryManager();
        this.updateUICallback = updateUICallback;
        this.requestDrawCallback = requestDrawCallback;

        this.haAreas = [];
        this.bgImage = new Image();
        this.rooms = [];
        this.selectedRooms = [];
        this.selectedVertex = null; // { roomIdx, vertexIdx } while dragging a room vertex
        this.drawingPolygon = null; // in-progress polygon points (%) while drawing a new room
        this.shortcuts = [];
        this.selectedShortcutIdx = -1;
        this.selectedExtra = [];   // more selected badge indices (multi-select), primary excluded
        this.isEditMode = false;
        // Which layer is being edited: 'objects' (interactive shortcuts),
        // 'decor' (scenery, config.decor) or 'walls'. Hit-testing only
        // selects items on the active layer, so furniture never steals
        // clicks from badges and vice versa.
        this.activeLayer = 'objects';
        // Walls: polylines with thickness, persisted in config_floorN.json.
        this.walls = [];
        this.selectedWallIdx = -1;
        this.drawingWall = null;   // in-progress points while the wall tool is armed
        this.wallCursor = null;    // live map-px cursor for the drawing preview
        // Bluetooth proxies placed on this floor: [{id: proxy MAC, name, position: [x%, y%]}],
        // persisted as config.ble_proxies. knownProxies is Bermuda's list.
        this.proxies = [];
        this.knownProxies = [];
        this.selectedProxyId = null;
        this.placingProxy = null;  // {id, name} while the next tap on the map places it
        
        // Split/Edit states
        this.isSplitting = false;
        this.splitStart = null;
        this.splitEnd = null;
        
        // Preview states
        this.previewStateIdx = -1;
        this.lastFetchedVacuumOptions = [];
        
        this.activeFloor = '2';
        this.isTransitioning = false;
        
        // API Data
        this.allEntities = [];
    }

    saveState() {
        this.historyManager.saveState(this.rooms, this.shortcuts, this.walls, this.proxies);
        if (this.onRevision) this.onRevision();
    }

    undo() {
        const state = this.historyManager.undo();
        if (state) {
            this.rooms = state.rooms;
            this.shortcuts = state.shortcuts;
            this.walls = state.walls || [];
            this.proxies = state.proxies || [];
            this.selectedRooms = [];
            this.selectedWallIdx = -1;
            if(this.updateUICallback) this.updateUICallback();
            if(this.requestDrawCallback) this.requestDrawCallback();
            // An undo/redo after a save is an unsaved change too (#1738).
            if (this.onRevision) this.onRevision();
        }
    }

    redo() {
        const state = this.historyManager.redo();
        if (state) {
            this.rooms = state.rooms;
            this.shortcuts = state.shortcuts;
            this.walls = state.walls || [];
            this.proxies = state.proxies || [];
            this.selectedRooms = [];
            this.selectedWallIdx = -1;
            if(this.updateUICallback) this.updateUICallback();
            if(this.requestDrawCallback) this.requestDrawCallback();
            // An undo/redo after a save is an unsaved change too (#1738).
            if (this.onRevision) this.onRevision();
        }
    }

    togglePreviewState(idx) {
        if (this.previewStateIdx === idx) {
            this.previewStateIdx = -1;
        } else {
            this.previewStateIdx = idx;
        }
        if(this.requestDrawCallback) this.requestDrawCallback();
        return this.previewStateIdx;
    }

    /** Copy what is selected, with its parts, right next to the originals (Ctrl+D); the copies become the selection. Returns the first copy. */
    duplicateSelection() {
        const chosen = this.selectionIndices(), all = this.movingIndices();
        if (!chosen.length) return null;
        const copies = all.map((i, n) => cloneNudged(this.shortcuts[i], n)), first = this.shortcuts.length;
        const newId = new Map(all.map((i, n) => [this.shortcuts[i].id, copies[n].id]));
        copies.forEach(c => { if (newId.has(c.part_of)) c.part_of = newId.get(c.part_of); });
        this.shortcuts.push(...copies);
        this.selectedShortcutIdx = first;
        this.selectedExtra = chosen.slice(1).map((_, n) => first + 1 + n);
        this.saveState();
        if (this.updateUICallback) this.updateUICallback();
        if (this.requestDrawCallback) this.requestDrawCallback();
        return copies[0];
    }

    /**
     * Delete whatever is currently selected — wall, shortcut (object/decor)
     * or room(s). Keyboard twin of the sidebar 🗑️ buttons.
     * Returns true if something was removed.
     */
    /** Primary first, then the extra selection, all valid. */
    selectionIndices() {
        const out = [];
        if (this.selectedShortcutIdx !== -1 && this.shortcuts[this.selectedShortcutIdx]) out.push(this.selectedShortcutIdx);
        (this.selectedExtra || []).forEach(i => { if (i !== this.selectedShortcutIdx && this.shortcuts[i] && !out.includes(i)) out.push(i); });
        return out;
    }

    /** The selection and everything that is a part of it: what moves, is copied or goes away together. */
    movingIndices() {
        const chosen = this.selectionIndices(), all = withParts(this.shortcuts, chosen.map(i => this.shortcuts[i].id));
        return [...chosen, ...this.shortcuts.map((_, i) => i).filter(i => !chosen.includes(i) && all.has(this.shortcuts[i].id))];
    }

    clearExtraSelection() { this.selectedExtra = []; }

    /** Shift-click: add, or remove when already selected (promoting an extra if the primary goes). */
    toggleExtraSelection(idx) {
        if (idx === this.selectedShortcutIdx) {
            if (this.selectedExtra.length) { this.selectedShortcutIdx = this.selectedExtra.shift(); } else { this.selectedShortcutIdx = -1; }
        } else if (this.selectedShortcutIdx === -1) {
            this.selectedShortcutIdx = idx;
        } else if (this.selectedExtra.includes(idx)) {
            this.selectedExtra = this.selectedExtra.filter(i => i !== idx);
        } else {
            this.selectedExtra.push(idx);
        }
        if (this.updateUICallback) this.updateUICallback();
        if (this.requestDrawCallback) this.requestDrawCallback();
    }

    deleteSelection() {
        if (this.activeLayer === 'proxies') {
            if (!this.removeProxy(this.selectedProxyId)) return false;
        } else if (this.activeLayer === 'walls') {
            if (this.selectedWallIdx === -1) return false;
            this.walls.splice(this.selectedWallIdx, 1);
            this.selectedWallIdx = -1;
        } else if (this.selectedShortcutIdx !== -1) {
            this.movingIndices().sort((a, b) => b - a).forEach(i => this.shortcuts.splice(i, 1));
            this.selectedShortcutIdx = -1;
            this.selectedExtra = [];
        } else if (this.selectedRooms.length) {
            [...this.selectedRooms].sort((a, b) => b - a)
                .forEach(i => this.rooms.splice(i, 1));
            this.selectedRooms = [];
        } else {
            return false;
        }
        this.saveState();
        if (this.updateUICallback) this.updateUICallback();
        if (this.requestDrawCallback) this.requestDrawCallback();
        return true;
    }

    /**
     * Layers: 'rooms' | 'objects' | 'decor' | 'walls'. Rooms are editable
     * (corner handles, drawing, split, delete) only on the rooms layer;
     * `isEditMode` mirrors that for the tools.
     */
    setActiveLayer(layer) {
        if (this.activeLayer === layer) return;
        this.activeLayer = layer;
        this.isEditMode = layer === 'rooms';
        this.selectedShortcutIdx = -1;
        this.selectedExtra = [];
        this.selectedWallIdx = -1;
        this.drawingWall = null;
        this.drawingPolygon = null;
        this.selectedProxyId = null;
        this.placingProxy = null;
        if (layer !== 'rooms') this.selectedRooms = [];
        if (this.updateUICallback) this.updateUICallback();
        if (this.requestDrawCallback) this.requestDrawCallback();
    }

    /** Put proxy {id, name} at [x%, y%] on this floor (moving it if already placed); one undo step. */
    placeProxy(proxy, position) {
        const at = [round2(position[0]), round2(position[1])];
        const placed = this.proxies.find(p => p.id === proxy.id);
        if (placed) placed.position = at;
        else this.proxies.push({ id: proxy.id, name: proxy.name || proxy.id, position: at });
        this.selectedProxyId = proxy.id;
        this.placingProxy = null;
        this.saveState();
        if (this.updateUICallback) this.updateUICallback();
        if (this.requestDrawCallback) this.requestDrawCallback();
    }

    /** Take a proxy off this floor; false when it wasn't on it. */
    removeProxy(id) {
        const idx = this.proxies.findIndex(p => p.id === id);
        if (idx === -1) return false;
        this.proxies.splice(idx, 1);
        if (this.selectedProxyId === id) this.selectedProxyId = null;
        return true;
    }

    /** Kept for callers that still think in edit-mode terms. */
    setEditMode(mode) {
        this.setActiveLayer(mode ? 'rooms' : 'objects');
    }
}

const round2 = (v) => Math.round(Math.max(0, Math.min(100, v)) * 100) / 100;

/** Deep copy of a shortcut, moved 2% right/down, with a fresh id and a "copy" name. */
function cloneNudged(src, n = 0) {
    const copy = JSON.parse(JSON.stringify(src, (key, value) => (key === '_imgCache' || key === '_sensorHalfW' ? undefined : value)));
    copy.id = `sc_${Date.now()}_${n}`;
    copy.name = `${src.name || 'Shortcut'} copy`;
    const nudge = (pos) => [Math.min(pos[0] + 2, 100), Math.min(pos[1] + 2, 100)];
    if (Array.isArray(copy.position)) copy.position = nudge(copy.position);
    else if (copy.position && typeof copy.position === 'object') { for (const k of Object.keys(copy.position)) if (Array.isArray(copy.position[k])) copy.position[k] = nudge(copy.position[k]); }
    else copy.position = [52, 52];
    return copy;
}
