import {
    callService, createConnection, ERR_HASS_HOST_REQUIRED, ERR_INVALID_AUTH, getAuth, getUser, subscribeEntities,
} from 'home-assistant-js-websocket';

/**
 * The `hass` the card and the editor get on the house app's own page, over the
 * person's own Home Assistant sign-in. Home Assistant answers under this page's
 * address (home_net's Caddyfile sends its paths there), so the sign-in, live
 * states and switching never pass through the house app.
 */
const STORE = 'house_ha_tokens';
const REGISTRY_EVENTS = ['entity_registry_updated', 'device_registry_updated', 'area_registry_updated'];

const tokens = {
    loadTokens: async () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } },
    saveTokens: (data) => { if (data) localStorage.setItem(STORE, JSON.stringify(data)); else localStorage.removeItem(STORE); },
};

/** The signed-in auth; leaves for Home Assistant's sign-in when there is none. */
export async function signIn() {
    const auth = await getAuth({ hassUrl: location.origin, ...tokens }).catch((error) => {
        if (error !== ERR_HASS_HOST_REQUIRED && error !== ERR_INVALID_AUTH) throw error;
        tokens.saveTokens(null);
        return getAuth({ hassUrl: location.origin, ...tokens, loadTokens: async () => null });
    });
    if (location.search.includes('auth_callback')) history.replaceState(null, '', location.pathname);
    return auth;
}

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

/** A person's token expired or was revoked: true when signing in again is the way on. */
export const needsSignIn = (error) => error === ERR_INVALID_AUTH;

/** Connect and call `onHass(hass)` with a new object at every change. */
export async function connectHass(auth, onHass) {
    const connection = await createConnection({ auth });
    const ws = (type, extra) => connection.sendMessagePromise({ type, ...extra });
    const fetchWithAuth = async (path, init = {}) => {
        if (auth.expired) await auth.refreshAccessToken();
        return fetch(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${auth.accessToken}` } });
    };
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
        states: {}, ...first, user, auth, connection, fetchWithAuth, callApi,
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
