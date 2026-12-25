import { hostHass } from './HassApi.js';
import { dataUrl, dataFetch } from './DataUrl.js';
import { sha256 } from './Sha256.js';

/**
 * The editor's reads and saves of the house's files. Each read remembers the
 * version (the bytes' sha256), and a save names the versions it started from:
 * dynamic_map.save writes nothing when someone else saved in between. The same
 * call in every host (docs/house_app.md).
 */
const seen = new Map();   // name -> { version: sha256 or null for no file, content: canonical JSON }
let saving = Promise.resolve();

/** JSON with sorted keys and without '_' runtime keys: equal text, equal content. */
function canonical(value) {
    return JSON.stringify(value, (key, v) => {
        if (key.startsWith('_')) return undefined;
        return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;
    });
}

async function fetchBytes(name) {
    const res = await dataFetch(dataUrl(`${name}?t=${Date.now()}`));
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${name} did not load (HTTP ${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
}

/** A JSON file's content, null when there is none. Throws when it could not be read, so an edit never starts from a guess. */
export async function readHouseFile(name) {
    const bytes = await fetchBytes(name);
    const content = bytes && JSON.parse(new TextDecoder().decode(bytes));
    seen.set(name, { version: bytes && sha256(bytes), content: canonical(content) });
    return content;
}

/** Remember the version of a file that is only deleted here (an old floor's picture). */
export async function noteHouseFile(name) {
    const bytes = await fetchBytes(name);
    seen.set(name, { version: bytes && sha256(bytes), content: bytes ? undefined : canonical(null) });
}

/** The versions read here, in the order of `names`. */
export const houseVersions = (names) => names.map(n => seen.get(n)?.version ?? null);

/** The names among `names` whose file is not the version read here. */
export async function movedHouseFiles(names) {
    await saving.catch(() => {});   // our own save is no news
    const versions = await Promise.all(names.map(async n => { const bytes = await fetchBytes(n); return bytes && sha256(bytes); }));
    return names.filter((n, i) => seen.has(n) && seen.get(n).version !== versions[i]);
}

/** Save {name: content, or null to delete}, all or none; files that did not change are left out. */
export function saveHouseFiles(files) {
    saving = saving.catch(() => {}).then(() => save(files));   // one at a time, each on the version the last one left
    return saving;
}

async function save(files) {
    const changed = {}, base = {};
    for (const [name, content] of Object.entries(files)) {
        if (!seen.has(name)) throw new Error(`${name} was not loaded, so it cannot be saved`);
        if (canonical(content) === seen.get(name).content) continue;
        changed[name] = content;
        base[name] = seen.get(name).version;
    }
    if (!Object.keys(changed).length) return;
    const { response } = await hostHass().callService('dynamic_map', 'save', { files: changed, base }, undefined, false, true);
    for (const [name, version] of Object.entries(response.files)) seen.set(name, { version, content: canonical(changed[name]) });
}
