import { afterEach, describe, expect, it, vi } from 'vitest';
import { coverMap } from '../render/coverMap.ts';
import { advanceWind, blow, wind } from '../render/wind.ts';
import { seedClimate } from '../world/climate.ts';
import { Petals } from './petals.ts';

/** In the river of flowers on the slope that a newcomer climbs (world/blooms.ts HOME), and on a bare hill far from any. */
const RIVER = [34, 21] as const;
const born = (p: Petals) => { const a = p.mesh.geometry.getAttribute('born'); return Array.from({ length: a.count }, (_, i) => a.getW(i)).filter((w) => w > -99).length; };

describe('petals', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const meadow = (tall = 0.5) => { seedClimate(12345 + 2 ** 32); vi.spyOn(coverMap, 'tall').mockReturnValue(tall); vi.spyOn(coverMap, 'ground').mockReturnValue(50); };

  it('fly up from feet that run through flowers, are seen while they fly, and are gone after', () => {
    meadow();
    const p = new Petals(() => 0.5);
    p.step(0.016);
    expect(p.mesh.visible).toBe(false);
    p.raise(RIVER[0], 50, RIVER[1], 7, 0, 3, 20, 0.34);
    p.step(0.016);
    expect(born(p)).toBeGreaterThan(15);
    expect(p.mesh.visible).toBe(true);
    for (let i = 0; i < 300; i++) p.step(0.016);
    expect(p.mesh.visible).toBe(false);
    p.dispose();
  });

  it('there are none where no flowers grow, nor where they are mown', () => {
    meadow(0.05);
    const p = new Petals(() => 0.5);
    p.raise(RIVER[0], 50, RIVER[1], 7, 0, 3, 20);
    meadow();
    p.raise(0, 50, 260, 7, 0, 3, 20);
    expect(born(p)).toBe(0);
    p.dispose();
  });

  it('go up in a ring where the shock of a great blow goes by', () => {
    meadow();
    const p = new Petals();
    blow(RIVER[0], RIVER[1], 4);
    for (let i = 0; i < 20; i++) { advanceWind(0.03); p.step(0.03); }
    expect(wind.blasts.some(([x]) => x === RIVER[0])).toBe(true);
    expect(born(p)).toBeGreaterThan(20);
    p.dispose();
  });
});
