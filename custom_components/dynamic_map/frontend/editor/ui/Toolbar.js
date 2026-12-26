import { el, clear, iconButton } from './dom.js';

/**
 * The bar on top: back, the floors, undo, redo and Save. The same on every
 * screen; nothing in it scrolls out of sight but floors that do not fit.
 */
export class Toolbar {
    constructor(root, app) {
        this.root = root;
        this.app = app;
        this.state = app.state;
        this.floorRow = el('div.dm-floors', { role: 'group', 'aria-label': 'Floor' });
        this.undoBtn = iconButton('undo', 'Undo', () => this.state.undo());
        this.redoBtn = iconButton('redo', 'Redo', () => this.state.redo());
        this.saveBtn = el('button.dm-save', { type: 'button', onClick: () => app.saveWithFeedback() }, 'Save');
        this.root.append(this.floorRow, this.undoBtn, this.redoBtn, this.saveBtn);
        this.sync();
    }

    /** The first button: Home Assistant's menu, or back to the map the editor was opened from. */
    addMenuButton(onClick, { back = false } = {}) {
        if (this.menuBtn) return;
        this.menuBtn = iconButton(back ? 'back' : 'menu', back ? 'Back to the map' : 'Home Assistant menu', onClick);
        this.root.prepend(this.menuBtn);
    }

    setFloors(floors, active, names = {}) {
        clear(this.floorRow);
        floors.forEach(f => {
            const name = names[String(f)];
            this.floorRow.appendChild(el('button', { type: 'button', dataset: { floor: String(f) }, 'aria-label': name || `Floor ${f}`, onClick: () => this.app.switchFloor(f) },
                name || [el('span.dm-floor-word', {}, 'Floor '), String(f)]));
        });
        this.setActiveFloor(active);
    }

    setActiveFloor(active) {
        this.floorRow.querySelectorAll('[data-floor]').forEach(b => {
            const here = b.dataset.floor === String(active);
            b.setAttribute('aria-pressed', String(here));
            if (here) b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        });
    }

    sync() {
        const { state, app } = this, dirty = !!(app.dirty && app.dirty.dirty);
        this.undoBtn.disabled = !state.historyManager.canUndo();
        this.redoBtn.disabled = !state.historyManager.canRedo();
        this.saveBtn.classList.toggle('primary', dirty);
        this.saveBtn.disabled = !!app.saving;
        this.saveBtn.textContent = app.saving ? 'Saving…' : 'Save';
        this.saveBtn.title = dirty ? 'Unsaved changes. They stay on this device until you save.' : 'Everything is saved';
    }
}
