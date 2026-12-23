import { describe, it, expect } from 'vitest';
import { joined, joins, notificationText, toNotification } from './notifications.js';
import { t } from '../i18n/i18n.js';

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
