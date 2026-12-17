#!/usr/bin/env node
/**
 * look-judge.mjs — scores a lookbook run's frames against the storybook reference and against the previous frames.
 *
 * Reads <frames>/lookbook.json (scripts/visual/lookbook.mjs) and every valid hero and eye frame it names, computes the
 * OKLab statistics (_lookJudge.mjs frameStats), asks CLIP for a zero-shot storybook score against the anchors in
 * look-reference.json, and when --baseline names an earlier run's directory (main's frames), pairs each frame by file
 * name and judges the change (_lookJudge.mjs judgeLook). Writes look-judge.json beside the frames and the Markdown
 * summary to --summary (CI passes $GITHUB_STEP_SUMMARY).
 *
 * CLIP runs on the CPU through @huggingface/transformers, which is NOT a dependency of the game: CI installs it with
 * --no-save in the judge job (it is about 750 MB with onnxruntime). Without it, or without the model download, the
 * judge says so and judges on the statistics alone.
 *
 * Exit 0 = pass · 1 = regressed · 3 = could not judge. With --report-only it always exits 0 (main's own run).
 * Usage: node scripts/visual/look-judge.mjs --frames <dir> [--baseline <dir>] [--summary <file>] [--report-only]
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { frameStats, storybookScore, judgeLook, judgeMarkdown } from './_lookJudge.mjs';

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const FRAMES = arg('--frames');
const BASELINE = arg('--baseline');
const SUMMARY = arg('--summary');
const REPORT_ONLY = process.argv.includes('--report-only');
const reference = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'look-reference.json'), 'utf8'));

/** Every hero and eye frame of the first Chromium target, as [{ file, cycle, valid, path }], and its renderer. */
function framesOf(dir) {
  const lb = JSON.parse(readFileSync(join(dir, 'lookbook.json'), 'utf8'));
  const t = lb.targets.find((x) => x.engine === 'chromium') || lb.targets[0];
  if (!t) return { renderer: null, frames: [] };
  const shots = [...(t.shots || []), ...(t.eye || [])].filter((s) => s.file);
  return {
    renderer: t.renderer,
    sha: lb.build?.commitAtRun || null,
    frames: shots.map((s) => ({ file: s.file, cycle: s.cycle, valid: s.valid, path: join(dir, t.id, s.file) })).filter((f) => existsSync(f.path)),
  };
}

async function clipScorer() {
  try {
    const { pipeline } = await import('@huggingface/transformers');
    const clf = await pipeline('zero-shot-image-classification', reference.clipModel);
    const labels = [...reference.storybook, ...reference.against];
    return async (path) => storybookScore(await clf(path, labels), reference);
  } catch (e) {
    console.log(`look-judge: no CLIP (${String(e.message || e).split('\n')[0]}); judging on statistics alone`);
    return null;
  }
}

async function measure(set, score) {
  for (const f of set.frames) {
    const png = PNG.sync.read(readFileSync(f.path));
    f.stats = frameStats(png);
    f.storybook = score ? await score(f.path) : null;
    delete f.path;
  }
  return set;
}

if (!FRAMES) { console.error('look-judge: --frames <dir> is required'); process.exit(3); }
const score = await clipScorer();
const now = await measure(framesOf(resolve(FRAMES)), score);
let base = null;
if (BASELINE && existsSync(join(BASELINE, 'lookbook.json'))) base = await measure(framesOf(resolve(BASELINE)), score);
else if (BASELINE) console.log(`look-judge: no baseline at ${BASELINE}; judging without one`);

const result = judgeLook({ frames: now.frames, baseline: base?.frames, reference });
result.clip = score ? reference.clipModel : null;
result.renderer = now.renderer;
writeFileSync(join(resolve(FRAMES), 'look-judge.json'), JSON.stringify(result, null, 2));
const md = judgeMarkdown(result, { renderer: now.renderer, baselineSha: base?.sha ?? (base ? 'main' : null) })
  + (score ? '' : '\n\nCLIP was not available: statistics only.');
console.log(md);
if (SUMMARY) appendFileSync(SUMMARY, `${md}\n`);
if (REPORT_ONLY) process.exit(0);
process.exit(result.verdict === 'pass' ? 0 : result.verdict === 'regressed' ? 1 : 3);
