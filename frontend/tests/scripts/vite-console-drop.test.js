import { describe, it, expect } from 'vitest';
import config from '../../vite.config.js';

// THE CONSOLE DROP MUST NOT REACH THE DEV SERVER.
//
// A transform-level drop applies to the dev server's transform as well as the production build, so it deletes every
// console call out of the modules `vite dev` serves, and the dev server is what almost every instrument in this repo
// drives. The drop belongs to the build's minifier (`build.rolldownOptions.output.minify.compress`, and the same under
// `worker.rolldownOptions` for the worker bundles), which the config sets for a build only.
//
// MEASURED 2026-08-12 against a running dev server on :4245, before the fix:
//   curl /src/ui/ErrorBoundary.jsx  ->  11,888 bytes, ZERO occurrences of `console.error`
//   curl /src/MenuSystem.jsx        ->  ZERO occurrences of `console.warn`
// After: 1 and 1, at 12,018 bytes. Production still drops them — a fresh build contains zero
// `console.*` from app source (the single survivor is inside the r3f vendor chunk); scripts/ci/bundle-budget.mjs
// counts them in the built chunks.
//
// What had been silently blind: every probe's `page.on('console')` crash filter (they run against the
// DEV server), the console-error collectors in height-fog-instancing.spec.js and perf-siege.spec.js,
// and the ErrorBoundary's own crash log. Every one of them reports PASS by finding no errors, over a
// stream that the build config had emptied. That is this repo's signature defect — an instrument
// reporting clean over input it never received — installed at the toolchain level.
//
// This asserts the CONFIG, which is where the decision lives. The end-to-end proof is a live fetch and
// deliberately does not live in this suite: a network assertion inside the offline unit run would go red
// from weather rather than from a defect.
const resolve = (command) => config({ command, mode: command === 'build' ? 'production' : 'development' });
const compressOf = (command, side = 'build') => resolve(command)[side]?.rolldownOptions?.output?.minify?.compress;
const dropOf = (command, side) => {
  const c = compressOf(command, side);
  return [c?.dropConsole && 'console', c?.dropDebugger && 'debugger'].filter(Boolean);
};

describe('the vite config drops console in production only', () => {
  it('is a FUNCTION of the command, which is the only way to distinguish the two', () => {
    // A plain-object config cannot express this at all, so the shape is itself part of the fix.
    expect(typeof config, 'vite.config.js exports a static object — dev and build cannot differ').toBe('function');
  });

  it('drops console and debugger for a production BUILD', () => {
    const drop = dropOf('build');
    expect(drop, 'console survives into the shipped bundle').toContain('console');
    expect(drop, 'debugger statements survive into the shipped bundle').toContain('debugger');
  });

  it('drops NOTHING when serving, so the harnesses can see the console', () => {
    const drop = dropOf('serve');
    expect(drop, 'the dev server is stripping console again — every console-reading probe goes silently blind').toEqual([]);
  });

  it('the two branches genuinely differ — otherwise one of the assertions above is decorative', () => {
    expect(dropOf('build')).not.toEqual(dropOf('serve'));
  });

  it('the worker bundles drop the same, for a build only', () => {
    expect(dropOf('build', 'worker'), 'console survives into the shipped terrain and AI workers').toEqual(['console', 'debugger']);
    expect(dropOf('serve', 'worker')).toEqual([]);
  });

  it('no transform-level esbuild drop is configured, which would reach the dev server', () => {
    for (const command of ['build', 'serve']) {
      expect(resolve(command).esbuild?.drop, `${command}: esbuild.drop is back`).toBeUndefined();
    }
  });

  it('the rest of the config survives being a function (build output is still configured)', () => {
    // Converting an object config to a function is an easy place to drop half the file on the floor.
    const built = resolve('build');
    expect(built.build?.outDir, 'the build output directory went missing in the conversion').toBe('build');
    expect(built.plugins?.length, 'the react plugin went missing in the conversion').toBeGreaterThan(0);
    expect(built.build?.rolldownOptions?.output?.codeSplitting?.groups?.map((g) => g.name),
      'the vendor split went missing — the vendor chunks would collapse into the app entry').toEqual(['rapier', 'three', 'r3f']);
  });
});
