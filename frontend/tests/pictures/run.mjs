#!/usr/bin/env node
/**
 * run.mjs: is anything missing from the picture? It draws the game's own scenes (scenes.tsx) by its own WebGPU renderer, with
 * no browser and no graphics card (scripts/dev/draw.mjs), and says which is broken and how:
 *   a shader that does not compile, or a model or a picture that does not load;
 *   a part that is not there: what the picture must hold is taken away in turn, and the picture has to change;
 *   a picture gone black, white or one flat colour.
 * Whether it is beautiful is for an eye: the pictures are left in `--out` to be looked at.
 *   node tests/pictures/run.mjs [name ...] [--out dir]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const the = (names) => names.map((n) => `the ${n}`);
const models = () => readdirSync(`${here}../../src/render/models`).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));

/** Each picture (scenes.tsx): what it must hold, the least share of it that each part fills, and whether it is drawn `plain`,
 *  without the bloom and the grade, which is quicker. */
const PICTURES = {
  morning: { holds: ['sky', 'land', 'grass', 'forest'] },
  low: { holds: ['sky', 'land', 'grass', 'forest'] },
  night: { holds: ['sky', 'land', 'grass'] },
  shore: { holds: ['sky', 'land', 'water', 'far-land'] },
  bell: { holds: ['mission'] },
  mirror: { holds: ['mission'] },
  tower: { holds: ['sky', 'mission'] },
  pup: { holds: ['sky', 'land', 'mission'] },
  rift: { holds: ['sky', 'mission'] },
  models: { holds: the(models()), least: 0.0001, plain: true },
  cast: { holds: the(['pig', 'cow', 'zombie', 'skeleton', 'spider', 'villager', 'skitterling', 'duskhound', 'moss_brute', 'emberhusk']), least: 0.0005, plain: true },
  dragon: { holds: ['the dragon'] },
};
const LEAST = 0.004;

/** What is wrong with a drawn picture, in words. */
function faults({ px, seen, broken }, least = LEAST) {
  const found = broken.map((b) => b.split('\n')[0].slice(0, 200));
  for (const [part, share] of Object.entries(seen)) if (share < least) found.push(`${part} is not in it (${(share * 100).toFixed(2)}% of the picture)`);
  const n = px.length / 4, shades = new Map();
  for (let k = 0; k < px.length; k += 4) { const c = (px[k] >> 4) << 8 | (px[k + 1] >> 4) << 4 | px[k + 2] >> 4; shades.set(c, (shades.get(c) ?? 0) + 1); }
  const [shade, most] = [...shades].sort((a, b) => b[1] - a[1])[0];
  if (most / n > 0.75) found.push(`${Math.round((most / n) * 100)}% of it is one flat colour, #${shade.toString(16).padStart(3, '0')}`);
  return found;
}

const args = process.argv.slice(2);
const at = args.indexOf('--out');
const out = at < 0 ? 'pictures' : args.splice(at, 2)[1];

if (args[0] === '--one') {
  process.noDeprecation = true;
  const { draw } = await import('../../scripts/dev/draw.mjs');
  const { holds, least, plain } = PICTURES[process.env.PICTURE];
  const pic = await draw(`${here}scenes.tsx`, { width: 640, height: 360, time: 1, finish: !plain, parts: holds });
  writeFileSync(`${out}/${process.env.PICTURE}.png`, await pic.png());
  process.send(faults(pic, least), () => process.exit(0)); // the card's own threads would keep Node up
} else {
  mkdirSync(out, { recursive: true });
  const waiting = args.length ? args : Object.keys(PICTURES);
  let bad = 0;
  await Promise.all(Array.from({ length: availableParallelism() }, async () => {
    for (let name = waiting.shift(); name; name = waiting.shift()) {
      const began = Date.now();
      const found = await new Promise((done) => {
        let said = null, told = '';
        const one = spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', '--out', out], { env: { ...process.env, PICTURE: name }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
        for (const s of [one.stdout, one.stderr]) s.on('data', (d) => { told += d; });
        one.on('message', (m) => { said = m; });
        one.on('close', () => done(said ?? [`it could not be drawn: ${told.trim().split('\n').slice(-12).join('\n')}`]));
      });
      if (found.length) bad += 1;
      console.log(`${found.length ? 'BROKEN' : 'ok    '} ${name} (${((Date.now() - began) / 1000).toFixed(0)} s)${found.map((f) => `\n       ${f}`).join('')}`);
    }
  }));
  console.log(bad ? `${bad} broken` : 'every picture holds what it should');
  process.exit(bad ? 1 : 0);
}
