import { ApiManager } from './shared/ApiManager.js';
import { EditorCanvas } from './editor/EditorCanvas.js';
import { EditorStateManager } from './editor/EditorStateManager.js';
import { ToolRouter } from './editor/ToolRouter.js';
import { EditorUI } from './editor/EditorUI.js';
import { setupAutocomplete } from './editor/ui/EntityAutocomplete.js';
import { discoverFloors, loadLists } from './editor/Discovery.js';
import { floorCanvas } from './shared/FloorPlan.js';
import { loadIconList } from './editor/ui/FloorDialogs.js';
import { newObject, newDecor } from './editor/ui/Presets.js';
import { openAddDevice } from './editor/ui/LinkDevice.js';
import { setUiRoot, confirmDialog, toast } from './editor/ui/Dialog.js';
import { DirtyTracker, writeDraft, readDraft, clearDraft, draftDiffers } from './editor/Drafts.js';
import { askDraft, followHouse, saveWithFeedback } from './editor/HouseSync.js';
import { isTyping } from './editor/Keys.js';
import { dataUrl, dataImageUrl, setDataFetch } from './shared/DataUrl.js';
import { watchData, unwatchData } from './shared/DataWatch.js';
import { apiFetch } from './shared/HassApi.js';

/**
 * Editor entry: wires the state manager, the SVG canvas (the card's own
 * scene + edit overlay), the tools and the UI. Exported as a class so the
 * custom panel and the smoke tests can boot it against any document.
 */
export class EditorApp {
    /** `root` is the document or a shadow root holding the app shell. */
    constructor(root = document) {
        this.root = root;
        setDataFetch(apiFetch);   // data files read with the editor's session (#1646)
        setUiRoot(root === document ? document.body : root.querySelector('#dm-app') || root);
        this.container = root.querySelector('#canvas-container');
        this.state = new EditorStateManager(() => this.ui.refresh(), () => this.canvas.refresh());
        this.canvas = new EditorCanvas(this.container, this.state);
        this.canvas.linkOrientations = localStorage.getItem('dm_editor_link_orientations') !== 'false';
        // Start on the layout this device would show: a phone held upright edits portrait.
        if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < window.innerHeight) this.canvas.activeMode = 'vertical';
        this.router = new ToolRouter(this.canvas, this.state);
        this.ui = new EditorUI(this);
        this.floors = [];
        this.scan = null;   // films this floor, where the device can (ui/ScanDialog.js)
        this.dirty = new DirtyTracker();
        this.dirty.onChange(() => this.ui.toolbar.sync());
        this.state.onRevision = () => { this.dirty.bump(); this.scheduleDraft(); };
        this.bindGlobals();
    }

    /** Write the floor draft shortly after the last change. */
    scheduleDraft() {
        clearTimeout(this._draftTimer);
        this._draftTimer = setTimeout(() => this.writeDraftNow(), 400);
    }

    writeDraftNow() {
        clearTimeout(this._draftTimer);
        const { activeFloor, rooms, shortcuts, walls } = this.state;
        if (this.dirty.dirty) writeDraft(activeFloor, { rooms, shortcuts, walls, config: this.floorConfig(), base: ApiManager.floorVersions(activeFloor) });
    }

    /** What the inspector panels get. */
    ctx() {
        return {
            app: this, state: this.state, canvas: this.canvas,
            refresh: () => this.ui.refresh(),
            select: () => this.redraw(),
            syncLists: () => this.ui.refresh()
        };
    }

    /** The per-floor config block as saved next to rooms/shortcuts. */
    floorConfig(extra = {}) {
        const c = this.canvas;
        return {
            // Keys this editor does not manage (and future ones) survive a save.
            ...(c.floorConfig || {}),
            canvas: c.canvasSize || undefined,
            rotation_mode: c.rotationMode, flips: c.flips,
            name: this.state.floorName || undefined,
            background_color: c.backgroundColor || undefined,
            background_mode: c.backgroundMode !== 'image' ? c.backgroundMode : undefined,
            walls: this.state.walls.length ? this.state.walls : undefined,
            ble_proxies: this.state.proxies.length ? this.state.proxies : undefined,
            ...extra
        };
    }

    async save(extra = {}) {
        // Edits made while the request is in flight are not in it: only the
        // revision captured here counts as saved, and their draft stays (#1738).
        const floor = this.state.activeFloor, rev = this.dirty.revision;
        await ApiManager.saveFloor(floor, this.state.rooms, this.state.shortcuts, this.floorConfig(extra));
        this.dirty.markSaved(rev);
        if (!this.dirty.dirty) clearDraft(floor);
    }

    saveWithFeedback() { return saveWithFeedback(this); }

    setFloors(floors, names) {
        this.floors = floors;
        if (names) this.floorNames = names;
        this.ui.toolbar.setFloors(floors, this.state.activeFloor, this.floorNames || {});
    }

    floorLabel(n) {
        const names = this.floorNames || {};
        return names[String(n)] || `Floor ${n}`;
    }

    /** Rename the active floor (stored as `name` in its config file). */
    async renameFloor(name) {
        const n = String(this.state.activeFloor);
        const clean = (name || '').trim();
        this.floorNames = { ...(this.floorNames || {}) };
        if (clean) this.floorNames[n] = clean; else delete this.floorNames[n];
        this.state.floorName = clean || undefined;
        await this.save();
        this.setFloors(this.floors);
    }

    async switchFloor(n) {
        if (this.loadedFloor !== undefined && String(n) === String(this.loadedFloor)) return;
        if (this.dirty.dirty) {
            const ok = await confirmDialog('Unsaved changes', `Save floor ${this.state.activeFloor} before switching?`, { okLabel: 'Save and switch' });
            if (ok) { try { await this.save(); } catch (e) { this.ui.toast(`Save failed: ${e.message}`, 'error'); return; } }
            // Not saving keeps the local draft, so nothing is lost either way.
        }
        this.ui.toolbar.setActiveFloor(n);
        return this.loadFloor(n);
    }

    async loadFloor(floorNum) {
        const state = this.state;
        state.activeFloor = floorNum;
        localStorage.setItem('dm_editor_last_floor', String(floorNum));
        let data;
        try { data = await ApiManager.fetchFloorData(floorNum); }
        catch (err) { this.ui.toast(`This floor did not load: ${err.message}`, 'error', 8000); return; }
        // A vector floor has a canvas; a legacy one takes its size from its picture.
        const canvasSize = floorCanvas(data.config);
        const bgUrl = canvasSize ? null : dataUrl(`bg_floor${floorNum}.png?t=${Date.now()}`);
        const dims = canvasSize || await this.loadImageSize(bgUrl);
        const draft = readDraft(floorNum);
        let restored = false;
        if (draftDiffers(draft, data)) {
            restored = await askDraft(draft, ApiManager.floorVersions(floorNum));
            if (!restored) clearDraft(floorNum);
        }
        const src = restored ? draft : data;
        state.rooms = src.rooms || [];
        state.shortcuts = src.shortcuts || [];
        state.walls = (src.config && src.config.walls) || (restored ? src.walls : []) || [];
        state.proxies = (src.config && src.config.ble_proxies) || [];
        state.floorName = (data.config && data.config.name) || undefined;
        state.clearSelection();
        state.previewStateIdx = -1;
        state.historyManager.reset();
        this.dirty.reset();
        state.saveState();
        if (restored) this.dirty.bump(); else this.dirty.markSaved();
        this.canvas.loadFloor({ bgUrl, imgW: dims.w, imgH: dims.h, config: restored ? { ...(data.config || {}), ...(draft.config || {}) } : data.config });
        this.loadedFloor = floorNum;
        this._toldMoved = null;
        this.ui.toolbar.setActiveFloor(floorNum);
        this.ui.refresh();
    }

    async loadImageSize(url) {
        const src = await dataImageUrl(url);
        return new Promise((resolve) => {
            const img = this.state.bgImage;
            img.onload = () => resolve({ w: img.naturalWidth || 1280, h: img.naturalHeight || 1920 });
            img.onerror = () => resolve({ w: 1280, h: 1920 });   // keep the editor usable
            img.src = src;
        });
    }

    /** A house file changed (shared/DataWatch.js). */
    loadData() { return followHouse(this); }

    /** Simulated layout being edited: 'horizontal' | 'vertical'. */
    setLayout(mode) {
        this.canvas.activeMode = mode;
        this.canvas.layout();
        this.canvas.refreshAll();
        this.ui.refresh();
    }

    /** Linked = edits write to both layouts. */
    setLinked(on) {
        this.canvas.linkOrientations = on;
        localStorage.setItem('dm_editor_link_orientations', String(on));
        this.ui.refresh();
    }

    addShortcut(sc, layer) {
        this.state.setActiveLayer(layer);
        this.state.shortcuts.push(sc);
        this.state.selectedShortcutIdx = this.state.shortcuts.length - 1;
        this.state.selectedRooms = [];
        this.state.saveState();
        this.redraw();
    }

    /** Something new on the open layer: a list to pick from, or the next taps draw it. */
    add() {
        const { state, ui } = this;
        if (state.activeLayer === 'decor') return ui.show('add');
        if (state.activeLayer === 'objects') return this.addDevice();
        state.clearSelection();
        if (state.activeLayer === 'walls') state.drawingWall = []; else state.drawingPolygon = [];
        ui.inspector.setSheet('peek');
        this.redraw();
    }

    addObject() { this.addShortcut({ ...newObject(localStorage.getItem('lastShortcutColor')), position: this.inSight() }, 'objects'); }
    addDevice() { return openAddDevice(this.ctx()); }
    addDecor(kind) { this.addShortcut({ ...newDecor(this.canvas.floorConfig, kind), position: this.inSight() }, 'decor'); }
    inSight() { return this.canvas.middle(this.ui.inspector.covers()); }

    /** Delete what is chosen; Undo is offered with the word that it went. */
    deleteSelected() {
        const { state } = this, name = state.shortcuts[state.selectedShortcutIdx]?.name, many = state.selectionIndices().length > 1;
        if (state.deleteSelection()) toast(many || !name ? 'Deleted.' : `Deleted ${name}.`, 'info', 6000, { label: 'Undo', run: () => state.undo() });
    }

    redraw() {
        this.ui.refresh();
        this.state.requestDrawCallback();
    }

    /** Wraps `input` with an entity dropdown; returns the element to place. */
    attachAutocomplete(input) {
        return setupAutocomplete(input, () => this.state.allEntities) || input;
    }

    bindGlobals() {
        this._onUnload = (e) => {
            if (!this.dirty.dirty) return;
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', this._onUnload);
        this._onKey = (e) => {
            if (!(e.ctrlKey || e.metaKey) || isTyping(e)) return;
            if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); this.state.undo(); }
            if (e.key === 'Z' || (e.key === 'z' && e.shiftKey) || e.key === 'y') { e.preventDefault(); this.state.redo(); }
            if (e.key === 's') { e.preventDefault(); this.saveWithFeedback(); }
            if (e.key === 'd') { e.preventDefault(); this.state.duplicateSelection(); }
        };
        document.addEventListener('keydown', this._onKey);
    }

    /** Unmount: stop polling and remove every document/window listener. */
    destroy() {
        this.writeDraftNow();
        unwatchData(this);
        this.router.destroy();
        this.canvas.destroy();
        document.removeEventListener('keydown', this._onKey);
        window.removeEventListener('beforeunload', this._onUnload);
    }

    discoverFloors() { return discoverFloors(this); }

    /** Bermuda's proxies for the Proxies layer; none (and a quiet log) when Bermuda isn't there. */
    async loadProxies() {
        try { this.state.knownProxies = await ApiManager.fetchProxies(); }
        catch (err) { console.warn('[DynamicMapDebug] No proxy list', err); this.state.knownProxies = []; }
        this.ui.refresh();
    }

    /** The host's live hass, for the preview: taken again only when a state changed, or the host's own list of entities came. */
    setHass(hass) {
        if (!hass || (hass.states === this._states && hass.entityList === this._entityList)) return;
        watchData(this, hass);
        loadLists(this, hass);
        this._states = hass.states;
        this._entityList = hass.entityList;
        this.canvas.setHass(hass);
    }

    start() {
        loadIconList(this.root);
        this.opened = this.discoverFloors();
        this.loadProxies();
        return this;
    }
}
