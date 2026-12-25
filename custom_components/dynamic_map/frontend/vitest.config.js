import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  // render/ runs in a page that serves these names (render/browser.mjs).
  resolve: { alias: [
    { find: /^\/fe\//, replacement: here },
    { find: /^three\/addons\//, replacement: `${here}node_modules/three/examples/jsm/` },
    { find: /^three$/, replacement: `${here}node_modules/three/build/three.module.js` },
  ] },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.js'],
    // Tests that import the whole card took over 5-10 s when the host was loaded
    // (load 56 on 24 cores), failing the lander's pre-merge check (#1537).
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
