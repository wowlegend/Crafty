import { expect, it } from 'vitest';
import { STRINGS } from '../i18n/strings.ts';
import { pikeSays } from './hearsay.ts';

it('Old Pike says what comes next, and to whoever asks again what they have not found yet, each thing once', () => {
  const s = { travelGear: {}, fishBook: {}, ship: null, squad: [] } as unknown as Parameters<typeof pikeSays>[0];
  const asks = (n: number, road: Parameters<typeof pikeSays>[1] = 'road.bell') => Array.from({ length: n }, () => pikeSays(s, road));
  expect(asks(5)).toEqual(['road.bell', 'hearsay.kite', 'hearsay.fish', 'hearsay.ship', 'road.bell']);
  s.travelGear = { glider: true };
  expect(asks(3, 'road.home'), 'with the kite in hand he says to leap').toEqual(['road.home', 'hearsay.leap', 'hearsay.fish']);
  for (const table of Object.values(STRINGS)) for (const line of ['kite', 'leap', 'fish', 'ship', 'pat']) expect(table[`hearsay.${line}` as 'hearsay.kite']).toBeTruthy();
});
