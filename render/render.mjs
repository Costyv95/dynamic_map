/**
 * Draws the From above pictures of every floor that has none of itself as it is now.
 *
 *   node render.mjs --house URL     the house app's floors, published there (HOUSE_TOKEN in the environment)
 *   node render.mjs --dir IN OUT    floors from files in IN, pictures into OUT (to look at a change)
 *   --floor N                       only that floor        --again   also what is drawn already
 *
 * The last line is the result Flows shows: what was drawn, what was up to date.
 */
import { createHash } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { aboveFiles, aboveKey } from '../custom_components/dynamic_map/frontend/shared/Above.js';
import { withPage } from './browser.mjs';
import { folderHouse, houseApp } from './house.mjs';

const STUCK_MS = 10 * 60 * 1000;   // without one more light drawn: a busy machine is slow, not stuck

/** The drawing code itself: changed code draws every floor again. */
function drawnBy() {
    const here = fileURLToPath(new URL('.', import.meta.url)), hash = createHash('sha256');
    for (const f of globSync(['*.js', 'model/**/*.js'], { cwd: here }).sort()) hash.update(f).update(readFileSync(here + f));
    return hash.digest('hex').slice(0, 12);
}

const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: { house: { type: 'string' }, dir: { type: 'boolean' }, floor: { type: 'string' }, again: { type: 'boolean' } }
});
if (!options.house === !options.dir) throw new Error('usage: render.mjs --house URL | --dir IN OUT');
const house = options.house ? houseApp(options.house, process.env.HOUSE_TOKEN) : folderHouse(...positionals);
const made_by = drawnBy(), done = [], kept = [], todo = [];

for (const floor of await house.floors()) {
    if (options.floor && String(floor) !== options.floor) continue;
    const files = Object.fromEntries(await Promise.all(['config', 'rooms', 'shortcuts'].map(async k => [k, await house.readJson(`${k}_floor${floor}.json`)])));
    if (!files.config?.canvas || !files.rooms?.length) continue;   // a floor from before canvases has a picture of its own
    const about = await house.readJson(aboveFiles(floor).about), key = aboveKey(files);
    if (!options.again && about && about.key === key && about.made_by === made_by) kept.push(floor);
    else todo.push({ floor, files, key });
}
for (const { floor, files, key } of todo) {
    const start = Date.now(), names = aboveFiles(floor);
    let timer, stuck;
    const late = new Promise((_, no) => { stuck = () => no(new Error(`floor ${floor}: nothing drawn for ${STUCK_MS / 60000} minutes`)); });
    const alive = () => { clearTimeout(timer); timer = setTimeout(stuck, STUCK_MS); };
    const drawing = withPage(page => page.evaluate(f => window.renderFloor(f), files), m => {
        if (/^page error/.test(m)) return console.error(`floor ${floor}: ${m}`);
        if (!/^\w+ \d+ s$/.test(m)) return;
        alive();
        console.log(`FLOWS_PROGRESS ${JSON.stringify({ summary: `floor ${floor}: ${m}` })}`);
    });
    alive();
    const { about, color, light } = await Promise.race([drawing, late]).finally(() => clearTimeout(timer));
    await house.publish(floor, { [names.about]: Buffer.from(JSON.stringify({ key, made_by, ...about })), [names.color]: Buffer.from(color, 'base64'), [names.light]: Buffer.from(light, 'base64') });
    done.push({ floor, seconds: Math.round((Date.now() - start) / 1000) });
}
const summary = done.length ? `drew floor ${done.map(d => `${d.floor} (${d.seconds} s)`).join(', ')}` : 'every floor was up to date';
console.log(`FLOWS_RESULT ${JSON.stringify({ status: 'ok', summary, output: { drawn: done, up_to_date: kept } })}`);
process.exit(0);
