#!/usr/bin/env node
/**
 * The game is layers (.claude/rules/structure.md), and an import goes down or sideways, never up: what is below then loads, is tested
 * and is changed without what is above it. This fails on an import that goes up, but for as many of each kind as there were on 23 Dec
 * 2026 (KNOWN): those are left to be cut, and lower the number when you cut one. Part of `npm run lint`.
 */
import { readFileSync, globSync } from 'node:fs';
import { dirname, normalize, join } from 'node:path';

const LAYERS = [
  'types data theme i18n utils',
  'game combat ecs',
  'store',
  'input audio motion world sea render net ui/primitives',
  'player fight dragon arms powers missions night creatures quests drops scatter ship travel fishing pets systems speedTest vigil dance book shop',
  'ui net/ui',
  'open App GameScene index startGame robotEyes',
].map((folders) => folders.split(' '));
/** Threads of their own, the tests' bridge, the service worker, and the list of doors: anyone may ask, and they may ask anyone. */
const OUTSIDE = new Set(['devtest', 'workers', 'pwa', 'GameMethods']);
/** How many go up, from > to. Never raise one. */
export const KNOWN = {
  'world > missions': 9, 'world > creatures': 1, 'world > travel': 2, 'store > world': 14, 'store > fight': 1,
  'store > powers': 4, 'store > travel': 1, 'store > fishing': 1, 'store > pets': 1, 'store > missions': 1, 'store > net': 2,
  'speedTest > ui': 1, 'sea > missions': 4, 'sea > ship': 1, 'render > ui': 1, 'render > fight': 4, 'render > missions': 2,
  'render > night': 2, 'render > systems': 1, 'render > travel': 1, 'render > fishing': 1, 'quests > ui': 1, 'net > fight': 3,
  'net > travel': 2, 'net > missions': 1, 'net > net/ui': 2, 'missions > ui': 3, 'input > arms': 1, 'input > ui': 3,
  'input > night': 1, 'i18n > game': 3, 'i18n > store': 1, 'i18n > world': 1, 'game > net': 8, 'game > render': 4, 'game > store': 4,
  'game > world': 5, 'game > input': 3, 'data > game': 1, 'data > world': 1, 'audio > fight': 1, 'arms > ui': 2,
};

const homeOf = (file) => {
  const [a, b] = file.replace(/\.[jt]sx?$/, '').split('/');
  const two = `${a}/${b}`;
  return LAYERS.some((l) => l.includes(two)) ? two : a;
};
const levelOf = (home) => LAYERS.findIndex((l) => l.includes(home));

/** PURE. The imports of values that go up, in files as [path under src/, text]: { 'from > to': ['a.ts asks b.ts'] }. `loose` are the files in no layer. */
export function goingUp(files) {
  const up = {}, loose = new Set();
  for (const [file, text] of files) {
    const from = homeOf(file);
    if (OUTSIDE.has(from)) continue;
    if (levelOf(from) < 0) { loose.add(file); continue; }
    for (const [, what, spec] of text.matchAll(/^(?:import|export)\s+(?!type\b)([^;]*?)\sfrom\s+'(\.[^'?]+)'/gm)) {
      if (/^\{[^}]*\}$/.test(what) && what.slice(1, -1).split(',').every((n) => !n.trim() || /^\s*type\s/.test(n))) continue;
      const to = homeOf(normalize(join(dirname(file), spec)));
      if (OUTSIDE.has(to) || levelOf(to) <= levelOf(from)) continue;
      (up[`${from} > ${to}`] ??= []).push(`${file} asks ${normalize(join(dirname(file), spec))}`);
    }
  }
  return { up, loose: [...loose] };
}

if (import.meta.main) {
  const src = new URL('../../src/', import.meta.url).pathname;
  const files = globSync('**/*.{ts,tsx}', { cwd: src }).filter((f) => !/\.test\.|\.d\.ts$/.test(f)).map((f) => [f, readFileSync(src + f, 'utf8')]);
  const { up, loose } = goingUp(files);
  let bad = 0;
  for (const f of loose) { bad++; console.error(`src/${f} is in no layer: put it in a folder of LAYERS in scripts/dev/layers.mjs, or name its folder there (.claude/rules/structure.md says what each layer is)`); }
  for (const [pair, asks] of Object.entries(up)) {
    const known = KNOWN[pair] ?? 0;
    if (asks.length <= known) continue;
    bad++;
    console.error(`${pair} goes up (${asks.length}, where ${known} were known). Let the caller hand it in, ask for it by name through GameMethods, or move what both need down:\n  ${asks.join('\n  ')}`);
  }
  if (bad) process.exit(1);
}
