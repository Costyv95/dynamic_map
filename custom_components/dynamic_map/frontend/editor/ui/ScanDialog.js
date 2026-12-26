import { el, clear, select } from './dom.js';
import { openDialog, toast } from './Dialog.js';

/**
 * Filming a floor in 3D with the phone the editor runs on, when its host can: the host sets `scan` on the card
 * (card/Editing.js) and the toolbar offers it. `scan` is
 *   minutes()          -> how long this phone can film
 *   start(floor)       -> films; {cancelled} or the recording {id, seconds, ...}, which the phone then sends by itself
 *   recordings()       -> [{id, floor, seconds, size, sent, state, why}], those not yet with the house;
 *                         state: sending | expired (its right to be sent ran out) | refused
 *   renew(id, floor), remove(id)
 *   onChange(fn)       -> stops listening; fn() at each change of a recording
 */
const mb = (bytes) => (bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);
const time = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const STATES = {
    sending: (r) => (r.sent ? `Sending: ${mb(r.sent)} of ${mb(r.size)}. You can lock the phone.` : 'Waiting for the connection to the house.'),
    expired: () => 'It was not sent within a day.',
    refused: (r) => r.why || 'The house refused it.',
};

/** Deletes at the second tap: the recording is nowhere else yet. */
function deleteButton(run) {
    const button = el('button.danger', { type: 'button', onClick: () => {
        if (button.dataset.sure) return run();
        button.dataset.sure = '1';
        button.textContent = 'Really delete?';
    } }, 'Delete');
    return button;
}

function recordingRow(r, name, { scan, busy }) {
    return el('div.dm-scan', {},
        el('div', {}, el('strong', {}, name(r.floor)), ` ${time(r.seconds)}`, el('div.dm-hint', {}, STATES[r.state]?.(r) || r.state)),
        r.state === 'sending' && r.size ? el('progress', { max: r.size, value: r.sent }) : null,
        r.state === 'expired' ? el('button', { type: 'button', onClick: () => busy(() => scan.renew(r.id, r.floor)) }, 'Send again') : null,
        deleteButton(() => busy(() => scan.remove(r.id))));
}

/** Asks which floor, films it, and shows what is still on its way. */
export async function openScanDialog(app) {
    const { scan } = app, name = (floor) => app.floorNames?.[String(floor)] || `Floor ${floor}`;
    let floor = app.state.activeFloor;
    const list = el('div.dm-scans'), room = el('p.dm-hint');
    const fail = (error) => toast(error.message, 'error', 6000);
    const busy = (run) => run().then(refresh, fail);
    async function refresh() {
        const found = await scan.recordings();
        clear(list);
        list.append(...found.map((r) => recordingRow(r, name, { scan, busy })));
    }
    const stop = scan.onChange(() => refresh().catch(() => {}));
    await refresh().catch(fail);
    const minutes = await scan.minutes().catch(() => null);
    if (minutes !== null) room.textContent = minutes < 2 ? 'This phone is too full to film. Make about 2 GB of room first.' : `This phone has room for about ${minutes} minutes.`;
    const pick = select(app.floors.map((f) => ({ value: String(f), label: name(f) })), String(floor), (v) => { floor = Number(v); });
    pick.setAttribute('aria-label', 'Floor');
    const answer = await openDialog({ title: 'Scan a room', body: [
        pick,
        el('p', {}, 'Start in a corner. Walk slowly along the walls, then point the phone at each large piece of furniture. One room takes a minute or two. To scan several rooms, go on through the doors without stopping.'),
        room, list,
    ], buttons: [{ label: 'Close', value: 'cancel' }, { label: 'Film', value: 'ok', primary: true }] });
    stop();
    if (answer !== 'ok') return;
    try {
        const filmed = await scan.start(floor);
        if (!filmed.cancelled) { toast('Filmed. The phone sends it to the house now.', 'ok', 5000); await openScanDialog(app); }
    } catch (error) { fail(error); }
}
