// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { CRATE_WEAPONS } from '../game/weapons.ts';
import { LIVES } from './BladeLife.tsx';
import { APART, PLACES, KIND } from './bladeLifeNode.ts';

it('every weapon a crate gives as rare or better is alive, the plain ones are not, and nothing outlives the places kept of the blade', () => {
  const rare = CRATE_WEAPONS.filter((w) => w.rarity !== 'common' && w.rarity !== 'uncommon').map((w) => w.slug);
  expect(Object.keys(LIVES).sort()).toEqual([...rare].sort());
  for (const [slug, all] of Object.entries(LIVES)) {
    expect(all.reduce((n, s) => n + s.n + (s.swung ?? 0), 0), slug).toBeLessThan(100);
    for (const s of all) { expect(KIND[s.kind]).toBeDefined(); expect(s.life * 1.2, slug).toBeLessThanOrEqual((PLACES - 1) * APART * 1.15); }
  }
});
