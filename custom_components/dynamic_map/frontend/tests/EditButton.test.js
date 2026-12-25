import { describe, expect, it, vi } from 'vitest';
import { buildEditButton } from '../card/EditButton.js';

describe('the edit button', () => {
    const host = (onEdit) => ({ topLeftUI: document.createElement('div'), _onEdit: onEdit, activeFloor: 2 });
    it('is there only when the host can open the editor, once, and says which floor', () => {
        const h = host(vi.fn());
        buildEditButton(h); buildEditButton(h);
        const buttons = h.topLeftUI.querySelectorAll('.dm-edit-btn');
        expect(buttons.length).toBe(1);
        buttons[0].click();
        expect(h._onEdit).toHaveBeenCalledWith(2);
        h._onEdit = null; buildEditButton(h);
        expect(h.topLeftUI.children.length).toBe(0);
    });
});
