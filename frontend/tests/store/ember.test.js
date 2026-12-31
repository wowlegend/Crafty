// @vitest-environment jsdom
// The ember in the store: gained, spent, laid by building under the day's allowance, saved, and gone at dawn. The sums are
// tests/game/ember.test.js.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { useSurvivalMode } from '../../src/world/survivalSystem.js';
import { buildSaveData } from '../../src/game/saveSchema.js';
import { ROAR_COST, PLACE_GAIN, DAILY_BUILD_CAP, EMBER_MAX } from '../../src/game/ember.js';

const S = () => useGameStore.getState();
const start = () => useGameStore.setState(useGameStore.getInitialState(), true);
const onDisk = () => JSON.parse(JSON.stringify(buildSaveData(S(), { position: { x: 0, y: 18, z: 0 } })));
/** A world saved before the one bar: four banks, which come to 75. */
const PRE_CUT = () => JSON.parse(readFileSync('tests/fixtures/pre-cut-save.json', 'utf8'));
const SPENT = (night) => ({ night, built: DAILY_BUILD_CAP });
const build = () => { const was = S().ember; S().accrueBuildEmber(); return S().ember - was; };

beforeEach(start);
afterEach(() => { cleanup(); start(); });

it('the bar holds whole embers, from none to full', () => {
  const after = (n) => { S().gainEmber(n); return S().ember; };
  expect([S().ember, after(12.4), after(1000), after(-500), after(NaN)]).toEqual([0, 12, EMBER_MAX, 0, 0]);
});

it.each([ROAR_COST, 25])('a price of %i is refused one short, with nothing taken, and paid exactly', (cost) => {
  useGameStore.setState({ ember: cost - 1 });
  expect([S().spendEmber(cost), S().ember]).toEqual([false, cost - 1]);
  const had = Math.min(EMBER_MAX, cost + 7);
  useGameStore.setState({ ember: had });
  expect([S().spendEmber(cost), S().ember]).toEqual([true, had - cost]);
});

it('building pays by day until the day\'s allowance is spent; the next day has its own, and the night none', () => {
  useGameStore.setState({ isDay: true, nightCount: 2 });
  let paid = 0;
  for (let i = 0; i < DAILY_BUILD_CAP / PLACE_GAIN + 2; i++) paid += build();
  expect([paid, S().emberBuildDay]).toEqual([DAILY_BUILD_CAP, SPENT(2)]);
  useGameStore.setState({ nightCount: 3, ember: 0 });
  expect(build()).toBe(PLACE_GAIN);
  useGameStore.setState({ isDay: false });
  expect(build()).toBe(0);
});

it('a gain or a block that changes nothing wakes nobody who listens to the store', () => {
  let woken = 0;
  const off = useGameStore.subscribe(() => { woken += 1; });
  for (const [set, act] of [
    [{ isDay: false }, () => S().accrueBuildEmber()],
    [{ isDay: true, nightCount: 2, emberBuildDay: SPENT(2) }, () => S().accrueBuildEmber()],
    [{ ember: EMBER_MAX }, () => S().gainEmber(16)],
    [{ ember: 30 }, () => S().gainEmber(0)],
  ]) {
    useGameStore.setState(set);
    woken = 0;
    act();
    expect(woken, JSON.stringify(set)).toBe(0);
  }
  off();
});

describe('a save', () => {
  it('brings back the bar and what was built that day, so that a reload does not renew the allowance', () => {
    useGameStore.setState({ ember: 63, nightCount: 1, emberBuildDay: SPENT(1) });
    const disk = onDisk();
    start();
    S().loadWorldData(disk);
    useGameStore.setState({ isDay: true });
    expect([S().ember, S().emberBuildDay, build()]).toEqual([63, SPENT(1), 0]);
    S().loadWorldData({ ...disk, progression: { ...disk.progression, ember: 400, emberBuildDay: { night: 'x', built: 999 } } });
    expect([S().ember, S().emberBuildDay]).toEqual([EMBER_MAX, SPENT(0)]);
  });

  it('from before the bar, or a new world, takes nothing from the world played before it', () => {
    const { progression: _, ...bare } = PRE_CUT();
    for (const [load, ember] of [[() => S().loadWorldData(PRE_CUT()), 75], [() => S().loadWorldData(bare), 0], [() => S().startNewWorld('ember-fresh'), 0]]) {
      useGameStore.setState({ isDay: true, nightCount: 0, ember: 90, emberBuildDay: SPENT(0) });
      load();
      expect([S().ember, S().emberBuildDay.built]).toEqual([ember, 0]);
    }
  });
});

describe('dawn empties the bar', () => {
  /** The survival hook as App holds it, while `change` moves the clock. */
  const over = (state, change) => {
    useGameStore.setState(state);
    const { rerender } = renderHook(({ d }) => useSurvivalMode(d), { initialProps: { d: S().isDay } });
    act(change);
    rerender({ d: S().isDay });
    return [S().isDay, S().ember];
  };
  const wait = () => S().setGameTime((t) => t + 100);

  it('as the night ends, and not as it falls', () => {
    expect(over({ gameTime: 1150, isDay: false, nightCount: 1, lastRewardedNight: 1, ember: 70 }, wait)).toEqual([true, 0]);
    expect(over({ gameTime: 550, isDay: true, nightCount: 0, ember: 70 }, wait)).toEqual([false, 70]);
  });

  it('but a day\'s save opened at night is no dawn: it keeps its bar, the four old banks too, and so does the next save', () => {
    useGameStore.setState({ gameTime: 100, isDay: true, ember: 42 });
    for (const [save, ember] of [[onDisk(), 42], [PRE_CUT(), 75]]) {
      expect(over({ gameTime: 700, isDay: false, nightCount: 0, ember: 10 }, () => S().loadWorldData(save))).toEqual([true, ember]);
      expect(onDisk().progression.ember).toBe(ember);
      cleanup();
    }
  });
});
