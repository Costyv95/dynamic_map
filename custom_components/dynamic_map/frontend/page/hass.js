import { callService, createConnection, createLongLivedTokenAuth, getUser, subscribeEntities } from 'home-assistant-js-websocket';

/**
 * The `hass` the card and the editor get on the house app's own page. The
 * person signs in with Yale; the house app (house_app/ha_proxy.py) passes Home
 * Assistant on under /ha and keeps the token to itself.
 */
const HA = `${location.origin}/ha`;
const REGISTRY_EVENTS = ['entity_registry_updated', 'device_registry_updated', 'area_registry_updated'];

/** Whether the browser's Yale session still holds; only a clear no counts as signed out. */
export const signedOut = async () => (await fetch('/me', { cache: 'no-store' }).catch(() => null))?.status === 401;

/** The registries as Home Assistant's own page keeps them: objects by id. */
export function registries(display, devices, areas) {
    return {
        entities: Object.fromEntries(display.entities.map(e => [e.ei, {
            entity_id: e.ei, name: e.en, area_id: e.ai ?? null, device_id: e.di ?? null, platform: e.pl,
            translation_key: e.tk, hidden: !!e.hb, icon: e.ic, entity_category: display.entity_categories?.[e.ec],
        }])),
        devices: Object.fromEntries(devices.map(d => [d.id, d])),
        areas: Object.fromEntries(areas.map(a => [a.area_id, a])),
    };
}

/** Connect and call `onHass(hass)` with a new object at every change. */
export async function connectHass(onHass) {
    const auth = createLongLivedTokenAuth(HA, 'the house app has it');
    const connection = await createConnection({ auth });
    const ws = (type, extra) => connection.sendMessagePromise({ type, ...extra });
    const fetchWithAuth = (path, init = {}) => fetch(HA + path, init);
    const callApi = async (method, path, body) => {
        const res = await fetchWithAuth(`/api/${path}`, body === undefined ? { method }
            : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!res.ok) throw new Error(`${path} answered ${res.status}`);
        return res.json();
    };
    const readRegistries = async () => registries(...await Promise.all([
        ws('config/entity_registry/list_for_display'), ws('config/device_registry/list'), ws('config/area_registry/list')]));

    const [user, first] = await Promise.all([getUser(connection), readRegistries()]);
    let hass = {
        // Whoever Yale lets in here runs the house: the card's own admin tools show.
        states: {}, ...first, user: { ...user, is_admin: true }, auth, connection, fetchWithAuth, callApi,
        callWS: (message) => connection.sendMessagePromise(message),
        callService: (domain, service, data, target, _notify, returnResponse) => callService(connection, domain, service, data, target, returnResponse),
        language: navigator.language, locale: { language: navigator.language },
    };
    const publish = (part) => { hass = { ...hass, ...part }; if (Object.keys(hass.states).length) onHass(hass); };
    subscribeEntities(connection, (states) => publish({ states }));
    let reading = null;
    const reread = () => { clearTimeout(reading); reading = setTimeout(() => readRegistries().then(publish, () => {}), 1000); };
    for (const event of REGISTRY_EVENTS) connection.subscribeEvents(reread, event).catch(() => {});   // admins only
    return connection;
}

/** The map card's settings as someone set them on a Home Assistant dashboard; null when no dashboard has one. */
export async function dashboardCard(connection) {
    const find = (node) => {
        if (!node || typeof node !== 'object') return null;
        if (node.type === 'custom:custom-svg-map') return node;
        for (const child of Object.values(node)) { const hit = find(child); if (hit) return hit; }
        return null;
    };
    const boards = await connection.sendMessagePromise({ type: 'lovelace/dashboards/list' }).catch(() => []);
    for (const url_path of [null, ...boards.map(b => b.url_path)]) {
        const hit = find(await connection.sendMessagePromise({ type: 'lovelace/config', url_path }).catch(() => null));
        if (hit) return hit;
    }
    return null;
}
