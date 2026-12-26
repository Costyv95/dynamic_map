import { LOOKS, chooseLook, currentLook } from '../../core/Looks.js';
import { canCalibrate, toggleCalibrate } from '../Calibrate.js';
import { canEdit, canScan, openEditor, openScan } from '../Editing.js';
import { hiddenReadings } from './OutsideBar.js';

/** What the menu offers, in order. Each entry gives its item for this card and person, or null (kinds: Menu.js). */
const ENTRIES = [
    (host) => canEdit(host) && {
        icon: 'edit', label: 'Edit the map', run: () => openEditor(host), failed: 'The editor did not load. Tap to try again.'
    },
    (host) => canScan(host) && {
        icon: 'scan', label: 'Scan a room', run: () => openScan(host), failed: 'The scan did not open. Tap to try again.'
    },
    (host) => canCalibrate(host) && {
        icon: 'pin', label: host._calib ? 'Stop calibrating positions' : 'Calibrate positions', run: () => toggleCalibrate(host)
    },
    (host) => ({
        label: 'Draw the map as',
        options: LOOKS.map(look => ({ label: look.label, on: look === currentLook(host), pick: () => chooseLook(host, look.id) }))
    }),
    (host) => ({
        label: 'Turn the map',
        options: Object.entries({ auto: 'To fit', horizontal: 'Wide', vertical: 'Tall' }).map(([mode, label]) => ({
            label, on: host.rotationMode === mode, pick: () => { host.rotationMode = mode; host.calculateAutoCrop(); }
        }))
    }),
    (host) => {
        const hidden = hiddenReadings(host);
        return hidden.length > 0 && { readings: hidden };
    }
];

export const menuItems = (host) => ENTRIES.map(entry => entry(host)).filter(Boolean);
