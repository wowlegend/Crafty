import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

// Anti-drift gate: the surface-height formula must live in EXACTLY ONE place (world/heightAt.js).
// climate.js silently went stale once (kept 30+n*40 while the worker moved to 40+n*18+highland^2*120)
// because the formula was hand-copied; the "characterization test pins it" claim was false. This gate
// makes a re-copy structurally detectable: both consumers must import computeHeight, and no inline
// baseHeight formula may exist outside heightAt.js.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const worker = read('../../src/world/terrain.worker.js');
const climate = read('../../src/world/climate.js');
const smoothChunk = read('../../src/world/smoothChunk.js');
const heightAt = read('../../src/world/heightAt.js');
const columnSurface = read('../../src/world/columnSurface.js');

describe('heightAt single-source (anti-drift gate)', () => {
  it('the canonical formula lives in heightAt.js', () => {
    expect(heightAt).toContain('40 + n * 18');
    expect(heightAt).toContain('export function computeHeight');
  });

  it('the worker and the climate sampler read the surface through one column function built on computeHeight', () => {
    // World W1: the column's surface (height, beach, snow cap, bare rock) lives in columnSurface.js, so the near
    // terrain and the far field cannot disagree about a mountain's snow line either.
    expect(columnSurface).toMatch(/import\s*\{[^}]*\bcomputeHeight\b[^}]*\}\s*from\s*'\.\/heightAt\.js'/);
    // The worker reads its columns once a chunk, through smoothChunk.js chunkSurface.
    expect(worker).toMatch(/import\s*\{[^}]*\bchunkSurface\b[^}]*\}\s*from\s*'\.\/smoothChunk\.js'/);
    expect(worker).toMatch(/chunkSurface\(noise2D,/);
    expect(smoothChunk).toMatch(/import\s*\{[^}]*\bcolumnSurface\b[^}]*\}\s*from\s*'\.\/columnSurface\.js'/);
    expect(smoothChunk).toMatch(/columnSurface\(noise2D,/);
    expect(climate).toMatch(/import\s*\{[^}]*\bcolumnSurface\b[^}]*\}\s*from\s*'\.\/columnSurface\.js'/);
    expect(climate).toMatch(/columnSurface\(/);
  });

  it('no inline baseHeight formula survives outside heightAt.js', () => {
    for (const src of [worker, smoothChunk]) expect(src).not.toMatch(/baseHeight\s*=\s*40\s*\+\s*n/);
    expect(climate).not.toMatch(/baseHeight\s*=\s*30\s*\+\s*n/);
    expect(climate).not.toMatch(/n\s*\*\s*40/);
    expect(columnSurface).not.toMatch(/40\s*\+\s*n\s*\*\s*18/);
  });
});
