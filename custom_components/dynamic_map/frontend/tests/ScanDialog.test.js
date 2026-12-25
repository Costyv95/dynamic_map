import { describe, it, expect, vi, beforeEach } from 'vitest';
import { openScanDialog } from '../editor/ui/ScanDialog.js';
import { Toolbar } from '../editor/ui/Toolbar.js';
import { setUiRoot } from '../editor/ui/Dialog.js';

/** A phone that films: its recordings, and what it was asked. */
function phone(recordings = [], extra = {}) {
    const asked = [];
    let changed = () => {};
    return { asked, recordings: async () => recordings, minutes: async () => 14, onChange: (fn) => { changed = fn; return () => { changed = () => {}; }; },
        start: async (floor) => { asked.push(['start', floor]); return { cancelled: true }; }, renew: async (...a) => { asked.push(['renew', ...a]); },
        remove: async (id) => { asked.push(['remove', id]); recordings.splice(0); }, change: () => changed(), ...extra };
}
const app = (scan) => ({ scan, floors: [1, 2, 3], floorNames: { 2: 'Living floor' }, state: { activeFloor: 2 } });
const button = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent === label);
const shown = (text) => vi.waitFor(() => expect(document.body.textContent).toContain(text));

describe('filming the house from the editor', () => {
    beforeEach(() => { document.body.innerHTML = ''; setUiRoot(document.body); });

    it('films the floor on screen, or the one picked', async () => {
        const scan = phone(), done = openScanDialog(app(scan));
        await shown('room for about 14 minutes');
        const pick = document.querySelector('select');
        expect([pick.value, pick.selectedOptions[0].textContent]).toEqual(['2', 'Living floor']);
        pick.value = '3';
        pick.dispatchEvent(new Event('change'));
        button('Film').click();
        await done;
        expect(scan.asked).toEqual([['start', 3]]);
    });

    it('shows how far a recording is, and follows it', async () => {
        const recordings = [{ id: 'a', floor: 2, seconds: 95, size: 2e9, sent: 0, state: 'sending' }], scan = phone(recordings);
        const done = openScanDialog(app(scan));
        await shown('Living floor 1:35');
        expect(document.body.textContent).toContain('Waiting for the connection');
        recordings[0] = { ...recordings[0], sent: 5e8 };
        scan.change();
        await shown('500 MB of 2.0 GB');
        recordings.splice(0);
        scan.change();
        await vi.waitFor(() => expect(document.querySelector('.dm-scan')).toBeNull());
        button('Close').click();
        await done;
    });

    it('sends one again whose time ran out, and deletes one at the second tap only', async () => {
        const scan = phone([{ id: 'a', floor: 1, seconds: 60, size: 10, sent: 0, state: 'expired' }]), done = openScanDialog(app(scan));
        await shown('not sent within a day');
        button('Send again').click();
        await vi.waitFor(() => expect(scan.asked).toEqual([['renew', 'a', 1]]));
        await vi.waitFor(() => expect(button('Delete')).toBeTruthy());
        button('Delete').click();
        expect(scan.asked).toHaveLength(1);
        button('Really delete?').click();
        await vi.waitFor(() => expect(scan.asked[1]).toEqual(['remove', 'a']));
        button('Close').click();
        await done;
    });

    it('says why filming failed', async () => {
        const scan = phone([], { start: async () => { throw new Error('Portal may not use the camera.'); } }), done = openScanDialog(app(scan));
        await shown('Living floor');
        button('Film').click();
        await done;
        expect(document.querySelector('.dm-toast').textContent).toBe('Portal may not use the camera.');
    });

    it('has a button only where the host can film', () => {
        const root = document.createElement('div');
        const state = { activeLayer: 'rooms', historyManager: { canUndo: () => false, canRedo: () => false } };
        const bar = new Toolbar(root, { ...app(phone()), state, canvas: { activeMode: 'horizontal' } });
        expect(root.textContent).not.toContain('Scan');
        bar.addScanButton();
        bar.addScanButton();
        expect(root.querySelectorAll('[title^="Film the house"]')).toHaveLength(1);
    });
});
