// @vitest-environment node
import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');

// A browser spec or a tool that loads a module by its address asks the dev server for that exact file. When the file moves to
// TypeScript the server still answers the old address, with a second copy of the module that the game does not run.
it('every source address in the specs and the tools is a file', () => {
  const gone = globSync('{tests,scripts}/**/*.{js,jsx,mjs,ts,tsx,html}', { cwd: root }).flatMap((file) =>
    [...readFileSync(join(root, file), 'utf8').matchAll(/['"`](\/src\/[\w./-]+\.[jt]sx?)['"`]/g)]
      .filter(([, address]) => !existsSync(join(root, address)))
      .map(([, address]) => `${file} loads ${address}`));
  expect(gone).toEqual([]);
});
