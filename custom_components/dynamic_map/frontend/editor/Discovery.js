import { ApiManager } from '../shared/ApiManager.js';
import { fillEntityDatalist } from './ui/EntityAutocomplete.js';
import { areaList, entityList } from '../shared/HassApi.js';
import { dataUrl, dataFetch } from '../shared/DataUrl.js';

/** Start-up discovery for the editor: floors, areas and entities. `app` is the EditorApp. */
export async function discoverFloors(app) {
    let floors = [];
    try {
        const data = await ApiManager.fetchFloors();
        if (data.success && Array.isArray(data.floors)) floors = data.floors;
        if (data.names) app.floorNames = data.names;
        const brand = app.root.querySelector('.dm-brand');
        if (data.version && brand) brand.title = `Dynamic Map v${data.version}`;
    } catch (err) {
        console.warn('[editor] Floor discovery failed:', err.message);
    }
    if (!floors.length) {
        // The floors API failed: probe the data files instead.
        const t = Date.now();
        const probes = await Promise.all([...Array(12)].map((_, i) =>
            dataFetch(dataUrl(`rooms_floor${i + 1}.json?t=${t}`))
                .then(r => (r.ok ? i + 1 : null)).catch(() => null)));
        floors = probes.filter(Boolean);
    }
    if (!floors.length) floors = [1];
    app.setFloors(floors);
    // The floor the host was showing, else the one edited last, else the top one.
    const wanted = [app.openOn, localStorage.getItem('dm_editor_last_floor')].map(n => parseInt(n));
    return app.switchFloor(wanted.find(n => floors.includes(n)) ?? floors[floors.length - 1]);
}

/** Areas and entities to pick from, read again when one came or went. */
export function loadLists(app, hass) {
    const size = [hass.areas, hass.entityList ?? hass.states].map(x => Object.keys(x ?? {}).length).join();
    if (app._listSize === size) return;
    app._listSize = size;
    app.state.haAreas = areaList(hass);
    app.state.allEntities = entityList(hass);
    fillEntityDatalist(app.state.allEntities, app.root);
}
