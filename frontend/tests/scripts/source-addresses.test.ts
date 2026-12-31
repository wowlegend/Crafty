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
  expect(seen.size).toBeGreaterThan(20);
  expect(gone).toEqual([]);
});

// A rule is shown to whoever edits a file its `paths:` name. One that names a file that has moved is shown to nobody.
it('every path a rule is for is there', () => {
  const repo = join(root, '..');
  const rules = globSync('.claude/rules/*.md', { cwd: repo });
  const gone = rules.flatMap((rule) => [...(readFileSync(join(repo, rule), 'utf8').split(/^---$/m)[1] ?? '').matchAll(/^\s+- "(.+)"$/gm)]
    .filter(([, path]) => !globSync(path, { cwd: repo }).length)
    .map(([, path]) => `${rule} is for ${path}`));
  expect(rules.length).toBeGreaterThan(4);
  expect(gone).toEqual([]);
});

// The page of what is kept has one way to write to somebody, and the game's new name went into that address too.
it('every link of the pages beside the game is an address', () => {
  const links = globSync('{public/**/*.{html,md},index.html}', { cwd: root }).flatMap((file) =>
    [...readFileSync(join(root, file), 'utf8').matchAll(/href="([^"]*)"|\]\((http[^)]*)\)/g)].map(([, href, md]) => `${file}: ${href ?? md}`));
  expect(links.length).toBeGreaterThan(5);
  expect(links.filter((l) => /\s/.test(l.slice(l.indexOf(': ') + 2)))).toEqual([]);
});
