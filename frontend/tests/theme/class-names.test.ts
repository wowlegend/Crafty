// @vitest-environment node
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import { parseAst } from 'vite';
import { expect, it } from 'vitest';
import config from '../../tailwind.config.cjs';
import { CSS_VAR_MAP } from '../../src/theme/cssVars.ts';

const root = join(import.meta.dirname, '../..');
type Node = { type: string; [k: string]: unknown };
const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && typeof (v as Node).type === 'string';
const inside = (n: Node) => Object.values(n).flatMap((v) => (Array.isArray(v) ? v : [v])).filter(isNode);

/** The whole class names written under `n`: a template's piece that a value joins on to is no name yet, and what is compared is none. */
function names(n: Node): string[] {
  if (n.type === 'Literal') return typeof n.value === 'string' ? n.value.split(/\s+/) : [];
  if (n.type === 'TemplateLiteral') {
    const quasis = n.quasis as { value: { cooked: string } }[];
    return [...quasis.flatMap(({ value: { cooked } }, i) => cooked.split(/\s+/)
      .filter((_, k, all) => !(k === 0 && i > 0) && !(k === all.length - 1 && i < quasis.length - 1))), ...(n.expressions as Node[]).flatMap(names)];
  }
  if (n.type === 'ConditionalExpression') return [n.consequent, n.alternate].filter(isNode).flatMap(names);
  if (n.type === 'BinaryExpression' && n.operator !== '+' || n.type === 'CallExpression' && isNode(n.callee) && n.callee.type === 'Identifier' && n.callee.name !== 'cn') return [];
  return inside(n).flatMap(names);
}
const worn = (n: Node): string[] => (n.type === 'JSXAttribute' && /^className$/.test(String((n.name as Node).name)) && isNode(n.value) ? names(n.value) : inside(n).flatMap(worn));

// A class that no style sheet has and Tailwind does not know fails in silence: the page is there, and looks like nothing.
it('every class a screen wears has a style', async () => {
  const at = new Map<string, string>();
  for (const file of globSync('src/**/*.{tsx,jsx}', { cwd: root }).filter((f) => !f.includes('.test.')))
    for (const name of worn(parseAst(readFileSync(join(root, file), 'utf8'), { lang: 'tsx' }) as unknown as Node)) if (name) at.set(name, file);
  expect(at.size, 'the classes were not read').toBeGreaterThan(300);
  const own = globSync('src/**/*.css', { cwd: root }).map((f) => readFileSync(join(root, f), 'utf8')).join('\n');
  const { css } = await postcss([tailwind({ ...config, content: [{ raw: [...at.keys()].join(' '), extension: 'html' }] })])
    .process('@tailwind components; @tailwind utilities;', { from: undefined });
  const styled = new Set([...`${own}\n${css}`.matchAll(/\.((?:\\[0-9a-f]{2,6} |\\.|[\w-])+)/g)]
    .map(([, name]) => name!.replace(/\\([0-9a-f]{2,6}) /g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16))).replace(/\\/g, '')));
  expect([...at].filter(([name]) => !styled.has(name) && name !== 'group' && name !== 'peer').map(([name, file]) => `${file}: ${name}`)).toEqual([]);
});

// Nor does a colour nobody wrote: what is painted with it is painted with nothing.
it('every colour a sheet or a screen reads is written', () => {
  const read = globSync('src/**/*.{css,ts,tsx}', { cwd: root }).flatMap((f) => [...readFileSync(join(root, f), 'utf8').matchAll(/var\((--ui-[\w-]+)\)/g)].map((m) => `${m[1]}`));
  expect(read.length).toBeGreaterThan(300);
  expect([...new Set(read)].filter((name) => !(name in CSS_VAR_MAP))).toEqual([]);
});
