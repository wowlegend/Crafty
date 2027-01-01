// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { AS_THEY_CAME, chooseLook, earnHat, earnStep, hatsOwned, lookCode, lookTold, PARTS, readLookAgain, STEPS, stepsOwned, swatchOf, SWATCHES, useOwnLook } from './looks.ts';
import { BODIES } from '../night/lords/rules.ts';

beforeEach(() => { localStorage.clear(); readLookAgain(); });

test('a colour chosen is worn, kept for the next visit, and goes back to as they came', () => {
  chooseLook('hair', 8);
  expect(swatchOf(useOwnLook.getState().look, 'hair')).toBe(SWATCHES.hair[7]);
  useOwnLook.setState({ look: AS_THEY_CAME });
  readLookAgain();
  expect(useOwnLook.getState().look.hair).toBe(8);
  chooseLook('hair', 0);
  expect(swatchOf(useOwnLook.getState().look, 'hair')).toBeNull();
});

test('a friend is told every colour there is', () => {
  for (const part of PARTS) for (let n = 0; n <= SWATCHES[part].length; n++) expect(lookTold(lookCode({ ...AS_THEY_CAME, [part]: n }))[part]).toBe(n);
});

test('whatever else a friend\'s page sends is a hero as they came', () => {
  for (const bad of [undefined, null, 7, {}, '', 'red', '-1.99.1e9.1,5.NaN.', '1'.repeat(4000), '0.0.0.0.0.0.0.0.0'])
    expect(lookTold(bad)).toEqual(AS_THEY_CAME);
});

test('a hat a mission gives is there once it is finished, and stays in the worlds after', () => {
  const captain = SWATCHES.hat.indexOf('captain') + 1, straw = SWATCHES.hat.indexOf('straw') + 1;
  expect(hatsOwned({}).has(captain)).toBe(false);
  expect(hatsOwned({}).has(straw)).toBe(true);
  expect(hatsOwned({ maps: { done: true } }).has(captain)).toBe(true);
  expect(hatsOwned({}).has(captain)).toBe(true);
});

test('a guest wins the hat of the mission they had part in, once, and none for what their host had done', () => {
  expect(earnHat('tower')).toBe('star');
  expect(earnHat('tower')).toBeNull();
  expect(earnHat('bell')).toBeNull();
  const names = [...hatsOwned()].map((n) => SWATCHES.hat[n - 1]);
  expect(names).toContain('star');
  expect(names).not.toContain('captain');
});

test('a lord of the night leaves its tread to whoever beats it, once; the flowers are anybody\'s', () => {
  localStorage.clear();
  expect([...stepsOwned()]).toEqual([1]);
  expect(earnStep('spider')).toBe('webs');
  expect(earnStep('spider')).toBeNull();
  expect(earnStep('zombie')).toBeNull();
  expect(earnStep('glacimane')).toBe('frost');
  expect([...stepsOwned()]).toEqual([1, 2, 7]);
  expect(earnStep('starlit')).toBe('stars'); // whoever binds a starlit creature
  expect([...stepsOwned()]).toEqual([1, 2, 7, 11]);
  // Every great body of the night has one to leave.
  expect(Object.values(BODIES).map((b) => b.type).filter((type) => !STEPS.some((s) => 'of' in s && s.of === type))).toEqual([]);
});
