import { expect, it } from 'vitest';
import { HOME, chillOf, freedFrom, homeIn, stepFreed } from './freed.ts';

const flown = (at: { x: number; y: number; z: number }, more = {}) => {
  const f = freedFrom({ position: at, type: 'zombie', ...more }, false, 1)!;
  let s = 0, top = -Infinity, was = { ...f.at }, most = 0;
  while (!stepFreed(f, 1 / 60)) { s += 1 / 60; top = Math.max(top, f.at.y); most = Math.max(most, Math.hypot(f.at.x - was.x, f.at.y - was.y, f.at.z - was.z)); was = { ...f.at }; if (s > 20) throw new Error('it never came home'); }
  return { f, s, top, most };
};

it('the light of a Husk rises, turns warm and comes to the fire, from beside it and from the end of the land', () => {
  for (const [x, z, within] of [[6, 9, 2.2], [90, -40, 4.2], [900, 300, 4.8]]) {
    const { f, s, top } = flown({ x, y: 50, z });
    expect(Math.hypot(f.at.x - HOME.x, f.at.y - HOME.y, f.at.z - HOME.z)).toBeLessThan(0.01);
    expect(s).toBeLessThan(within);
    expect(Math.abs(s - homeIn({ x, y: 50, z })), 'the fire is lit as the light is in it').toBeLessThan(0.1);
    expect(top).toBeGreaterThan(51.5);
    expect(chillOf(f)).toBe(0);
  }
  expect(flown({ x: 90, y: 50, z: -40 }).most, 'no leap from one frame to the next').toBeLessThan(2);
});

it('in a hall it only rises, a beast has none, and an ally keeps its own', () => {
  const { f } = flown({ x: 60, y: 20, z: 60 }, { mission: 'bell' });
  expect(Math.hypot(f.at.x - 60, f.at.z - 60)).toBeLessThan(0.3);
  expect(freedFrom({ position: HOME, type: 'cow', passive: true }, true)).toBeNull();
  expect(freedFrom({ position: HOME, type: 'skitterling' })).toBeNull();
  expect(freedFrom({ position: HOME, type: 'skitterling' }, true), 'who falls before the fire is lit lights it').not.toBeNull();
  expect(freedFrom({ position: HOME, type: 'zombie', isAlly: true })).toBeNull();
});
