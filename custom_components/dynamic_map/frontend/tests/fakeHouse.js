import { createHash } from 'node:crypto';
import { vi } from 'vitest';

const sha = (text) => createHash('sha256').update(text).digest('hex');

/**
 * A host with a house behind it, as Home Assistant answers the editor: the data
 * files, the floors list and dynamic_map.save with its version check.
 * `files` {name: content}; `api` {path: answer} for further reads.
 */
export function fakeHouse(files = {}, { api = {}, ...hass } = {}) {
    const stored = new Map();
    const put = (name, content) => stored.set(name, JSON.stringify(content, null, 2));
    for (const [name, content] of Object.entries(files)) put(name, content);
    const version = (name) => (stored.has(name) ? sha(stored.get(name)) : null);
    const answer = (status, text) => ({ ok: status === 200, status, json: async () => JSON.parse(text), arrayBuffer: async () => new TextEncoder().encode(text) });
    const floors = () => [...new Set([...stored.keys()].map(n => /_floor(\d+)/.exec(n)?.[1]).filter(Boolean).map(Number))].sort();
    const fetchWithAuth = vi.fn(async (url) => {
        const path = String(url).split('?')[0], name = path.replace('/dynamic_map_data/', '');
        if (path === '/api/dynamic_map/floors') return answer(200, JSON.stringify({ success: true, floors: floors(), version: 't' }));
        if (path in api) return answer(200, JSON.stringify(api[path]));
        if (path === '/api/dynamic_map/files') return answer(200, '{"success":true,"icons":[]}');
        return stored.has(name) ? answer(200, stored.get(name)) : answer(404, 'null');
    });
    const callService = vi.fn(async (domain, service, { files: changed, base } = {}) => {
        if (`${domain}.${service}` !== 'dynamic_map.save') return {};
        if (Object.keys(changed).some(n => base[n] !== version(n))) throw new Error('Someone else saved this since you opened it');
        for (const [n, content] of Object.entries(changed)) if (content === null) stored.delete(n); else put(n, content);
        return { response: { files: Object.fromEntries(Object.keys(changed).map(n => [n, version(n)])) } };
    });
    return {
        hass: { states: {}, areas: {}, fetchWithAuth, callService, ...hass },
        put,
        read: (name) => (stored.has(name) ? JSON.parse(stored.get(name)) : null),
        /** What each save sent, oldest first. */
        get saves() { return callService.mock.calls.filter(([, service]) => service === 'save').map(c => c[2].files); },
    };
}
