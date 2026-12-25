/** Where floors come from and pictures go: the house app, or two folders. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function houseApp(url, token) {
    if (!token) throw new Error('HOUSE_TOKEN is not set');
    const call = async (path, init = {}) => {
        const res = await fetch(`${url}/api/house${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...init.headers }, signal: AbortSignal.timeout(60000) });
        if (!res.ok && res.status !== 404) throw new Error(`the house app answered ${res.status} to ${path || '/'}: ${(await res.text()).slice(0, 200)}`);
        return res.ok ? res : null;
    };
    return {
        floors: async () => (await (await call('')).json()).floors,
        readJson: async (name) => (await call(`/files/${name}`))?.json() ?? null,
        publish: async (floor, files) => {
            const body = JSON.stringify({ files: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, bytes.toString('base64')])) });
            if (!await call(`/pictures/${floor}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } })) throw new Error('the house app does not take pictures yet');
        },
        modelAbout: async (floor) => (await (await call('/models'))?.json())?.[floor] ?? null,
        publishModel: async (floor, bytes) => {
            if (!await call(`/models/floor${floor}.glb`, { method: 'POST', body: bytes })) throw new Error('the house app does not take 3D files yet');
        }
    };
}

export function folderHouse(from, to) {
    const at = (name) => [to, from].map(d => join(d, name)).find(existsSync);
    mkdirSync(to, { recursive: true });
    return {
        floors: async () => readdirSync(from).map(n => /^rooms_floor(\d+)\.json$/.exec(n)?.[1]).filter(Boolean).map(Number).sort(),
        readJson: async (name) => (at(name) ? JSON.parse(readFileSync(at(name), 'utf8')) : null),
        publish: async (floor, files) => { for (const [name, bytes] of Object.entries(files)) writeFileSync(join(to, name), bytes); },
        modelAbout: async () => null,
        publishModel: async (floor, bytes) => writeFileSync(join(to, `floor${floor}.glb`), bytes)
    };
}
