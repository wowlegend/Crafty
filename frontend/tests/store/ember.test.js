// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import PRE_CUT from '../fixtures/pre-cut-save.json';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { useSurvivalMode } from '../../src/world/survivalSystem.js';
import { buildSaveData } from '../../src/game/saveSchema.js';
import { ROAR_COST, PLACE_GAIN, DAILY_BUILD_CAP, EMBER_MAX, emberFromSave, readBuildDay } from '../../src/game/ember.js';

const S = () => useGameStore.getState();
const oldSave = () => structuredClone(PRE_CUT); // a world from before there was one bar
const save = () => JSON.parse(JSON.stringify(buildSaveData(S(), { position: { x: 0, y: 18, z: 0 } })));

beforeEach(() => useGameStore.setState(useGameStore.getInitialState(), true));
afterEach(() => { cleanup(); useGameStore.setState(useGameStore.getInitialState(), true); });

describe('the bar', () => {
  it('holds whole numbers from 0 to full, whatever it is given', () => {
    S().gainEmber(12.4);
    expect(S().ember).toBe(12);
    S().gainEmber(1000);
    expect(S().ember).toBe(EMBER_MAX);
    S().gainEmber(-500);
    S().gainEmber(NaN);
    expect(S().ember).toBe(0);
  });

  it('refuses a spend one short and takes nothing, and pays the price from there up', () => {
    useGameStore.setState({ ember: ROAR_COST - 1 });
    expect([S().spendEmber(ROAR_COST), S().ember]).toEqual([false, ROAR_COST - 1]);
    expect([S().spendEmber(25), S().ember]).toEqual([true, ROAR_COST - 26]);
  });

  // A store write wakes every subscriber and the autosave.
  it('a gain or a placement that changes nothing writes nothing', () => {
    for (const [why, set, does] of [
      ['a night placement', { isDay: false }, () => S().accrueBuildEmber()],
      ['a placement past the cap', { emberBuildDay: { night: 2, built: DAILY_BUILD_CAP } }, () => S().accrueBuildEmber()],
      ['a placement at a full bar on a new day', { ember: EMBER_MAX, emberBuildDay: { night: 1, built: DAILY_BUILD_CAP } }, () => S().accrueBuildEmber()],
      ['a gain at a full bar', { ember: EMBER_MAX }, () => S().gainEmber(16)],
      ['a gain of nothing', {}, () => S().gainEmber(0)],
    ]) {
      useGameStore.setState({ isDay: true, nightCount: 2, ember: 10, emberBuildDay: { night: 2, built: 6 }, ...set });
      const before = S();
      does();
      expect(S(), why).toBe(before);
    }
  });
});

it('building fills it by day only, so much a day and never to the roar, and the next day again', () => {
  useGameStore.setState({ isDay: true, nightCount: 2 });
  for (let i = 0; i < DAILY_BUILD_CAP / PLACE_GAIN; i++) S().accrueBuildEmber();
  expect(S().ember).toBe(DAILY_BUILD_CAP);
  expect(DAILY_BUILD_CAP).toBeLessThan(ROAR_COST);
  S().accrueBuildEmber();
  expect(S().ember, 'past the cap').toBe(DAILY_BUILD_CAP);
  useGameStore.setState({ nightCount: 3 });
  S().accrueBuildEmber();
  expect(S().ember, 'the next day').toBe(DAILY_BUILD_CAP + PLACE_GAIN);
  useGameStore.setState({ isDay: false });
  S().accrueBuildEmber();
  expect(S().ember, 'at night').toBe(DAILY_BUILD_CAP + PLACE_GAIN);
});

describe('in the save', () => {
  it('the bar and what building gave today come back, and what is damaged is brought in bounds', () => {
    useGameStore.setState({ ember: 63, emberBuildDay: { night: 4, built: 18 } });
    const saved = save();
    useGameStore.setState(useGameStore.getInitialState(), true);
    S().loadWorldData(saved);
    expect([S().ember, S().emberBuildDay]).toEqual([63, { night: 4, built: 18 }]);
    S().loadWorldData({ ...saved, progression: { ...saved.progression, ember: 400, emberBuildDay: { night: 'x', built: 999 } } });
    expect([S().ember, S().emberBuildDay]).toEqual([EMBER_MAX, { night: 0, built: DAILY_BUILD_CAP }]);
    expect([undefined, { night: 2.7, built: -3 }, [1, 2]].map(readBuildDay)).toEqual([{ night: 0, built: 0 }, { night: 2, built: 0 }, { night: 0, built: 0 }]);
  });

  it('a reload does not renew the day\'s building', () => {
    useGameStore.setState({ isDay: true, nightCount: 1, emberBuildDay: { night: 1, built: DAILY_BUILD_CAP } });
    const saved = save();
    useGameStore.setState(useGameStore.getInitialState(), true);
    S().loadWorldData(saved);
    useGameStore.setState({ isDay: true });
    const before = S().ember;
    S().accrueBuildEmber();
    expect(S().ember).toBe(before);
  });

  it('an old save\'s four banks become the bar, once: a bar of its own is read as it is, an emptied one too', () => {
    const p = PRE_CUT.progression;
    expect(emberFromSave(p)).toBe(75);
    expect(emberFromSave({ ...p, ember: 12 })).toBe(12);
    expect(emberFromSave({ ...p, ember: 0 })).toBe(0);
    expect(emberFromSave({ ferocityBanked: NaN, kineticBanked: 20, soulBanked: -40 })).toBe(20);
    expect(emberFromSave({ ferocityBanked: 1e6, kineticBanked: 60 })).toBe(EMBER_MAX);
  });

  it('a save that says nothing of it takes nothing from the world played before', () => {
    const { progression: _gone, ...bare } = oldSave();
    for (const [data, ember] of [[oldSave(), 75], [bare, 0]]) {
      useGameStore.setState({ ember: 90, emberBuildDay: { night: 0, built: DAILY_BUILD_CAP } });
      S().loadWorldData(data);
      expect([S().ember, S().emberBuildDay]).toEqual([ember, { night: 0, built: 0 }]);
    }
    useGameStore.setState({ ember: 80, emberBuildDay: { night: 6, built: 30 } });
    S().startNewWorld('ember-fresh');
    expect([S().ember, S().emberBuildDay.built], 'a new world').toEqual([0, 0]);
  });
});

describe('dawn empties the bar', () => {
  /** The survival hook as App mounts it, given the day it is before and after `does`. */
  function crossing(does) {
    const { rerender } = renderHook(({ d }) => useSurvivalMode(d), { initialProps: { d: S().isDay } });
    act(does);
    rerender({ d: S().isDay });
    return [S().isDay, S().ember];
  }
  const later = () => S().setGameTime((t) => t + 100);

  it('and nightfall does not', () => {
    useGameStore.setState({ gameTime: 1150, isDay: false, nightCount: 1, lastRewardedNight: 1, ember: 70 });
    expect(crossing(later)).toEqual([true, 0]);
    useGameStore.setState({ gameTime: 550, isDay: true, nightCount: 0, ember: 70 });
    expect(crossing(later)).toEqual([false, 70]);
  });

  it('nor does a save made by day and opened by night, old or new', () => {
    useGameStore.setState({ gameTime: 100, isDay: true, ember: 42 });
    for (const [data, ember] of [[save(), 42], [oldSave(), 75]]) {
      useGameStore.setState({ gameTime: 700, isDay: false, nightCount: 0, ember: 10 });
      expect(crossing(() => S().loadWorldData(data))).toEqual([true, ember]);
    }
    expect(save().progression.ember).toBe(75);
  });
});
