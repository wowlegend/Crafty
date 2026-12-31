import { describe, it, expect, vi } from 'vitest';
import { resolveDawn } from './dawnSurvival.js';
import { dawnReward } from '../game/dayNight.ts';
import { tIn } from '../i18n/i18n.js';
import { notificationText } from '../ui/notifications.js';
import { NIGHT_STRINGS, mergeStrings } from '../night/nightStrings.js';

// What a dawn notice says in a locale, the way the toast stack shows it (names inside it translated too).
const say = (notice, locale = 'en') => notificationText(notice, (k, v) => tIn(locale, k, v));

describe('a dawn', () => {
  it('after no night pays nothing', () => {
    const grant = vi.fn();
    const { reward, notice } = resolveDawn(0, grant);
    expect(grant).not.toHaveBeenCalled();
    expect([reward, say(notice)]).toEqual([null, 'Dawn breaks! You survived the night!']);
  });

  it('pays the night just survived and says what', () => {
    const paid = { xp: 120, coins: 20, lootItem: 'Emerald', lootRarity: 'epic' }, grant = vi.fn(() => paid);
    const { reward, notice } = resolveDawn(3, grant);
    expect(grant.mock.calls).toEqual([[3]]);
    expect(reward).toBe(paid);
    expect([say(notice), say(notice, 'zh-CN')]).toEqual(['Dawn! +120 XP, +20 coins, Emerald!', '黎明！+120 经验，+20 金币，绿宝石！']);
  });

  it('after a blood moon, which pays no coins, names none', () => {
    mergeStrings(NIGHT_STRINGS);
    const { notice } = resolveDawn(4, () => ({ xp: 200, coins: 0, lootItem: 'Emerald', lootRarity: 'epic' }));
    expect([say(notice), say(notice, 'zh-CN')]).toEqual(['Dawn! +200 XP, Emerald!', '黎明！+200 经验，绿宝石！']);
  });

  it('that finds the fire out pays half, with nothing for the bag, and says why; a blood moon is paid by its monsters', () => {
    const whole = dawnReward(6), half = dawnReward(6, false, false);
    expect([half.xp * 2, half.coins * 2, half.lootItem]).toEqual([whole.xp, whole.coins, null]);
    expect(say(resolveDawn(6, () => half).notice)).toBe(`Dawn. +${half.xp} XP, +${half.coins} coins. A fire that burns till morning pays double.`);
    expect(dawnReward(6, true, false)).toEqual(dawnReward(6, true));
  });

  it('that comes twice (a reload, a remount) counts no second night', () => {
    const { reward, notice } = resolveDawn(3, () => null);
    expect([reward, say(notice)]).toEqual([null, 'Dawn breaks! You survived the night!']);
  });
});
