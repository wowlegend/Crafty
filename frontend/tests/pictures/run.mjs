#!/usr/bin/env node
/**
 * run.mjs: is anything missing from the picture? It draws the game's own scenes (scenes.tsx) by its own WebGPU renderer, with
 * no browser and no graphics card (scripts/dev/draw.mjs), and says which is broken and how:
 *   a shader that does not compile, or a model or a picture that does not load;
 *   a part that is not there: what the picture must hold is taken away in turn, and the picture has to change;
 *   a picture gone black, white or one flat colour.
 * Whether it is beautiful is for an eye: the pictures are left in `--out` to be looked at.
 *   node tests/pictures/run.mjs [name ...] [--out dir] [--measure]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const the = (share, names) => Object.fromEntries(names.map((n) => [`the ${n}`, share]));
const models = () => readdirSync(`${here}../../src/render/models`).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));

/**
 * Each picture (scenes.tsx): what it must hold, each part by [the least share of the picture that changes when it is taken
 * away, how bright it is at the least], near half of what they are today (`--measure` tells), so a tree more or a shade less
 * breaks nothing. `night` pictures may be dark, and `plain` ones go without the bloom and the grade, which is quicker.
 */
const PICTURES = {
  morning: { holds: { sky: [0.3, 0.22], land: [0.017, 0.08], grass: [0.03, 0.12], forest: [0.06, 0.17] } },
  low: { holds: { sky: [0.28, 0.26], land: [0.19, 0.17], grass: [0.014, 0.23], forest: [0.04, 0.19] } },
  night: { holds: { sky: [0.08, 0.18], land: [0.14, 0.04], grass: [0.02, 0.1] }, night: true },
  shore: { holds: { sky: [0.25, 0.32], land: [0.11, 0.25], water: [0.085, 0.24], 'far-land': [0.05, 0.28] } },
  bell: { holds: { mission: [0.16, 0.21] } },
  mirror: { holds: { mission: [0.2, 0.22] } },
  tower: { holds: { sky: [0.22, 0.24], mission: [0.03, 0.15] } },
  pup: { holds: { land: [0.16, 0.26], mission: [0.22, 0.33] } },
  rift: { holds: { sky: [0.13, 0.17], mission: [0.15, 0.2] }, night: true },
  models: { holds: the([0.0001, 0.05], models()), plain: true },
  cast: { holds: the([0.0007, 0.16], ['pig', 'cow', 'zombie', 'skeleton', 'spider', 'villager', 'skitterling', 'duskhound', 'moss_brute', 'emberhusk']), plain: true },
  dragon: { holds: the([0.011, 0.27], ['dragon']) },
};

/** What is wrong with a drawn picture, in words, and what was measured to say so. */
function judge({ px, seen, broken }, { holds, night }) {
  const found = broken.map((b) => b.split('\n')[0].slice(0, 200));
  const percent = (x) => `${(x * 100).toFixed(x < 0.01 ? 2 : 0)}%`;
  for (const [part, [least, dimmest]] of Object.entries(holds)) {
    const { share, light, dark } = seen[part];
    if (share < least) found.push(`${part}: ${percent(share)} of the picture, and it should be at least ${percent(least)}`);
    else if (dark > 0.4 && !night) found.push(`${part}: ${percent(dark)} of it is black`);
    else if (light < dimmest) found.push(`${part}: as bright as ${percent(light)} of white, and it should be at least ${percent(dimmest)}`);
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
const measure = args.includes('--measure') && !!args.splice(args.indexOf('--measure'), 1);

if (args[0] === '--one') {
  process.noDeprecation = true;
  const { draw } = await import('../../scripts/dev/draw.mjs');
  const want = PICTURES[process.env.PICTURE];
  const pic = await draw(`${here}scenes.tsx`, { width: 640, height: 360, time: 1, finish: !want.plain, parts: Object.keys(want.holds) });
  writeFileSync(`${out}/${process.env.PICTURE}.png`, await pic.png());
  process.send(judge(pic, want), () => process.exit(0)); // the card's own threads would keep Node up
} else {
  mkdirSync(out, { recursive: true });
  const waiting = args.length ? args : Object.keys(PICTURES);
  let bad = 0;
  await Promise.all(Array.from({ length: availableParallelism() }, async () => {
    for (let name = waiting.shift(); name; name = waiting.shift()) {
      const began = Date.now();
      const { found, measured } = await new Promise((done) => {
        let said = null, told = '';
        const one = spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', '--out', out], { env: { ...process.env, PICTURE: name }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
        for (const s of [one.stdout, one.stderr]) s.on('data', (d) => { told += d; });
        one.on('message', (m) => { said = m; });
        one.on('close', () => done(said ?? { found: [`it could not be drawn: ${told.trim().split('\n').slice(-12).join('\n')}`] }));
      });
      if (found.length) bad += 1;
      console.log(`${found.length ? 'BROKEN' : 'ok    '} ${name} (${((Date.now() - began) / 1000).toFixed(0)} s)${found.map((f) => `\n       ${f}`).join('')}${measure && measured ? `\n       ${Object.entries(measured).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}`);
    }
  }));
  console.log(bad ? `${bad} broken` : 'every picture holds what it should');
  process.exit(bad ? 1 : 0);
}
