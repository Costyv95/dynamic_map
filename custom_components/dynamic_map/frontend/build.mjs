// Builds what a host loads: the card in one file and the editor panel in another, each complete on
// its own (98 separate modules cost a tablet 2-3 s, one file ~0.1 s, #7662).
//
//   node build.mjs OUT_DIR [VERSION] [--page]
//
// scratch/deploy.sh runs it for Home Assistant, Portal's sync_dynamic_map.sh for its copy of the
// card, and house_app/deploy.sh with --page, which adds the house app's own page (page/). The sources also run unbuilt (tests, scratch/browser_check).
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'rolldown';

export const ENTRIES = ['custom-svg-map.js', 'dynamic-map-panel.js'];
const STATIC = ['editor.css', 'polybool.min.js', 'object_kinds.json'];   // the panel loads the first two by URL, objects.py reads the last
const PAGE_ENTRIES = ['page.js', 'scan.js'];
const PAGE_HTML = ['index.html', 'scan.html'];
const PAGE_STATIC = ['manifest.webmanifest', 'icon.svg'];
const here = fileURLToPath(new URL('.', import.meta.url));

export async function buildFrontend(outDir, version = 'dev', { page = false } = {}) {
    mkdirSync(outDir, { recursive: true });
    for (const entry of page ? [...ENTRIES, ...PAGE_ENTRIES] : ENTRIES) {
        await build({
            input: join(here, PAGE_ENTRIES.includes(entry) ? 'page' : '', entry),
            logLevel: 'warn',
            output: { file: join(outDir, entry), format: 'esm', codeSplitting: false, minify: true, postBanner: `/* dynamic_map ${version} */` },
        });
    }
    for (const name of STATIC) copyFileSync(join(here, name), join(outDir, name));
    if (!page) return;
    for (const name of PAGE_STATIC) copyFileSync(join(here, 'page', name), join(outDir, name));
    for (const name of PAGE_HTML) {
        const html = readFileSync(join(here, 'page', name), 'utf8');
        writeFileSync(join(outDir, name), html.replaceAll('?v=VERSION', `?v=${version}`));
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const page = process.argv.includes('--page');
    const [outDir, version] = process.argv.slice(2).filter(a => a !== '--page');
    if (!outDir) { console.error('usage: node build.mjs OUT_DIR [VERSION]'); process.exit(2); }
    await buildFrontend(outDir, version, { page });
}
