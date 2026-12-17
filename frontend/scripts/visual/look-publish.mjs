#!/usr/bin/env node
/**
 * look-publish.mjs — packs a judged lookbook run into a small sheet a cloud session can read.
 *
 * Why: the cloud sessions cannot download Actions artifacts (the artifact store's host is outside their network), but
 * they can fetch git refs from GitHub. So the look job commits this sheet to `refs/look/<head sha>` (a ref outside
 * refs/heads: no branch, no workflow trigger) and a session reads it with
 *   git fetch origin refs/look/<sha> && git show FETCH_HEAD:frames/<file>.jpg > /tmp/f.jpg
 * then looks at the frame itself (an image). Frames are cut to 800 px wide JPEG (about 60-90 KB each) so a run costs
 * about 2 MB of the repo, not the 40 MB of the full PNGs, which stay in the run's look-frames artifact.
 *
 * Writes <out>/frames/*.jpg, <out>/look-judge.json, <out>/gpu-probe.json (if present) and <out>/README.md (the judge's
 * Markdown). Needs `sharp`, which the judge job has from @huggingface/transformers.
 * With --frames-webgpu, the WebGPU arm's run (look.yml shoots it when the runner has a WebGPU device) goes beside it as
 * <out>/frames-webgpu/*.jpg and <out>/look-judge-webgpu.json, with its own section in the README.
 * Usage: node scripts/visual/look-publish.mjs --frames <dir> [--frames-webgpu <dir>] --probe <gpu-probe.json> --out <dir>
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { judgeMarkdown } from './_lookJudge.mjs';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const FRAMES = resolve(arg('--frames'));
const OUT = resolve(arg('--out'));
const PROBE = arg('--probe');
const FRAMES_WEBGPU = arg('--frames-webgpu') ? resolve(arg('--frames-webgpu')) : null;

/** One lookbook run into <OUT>/<sub>/*.jpg and <OUT>/<judgeName>; returns its README lines. */
async function pack(framesDir, sub, judgeName) {
  mkdirSync(join(OUT, sub), { recursive: true });
  const lb = JSON.parse(readFileSync(join(framesDir, 'lookbook.json'), 'utf8'));
  let n = 0;
  for (const t of lb.targets) {
    const dir = join(framesDir, t.id);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.png'))) {
      await sharp(join(dir, f)).resize({ width: 800 }).jpeg({ quality: 82, mozjpeg: true }).toFile(join(OUT, sub, f.replace(/\.png$/, '.jpg')));
      n++;
    }
  }
  const judgedAt = join(framesDir, 'look-judge.json');
  const judged = existsSync(judgedAt) ? JSON.parse(readFileSync(judgedAt, 'utf8')) : null;
  if (judged) copyFileSync(judgedAt, join(OUT, judgeName));
  return { lb, n, lines: [
    `${n} frames in ${sub}/ (800 px JPEG; full PNGs in the run's look-frames artifact). Renderer: ${lb.targets[0]?.renderer ?? '?'}.`,
    '',
    judged ? judgeMarkdown(judged, { renderer: judged.renderer, baselineSha: judged.baselineMedian != null ? 'main' : null }) : 'Not judged.',
    '',
  ] };
}

const gl = await pack(FRAMES, 'frames', 'look-judge.json');
const gpu = FRAMES_WEBGPU && existsSync(join(FRAMES_WEBGPU, 'lookbook.json')) ? await pack(FRAMES_WEBGPU, 'frames-webgpu', 'look-judge-webgpu.json') : null;
if (PROBE && existsSync(PROBE)) copyFileSync(PROBE, join(OUT, 'gpu-probe.json'));
const build = gl.lb.build || {};
writeFileSync(join(OUT, 'README.md'), [
  `# Look sheet: ${build.commitAtRun || '?'}`,
  '',
  ...gl.lines,
  ...(gpu ? ['## WebGPU arm', '', ...gpu.lines] : []),
].join('\n'));
console.log(`look-publish: ${gl.n} frames${gpu ? ` and ${gpu.n} WebGPU frames` : ''} into ${OUT}`);
