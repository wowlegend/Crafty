import { describe, it, expect } from 'vitest';
import { runHeadlessNight } from './_headlessNight.js';

// QUEUE:Q45's replay: a seed played twice in node reaches one state hash, and another seed another. A draw from
// Math.random anywhere the replay runs (the spawn door, the refill, the groups, the siege, the wander, the melee roll)
// splits the two plays of one seed.
describe('a seeded night replays in node', () => {
  it('one seed reaches one state hash twice, and another seed a different one', () => {
    const a = runHeadlessNight({ seed: 1 });
    const b = runHeadlessNight({ seed: 1 });
    const c = runHeadlessNight({ seed: 2 });
    expect(b.hash, 'seed 1 played twice').toBe(a.hash);
    expect(c.hash, 'seed 2 is its own night').not.toBe(a.hash);
  });

  it('the night it replays is a played one: day groups, every wave of marchers, kills and a moved flame', () => {
    const { mobs, state, kills } = runHeadlessNight({ seed: 1 });
    expect(mobs.filter((e) => !e.siegeRole).length, 'the day refill placed groups').toBeGreaterThan(5);
    expect(state.siege?.wave, 'every wave of night 1 launched').toBe(state.siege?.waves ?? -1);
    expect(mobs.filter((e) => e.siegeRole === 'wave').length, 'marchers were placed').toBeGreaterThanOrEqual(10);
    expect(kills.length, 'the guard killed').toBeGreaterThan(3);
    expect(state.hearthFlame, 'marchers reached the brazier').toBeLessThan(1);
    expect(mobs.some((e) => !e.siegeRole && (e.wanderRoll ?? 0) > 1), 'idle mobs re-rolled their wander').toBe(true);
  });
});
