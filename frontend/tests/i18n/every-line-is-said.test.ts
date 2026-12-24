// @vitest-environment node
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');
/** A line where a table holds it, `'ui.resume': `. The first arm of `on ? 'a.b' : 'a.c'` has a space before its colon. */
const HELD = /'([a-z][\w-]*\.[^'\n]+)': /g;
/** Nobody asks for these two: they go from strings.ts and zhStrings.ts, and from here. */
const LEAVING = ['ui.equip', 'ui.level_short'];

// That every line the game asks for is there, its type says (i18n.ts `Line`). That every line is asked for, no type can.
it('no line of text is written for nobody', () => {
  const files = globSync('src/**/*.{ts,tsx}', { cwd: root }).filter((f) => !f.includes('.test.')).map((f) => readFileSync(join(root, f), 'utf8'));
  const held = new Set(files.flatMap((text) => [...text.matchAll(HELD)].map((m) => m[1]!)));
  expect(held.size, 'the tables were not read').toBeGreaterThan(1500);

  const code = files.map((text) => text.replace(/\/\*[\s\S]*?\*\/|(?<![:'"`\w])\/\/.*$/gm, '').replace(HELD, '')).join('\n');
  const said = new Set([...code.matchAll(/(['"`])([^'"`\n$]*)\1/g)].map((m) => m[2]!));
  // `mission.${id}.title` asks for every line of that shape, and 'act.' + what for every one that begins so.
  const made = [...code.matchAll(/`([a-z][\w-]*\.[^`\n]*\$\{[^`\n]*|\$\{[^{}`\n]+\}(?:\.[a-z]\w*)+)`/g)]
    .map((m) => new RegExp(`^${m[1]!.split(/\$\{[^}]*\}+/).map((part) => part.replaceAll('.', '\\.')).join('.+')}$`));
  const begun = [...said].filter((text) => /^[a-z][\w-]*\.([\w-]+\.)*$/.test(text));

  expect([...held].filter((key) => !said.has(key) && !LEAVING.includes(key) && !begun.some((b) => key.startsWith(b)) && !made.some((m) => m.test(key)))).toEqual([]);
});
