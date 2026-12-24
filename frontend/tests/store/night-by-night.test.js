import { it, expect, beforeEach } from 'vitest';
import { dawnReward, siegeParams, DAY_MAX_MOBS } from '../../src/game/dayNight.ts';
import { FIRST_BLOOD_NIGHT } from '../../src/game/bloodMoon.ts';
import { getItemRarity } from '../../src/data/items.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';

const g = () => useGameStore.getState();
const upTo = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i));
const rises = (list) => list.every((v, i) => i === 0 || v >= list[i - 1]) && list.at(-1) > list[0];

beforeEach(() => useGameStore.setState(useGameStore.getInitialState(), true));

it('each night brings more monsters, and more of them hostile, and so does each ring from home by day; all to a limit', () => {
  expect(siegeParams(0).maxMobs).toBe(DAY_MAX_MOBS);
  for (const harder of [(n) => siegeParams(n), (ring) => siegeParams(0, ring), (ring) => siegeParams(2, ring)]) {
    expect([rises(upTo(30, harder).map((p) => p.maxMobs)), rises(upTo(30, harder).map((p) => p.hostileChance))]).toEqual([true, true]);
  }
  expect(siegeParams(99, 99)).toEqual(siegeParams(30, 30));
  expect(siegeParams(99, 99).hostileChance).toBeLessThan(1);
  for (const none of [undefined, null, -5, NaN]) expect(siegeParams(none, none)).toEqual(siegeParams(0, 0));
});

it('a dawn pays more the later the night, and its gift is as rare as it says', () => {
  const nights = [1, 2, 3, 4, 5, 8].map((n) => dawnReward(n));
  expect([rises(nights.map((r) => r.xp)), rises(nights.map((r) => r.coins))]).toEqual([true, true]);
  expect(nights.map((r) => getItemRarity(r.lootItem))).toEqual(['rare', 'rare', 'epic', 'epic', 'legendary', 'legendary']);
});

it('a night is paid once, whatever asks again, and the next one is paid too', () => {
  const pay = dawnReward(1), had = g().inventory.blocks[pay.lootItem] ?? 0;
  expect(g().grantDawnReward(1)).toMatchObject(pay);
  expect(g().grantDawnReward(1)).toBeNull();
  expect([g().totalXP, g().coins, g().inventory.blocks[pay.lootItem], g().lastRewardedNight]).toEqual([pay.xp, pay.coins, had + 1, 1]);
  expect(g().grantDawnReward(2)).toMatchObject(dawnReward(2));
});

it('a blood moon\'s dawn pays no coins: its monsters carried them', () => {
  useGameStore.setState({ worldSeed: 7 });
  expect(g().grantDawnReward(FIRST_BLOOD_NIGHT)).toMatchObject({ xp: dawnReward(FIRST_BLOOD_NIGHT).xp, coins: 0 });
  g().grantDawnReward(FIRST_BLOOD_NIGHT + 1);
  expect(g().coins).toBe(dawnReward(FIRST_BLOOD_NIGHT + 1).coins);
});
