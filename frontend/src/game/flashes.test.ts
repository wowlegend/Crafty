// However many things light the picture up at once, it is light that never comes and goes more than three times a second.
import { beforeEach, expect, it } from 'vitest';
import { mayLight, raise, sinks, type Whose } from './flashes.ts';

beforeEach(() => { mayLight('great', -1e9); });

/** When a new flash began, of `asks` (who, every so many ms, from when) over `ms`. */
function begun(ms: number, asks: readonly [Whose, number, number][]) {
  const at: { t: number; whose: Whose }[] = [];
  for (let t = 1000; t < 1000 + ms; t += 1) for (const [whose, every, from] of asks) if ((t - from) % every === 0 && mayLight(whose, t) && !(t - (at.at(-1)?.t ?? -Infinity) <= 70)) at.push({ t, whose });
  return at;
}
const most = (at: { t: number }[]) => Math.max(...at.map(({ t }) => at.filter((o) => o.t >= t && o.t < t + 1000).length));

it('no second holds more than three flashes, whoever begins them', () => {
  const all: [Whose, number, number][] = [['glint', 70, 5], ['blow', 90, 0], ['theirs', 50, 13], ['own', 130, 40], ['great', 210, 77]];
  for (let n = 1; n < 32; n++) {
    mayLight('great', -1e9);
    const at = begun(8000, all.filter((_, i) => n & (1 << i)));
    expect(at.length).toBeGreaterThan(7);
    expect(most(at)).toBeLessThanOrEqual(3);
  }
});

it('a great moment is seen though glints and spells are thick, and friends are seen among them', () => {
  const at = begun(8000, [['glint', 90, 0], ['own', 330, 40], ['theirs', 100, 50]]);
  expect(at.filter((a) => a.whose === 'theirs').length).toBeGreaterThan(3);
  expect(at.filter((a) => a.whose === 'own').length).toBeGreaterThan(7);
  let waited = 0;
  while (!mayLight('great', 9000 + waited)) waited += 10;
  expect(waited).toBeLessThan(420);
});

it('every blow of the player\'s own is lit whatever glints and others do beside them, and a friend who fights along is seen once a second', () => {
  let dark = 0;
  for (let t = 1000; t < 21_000; t++) { if (t % 90 === 0) mayLight('glint', t); if (t % 110 === 50) mayLight('theirs', t); if (t % 430 === 300 && !mayLight('blow', t)) dark += 1; }
  expect(dark).toBeLessThanOrEqual(1); // one, where others had just lit up before the player struck at all
  mayLight('great', -1e9);
  // A spell every third of a second, and a friend who strikes every 0.7 s.
  expect(begun(20_000, [['own', 330, 0], ['theirs', 700, 150]]).filter((a) => a.whose === 'theirs').length).toBeGreaterThan(14);
});

it('all that bursts in one moment is one flash, and a spell thrown as fast as a hand can is lit nearly every time', () => {
  expect([5000, 5030, 5070].map((t) => mayLight('own', t))).toEqual([true, true, true]);
  expect(mayLight('own', 5140)).toBe(false);
  mayLight('great', -1e9);
  expect(begun(9900, [['own', 330, 0]]).length).toBeGreaterThan(20);
});

it('a lamp that quick blows raise stands, and does not blink', () => {
  const lamp = { intensity: 0 };
  let dips = 0, low = false;
  for (let t = 1000; t < 4000; t += 10) {
    if (t % 110 === 0) raise(lamp, 4, () => mayLight('blow', t), t);
    sinks(lamp, Math.exp(-0.17), t);
    if (t > 1200 && lamp.intensity < 3 !== low) { low = !low; dips += 1; }
  }
  expect(dips).toBeLessThanOrEqual(1);
});
