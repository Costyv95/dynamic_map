// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFrontend, ENTRIES } from '../build.mjs';

describe('the built frontend (#7662)', () => {
    let dir;
    beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'dm-build-')); await buildFrontend(dir, '1.2.3-abc'); }, 180000);
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('is the entries and the files that are read by name, nothing else', () => {
        expect(readdirSync(dir).sort()).toEqual([...ENTRIES, 'editor.css', 'object_kinds.json', 'polybool.min.js'].sort());
    });

    it('adds the app\'s page only when asked, naming its files by version', async () => {
        const out = join(dir, 'app');
        await buildFrontend(out, '1.2.3-abc', { page: true });
        const html = readFileSync(join(out, 'index.html'), 'utf8');
        for (const [, name] of html.matchAll(/\/app\/([\w.-]+)/g)) expect(readdirSync(out)).toContain(name);
        expect(html).toContain('/app/page.js?v=1.2.3-abc');
        rmSync(out, { recursive: true });
    }, 180000);

    it('needs no other module and says its version', () => {
        for (const entry of ENTRIES) {
            const code = readFileSync(join(dir, entry), 'utf8');
            expect(code.startsWith('/* dynamic_map 1.2.3-abc */')).toBe(true);
            expect(code).not.toMatch(/(^|[;}])\s*import\s*[\w{*'"]|\bimport\(\s*['"`]/m);   // the editor's own file is named by the host
        }
        expect(readFileSync(join(dir, 'custom-svg-map.js'), 'utf8')).toContain('custom-svg-map');
    });
});
