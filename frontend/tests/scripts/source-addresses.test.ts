// @vitest-environment node
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');

// A browser spec or a tool that loads a module by its address asks the server for that exact file. When the file moves to
// TypeScript the dev server still answers the old address, with a second copy of the module that the game does not run.
it('every source address in the specs and the tools is a file', () => {
  const gone = globSync('{tests,scripts}/**/*.{js,jsx,mjs,ts,tsx,html}', { cwd: root }).flatMap((file) =>
    [...readFileSync(join(root, file), 'utf8').matchAll(/['"`](\/src\/[\w./-]+\.[jt]sx?)['"`]/g)]
      .filter(([, address]) => !existsSync(join(root, address)))
      .map(([, address]) => `${file} loads ${address}`));
  expect(gone).toEqual([]);
});

// Vite finds x.ts behind `./x.js`; plain Node, which runs the tools, does not.
it('whatever a tool imports from the game, Node finds', () => {
  const gone: string[] = [];
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!existsSync(file)) return;
    for (const [, to] of readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\s(?!type\s)(?:[^'";]*?\sfrom\s*)?['"](\.[^'"]+)['"]/gm)) {
      const next = join(dirname(file), to);
      if (!existsSync(next)) gone.push(`${relative(root, file)} imports ${to}`);
      else if (/\.(m?js|ts)$/.test(next)) visit(next);
    }
  };
  for (const tool of globSync('scripts/**/*.mjs', { cwd: root })) visit(join(root, tool));
  expect(seen.size).toBeGreaterThan(100);
  expect(gone).toEqual([]);
});
