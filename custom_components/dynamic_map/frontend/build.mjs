// Builds what a host loads: the card in one file and the editor panel in another, each complete on
// its own (98 separate modules cost a tablet 2-3 s, one file ~0.1 s, #7662).
//
//   node build.mjs OUT_DIR [VERSION]
//
// scratch/deploy.sh runs it for Home Assistant, Portal's sync_dynamic_map.sh for its copy of the
// card. The sources also run unbuilt (tests, scratch/browser_check).
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'rolldown';

export const ENTRIES = ['custom-svg-map.js', 'dynamic-map-panel.js'];
const STATIC = ['editor.css', 'polybool.min.js'];   // the panel loads these by URL
const here = fileURLToPath(new URL('.', import.meta.url));

export async function buildFrontend(outDir, version = 'dev') {
    mkdirSync(outDir, { recursive: true });
    for (const entry of ENTRIES) {
        await build({
            input: join(here, entry),
            logLevel: 'warn',
            output: { file: join(outDir, entry), format: 'esm', codeSplitting: false, minify: true, postBanner: `/* dynamic_map ${version} */` },
        });
    }
    for (const name of STATIC) copyFileSync(join(here, name), join(outDir, name));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const [outDir, version] = process.argv.slice(2);
    if (!outDir) { console.error('usage: node build.mjs OUT_DIR [VERSION]'); process.exit(2); }
    await buildFrontend(outDir, version);
}
