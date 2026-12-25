import { expect, it } from 'vitest';
import { waysToKeep } from './keepFile.ts';

it('a picture is offered only the ways that work where it is taken', () => {
  const ways = (at: Partial<Parameters<typeof waysToKeep>[0]>) => waysToKeep({ ios: false, inside: false, shares: false, copies: false, ...at }).join();
  expect(ways({ copies: true }), 'a computer').toBe('save,copy');
  expect(ways({ shares: true }), 'an Android phone').toBe('save,share');
  expect(ways({ ios: true, shares: true }), 'an iPhone').toBe('sheet');
  expect(ways({ ios: true }), 'an iPhone whose sheet refused').toBe('hold');
  expect(ways({ inside: true }), 'inside another app').toBe('hold');
});
