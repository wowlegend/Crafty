import { defineConfig, configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // plugin-react supplies the automatic JSX runtime under test (mirrors vite.config.js); without it the
  // transform throws "React is not defined" in .jsx tests. No `include`: plugin-react 6 turns it into Oxc's
  // refresh filter, and the glob form sent .json imports through the JS parser (a PARSE_ERROR on every fixture).
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{js,jsx,ts,tsx}', 'src/**/*.test.{js,jsx,ts,tsx}'],
    // tests/e2e/** are Playwright specs (*.spec.js, import @playwright/test) — never run by vitest
    exclude: [...configDefaults.exclude, 'tests/e2e/**'],
    testTimeout: 20000,
    // The zh-CN table is loaded before every file, as it is in the game a moment after the flip (the file says why).
    setupFiles: ['tests/_support/zhStrings.setup.js'],
    // `npm run coverage` says which files of src/ no test runs at all. Whether a test would notice a bug there is
    // `npm run plant` (scripts/dev/plant.mjs).
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.{js,jsx,ts,tsx}'],
      exclude: ['src/**/*.test.*', 'src/**/*.d.ts', 'src/**/__mocks__/**'],
    },
  },
});
