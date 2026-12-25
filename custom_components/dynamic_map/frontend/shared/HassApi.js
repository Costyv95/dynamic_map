/**
 * The one door from the editor to its host: the `hass` object the panel was
 * given. Home Assistant hands over its own, the house app's page builds one
 * (page/hass.js). Its fetchWithAuth carries the person's sign-in.
 */
let host = null;

export function setHass(hass) { host = hass && typeof hass.fetchWithAuth === 'function' ? hass : null; }
export function hasHass() { return !!host; }
export function hostHass() {
    if (!host) throw new Error('Home Assistant is not connected yet.');
    return host;
}

/** [{id, name}] of every entity to pick from: the host's own list, for one that shows the page only some states (Portal). */
export function entityList(hass) {
    return hass.entityList ?? Object.values(hass.states ?? {}).map(s => ({ id: s.entity_id, name: s.attributes?.friendly_name || s.entity_id }));
}

/** [{id, name}] of the areas, by name. */
export function areaList(hass) {
    return Object.values(hass.areas ?? {}).map(a => ({ id: a.area_id, name: a.name })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function apiFetch(path, options = {}) {
    const res = await hostHass().fetchWithAuth(path, options);
    if (res.status === 401) throw new Error('Your Home Assistant sign-in ended. Reload the page and sign in again.');
    return res;
}

export async function apiJson(path, options = {}) {
    const res = await apiFetch(path, options);
    try {
        return await res.json();
    } catch (e) {
        return { success: false, error: `Invalid response from ${path} (HTTP ${res.status})` };
    }
}

export function postJson(path, body) {
    return apiJson(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}
