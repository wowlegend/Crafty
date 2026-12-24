import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
const sizes = async () => { vi.resetModules(); const s = await import('./swardShaders.ts'), l = await import('./leafShaders.ts'), { SWARD_TIERS } = await import('./sward.ts'); return { ...s, LEAVES: l.LEAVES, SWARD_TIERS }; };
/** Everything the lists take, bytes. */
const held = ({ GRASS, LEAVES }: Awaited<ReturnType<typeof sizes>>) => [GRASS, LEAVES].reduce((sum, k) => sum + k.most * 80 + k.slots * (k.words * 8 + 4) + k.lods.length * k.room * 4, 0);

it('a phone gets shorter lists, and its fields still fit the grid they are kept in', async () => {
  const desk = await sizes();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const phone = await sizes();
  expect(held(phone)).toBeLessThan(held(desk) * 0.65);
  for (const { SIDE, CELL, FAR_CELL, SWARD_TIERS } of [desk, phone]) for (const { reach, end } of Object.values(SWARD_TIERS)) {
    expect(reach).toBeLessThanOrEqual((SIDE / 2 - 1) * CELL);
    expect(end * 0.92).toBeLessThanOrEqual(SIDE / 2 * FAR_CELL); // by there it has sunk into the ground
  }
});
