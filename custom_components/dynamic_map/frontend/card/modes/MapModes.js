import { choreBadge, choresCount, choresSignature, choresState, choreTint } from '../chores/Chores.js';
import { updateChoresMode } from '../chores/ChoresMode.js';
import { showRoomPanel, updateRoomPanel } from '../RoomPanel.js';
import { updateModeTabs } from '../chrome/ModeTabs.js';
import { hasTemperatures, roomTint, temperatureBadge, tintSignature } from './RoomTemperature.js';
import { updateRoomBadges } from './RoomBadges.js';
import { updateTempLegend } from './TempLegend.js';

/**
 * What the map shows: its lights, its climate or its chores, one list. In
 * every mode but the first the rooms carry the mode's colours and badges and
 * the devices step back (`dm-wash` on the root, ModeStyles.js).
 *
 *   offered(host, hass)       whether the house has something for this mode
 *   count(host, hass)         the number on its tab
 *   tint(host, hass, room)    the room's colour, or null
 *   badge(host, hass, room)   { text, color } in the room's corner, or null
 *   signature(host, hass)     changes when a tint does, so rooms are restyled only then
 *   opensPanel                a room open while this mode is chosen shows this mode's list
 *
 * The mode survives a floor switch. Config: `default_mode: chores`. Every
 * change fires `dm-mode-change` with `detail.mode`.
 */
export const MODES = [
    { id: 'lights', label: 'Lights', icon: 'bulb' },
    {
        id: 'climate', label: 'Climate', icon: 'thermometer',
        offered: hasTemperatures, tint: roomTint, badge: temperatureBadge, signature: tintSignature
    },
    {
        id: 'chores', label: 'Chores', icon: 'broom', opensPanel: true,
        offered: (host, hass) => !!choresState(host, hass), count: choresCount,
        tint: choreTint, badge: choreBadge, signature: choresSignature
    }
];

const byId = (id) => MODES.find(m => m.id === id);
export const currentMode = (host) => byId(host.mapMode) || MODES[0];

export function initMapMode(host) {
    if (!byId(host.mapMode)) host.mapMode = (byId(host.config && host.config.default_mode) || MODES[0]).id;
    nameMode(host);
}

export const modeTint = (host, hass, room) => currentMode(host).tint?.(host, hass, room) ?? null;
export const modeSignature = (host, hass) => `${host.mapMode}:${currentMode(host).signature?.(host, hass) ?? ''}`;

export function setMapMode(host, id) {
    if (!byId(id) || host.mapMode === id) return;
    host.mapMode = id;
    nameMode(host);
    host.updateRoomStyles();
    updateMode(host, host._hass);
    const room = host._roomPanelRoom;
    if (room && byId(id).opensPanel) showRoomPanel(host, room, true);
    else updateRoomPanel(host, host._hass);   // a floor-wide list closes with its mode
    if (room) host.zoomToRoom(room);          // the panel may dock elsewhere: frame the room again
    host.dispatchEvent(new CustomEvent('dm-mode-change', { detail: { mode: id }, bubbles: true, composed: true }));
}

/** Tell the styles which mode it is. */
function nameMode(host) {
    host.renderRoot.dataset.mode = host.mapMode;
    host.renderRoot.classList.toggle('dm-wash', !!currentMode(host).tint);
}

/** Follow hass: tabs, badges, and what each mode keeps in the foot. */
export function updateMode(host, hass) {
    updateModeTabs(host, hass);
    updateRoomBadges(host, hass, currentMode(host).badge);
    updateTempLegend(host, hass);
    updateChoresMode(host, hass);
}
