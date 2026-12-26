import { Toolbar } from './ui/Toolbar.js';
import { LayerBar } from './ui/LayerBar.js';
import { Inspector } from './ui/Inspector.js';
import { toast } from './ui/Dialog.js';

/**
 * Owns the bar on top, the tabs and the inspector and keeps them in step with
 * the state manager. `refresh()` is what the state manager calls as its
 * updateUICallback. `panel` is what the inspector shows instead of the
 * selection: 'more', 'add' or null.
 */
export class EditorUI {
    constructor(app) {
        this.app = app;
        this.state = app.state;
        this.panel = null;
        this.toolbar = new Toolbar(app.root.querySelector('#toolbar'), app);
        this.layers = new LayerBar(app.root.querySelector('#layers'), app);
        this.inspector = new Inspector(app.root.querySelector('#inspector'), app);
        this._lastSel = this.selection();
    }

    toast(message, kind = 'info', ms, action) { toast(message, kind, ms, action); }

    selection() {
        const { state } = this;
        return `${state.selectedShortcutIdx}:${state.selectedRooms.join(',')}:${state.selectedWallIdx}`;
    }

    /** Open 'more' or 'add' in the inspector; null closes it. */
    show(panel) {
        this.panel = panel;
        if (panel) this.state.clearSelection();
        this._lastSel = this.selection();
        this.inspector.setSheet(panel ? 'half' : 'peek');
        this.refresh();
        this.state.requestDrawCallback();
    }

    /** Re-render everything that reflects state. */
    refresh() {
        const { state } = this;
        if (state.previewStateIdx !== -1 && !state.shortcuts[state.selectedShortcutIdx]?.config?.states?.[state.previewStateIdx]) state.previewStateIdx = -1;
        const sel = this.selection(), chosen = sel !== this._lastSel && sel !== '-1::-1';
        this._lastSel = sel;
        if (chosen) this.panel = null;
        this.toolbar.sync();
        this.layers.sync();
        this.inspector.render();
        if (chosen) this.inspector.setSheet('peek');   // the map shows what was chosen, from a list too
    }
}
