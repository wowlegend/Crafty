import { expect, it } from 'vitest';
import { MOST_RUNS, packNight, readNight, type SentNight } from './sentNight.ts';

const night: SentNight = {
  seed: 1234567, landKept: true, flame: 1, level: 9, blade: 'Iron Sword', friends: 2, step: 0, plus: 0,
  lord: { night: 7, type: 'spider', name: [16, 8], natures: ['many', 'thirsting'], saw: null, beat: 1, how: null },
  walls: [['12_40_-9', 6], ['12_41_-9', 6], ['12_42_-9', 3], ['-30_52_20', 16]],
};
const any = () => true;

it('comes back from its link as it went in, walls and all, and the link is short', () => {
  const { code, whole } = packNight(night), back = readNight(code, any)!;
  expect(back).toEqual({ ...night, walls: expect.arrayContaining(night.walls) });
  expect([whole, code.length < 80, /^[\w.-]+$/.test(code)]).toEqual([true, true, true]);
});

it('says how deep the dark was, with walls or without', () => {
  expect(readNight(packNight({ ...night, level: 75 }).code, any), 'a hero past every step still sends one').toMatchObject({ level: 60 });
  for (const walls of [night.walls, []]) expect(readNight(packNight({ ...night, walls, step: 12 }).code, any)).toMatchObject({ step: 12, walls: expect.arrayContaining(walls) });
  expect(readNight(`${packNight({ ...night, step: 12 }).code}9`, any)).toBeNull();
  for (const step of [0, 12]) expect(readNight(packNight({ ...night, walls: [], step, plus: 14 }).code, any), 'the blade is as strong as the sender\'s').toMatchObject({ step, plus: 14, walls: [] });
  expect(readNight(packNight({ ...night, plus: 21 }).code, any)).toBeNull();
});

it('sends what stands nearest the fire of what is too much for a message, and says so', () => {
  const walls = Array.from({ length: MOST_RUNS + 1 }, (_, i): [string, number] => [`${(i % 40) - 20}_50_${Math.floor(i / 40)}`, 3]);
  const { code, whole } = packNight({ ...night, walls });
  expect(whole).toBe(false);
  const back = readNight(code, any)!.walls, far = ([key]: [string, number]) => { const [x, , z] = key.split('_').map(Number); return Math.hypot(x!, z!); };
  expect(back.length).toBe(MOST_RUNS);
  expect(Math.max(...back.map(far))).toBeLessThanOrEqual(Math.max(...walls.map(far)));
  expect(back).toContainEqual(['0_50_0', 3]);
});

it('names every blade in letters that no messenger ends a link at', () => {
  const blade = "Watchman's Pike", { code } = packNight({ ...night, blade });
  expect(code).toMatch(/^[\w.-]+$/);
  expect(readNight(code, (name) => name === blade)!.blade).toBe(blade);
});

it('takes nothing from a link that somebody wrote by hand and that says no night', () => {
  const { code } = packNight(night), parts = code.split('.');
  const changed = (i: number, to: string) => parts.map((p, k) => (k === i ? to : p)).join('.');
  for (const bad of [null, '', '1', 'x'.repeat(5000), changed(0, '2'), changed(1, '-5'), changed(3, '0'), changed(3, '1e9'), changed(4, '99'), changed(7, '0000'), changed(7, '12'), changed(10, '9999'), changed(13, '%%%'), changed(13, 'AAAA')]) expect(readNight(bad, any), String(bad).slice(0, 60)).toBe(null);
  expect(readNight(changed(12, 'Sword_of_Everything'), () => false)!.blade).toBe('Iron Sword');
});
