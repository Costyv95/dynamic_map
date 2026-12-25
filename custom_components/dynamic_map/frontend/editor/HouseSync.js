import { ApiManager } from '../shared/ApiManager.js';
import { hostHass } from '../shared/HassApi.js';
import { confirmDialog, toast } from './ui/Dialog.js';
import { formatAge } from './Drafts.js';

/** What the editor does when someone else edits the same floor: never overwrite, never lose this person's edits. */

const SLOW_MS = 2500, UNTIL_DONE_MS = 10 * 60_000;

/** Save, and say how it went. A save can take minutes where the host asks someone to approve it first: `hass.saveHint` says so. */
export async function saveWithFeedback(app) {
    if (app.saving) return;   // a held Ctrl+S or a double click: one save at a time (#1739)
    app.saving = true;
    app.ui.toolbar.sync();
    const slow = setTimeout(() => toast(hostHass().saveHint ?? 'Still saving…', 'info', UNTIL_DONE_MS), SLOW_MS);
    try {
        await app.save();
        toast('Saved.', 'ok');
    } catch (err) {
        clearTimeout(slow);
        await saveFailed(app, err);
    } finally {
        clearTimeout(slow);
        app.saving = false;
        app.ui.toolbar.sync();
    }
}

/** A save was refused or did not arrive. */
async function saveFailed(app, err) {
    const floor = app.state.activeFloor;
    if (!(await ApiManager.floorMoved(floor).catch(() => false))) { toast(`Save failed: ${err.message}`, 'error', 6000); return; }
    const load = await confirmDialog('This floor was changed elsewhere',
        'Someone else saved it since you opened it, so your edits were not saved over theirs. Load their version now? Yours stay on this device, and you can still bring them back.',
        { okLabel: 'Load their version' });
    if (!load) return;
    app.writeDraftNow();
    await app.loadFloor(floor);
}

/** The house changed: an editor without edits shows it, one with edits says so once. */
export async function followHouse(app) {
    const floor = app.loadedFloor;
    if (floor === undefined || !(await ApiManager.floorMoved(floor).catch(() => false)) || app.loadedFloor !== floor) return;
    if (!app.dirty.dirty) { await app.loadFloor(floor); return; }
    if (app._toldMoved === floor) return;
    app._toldMoved = floor;
    toast('Someone else just changed this floor. Save will offer you their version first.', 'info', 8000);
}

/** Ask about a floor's unsaved draft; true to restore it. */
export function askDraft(draft, versions) {
    const older = draft.base && JSON.stringify(draft.base) !== JSON.stringify(versions);
    return confirmDialog('Unsaved changes found', `This floor has unsaved edits from ${formatAge(draft.ts)}. `
        + (older ? 'The floor was changed since: restoring them and saving replaces what was saved in between. Restore them?' : 'Restore them?'), { okLabel: 'Restore' });
}
