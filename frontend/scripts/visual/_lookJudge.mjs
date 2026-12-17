// _lookJudge.mjs — the PURE half of the look judge (scripts/visual/look-judge.mjs): image statistics in OKLab, the
// per-frame flags against the storybook reference (look-reference.json), and the verdict against the previous frames.
// No browser, no model, no file system, so tests/scripts/look-judge.test.js drives every decision.
//
// What it can and cannot say. The statistics catch the defects a frame can show in numbers: crushed blacks, blown
// whites, a flat or washed-out grade, per-texel noise (the NEAREST pixel-art shimmer the storybook look retired). The
// storybook score is CLIP's zero-shot opinion of the whole frame, which is coarse: it ranks a frame against the anchors,
// it does not see a seam or a wrong shadow. Neither replaces a session reading the frames; both make a regression loud.

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const LIN = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));

/** OKLab of one sRGB byte triple (Ottosson's matrices). */
export function oklab(r8, g8, b8) {
  const r = LIN[r8], g = LIN[g8], b = LIN[b8];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/**
 * Statistics of an RGBA frame. `data` is width*height*4 bytes. Every other pixel on every other row is sampled for the
 * means; the high-frequency energy is the mean absolute Laplacian of L on that same lattice's full-resolution
 * neighbours, so one-texel shimmer counts and a smooth gradient does not.
 */
export function frameStats({ data, width, height }) {
  const L = new Float32Array(width * height);
  for (let i = 0, p = 0; i < L.length; i++, p += 4) L[i] = oklab(data[p], data[p + 1], data[p + 2])[0];
  let n = 0, sumL = 0, sumL2 = 0, sumC = 0, crush = 0, blown = 0, hf = 0, hfN = 0;
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const i = y * width + x, p = i * 4;
      const [l, a, b] = oklab(data[p], data[p + 1], data[p + 2]);
      n++; sumL += l; sumL2 += l * l; sumC += Math.hypot(a, b);
      if (l < 0.12) crush++;
      if (l > 0.97) blown++;
      hf += Math.abs(4 * L[i] - L[i - 1] - L[i + 1] - L[i - width] - L[i + width]) / 4; hfN++;
    }
  }
  if (!n) throw new Error('frameStats: frame too small to sample');
  const lMean = sumL / n;
  const r = (v) => Math.round(v * 10000) / 10000;
  return {
    lMean: r(lMean),
    lStd: r(Math.sqrt(Math.max(0, sumL2 / n - lMean * lMean))),
    chromaMean: r(sumC / n),
    crush: r(crush / n),
    blown: r(blown / n),
    hf: r(hf / hfN),
  };
}

/** 'night' or 'day' for a cycle fraction, by the reference's nightCycles range (inclusive). */
export function timeOf(cycle, reference) {
  const [a, b] = reference.nightCycles;
  return Number.isFinite(cycle) && cycle >= a && cycle <= b ? 'night' : 'day';
}

/** The flags a frame's statistics raise against the reference targets for its time of day. */
export function frameFlags(stats, cycle, reference) {
  const t = reference.targets[timeOf(cycle, reference)];
  const out = [];
  if (stats.crush > t.crushMax) out.push('crushed');
  if (stats.blown > t.blownMax) out.push('blown');
  if (stats.lMean < t.lMean[0]) out.push('too dark');
  if (stats.lMean > t.lMean[1]) out.push('washed out');
  if (stats.lStd < t.lStd[0]) out.push('flat');
  if (stats.lStd > t.lStd[1]) out.push('harsh');
  if (stats.chromaMean < t.chromaMean[0]) out.push('dull');
  if (stats.chromaMean > t.chromaMean[1]) out.push('garish');
  if (stats.hf > t.hfMax) out.push('noisy');
  return out;
}

/** Probability mass on the storybook labels, from a zero-shot result [{ label, score }]. Null if none is scored. */
export function storybookScore(scores, reference) {
  if (!Array.isArray(scores) || !scores.length) return null;
  const pos = new Set(reference.storybook);
  let p = 0, total = 0;
  for (const s of scores) { total += s.score; if (pos.has(s.label)) p += s.score; }
  return total > 0 ? Math.round((p / total) * 1000) / 1000 : null;
}

export function median(xs) {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** How far one frame's storybook score may fall before it is named: its own same-code noise plus the margin, never
 *  less than the flat per-frame drop. */
export function frameTolerance(file, tol) {
  const noise = tol.frameNoise?.[file];
  return Number.isFinite(noise) ? Math.max(tol.frameStorybookDrop, noise + (tol.frameNoiseMargin ?? 0)) : tol.frameStorybookDrop;
}

/** Flags that mean the frame is broken rather than a matter of taste: new ones against the baseline regress. */
export const DEFECT_FLAGS = Object.freeze(['crushed', 'blown', 'noisy']);

/**
 * The verdict. `frames` and `baseline`: [{ file, cycle, valid, stats, storybook }] (baseline may be null or empty).
 * 'could-not-judge' when no valid frame was shot; 'regressed' when the median of the frames' storybook changes against
 * their baseline twins falls by more than the reference's tolerance, or a frame gains a defect flag its baseline twin
 * did not have; else 'pass'. A single frame whose score falls past its own tolerance (frameTolerance) is a note to
 * read, not a regression. Without a baseline
 * only the defect flags can regress it.
 */
export function judgeLook({ frames, baseline, reference }) {
  const valid = (frames || []).filter((f) => f.valid !== false);
  const rows = valid.map((f) => ({ ...f, flags: frameFlags(f.stats, f.cycle, reference) }));
  const base = new Map((baseline || []).filter((f) => f.valid !== false).map((f) => [f.file, { ...f, flags: frameFlags(f.stats, f.cycle, reference) }]));
  const why = [];
  const notes = [];
  if (!rows.length) return { verdict: 'could-not-judge', why: ['no valid frame was shot'], notes, rows, storybookMedian: null, baselineMedian: null };
  const storybookMedian = median(rows.map((r) => r.storybook));
  const paired = rows.filter((r) => base.has(r.file));
  const baselineMedian = median(paired.map((r) => base.get(r.file).storybook));
  const tol = reference.regression;
  for (const r of rows) {
    const b = base.get(r.file);
    r.baseline = b ? { storybook: b.storybook ?? null, flags: b.flags } : null;
    if (b && Number.isFinite(r.storybook) && Number.isFinite(b.storybook)) {
      r.storybookDelta = Math.round((r.storybook - b.storybook) * 1000) / 1000;
      // One frame's CLIP score moves run to run with the live world (mobs, weather, particles): named, not failed, and
      // only past that frame's own measured noise (look-reference.json frameNoise).
      if (r.storybookDelta < -frameTolerance(r.file, tol)) notes.push(`${r.file}: storybook ${b.storybook} -> ${r.storybook}`);
    }
    const gained = r.flags.filter((f) => DEFECT_FLAGS.includes(f) && !(b ? b.flags.includes(f) : false));
    if (gained.length && (b || !base.size)) why.push(`${r.file}: ${gained.join(', ')}`);
  }
  // The median of the paired changes: two medians over different valid-frame sets move apart with which frames each
  // run kept, which is noise as large as the tolerance (look-reference.json medianRule).
  const medianDelta = median(rows.map((r) => r.storybookDelta));
  if (Number.isFinite(medianDelta) && medianDelta < -tol.storybookMedianDrop) {
    why.unshift(`storybook median change ${medianDelta} over ${paired.length} paired frames (main ${baselineMedian} -> ${storybookMedian})`);
  }
  return { verdict: why.length ? 'regressed' : 'pass', why, notes, rows, storybookMedian, baselineMedian, medianDelta };
}

/** The job summary, in Markdown: verdict first, then one row per frame. */
export function judgeMarkdown(result, { renderer = '?', baselineSha = null } = {}) {
  const head = result.verdict === 'pass' ? 'PASS' : result.verdict === 'regressed' ? 'REGRESSED' : 'COULD NOT JUDGE';
  const lines = [
    `## Look judge: ${head}`,
    '',
    `Renderer: ${renderer}. Storybook median ${result.storybookMedian ?? 'n/a'}${baselineSha ? `, main ${baselineSha.slice(0, 10)} ${result.baselineMedian ?? 'n/a'}, median change ${result.medianDelta ?? 'n/a'}` : ', no baseline'}.`,
  ];
  if (result.why.length) lines.push('', ...result.why.map((w) => `- ${w}`));
  if (result.notes?.length) lines.push('', 'Read these frames:', ...result.notes.map((w) => `- ${w}`));
  lines.push('', '| frame | storybook | delta | L | contrast | chroma | noise | flags |', '|---|---|---|---|---|---|---|---|');
  for (const r of result.rows) {
    const s = r.stats;
    lines.push(`| ${r.file} | ${r.storybook ?? ''} | ${r.storybookDelta ?? ''} | ${s.lMean} | ${s.lStd} | ${s.chromaMean} | ${s.hf} | ${r.flags.join(', ')} |`);
  }
  return lines.join('\n');
}
