import { defineConfig } from '@playwright/test';
import { softCard } from './tests/_support/softCard.js';

// THE SUITE DRAWS ITS CANVAS AT PIXEL RATIO 0.5: tests/e2e/_fixtures.js writes a cap on each page before it loads and GameScene hands R3F
// `e2eDpr(itsOwnDpr)` (src/devtest/e2eDpr.js). Viewport, CSS layout, HUD and every DOM coordinate are unchanged; only the drawing buffer shrinks.
// quality-tiers opts out with `test.use({ e2eDprCap: null })`, since the ratio is what it reads; smoke asserts the cap took.

// Runs on the build players get plus the test bridge (window.__craftyTest, window.useGameStore), which their build leaves
// out: `vite build --mode e2e` (vite.config.js).
// E2E_GPU=1: draw on the machine's own card (GitHub's macOS runners have one). Elsewhere the processor plays the card, and nothing is drawn
// (tests/_support/softCard.js, _fixtures.js).
const GPU = process.env.E2E_GPU === '1';
const DEV = process.env.E2E_DEV === '1';
const SOFT = softCard();
const PORT = 4179; // dedicated port, outside the probe block in scripts/visual/_serve.mjs (vite dev default 3000)
const URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.js',
  fullyParallel: false, // one vite dev + shared in-page game state -> serialize
  workers: Number(process.env.E2E_WORKERS || 1),
  retries: process.env.CI ? 2 : 0,
  // The json report is what the guard and the shards read (scripts/ci/guard.mjs, full-suite.mjs).
  reporter: process.env.CI
    ? [['github'], ['list'], ['json', { outputFile: 'test-results/results.json' }]]
    : 'list',
  // The helpers in tests/e2e/_boot.js may legally wait 75 s (the bridge, then the world), so a shorter budget would end a
  // slow boot with no name for what was slow. A spec that does more sets its own.
  timeout: 120000,
  expect: { timeout: 15000 },
  use: {
    actionTimeout: 30000, // a click on something that never comes says so in half a minute, not when the whole test runs out
    baseURL: URL,
    browserName: 'chromium',
    channel: 'chromium', // the headless shell has no WebGPU
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      ...(GPU ? {} : { env: SOFT.env }),
      // --expose-gc: a spec that watches the page's memory sweeps it first, so what it reads is what is held.
      args: [...(GPU ? ['--no-sandbox', '--disable-setuid-sandbox', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] : SOFT.args), '--js-flags=--expose-gc',
        // GitHub's Macs answer no mDNS name, which is all two browsers there would otherwise know of each other (coop.yml).
        ...(GPU ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [])],
    },
  },
  webServer: {
    // The build players get, plus the test bridge (vite.config.js, mode e2e; about four seconds). E2E_DEV=1 serves the
    // source from the dev server instead.
    command: DEV ? `npx vite --port ${PORT} --strictPort --no-open` : `npx vite build --mode e2e --logLevel warn && npx vite preview --mode e2e --outDir build-e2e --port ${PORT} --strictPort --no-open`,
    url: URL,
    reuseExistingServer: !process.env.CI || !!process.env.E2E_SERVED, // scripts/ci/full-suite.mjs serves one for all its runs
    timeout: 120000,
  },
});
