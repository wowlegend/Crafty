import { expect, it } from 'vitest';
import type { Mob } from '../ecs/entity.ts';
import { BEATEN_MS, REACH_MS, SAFE_MS, isBeaten, isSpared, reached, spared } from './spare.ts';

const newt = (o = {}) => ({ id: 1, type: 'nimbell', isMob: true, health: 20, maxHealth: 60, position: { x: 0, y: 0, z: 0 }, ...o }) as unknown as Mob;
const yes = () => true;
/** As CombatSystem deals it. */
const hit = (e: Mob, damage: number, source: Parameters<typeof spared>[2], at: number, wanted = yes) => { e.health -= spared(e, damage, source, at, wanted); return e.health; };

it('the blow, the burn or the pet that would kill a creature the player wants leaves it lying at one health', () => {
  for (const source of ['player', 'player-blade', 'player-dot', 'ally'] as const) {
    const e = newt();
    expect(hit(e, 500, source, 1000), source).toBe(1);
    expect(isBeaten(e, 1000 + BEATEN_MS - 1) && !isBeaten(e, 1000 + BEATEN_MS)).toBe(true);
    expect(e.staggerUntil, 'it neither moves nor strikes').toBe(1000 + BEATEN_MS);
    hit(e, 50, 'player-dot', 3000); hit(e, 50, 'ally', 4000);
    expect(e.health, 'nothing but a blow meant for it ends it there').toBe(1);
  }
});

it('the end of the flurry does not finish it, and a blow after that does', () => {
  const e = newt();
  hit(e, 500, 'player-blade', 1000);
  expect(hit(e, 500, 'player-blade', 1000 + SAFE_MS - 100)).toBe(1);
  expect(hit(e, 500, 'player-blade', 1000 + SAFE_MS + 100)).toBeLessThan(0);
});

it('it is spared once in its life; one that nobody wants, an elite and a hazard\'s victim are not spared at all', () => {
  const e = newt();
  hit(e, 500, 'player', 1000);
  expect(hit(e, 5, 'player', 1000 + BEATEN_MS + 1)).toBeLessThan(1);
  expect(hit(newt(), 500, 'player', 1000, () => false)).toBeLessThan(0);
  expect(hit(newt({ elite: 'ember' }), 500, 'player', 1000)).toBeLessThan(0);
  expect(hit(newt(), 500, 'hazard', 1000)).toBeLessThan(0);
  expect(hit(newt(), 5, 'player', 1000), 'a blow that does not kill is a blow').toBe(15);
});

it('one the player has asked for is left to them by their pets, however strong it is, and for a while only', () => {
  const e = newt({ id: 9 });
  expect(isSpared(e, 1000, null)).toBe(false);
  Object.assign(reached, { at: 1000, id: 9 });
  expect([isSpared(e, 1000 + REACH_MS - 1, null), isSpared(newt(), 1001, null), isSpared(e, 1000 + REACH_MS, null)]).toEqual([true, false, false]);
  Object.assign(reached, { at: -Infinity, id: null });
});
