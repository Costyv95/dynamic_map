import { buildChoresMode } from '../chores/ChoresMode.js';
import { updateMode } from './MapModes.js';
import { buildRoomBadges } from './RoomBadges.js';
import { buildTempLegend } from './TempLegend.js';

/** What the modes draw on a freshly built map and keep in its foot. */
export function buildModeLayers(host) {
    buildRoomBadges(host);
    buildTempLegend(host);
    buildChoresMode(host);
    updateMode(host, host._hass);   // hass usually arrived before the build
}
