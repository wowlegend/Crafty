import { expect, it } from 'vitest';
import { liveGear, wasPaid, withPaid } from './gear.ts';

it('a waterfall that has paid is remembered however many rainbows and storms have paid since', () => {
  let gear = liveGear({ paid: withPaid({}, 7, 'carp 12_-3') });
  for (let i = 0; i < 80; i++) gear = liveGear({ paid: withPaid(gear, 7, `${i % 2 ? 'gyre' : 'bow'} ${i}`) });
  expect(wasPaid(gear, 7, 'carp 12_-3')).toBe(true);
  expect(wasPaid(gear, 7, 'gyre 79')).toBe(true);
  expect(gear.paid!.length).toBeLessThan(20);
});
