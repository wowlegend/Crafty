import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium, defineConfig } from '@playwright/test';

// THE SUITE DRAWS ITS CANVASES AT PIXEL RATIO 0.5. ci.yml's groups run on a software rasteriser, where a frame costs per
// pixel drawn; tests/e2e/_fixtures.js writes a cap on each page before it loads and both R3F canvases (GameScene,
// TitleDiorama) hand R3F `e2eDpr(theirOwnDpr)` (src/devtest/e2eDpr.js). Viewport, CSS layout, HUD and every DOM coordinate
// are unchanged; only the GL drawing buffer shrinks. It halved the suite's time. quality-tiers opts out with
// `test.use({ e2eDprCap: null })`, since the ratio is what it reads; smoke asserts the cap took. A 640x400 viewport was
// measured instead and rejected: no faster, and it changed what a spec with its own viewport or a picture sees.

// Runs on the build players get plus the test bridge (window.__craftyTest, window.useGameStore), which their build leaves
// out: `vite build --mode e2e` (vite.config.js). Headless WebGL via swiftshader.
// E2E_GPU=1: draw on the machine's own GPU (GitHub's macOS runners have one) in new headless Chromium through ANGLE's
// Metal backend. The headless shell, which Playwright runs otherwise, always falls back to SwiftShader.
const GPU = process.env.E2E_GPU === '1';
const DEV = process.env.E2E_DEV === '1';
// Where Playwright has no browser of its own (a cloud session), the one scripts/visual/local-eyes.mjs unpacked.
const eyes = join(homedir(), '.cache/crafty-eyes/158.0.1/chromium');
const EYES = !GPU && !existsSync(chromium.executablePath()) && existsSync(eyes) ? { executablePath: eyes, env: { ...process.env, LD_LIBRARY_PATH: dirname(eyes) } } : {};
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
    ...(GPU ? { channel: 'chromium' } : {}),
    viewport: { width: 1280, height: 800 },
    trace: process.env.E2E_TRY === 'notrace' ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      ...EYES,
      // software WebGL so it renders deterministically headless without a GPU.
      // --expose-gc lets the perf-probe force a full GC around its sampling window so the heap
      // delta is a RETAINED-growth (leak) signal rather than allocation-since-last-scavenge noise.
      args: ['--no-sandbox', '--disable-setuid-sandbox', ...(GPU ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--js-flags=--expose-gc',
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
