import { afterEach, expect, it } from 'vitest';
import { DARK_STEPS, darkAt, theDark } from './theDark.ts';

afterEach(() => theDark.goes());
const fire = { x: 10, y: 50, z: -4 }, run = (s: number) => { for (let i = 0; i < s * 30; i++) theDark.step(1 / 30); };

it('is nowhere until somebody asks for it, and stands round the fire then', () => {
  expect(darkAt(5000, 0)).toBe(0);
  theDark.stands(fire, DARK_STEPS[0]);
  expect([darkAt(fire.x + 20, fire.z), darkAt(fire.x + 40, fire.z)]).toEqual([0, 1]);
});

it('gives way as the fire is fed, the light first, and is where it was asked to be in the end', () => {
  theDark.stands(fire, DARK_STEPS[2]);
  theDark.stands(fire, DARK_STEPS[3]);
  expect(theDark.reach).toBe(DARK_STEPS[2]);
  run(1);
  expect(theDark.ring).toBeGreaterThan(30);
  run(6);
  expect([theDark.reach, theDark.glow]).toEqual([DARK_STEPS[3], 0]);
});

it('comes back slowly as the fire burns down, with no ring of light', () => {
  theDark.stands(fire, 60);
  theDark.stands(fire, 34);
  expect(theDark.glow).toBe(0);
  run(2);
  expect(theDark.reach).toBeGreaterThan(45);
  run(6);
  expect(theDark.reach).toBe(34);
});
