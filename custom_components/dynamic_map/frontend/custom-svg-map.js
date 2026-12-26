import { Camera } from './core/Camera.js';
import { CARD_STYLES } from './card/CardStyles.js';
import { mapPointToView } from './core/Viewport.js';
import { SVG_NS, buildScene } from './core/MapScene.js';
import { roomIsOn } from './core/RoomStyles.js';
import { buildAmbientTint } from './card/AmbientTint.js';
import { buildPresenceLayer, animatePresence } from './card/PresenceLayer.js';
import { buildFocusPill, settleViewBox } from './card/RoomFocus.js';
import { cardDelegates } from './card/CardDelegates.js';
import { buildRoomPanelEl } from './card/RoomPanel.js';
import { buildRoomAlerts } from './card/RoomAlerts.js';
import { discoverFloors, floorLabel, loadData } from './card/FloorData.js';
import { buildAbove, closeAbove, placeAbove, updateAbove } from './card/AboveLayer.js';
import { applyAutoCrop } from './card/CardViewport.js';
import { buildControls } from './card/chrome/Controls.js';
import { buildFrame } from './card/chrome/Frame.js';
import { refreshMenu } from './card/chrome/Menu.js';
import { resumeCalibrate } from './card/Calibrate.js';
import { closeEditor } from './card/Editing.js';
import { initMapMode, modeSignature } from './card/modes/MapModes.js';
import { buildModeLayers } from './card/modes/ModeLayers.js';
import { applyHidden, unwatchHidden, watchHidden } from './card/HiddenEntities.js';
import { unwatchData, watchData } from './shared/DataWatch.js';
import { setDataBase, setDataFetch } from './shared/DataUrl.js';
import { followFloorTone } from './core/Looks.js';
import { litSignature, sizeMarks, styleLook } from './core/DrawnMap.js';

/**
 * The Lovelace card. It is the scene host for core/MapScene and the
 * mapContext for every MapShortcut; the heavy lifting lives in core/ and
 * card/ modules that build into this element.
 */
// HA's data files need the session (#1646); one stable fetch reads them
// through whichever card last received hass.
let liveHass = null;
const fetchWithHass = (url, init) => liveHass.fetchWithAuth(url, init);

const FX_FRAME_S = 1 / 30;   // effects need no more than 30 fps; halves the raster work on phones

class CustomSvgMap extends HTMLElement {
    constructor() {
        super();
        this.attachShadow({ mode: 'open' });
        this.svgNS = SVG_NS;
        const style = document.createElement('style');
        style.textContent = CARD_STYLES;
        this.shadowRoot.appendChild(style);

        this.rooms = [];
        this.shortcuts = [];
        this.walls = [];
        this.lastTime = 0;
        this.focusedRoomId = null;
        this.rotationMode = 'auto';
        this.activeOverlay = null;
        this.skipUnchanged = true;
        this._loadSeq = 0;
        this._vbAnimFrame = null;

        this.renderRoot = document.createElement('div');
        this.renderRoot.className = 'dm-render-root';
        this.shadowRoot.appendChild(this.renderRoot);
        this.animationFrame = null;
    }

    connectedCallback() {
        if (!this._onVisible) {
            this._onVisible = () => { if (!document.hidden) this.resumeAnimation(); };
            document.addEventListener('visibilitychange', this._onVisible);
        }
        if (!this.resizeObserver) {
            this.resizeObserver = new ResizeObserver(() => {
                if (this.rooms && this.rooms.length > 0 && this.imgW && this.imgH) this.calculateAutoCrop();
            });
            this.resizeObserver.observe(this);
        }
        // Out of sight (scrolled off, or a host keeping it mounted behind another app with
        // content-visibility: hidden, as Portal does) the effects loop rests: it cost 43 % of a tablet's main thread.
        if (!this._sightObserver && typeof IntersectionObserver === 'function') {
            this._sightObserver = new IntersectionObserver((entries) => {
                this._outOfSight = !entries[entries.length - 1].isIntersecting;
                this.resumeAnimation();
            });
            this._sightObserver.observe(this);
        }
        if (this.above && !this._above && this.svg) buildAbove(this);   // let go on detach
        // Re-attached (HA view switch): the loop was parked on detach (#1736).
        this.resumeAnimation();
    }

    disconnectedCallback() {
        if (this._onVisible) { document.removeEventListener('visibilitychange', this._onVisible); this._onVisible = null; }
        if (this.resizeObserver) { this.resizeObserver.disconnect(); this.resizeObserver = null; }
        if (this._sightObserver) { this._sightObserver.disconnect(); this._sightObserver = null; this._outOfSight = false; }
        // The camera stays: its listeners sit on this card's own svg, which HA
        // may re-attach later (#1736). The loop parks and resumes on connect.
        if (this.animationFrame) { cancelAnimationFrame(this.animationFrame); this.animationFrame = null; this._parked = true; }
        unwatchHidden(this);
        unwatchData(this);
        closeEditor(this);
        closeAbove(this);
    }

    static getStubConfig() {
        return { type: 'custom:custom-svg-map', default_floor: 1 };
    }

    setConfig(config) {
        this.config = { ...config };
        setDataBase(this.config.data_base);
        if (this.config.floors && this.config.floors.length) {
            this.activeFloor = this.config.default_floor || this.config.floor || this.config.floors[0];
            this.loadData();
        } else {
            // No floors configured: discover them once hass is available.
            this._needsFloorDiscovery = true;
        }
    }

    /** The editor's file, for a person who may edit; null takes it out of the menu (card/Editing.js). */
    set editorUrl(url) { if (url !== this._editorUrl) { this._editorUrl = url; refreshMenu(this); } }
    discoverFloors(hass) { return discoverFloors(this, hass); }
    floorLabel(floorNum) { return floorLabel(this, floorNum); }
    loadData() { return loadData(this); }
    /** Fit the rooms into the card, rotating/flipping per the floor config. */
    calculateAutoCrop() { applyAutoCrop(this); }

    buildSVG(bgUrl) {
        buildFrame(this);
        initMapMode(this);   // the scene is styled for it
        this.focusedRoomId = null;
        this.svg = document.createElementNS(this.svgNS, 'svg');
        this.svg.style.cssText = 'width: 100%; height: 100%; display: block;';
        this.mapRoot = document.createElementNS(this.svgNS, 'g');
        this.mapRoot.id = 'map-root';

        this.applyFloorBackground();
        styleLook(this);
        buildScene(this, { bgUrl, onRoomTap: (room) => this.onRoomTap(room) });
        this.updateRoomStyles();
        buildAmbientTint(this);
        buildPresenceLayer(this);
        buildRoomAlerts(this);

        this.svg.appendChild(this.mapRoot);
        this.frame.stage.appendChild(this.svg);
        buildAbove(this);
        // Clicking the background (not a room or a shortcut) exits room focus.
        this.svg.addEventListener('click', (e) => {
            const t = e.target;
            if (t && t.closest && t.closest('.room-polygon, .shortcut-group')) return;
            if (this.focusedRoomId) this.zoomOutToDefault();
        });
        this.calculateAutoCrop();

        buildControls(this);
        buildModeLayers(this);
        buildFocusPill(this);
        buildRoomPanelEl(this);
        resumeCalibrate(this);
        if (this._hass) this.updateLiveFeatures(this._hass);   // not only when the next device changes

        if (this.camera) this.camera.destroy();
        this.camera = new Camera(this.svg, this, { bindPointers: true });
        if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
        this.lastTime = performance.now();
        this.animate(this.lastTime);
        (this._buildWaiters || []).splice(0).forEach(fn => fn());
    }

    /** Map a point from image coordinates into viewBox space (flips, then rotation). */
    mapPointToView(px, py) {
        const c = this.transformCenter;
        if (!c) return { x: px, y: py };
        return mapPointToView({
            cx: c.cx, cy: c.cy, isRotated: !!this.isRotated,
            scaleX: this.mapScaleX || 1, scaleY: this.mapScaleY || 1
        }, px, py);
    }

    /** Called by the camera when the user starts a manual pan/pinch/wheel. */
    onManualCameraStart() {
        if (this._vbAnimFrame) { cancelAnimationFrame(this._vbAnimFrame); this._vbAnimFrame = null; }
        settleViewBox(this);
    }

    /** Called by the camera when a manual zoom snaps back to the full view. */
    onCameraReset() {
        if (this.focusedRoomId) {
            this.focusedRoomId = null;
            this.updateRoomStyles();
            this.syncFocusPill();
        }
    }

    updateViewBox() {
        if (!this.svg) return;
        this.svg.setAttribute('viewBox', `${this.vb.x} ${this.vb.y} ${this.vb.w} ${this.vb.h}`);
        sizeMarks(this);
        placeAbove(this);
    }

    set hass(hass) {
        const prev = this._hass;
        this._hass = hass;
        if (this._editor) this._editor.hass = hass;
        if (hass && typeof hass.fetchWithAuth === 'function') { liveHass = hass; setDataFetch(fetchWithHass); }
        if (this._needsFloorDiscovery) { this.discoverFloors(hass); return; }
        if (!this._floorNamesRequested && hass.callApi) { this._floorNamesRequested = true; this.loadFloorNames(hass); }
        let anyChanged = false;
        for (const id in this.shortcutElements) {
            if (this.shortcutElements[id].updateState(hass)) anyChanged = true;
        }
        if (this.shortcutElements && anyChanged) {
            // Same counter-flip as applyViewport: a flipped floor needs it rotated or not.
            this.applyShortcutTransforms(this.mapScaleX ?? 1, this.mapScaleY ?? 1);
        }
        // Room fills track their light entity and temperature: restyle when either changed.
        const tints = modeSignature(this, hass) + litSignature(this, hass);
        const roomsChanged = tints !== this._tintSig || this.rooms.some(r => r.entity_id && roomIsOn(r, prev) !== roomIsOn(r, hass));
        this._tintSig = tints;
        if (roomsChanged || !this._initialStylesRendered) {
            this.updateRoomStyles();
            this._initialStylesRendered = true;
        }
        updateAbove(this, hass);
        this.updateLiveFeatures(hass);
        watchHidden(this, hass);
        watchData(this, hass);
        followFloorTone(this);
        applyHidden(this);
    }



    /** Effects loop (glow breathing, equaliser, dust, presence dots) at ~30 fps; parked while nobody can see the card. */
    animate(currentTime) {
        this.animationFrame = null;
        if (this._outOfSight || (typeof document !== 'undefined' && document.hidden)) { this._parked = true; return; }
        const deltaTime = (currentTime - this.lastTime) / 1000;
        if (deltaTime >= FX_FRAME_S) {
            this.lastTime = currentTime;
            for (const id in this.shortcutElements) {
                const obj = this.shortcutElements[id];
                if (obj.animate) obj.animate(deltaTime);
            }
            animatePresence(this, deltaTime);
        }
        this.animationFrame = requestAnimationFrame((t) => this.animate(t));
    }

    /** Resume a parked effects loop (tab visible again, card back in sight or re-attached). */
    resumeAnimation() {
        if (!this._parked || this._outOfSight || this.animationFrame || !this.svg) return;
        this._parked = false;
        this.lastTime = performance.now();
        this.animate(this.lastTime);
    }

}

Object.assign(CustomSvgMap.prototype, cardDelegates);

if (!customElements.get('custom-svg-map')) {
    customElements.define('custom-svg-map', CustomSvgMap);
}
