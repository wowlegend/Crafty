import { describe, it, expect } from 'vitest';
import { siegeWarning as siegeNotice } from '../../src/game/dayNight.js';
import { tIn } from '../../src/i18n/i18n.ts';

// siegeWarning hands the notification channel a dictionary key and its vars; these read what it says in each locale.
const siegeWarning = (n, locale = 'en') => { const w = siegeNotice(n); return tIn(locale, w.key, w.vars); };

describe('siegeWarning (pure)', () => {
  it('includes the night NUMBER', () => {
    expect(siegeWarning(1)).toMatch(/Night 1/);
    expect(siegeWarning(7)).toMatch(/Night 7/);
  });
  it('escalates the phrasing across night tiers', () => {
    const early = siegeWarning(1);
    const mid = siegeWarning(4);
    const late = siegeWarning(9);
    expect(early).not.toBe(mid);
    expect(mid).not.toBe(late);
    expect(early).not.toBe(late);
  });
  it('reads in Chinese under zh-CN, with the same number and a phrase per tier', () => {
    expect(siegeWarning(3, 'zh-CN')).toMatch(/^第 3 夜/);
    expect(siegeWarning(1, 'zh-CN')).not.toBe(siegeWarning(9, 'zh-CN').replace('9', '1'));
    expect(siegeWarning(3, 'zh-CN'), 'an English siege notice under zh-CN').not.toMatch(/[A-Za-z]{2,}/);
  });
  it('clamps a nullish / <=0 / NaN night to night 1 (never "Night 0")', () => {
    expect(siegeWarning(0)).toMatch(/Night 1/);
    expect(siegeWarning(undefined)).toMatch(/Night 1/);
    expect(siegeWarning(NaN)).toMatch(/Night 1/);
    expect(siegeWarning(-3)).toMatch(/Night 1/);
  });
});

