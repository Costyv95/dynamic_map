import { EditorApp } from './editor.js';
import { SHELL } from './editor/Shell.js';
import { confirmDialog } from './editor/ui/Dialog.js';
import { openScanDialog } from './editor/ui/ScanDialog.js';
import { ApiManager } from './shared/ApiManager.js';
import { THEME_TOKENS } from './shared/Theme.js';

/**
 * The editor as an element. Home Assistant shows it as a custom panel; elsewhere
 * the map card opens it in its own place (card/EditButton.js), with `hosted` and
 * `floor` (the one to open on) and `scan` (ui/ScanDialog.js) set before it is attached; with `scanning` it opens
 * for one scan and leaves again. It mounts the editor shell in a shadow root and feeds the live hass into the preview and the API.
 */
const BASE = new URL('.', import.meta.url).pathname.replace(/\/$/, '');
// Tests import without a query (vitest strips it) and set the version on the global instead.
const VERSION = (new URL(import.meta.url).searchParams.get('v')) || globalThis.__DM_PANEL_VERSION || '';
const q = VERSION ? `?v=${VERSION}` : '';

/** PolyBool ships as a classic UMD script; load it once into the page. */
function ensurePolyBool() {
    if (window.PolyBool || document.querySelector('script[data-dm-polybool]')) return;
    const s = document.createElement('script');
    s.src = `${BASE}/polybool.min.js${q}`;
    s.dataset.dmPolybool = '1';
    document.head.appendChild(s);
}

class DynamicMapPanel extends HTMLElement {
    constructor() {
        super();
        this.attachShadow({ mode: 'open' });
        this._hass = null;
        this.app = null;
    }

    connectedCallback() {
        if (this.app) return;
        ensurePolyBool();
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = `${BASE}/editor.css${q}`;
        const tokens = document.createElement('style');
        tokens.textContent = `:host {${THEME_TOKENS}}`;
        const wrap = document.createElement('div');
        wrap.innerHTML = SHELL;
        this.shadowRoot.append(tokens, link, ...wrap.childNodes);
        this.app = new EditorApp(this.shadowRoot);
        if (this.hosted) this.app.ui.toolbar.addMenuButton(() => this.leave(), { back: true });
        else this.app.ui.toolbar.addMenuButton(() => this.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true })));
        if (this.scan) { this.app.scan = this.scan; this.app.ui.toolbar.addScanButton(); }
        this.app.openOn = this.floor;
        this.app.start();
        if (this._hass) this.app.setHass(this._hass);
        if (this.scan && this.scanning) this.scanOnce(this.app);
    }

    async scanOnce(app) {
        await app.opened;   // the floors to pick from, and a question about unsaved edits
        if (this.app !== app) return;
        await openScanDialog(app);
        if (this.app === app) await this.leave();
    }

    /** Back to the map: `dm-close`, after asking about edits that were not saved. */
    async leave() {
        if (this.app.dirty.dirty && !(await confirmDialog('Leave without saving?',
            'Your edits stay on this device, and the editor offers them again next time.', { okLabel: 'Leave' }))) return;
        this.dispatchEvent(new CustomEvent('dm-close'));
    }

    disconnectedCallback() {
        if (this.app) { this.app.destroy(); this.app = null; }
        ApiManager.setHass(null);
    }

    set hass(hass) {
        this._hass = hass;
        ApiManager.setHass(hass);
        if (this.app) this.app.setHass(hass);
    }

    get hass() { return this._hass; }

    set narrow(v) { this.toggleAttribute('narrow', !!v); }
    set panel(v) { this._panel = v; }
    set route(v) { this._route = v; }
}

DynamicMapPanel.VERSION = VERSION;

/**
 * A tab that already loaded an older panel keeps running its class (custom
 * elements cannot be redefined, and lifecycle callbacks are captured at
 * define time). HA assigns `hass` on every update, and that setter IS looked
 * up dynamically: wrap it so the old panel shows a reload bar instead of
 * silently running stale code.
 */
function markStale(Old) {
    if (Old.VERSION === VERSION || Old._dmStaleHook) return;
    Old._dmStaleHook = true;
    const desc = Object.getOwnPropertyDescriptor(Old.prototype, 'hass');
    Object.defineProperty(Old.prototype, 'hass', { get: desc.get, set(h) { desc.set.call(this, h); reloadBar(this); }, configurable: true });
}

function reloadBar(panel) {
    if (!panel.shadowRoot || panel.shadowRoot.querySelector('.dm-reload-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'dm-reload-bar';
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;display:flex;gap:12px;align-items:center;justify-content:center;padding:8px 12px;background:#f59e0b;color:#111;font:600 14px/1.3 system-ui,sans-serif;';
    bar.innerHTML = '<span></span><button style="font:inherit;padding:4px 12px;border-radius:999px;border:0;background:#111;color:#fff;cursor:pointer">Reload</button>';
    bar.querySelector('span').textContent = 'A newer Map Editor is installed, but this page still runs the older one.';
    bar.querySelector('button').addEventListener('click', () => location.reload());
    panel.shadowRoot.appendChild(bar);
}

const existing = customElements.get('dynamic-map-panel');
if (existing) markStale(existing);
else customElements.define('dynamic-map-panel', DynamicMapPanel);
