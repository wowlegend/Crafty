#!/usr/bin/env node
/**
 * look-publish.mjs: packs what lookbook.mjs shot into a small sheet that a cloud session can read. Such a session cannot download a run's artifacts, but it can
 * fetch a ref from GitHub, so look.yml pushes the sheet to refs/look/<sha>, outside refs/heads:
 *   git fetch origin refs/look/<sha> && git show FETCH_HEAD:frames/<file>.jpg > /tmp/f.jpg
 * The frames are JPEGs 800 px wide, some 60 to 90 KB each. README.md says which renderer drew them and which of the dragon's shots failed.
 *
 *   node scripts/visual/look-publish.mjs --frames <dir> [--dragon <dir>] --out <dir>        needs `sharp`, which look.yml installs
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? resolve(process.argv[i + 1]) : null; };
const OUT = arg('--out');

/** One lookbook run into <OUT>/<sub>/*.jpg; returns its lines of the README. */
async function pack(from, sub) {
  const book = JSON.parse(readFileSync(join(from, 'lookbook.json'), 'utf8'));
  mkdirSync(join(OUT, sub), { recursive: true });
  let n = 0;
  for (const t of book.targets) {
    const dir = join(from, t.id);
    for (const f of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.png')) : []) {
      await sharp(join(dir, f)).resize({ width: 800 }).jpeg({ quality: 82, mozjpeg: true }).toFile(join(OUT, sub, f.replace(/\.png$/, '.jpg')));
      n++;
    }
  }
  return { commit: book.build?.commitAtRun, lines: [
    `## ${sub}: ${n} frames, drawn by ${book.targets[0]?.renderer ?? 'a renderer it did not name'}`,
    '',
    ...book.targets.flatMap((t) => [
      ...(t.dragon ?? []).map((d) => `- ${d.file}: ${d.valid ? 'valid' : `INVALID ${(d.why ?? []).join('; ')}`}`),
      ...(t.notes ?? []).map((x) => `- ${x}`),
    ]),
    '',
  ] };
}

const DRAGON = arg('--dragon');
const land = await pack(arg('--frames'), 'frames');
const dragon = DRAGON && existsSync(join(DRAGON, 'lookbook.json')) ? await pack(DRAGON, 'frames-dragon') : null;
writeFileSync(join(OUT, 'README.md'), [`# Look sheet: ${land.commit ?? '?'}`, '', ...land.lines, ...(dragon?.lines ?? [])].join('\n'));
console.log([...land.lines, ...(dragon?.lines ?? [])].join('\n'));
