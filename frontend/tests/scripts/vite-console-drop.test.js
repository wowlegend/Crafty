import { describe, it, expect } from 'vitest';
import config from '../../vite.config.js';

// The console is dropped by the build's minifier, for a build only. A drop in the config's transform would empty the modules `vite dev` serves too, and every
// probe that listens to the page's console would find it clean.
const resolve = (command) => config({ command, mode: command === 'build' ? 'production' : 'development' });
const compressOf = (command, side = 'build') => resolve(command)[side]?.rolldownOptions?.output?.minify?.compress;
const dropOf = (command, side) => {
  const c = compressOf(command, side);
  return [c?.dropConsole && 'console', c?.dropDebugger && 'debugger'].filter(Boolean);
};

describe('the vite config drops console in production only', () => {
  it('drops console and debugger for a production BUILD', () => {
    const drop = dropOf('build');
    expect(drop, 'console survives into the shipped bundle').toContain('console');
    expect(drop, 'debugger statements survive into the shipped bundle').toContain('debugger');
  });

  it('drops NOTHING when serving, so the harnesses can see the console', () => {
    const drop = dropOf('serve');
    expect(drop, 'the dev server is stripping console again — every console-reading probe goes silently blind').toEqual([]);
  });

  it('the worker bundles drop the same, for a build only', () => {
    expect(dropOf('build', 'worker'), 'console survives into the shipped terrain and AI workers').toEqual(['console', 'debugger']);
    expect(dropOf('serve', 'worker')).toEqual([]);
  });

  it('the rest of the config survives being a function (build output is still configured)', () => {
    // Converting an object config to a function is an easy place to drop half the file on the floor.
    const built = resolve('build');
    expect(built.build?.outDir, 'the build output directory went missing in the conversion').toBe('build');
    expect(built.plugins?.length, 'the react plugin went missing in the conversion').toBeGreaterThan(0);
    expect(built.build?.rolldownOptions?.output?.codeSplitting?.groups?.map((g) => g.name),
      'the vendor split went missing — the vendor chunks would collapse into the app entry').toEqual(['react', 'rapier', 'three', 'three.webgpu', 'r3f']);
  });
});
