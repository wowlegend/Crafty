import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { oklab, frameStats, frameFlags, storybookScore, judgeLook, timeOf, median } from '../../scripts/visual/_lookJudge.mjs';

const reference = JSON.parse(readFileSync(join(__dirname, '../../scripts/visual/look-reference.json'), 'utf8'));

/** A width x height frame painted by fn(x, y) -> [r, g, b]. */
function frame(width, height, fn) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [r, g, b] = fn(x, y);
    const p = (y * width + x) * 4;
    data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
  }
  return { data, width, height };
}

// A storybook-ish day frame: a sky gradient over warm green ground, smooth everywhere.
const smooth = frame(64, 40, (x, y) => (y < 20 ? [120 + y * 3, 170 + y * 2, 230] : [90 + x, 150 + (y - 20), 70]));
// The same frame with one-texel checker shimmer laid over it: what NEAREST pixel-art reads as.
const shimmer = frame(64, 40, (x, y) => {
  const [r, g, b] = y < 20 ? [120 + y * 3, 170 + y * 2, 230] : [90 + x, 150 + (y - 20), 70];
  const d = (x + y) % 2 ? 60 : -60;
  return [Math.max(0, Math.min(255, r + d)), Math.max(0, Math.min(255, g + d)), Math.max(0, Math.min(255, b + d))];
});
const black = frame(64, 40, () => [4, 4, 6]);

describe('look judge: statistics', () => {
  it('OKLab white is L 1, black is L 0, a grey has no chroma', () => {
    expect(oklab(255, 255, 255)[0]).toBeCloseTo(1, 3);
    expect(oklab(0, 0, 0)[0]).toBeCloseTo(0, 6);
    const [, a, b] = oklab(128, 128, 128);
    expect(Math.hypot(a, b)).toBeLessThan(1e-3);
  });

  it('per-texel shimmer raises the noise measure; a smooth frame stays under the day limit', () => {
    const s = frameStats(smooth), n = frameStats(shimmer);
    expect(s.hf).toBeLessThan(reference.targets.day.hfMax);
    expect(n.hf).toBeGreaterThan(reference.targets.day.hfMax);
  });

  it('a near-black frame reads as crushed and too dark at noon, and crushed only past the night allowance at midnight', () => {
    const st = frameStats(black);
    expect(st.crush).toBe(1);
    expect(frameFlags(st, 0.30, reference)).toEqual(expect.arrayContaining(['crushed', 'too dark']));
    expect(timeOf(0.75, reference)).toBe('night');
    expect(timeOf(0.30, reference)).toBe('day');
  });

  it('the smooth day frame raises no defect flag', () => {
    const flags = frameFlags(frameStats(smooth), 0.30, reference);
    expect(flags).not.toContain('crushed');
    expect(flags).not.toContain('blown');
    expect(flags).not.toContain('noisy');
  });
});

describe('look judge: storybook score and verdict', () => {
  it('the score is the share of probability on the storybook labels', () => {
    const scores = [{ label: reference.storybook[0], score: 0.6 }, { label: reference.against[0], score: 0.4 }];
    expect(storybookScore(scores, reference)).toBe(0.6);
    expect(storybookScore([], reference)).toBeNull();
  });

  it('median of an even and an odd list, ignoring nulls', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, null, 1, 3, 2])).toBe(2.5);
    expect(median([null])).toBeNull();
  });

  const row = (file, storybook, stats = frameStats(smooth), cycle = 0.30) => ({ file, cycle, valid: true, stats, storybook });

  it('no valid frame cannot be judged', () => {
    expect(judgeLook({ frames: [{ ...row('a.png', 0.7), valid: false }], baseline: null, reference }).verdict).toBe('could-not-judge');
  });

  it('a frame equal to its baseline passes', () => {
    const r = judgeLook({ frames: [row('a.png', 0.7), row('b.png', 0.6)], baseline: [row('a.png', 0.7), row('b.png', 0.6)], reference });
    expect(r.verdict).toBe('pass');
  });

  it('a storybook median that falls past the tolerance regresses', () => {
    const r = judgeLook({ frames: [row('a.png', 0.60), row('b.png', 0.55)], baseline: [row('a.png', 0.66), row('b.png', 0.62)], reference });
    expect(r.verdict).toBe('regressed');
    expect(r.why[0]).toMatch(/storybook median/);
  });

  it('one frame that falls past the per-frame tolerance is named to read, and passes while the median holds', () => {
    const r = judgeLook({
      frames: [row('a.png', 0.70), row('b.png', 0.70), row('c.png', 0.50)],
      baseline: [row('a.png', 0.70), row('b.png', 0.70), row('c.png', 0.70)], reference,
    });
    expect(r.verdict).toBe('pass');
    expect(r.notes.join(' ')).toMatch(/c\.png/);
  });

  it('frames with no baseline twin do not move the median rule: it reads the paired changes only', () => {
    // Two frames unchanged, three new frames with no twin on main scoring low: the two medians differ by 0.4, the
    // paired changes are all zero.
    const r = judgeLook({
      frames: [row('a.png', 0.9), row('b.png', 0.9), row('x.png', 0.5), row('y.png', 0.5), row('z.png', 0.5)],
      baseline: [row('a.png', 0.9), row('b.png', 0.9)], reference,
    });
    expect(r.medianDelta).toBe(0);
    expect(r.verdict).toBe('pass');
  });

  it('a frame is named only past its own measured noise: a noisy frame\'s usual swing is not, a quiet frame\'s drop is', () => {
    const tol = reference.regression;
    expect(tol.frameNoise['coast-0.75.png']).toBeGreaterThan(0.3);
    expect(tol.frameNoise['eye-000-0.48.png']).toBeLessThan(0.05);
    const noisy = judgeLook({ frames: [row('coast-0.75.png', 0.6, frameStats(smooth), 0.75)], baseline: [row('coast-0.75.png', 0.9, frameStats(smooth), 0.75)], reference });
    expect(noisy.notes).toEqual([]);
    const quiet = judgeLook({ frames: [row('eye-000-0.48.png', 0.85)], baseline: [row('eye-000-0.48.png', 0.98)], reference });
    expect(quiet.notes.join(' ')).toMatch(/eye-000-0\.48/);
  });

  it('a defect flag the baseline twin lacked regresses; one it shared does not', () => {
    const gained = judgeLook({ frames: [row('a.png', 0.7, frameStats(shimmer))], baseline: [row('a.png', 0.7)], reference });
    expect(gained.verdict).toBe('regressed');
    const shared = judgeLook({ frames: [row('a.png', 0.7, frameStats(shimmer))], baseline: [row('a.png', 0.7, frameStats(shimmer))], reference });
    expect(shared.verdict).toBe('pass');
  });

  it('without a baseline, a defect flag still regresses and a clean frame passes', () => {
    expect(judgeLook({ frames: [row('a.png', null, frameStats(shimmer))], baseline: null, reference }).verdict).toBe('regressed');
    expect(judgeLook({ frames: [row('a.png', null)], baseline: null, reference }).verdict).toBe('pass');
  });
});
