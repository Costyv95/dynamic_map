/** A headless browser on render/, the card's sources (/fe/) and three.js (/three/); nothing listens on a port. */
import { existsSync, globSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = fileURLToPath(new URL('.', import.meta.url));
const ORIGIN = 'http://render.invalid';
const ROOTS = { '/three/': join(here, 'node_modules/three/'), '/fe/': join(here, '../custom_components/dynamic_map/frontend/'), '/': here };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

function findChrome() {
    const found = globSync(join(homedir(), '.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell')).sort();
    if (!process.env.CHROME && !found.length) throw new Error('No Chrome: set CHROME, or run `npx playwright-core install chromium-headless-shell`');
    return process.env.CHROME || found.at(-1);
}

/** Opens the page, hands it to `use`, and closes the browser whatever happens. */
export async function withPage(use, log = () => {}) {
    const browser = await chromium.launch({ executablePath: findChrome(), args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    try {
        const page = await browser.newPage();
        page.on('pageerror', e => log(`page error: ${e.message}`));
        page.on('console', m => log(m.text()));
        await page.route(`${ORIGIN}/**`, route => {
            const path = new URL(route.request().url()).pathname, root = Object.keys(ROOTS).find(r => path.startsWith(r));
            const file = join(ROOTS[root], path.slice(root.length));
            if (!existsSync(file)) return route.fulfill({ status: 404 });
            return route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] || 'application/octet-stream' });
        });
        await page.goto(`${ORIGIN}/page.html`);
        await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
        return await use(page);
    } finally {
        await browser.close();
    }
}
