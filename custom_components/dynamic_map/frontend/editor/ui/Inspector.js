import { el, clear, append } from './dom.js';
import { renderRoomPanel, renderRoomsOverview } from './RoomPanel.js';
import { renderShortcutPanel } from './ShortcutPanel.js';
import { renderWallPanel } from './WallPanel.js';
import { renderProxyPanel } from './ProxyPanel.js';
import { renderLayerList } from './LayerList.js';
import { renderMultiPanel } from './MultiPanel.js';
import { renderMorePanel } from './MorePanel.js';
import { renderAddPanel } from './AddPanel.js';
import { drawHead, headFor } from './SheetHead.js';
import { bindSheetDrag, bindWidthDrag } from './SheetDrag.js';
import { isPhone } from '../EditorCanvas.js';

const SETTLE_MS = 220;   // its own movement (editor.css)
/** What a field on a phone needs the keyboard for: the sheet then takes the screen. */
const TYPED = 'textarea, input:not([type=checkbox], [type=radio], [type=range], [type=color])';

/**
 * What is chosen, or the list to choose from. Beside the map on a wide screen;
 * on a phone a sheet over it, as high as `sheet` says: 'peek' (its head only),
 * 'half' or 'full'.
 */
export class Inspector {
    constructor(root, app) {
        this.root = root;
        this.app = app;
        this.state = app.state;
        this.head = el('div.dm-head');
        this.body = el('div.dm-inspector-body');
        this.resizer = el('div.dm-inspector-resizer', { title: 'Drag to resize the panel' });
        root.append(this.resizer, this.head, this.body);
        this.setSheet('peek');
        bindSheetDrag(this);
        bindWidthDrag(this);
        this.body.addEventListener('focusin', (e) => { if (isPhone() && e.target.matches(TYPED)) this.setSheet('full'); });
    }

    setSheet(height) {
        this.sheet = height;
        this.root.dataset.sheet = height;
        this.root.style.removeProperty('--sheet');
        if (!this.lastKey) return;
        this.drawHead();
        // Once it has settled, what is chosen shows beside it.
        clearTimeout(this.settling);
        if (height !== 'full') this.settling = setTimeout(() => this.app.canvas.reveal(this.covers()), SETTLE_MS);
    }

    toggle() { this.setSheet(this.sheet === 'peek' ? 'half' : 'peek'); }

    drawHead() {
        drawHead(this.head, headFor(this.app.ctx(), this.app.ui.panel), { open: !isPhone() || this.sheet !== 'peek', toggle: () => this.toggle() });
    }

    /** How much of the map the sheet covers beyond its resting strip, in pixels. */
    covers() {
        const map = this.app.container.getBoundingClientRect();
        return isPhone() ? Math.max(0, map.bottom - this.root.getBoundingClientRect().top) : 0;
    }

    content(ctx) {
        const { state } = this, { panel } = this.app.ui, sc = state.shortcuts[state.selectedShortcutIdx];
        if (panel === 'more') return renderMorePanel(ctx);
        if (panel === 'add') return renderAddPanel(ctx);
        if (sc) return state.selectionIndices().length > 1 ? renderMultiPanel(ctx) : renderShortcutPanel(ctx, sc);
        if (state.activeLayer === 'walls') return renderWallPanel(ctx);
        if (state.activeLayer === 'proxies') return renderProxyPanel(ctx);
        if (state.selectedRooms.length) return renderRoomPanel(ctx);
        return state.activeLayer === 'rooms' ? renderRoomsOverview(ctx) : renderLayerList(ctx, state.activeLayer);
    }

    render() {
        const { state } = this;
        // The same thing drawn again keeps its place in the list.
        const key = [this.app.ui.panel, state.activeLayer, state.selectedShortcutIdx, state.selectedRooms, state.selectedWallIdx, state.selectedProxyId].join(':');
        const scroll = this.lastKey === key ? this.body.scrollTop : 0;
        this.lastKey = key;
        this.drawHead();
        clear(this.body);
        append(this.body, this.content(this.app.ctx()));
        this.body.scrollTop = scroll;
    }
}
