#!/usr/bin/env node
/**
 * run.mjs: is anything missing from the picture? It draws the game's own scenes (scenes.tsx) by its own WebGPU renderer, with
 * no browser and no graphics card (scripts/dev/draw.mjs), and says which is broken and how:
 *   a shader that does not compile, or a model or a picture that does not load;
 *   a part that is not there: what the picture must hold is taken away in turn, and the picture has to change;
 *   a picture gone black, white or one flat colour;
 *   a mission that has no picture here.
 *   something new in the world that the speed test (src/speedTest/card.ts) has in none of its parts.
 * Whether it is beautiful is for an eye: the pictures are left in `--out` to be looked at.
 *   node tests/pictures/run.mjs [name ...] [--out dir] [--measure] [--third 1|2|3]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { PARTS } from '../../src/speedTest/card.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const the = (share, names) => Object.fromEntries(names.map((n) => [`the ${n}`, share]));
const THINGS = /^(arm|sword|wand|building|crate|hand|landmark)/, CREATURES = /^(creature|form|pet)/;
/** A mission has a picture of its name here, or nobody looks whether its place is drawn. */
const missions = () => readdirSync(`${here}../../src/missions`).filter((f) => existsSync(`${here}../../src/missions/${f}/run.ts`));
const models = () => readdirSync(`${here}../../src/render/models`).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));

/**
 * Each picture (scenes.tsx) and what it must hold, by the least share of it that changes when that is taken away. A share is
 * about a tenth of what it is today (`--measure` tells), and each part is asked for where it fills the view: the look and the
 * land change daily and may, and what is not drawn at all fills nothing. `night` pictures may be dark; `plain` ones go
 * without the bloom and the grade, which is quicker. Flowers and trunks are asked for in the wood alone:
 * the meadow's shimmer hides so few as the others show, there or not. One is `packed`, its models' pictures as the card packs them in the game
 * (render/packPictures.ts), which takes a processor seconds a model: packing all of them, this took eleven minutes and not four.
 */
const PICTURES = {
  morning: { holds: { sky: 0.03, land: 0.002, sward: 0.04, village: 0.003 } },
  low: { holds: { sky: 0.03, sward: 0.05, forest: 0.001 } },
  painted: { holds: { sky: 0.03, land: 0.03, grass: 0.013, forest: 0.013 } },
  wood: { holds: { sky: 0.005, sward: 0.04, cover: 0.001, trees: 0.0015 } },
  night: { holds: { sky: 0.02, sward: 0.06 }, night: true },
  shore: { holds: { sunlight: 0.1, sky: 0.03, land: 0.02, water: 0.02, 'far-land': 0.01 } },
  bell: { holds: { mission: 0.03 } },
  mirror: { holds: { mission: 0.04 } },
  tower: { holds: { sky: 0.02, mission: 0.006 } },
  pup: { holds: { land: 0.02, mission: 0.03 } },
  mouth: { holds: { cave: 0.0006 } },
  hall: { holds: { ore: 0.001, mob: 0.0005 }, night: true },
  maps: { holds: { land: 0.015, captain: 0.003, dock: 0.0005, ship: 0.002 } }, // the ship's wake alone is 0.0013
  pirates: { holds: the(0.002, ['tavern', 'wreck', 'ghost ship', 'serpent']), plain: true },
  giant: { holds: { giant: 0.03 }, plain: true },
  lanterns: { holds: { sky: 0.03, mission: 0.03 } },
  rift: { holds: { sky: 0.02, mission: 0.02 }, night: true },
  things: { holds: the(0.0001, models().filter((n) => THINGS.test(n))), plain: true },
  creatures: { holds: the(0.0001, models().filter((n) => CREATURES.test(n))), plain: true },
  people: { holds: the(0.0001, models().filter((n) => !THINGS.test(n) && !CREATURES.test(n))), plain: true },
  cast: { holds: the(0.0003, ['pig', 'cow', 'zombie', 'skeleton', 'spider', 'villager', 'skitterling', 'duskhound', 'moss_brute', 'emberhusk']), plain: true },
  dragon: { holds: the(0.005, ['dragon']), packed: true },
};

/** What is drawn in the world and belongs to no part of the speed test by its name, nor by the name of what it stands in. Models alone stand on the drawing
 *  tool's own ground, and are not asked. */
function inNoPart(scene) {
  const parts = Object.values(PARTS).filter((names) => names instanceof RegExp), found = new Set();
  const look = (o, inside) => {
    if (parts.some((names) => names.test(o.name))) return;
    const is = [inside, o.name].filter(Boolean).join('/');
    if (o.isMesh || o.isPoints || o.isLine || o.isSprite) found.add(is || `a nameless ${o.material?.name || o.type}`);
    for (const c of o.children) look(c, is);
  };
  look(scene, '');
  return [...found];
}

/** What is wrong with a drawn picture, in words, and what was measured to say so. */
function judge({ px, seen, broken, scene }, { holds, night, plain, packed }) {
  const found = broken.map((b) => b.split('\n')[0].slice(0, 200));
  if (!plain && !packed) found.push(...inNoPart(scene).map((name) => `${name}: in no part of the speed test (PARTS in src/speedTest/card.ts)`));
  const percent = (x) => `${(x * 100).toFixed(x < 0.01 ? 2 : 0)}%`;
  for (const [part, least] of Object.entries(holds)) {
    const { share, light, dark, there } = seen[part];
    if (share < least) found.push(`${part}: ${percent(share)} of the picture, and it should be at least ${percent(least)}${there ? '' : '; nothing in the scene bears that name'}`);
    else if (dark > (/style-/.test(part) ? 0.75 : 0.45) && !night) // black hair, with no face under it, is black
      found.push(`${part}: ${percent(dark)} of it is black`);
    else if (light > 0.96) found.push(`${part} is burnt white`);
  }
  let black = 0, white = 0;
  for (let k = 0; k < px.length; k += 4) {
    if (Math.max(px[k], px[k + 1], px[k + 2]) < 6) black += 4 / px.length;
    if (Math.min(px[k], px[k + 1], px[k + 2]) > 250) white += 4 / px.length;
  }
  if (black > (night ? 0.3 : 0.1)) found.push(`${percent(black)} of it is black`);
  if (white > 0.1) found.push(`${percent(white)} of it is white`);
  return { found, measured: { ...Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, `${v.share.toFixed(4)} at ${v.light.toFixed(2)}, dark ${v.dark.toFixed(2)}`])), black: black.toFixed(4), white: white.toFixed(4) } };
}

const args = process.argv.slice(2);
const at = args.indexOf('--out');
const out = at < 0 ? 'pictures' : args.splice(at, 2)[1];
const share = args.indexOf('--third'), third = share < 0 ? 0 : +args.splice(share, 2)[1];
const measure = args.includes('--measure') && !!args.splice(args.indexOf('--measure'), 1);

if (args[0] === '--one') {
  process.noDeprecation = true;
  const { draw } = await import('../../scripts/dev/draw.mjs');
  const want = PICTURES[process.env.PICTURE];
  const pic = await draw(`${here}scenes.tsx`, { width: 640, height: 360, time: 1, finish: !want.plain, packed: !!want.packed, parts: Object.keys(want.holds) });
  writeFileSync(`${out}/${process.env.PICTURE}.png`, await pic.png());
  process.send(judge(pic, want), () => process.exit(0)); // the card's own threads would keep Node up
} else {
  mkdirSync(out, { recursive: true });
  (await import('../../scripts/dev/draw.mjs')).fetchTools(); // once, and not by each of the drawings below at the same time
  const waiting = (args.length ? args : Object.keys(PICTURES)).filter((_, i) => !third || i % 3 === third - 1);
  let bad = 0;
  for (const id of missions().filter((m) => !PICTURES[m])) { bad += 1; console.log(`BROKEN the mission ${id} has no picture`); }
  await Promise.all(Array.from({ length: availableParallelism() }, async () => {
    for (let name = waiting.shift(); name; name = waiting.shift()) {
      const began = Date.now();
      const { found, measured } = await new Promise((done) => {
        let said = null, told = '';
        const one = spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', '--out', out], { env: { ...process.env, PICTURE: name }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
        for (const s of [one.stdout, one.stderr]) s.on('data', (d) => { told += d; });
        one.on('message', (m) => { said = m; });
        one.on('close', () => {
          const lines = told.trim().split('\n'), last = (of) => of.slice(-12).join('\n');
          if (said?.found.length) said.found.push(`the last it said: ${last([...new Set(lines.filter((l) => !/^\s+at /.test(l)))])}`);
          done(said ?? { found: [`it could not be drawn: ${last(lines)}`] });
        });
      });
      if (found.length) bad += 1;
      console.log(`${found.length ? 'BROKEN' : 'ok    '} ${name} (${((Date.now() - began) / 1000).toFixed(0)} s)${found.map((f) => `\n       ${f}`).join('')}${measure && measured ? `\n       ${Object.entries(measured).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}`);
    }
  }));
  console.log(bad ? `${bad} broken` : 'every picture holds what it should');
  process.exit(bad ? 1 : 0);
}
