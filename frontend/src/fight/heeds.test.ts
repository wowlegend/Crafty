import { expect, it } from 'vitest';
import { Heeds, type Heeded } from './heeds.ts';

const eye = { x: 0, y: 1.5, z: 0 };
const thing = (x: number, z: number, holds = false, far = 10): Heeded => ({ of: {}, at: { x, y: 0.5, z }, far, holds });
const go = (h: Heeds, s: number, things: Heeded[], yaw = 0) => { for (let t = 0; t < s; t += 1 / 30) h.step(1 / 30, eye, yaw, () => things); return h.now?.of ?? null; };

it('keeps its eyes on a chest, however near a neighbour comes', () => {
  const chest = thing(3, 8, true), folk = thing(0, 2), h = new Heeds();
  expect(go(h, 1, [folk, chest])).toBe(chest.of);
  expect(go(h, 20, [folk, chest])).toBe(chest.of);
});

it('gives a neighbour a glance, and then leaves them be', () => {
  const folk = thing(1, 3), h = new Heeds();
  expect(go(h, 1, [folk])).toBe(folk.of);
  expect(go(h, 3, [folk])).toBeNull();
  expect(go(h, 8, [folk])).toBeNull();
  expect(go(h, 6, [folk])).toBe(folk.of);
});

it('looks at nothing behind its back or out of reach, and lets go of what it has passed', () => {
  const h = new Heeds(), chest = thing(0, 5, true);
  expect(go(h, 1, [thing(0, -4, true), thing(0, 12, true)])).toBeNull();
  expect(go(h, 1, [chest])).toBe(chest.of);
  expect(go(h, 1, [chest], Math.PI)).toBeNull();
});

it('does not go to and fro between two as near as each other', () => {
  const a = thing(-2, 5, true), b = thing(2, 5.1, true), h = new Heeds();
  const first = go(h, 1, [a, b]);
  a.at = { ...a.at, z: 5.4 };
  expect(go(h, 2, [a, b])).toBe(first);
});
