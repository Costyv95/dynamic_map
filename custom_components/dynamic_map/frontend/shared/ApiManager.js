import { apiFetch, apiJson, postJson, setHass, hasHass, hostHass } from './HassApi.js';
import { houseVersions, movedHouseFiles, noteHouseFile, readHouseFile, saveHouseFiles } from './HouseFiles.js';

const floorFiles = (n) => [`rooms_floor${n}.json`, `shortcuts_floor${n}.json`, `config_floor${n}.json`];

const DEBUG = false;
const log = (...args) => { if (DEBUG) console.log('[ApiManager]', ...args); };

/** Merge a {segmentId: name|{name}} mapping into segmentMap / originalNames. */
function collectSegments(rawAttr, segmentMap, originalNames) {
    if (!rawAttr || typeof rawAttr !== 'object' || Array.isArray(rawAttr)) return;
    for (const [segId, value] of Object.entries(rawAttr)) {
        const name = typeof value === 'object' ? value.name : value;
        if (!name) continue;
        segmentMap[String(name).toLowerCase()] = parseInt(segId);
        segmentMap[String(name)] = parseInt(segId);
        if (!originalNames.includes(String(name))) originalNames.push(String(name));
    }
}

/** Deep-copy `value` without any key that starts with '_'. */
export function stripRuntimeKeys(value) {
    return JSON.parse(JSON.stringify(value, (key, v) => (typeof key === 'string' && key.startsWith('_') ? undefined : v)));
}

export class ApiManager {
    static setHass(hass) { setHass(hass); }
    static get connected() { return hasHass(); }

    static async fetchVacuumRooms(entityId) {
        let roomsFound = [];
        const segmentMap = {};
        const originalNames = [];
        const stateOf = (id) => hostHass().states?.[id];

        log(`Fetching vacuum rooms for ${entityId}...`);
        try {
            // 1. Segment IDs from the vacuum entity attributes
            const vacuumState = stateOf(entityId);
            if (vacuumState && vacuumState.attributes) {
                const attrs = vacuumState.attributes;
                collectSegments(attrs.rooms || attrs.room_mapping || attrs.room_mapping_dict, segmentMap, originalNames);
            }

            // 2. Fall back to map-camera entity attributes
            const baseName = entityId.startsWith('vacuum.') ? entityId.replace('vacuum.', '') : null;
            if (Object.keys(segmentMap).length === 0 && baseName) {
                for (const camName of [`camera.${baseName}_map`, `camera.roborock_map`, `camera.${baseName}_floormap`]) {
                    const camState = stateOf(camName);
                    if (camState && camState.attributes) {
                        collectSegments(camState.attributes.rooms, segmentMap, originalNames);
                    }
                }
            }

            // 3. Fall back to the roborock.get_maps service proxy
            if (Object.keys(segmentMap).length === 0) {
                const rbData = await apiJson(`/api/dynamic_map/roborock_rooms?entity_id=${encodeURIComponent(entityId)}`);
                if (rbData.success && rbData.data) {
                    // Shape: { "vacuum.x": { "maps": [ { "rooms": { "16": "Kitchen" } } ] } }
                    const walk = (obj) => {
                        if (!obj || typeof obj !== 'object') return;
                        collectSegments(obj.rooms, segmentMap, originalNames);
                        Object.values(obj).forEach(walk);
                    };
                    walk(rbData.data);
                }
            }

            log('Extracted segment map:', segmentMap);

            // 4. Room names tracked by the current_room sensor, mapped to segments
            if (baseName) {
                const roomState = stateOf(`sensor.${baseName}_current_room`);
                const options = roomState && roomState.attributes && roomState.attributes.options;
                if (Array.isArray(options)) {
                    roomsFound = options.map(o => {
                        const segId = segmentMap[o] !== undefined ? segmentMap[o]
                            : (segmentMap[String(o).toLowerCase()] !== undefined ? segmentMap[String(o).toLowerCase()] : "");
                        return { id: o, name: o, segId };
                    });
                }
            }

            // 5. No sensor options: use the segment names directly
            if (roomsFound.length === 0 && originalNames.length > 0) {
                roomsFound = originalNames.map(name => ({ id: name, name, segId: segmentMap[name] }));
            }
        } catch (e) {
            console.error('[ApiManager] Failed to fetch vacuum rooms', e);
        }

        // Last resort: Roborock segments conventionally start at 16
        if (roomsFound.length === 0) {
            for (let i = 16; i <= 25; i++) roomsFound.push({ id: `Room ${i}`, name: `Room ${i}`, segId: i });
        }
        log('Rooms found:', roomsFound);
        return roomsFound;
    }

    /** A floor's three files; what is missing on a new floor is empty. */
    static async fetchFloorData(floorNum) {
        const [rooms, shortcuts, config] = await Promise.all(floorFiles(floorNum).map(readHouseFile));
        return { rooms: rooms || [], shortcuts: shortcuts || [], config: { rotation_mode: 'auto', horizontal_flip: false, vertical_flip: false, ...config } };
    }

    /** Save a floor. Underscore keys are the editor's own runtime state: never saved. */
    static saveFloor(floorNum, rooms, shortcuts, config) {
        const [r, s, c] = floorFiles(floorNum);
        return saveHouseFiles(stripRuntimeKeys({ [r]: rooms, [s]: shortcuts, [c]: config }));
    }

    /** Delete a floor's files, and the picture an old one may have. */
    static async deleteFloor(floorNum) {
        const names = [...floorFiles(floorNum), `bg_floor${floorNum}.png`];
        await Promise.all(names.map(noteHouseFile));
        return saveHouseFiles(Object.fromEntries(names.map(n => [n, null])));
    }

    /** The versions of a floor's files as read here. */
    static floorVersions(floorNum) { return houseVersions(floorFiles(floorNum)); }

    /** True when someone else saved this floor since it was read here. */
    static async floorMoved(floorNum) { return (await movedHouseFiles(floorFiles(floorNum))).length > 0; }

    /** The lists shown over every floor: the bar at the top, the chips at the bottom. */
    static async fetchOutside() { return (await readHouseFile('outside.json')) || []; }
    static saveOutside(items) { return saveHouseFiles({ 'outside.json': items }); }
    static async fetchQuickActions() { return (await readHouseFile('quick_actions.json')) || []; }
    static saveQuickActions(items) { return saveHouseFiles({ 'quick_actions.json': items }); }

    /**
     * Ask the backend to draw a style-recipe texture with Claude and save it
     * into dynamic_map_data/icons/. Slow (up to a couple of minutes).
     * Returns { path } of the served SVG; throws with the backend's message.
     */
    static async generateTexture(description, { stateDescription, tileable, filename, style } = {}) {
        const body = { description };
        if (stateDescription) body.state_description = stateDescription;
        if (tileable) body.tileable = true;
        if (filename) body.filename = filename;
        if (style) body.style = style;
        const data = await postJson('/api/dynamic_map/generate_texture', body);
        if (!data.success) throw new Error(data.error || 'Texture generation failed');
        return data;
    }

    static async fetchAvailableFiles() {
        const res = await apiFetch('/api/dynamic_map/files');
        if (!res.ok) throw new Error('Failed to load files');
        return await res.json();
    }

    static async fetchFloors() {
        return await apiJson('/api/dynamic_map/floors');
    }

    /** Bermuda's proxies [{id, name, online}], for the editor's Proxies layer. */
    static async fetchProxies() {
        const data = await apiJson('/api/dynamic_map/fingerprints');
        return (data && data.proxies) || [];
    }
}
