import { describe, it, expect } from 'vitest';
import { forNow, joined, joins, notificationText, toNotification } from './notifications.js';
import { t } from '../i18n/i18n.js';

it('what is of use this moment does not stand in line, and what can wait does', () => {
  expect((['mission.maps.said.fuse', 'notice.starlit', 'crate.left', 'dark.opened.mark'] as const).map((key) => forNow({ key }))).toEqual([true, true, true, true]);
  expect((['dance.learnt', 'notice.achievementUnlocked', 'mission.lanterns.heard', 'notice.questReward'] as const).map((key) => forNow({ key }))).toEqual([false, false, false, false]);
});

const drop = (...items: string[]) => toNotification('notice.mobDropped', 'loot', { vars: { items }, each: true } as object);

describe('loot reads as one line', () => {
  it('a drop joins the drops on screen, and nothing else', () => {
    const first = drop('iron_nugget');
    expect(joins([first, toNotification('no room', 'warn')], drop('string'))).toBe(first);
    expect(joins([toNotification('no room', 'warn')], drop('string'))).toBeNull();
    expect(joins([first], toNotification('no room', 'warn'))).toBeNull();
  });

  it('counts what is there twice, names the newest three and numbers the rest', () => {
    const all = [drop('a'), drop('b', 'c'), drop('a', 'd'), drop('e')].reduce((into, n) => joined(into, n));
    expect(notificationText(all, t)).toMatch(/e, d, a \u00d72, \+2$/);
  });
});
