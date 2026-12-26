import { el, glyph } from './dom.js';
import { LAYERS } from '../Layers.js';

/** One tab per layer, and More: along the bottom on a phone, down the left side elsewhere (editor.css). */
export class LayerBar {
    constructor(root, app) {
        this.app = app;
        const tab = (id, label, icon, run) => el('button.dm-tab', { type: 'button', dataset: { tab: id }, onClick: run }, glyph(icon, 24), el('span', {}, label));
        this.tabs = [...LAYERS.filter(l => l.tab).map(l => tab(l.id, l.tab, l.icon, () => this.choose(l.id))),
            tab('more', 'More', 'more', () => app.ui.show(app.ui.panel === 'more' ? null : 'more'))];
        root.append(...this.tabs);
        this.sync();
    }

    /** Another layer; the one already open shows or hides its list. */
    choose(id) {
        const { app } = this, { state, ui } = app;
        if (state.activeLayer === id && !ui.panel) { ui.inspector.toggle(); return; }
        state.setActiveLayer(id);
        ui.show(null);
        state.requestDrawCallback();
    }

    sync() {
        const { state, ui } = this.app, open = ui?.panel === 'more' || !LAYERS.find(l => l.id === state.activeLayer)?.tab ? 'more' : state.activeLayer;
        this.tabs.forEach(t => { if (t.dataset.tab === open) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
    }
}
