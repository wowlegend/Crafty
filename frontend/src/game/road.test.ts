import { expect, it } from 'vitest';
import { goalOf, lairTold, type Traveller } from './road.ts';
import { PIECES } from './story.ts';

const done = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { heard: true, done: true }]));
const ring = (...ids: string[]) => ({ ring: Object.fromEntries(ids.map((id) => [id, true])) });
const at = (index: number, missions: Traveller['missions'] = {}, more: Traveller = {}) => goalOf({ questSpine: { index }, missions, hearthLit: true, ...more });

it('there is one thing to do from the first fight to the giant, and each piece won is seen rising before the next is looked for', () => {
  expect(goalOf({})).toBeNull();
  expect([at(0, {}, { hearthLit: false }), at(0, {}, { coach: 'coach.brute' }), at(0), at(1), at(2)]).toEqual(['fight', 'fight', 'pike', 'shield', 'night']);
  expect([at(3), at(3, { bell: { heard: true } }), at(3, { bell: { seen: true } })]).toEqual(['ring', 'bell', 'bell']);
  expect(at(3, done('bell'))).toBe('home');
  expect(at(3, { ...done('bell'), mirror: { heard: true } })).toBe('mirror'); // they never went home, and were told of the next all the same
  expect(at(3, { ...done('bell'), mend: ring('bell') })).toBe('ring');
  const five = PIECES.slice(0, 5);
  expect(at(3, done(...five))).toBe('home');
  expect(at(3, { ...done(...five), mend: ring(...five) })).toBe('dragon');
  expect(at(3, { ...done(...PIECES), mend: ring(...PIECES) }), 'a giant beaten before the dragon ends no story').toBe('dragon');
  const slain = { bossTier: 1 };
  expect(at(3, { ...done(...five), mend: ring(...five), giant: { heard: true } }, slain)).toBe('giant');
  expect(at(3, { ...done(...PIECES), mend: ring(...PIECES) }, slain)).toBe('free');
});

it('the lair is on no map or compass before a piece of the ring is mended', () => {
  const told = (index: number, missions: Traveller['missions'], more: Traveller = {}) => lairTold({ questSpine: { index }, missions, ...more });
  expect([told(3, {}), told(1, done('bell')), told(3, done('bell')), told(3, {}, { bossDefeated: true })]).toEqual([false, false, true, true]);
});
