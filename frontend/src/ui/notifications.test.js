import { describe, it, expect, afterEach } from 'vitest';
import { toNotification, admits, notificationText, TOAST_MS } from './notifications.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { loadZhStrings } from '../i18n/strings.js';
import { tIn } from '../i18n/i18n.js';

afterEach(() => useGameStore.setState({ locale: 'en' }));

describe('one notification channel', () => {
  it('the same key twice inside the window shows once; after the window, again', () => {
    const recent = new Map();
    const a = toNotification('notice.dusk', 'warn');
    expect(admits(recent, a.dedupe, 1000)).toBe(true);
    recent.set(a.dedupe, 1000);
    expect(admits(recent, toNotification('notice.dusk', 'warn').dedupe, 1000 + TOAST_MS - 1), 'a repeat inside the window showed').toBe(false);
    expect(admits(recent, a.dedupe, 1000 + TOAST_MS)).toBe(true);
  });

  it('plain text is never dropped (a repeated denial answers each press); an explicit key dedupes it', () => {
    const recent = new Map([['Looted: Bone', 0], ['loot', 0]]);
    expect(toNotification('Looted: Bone', 'loot').dedupe).toBeNull();
    expect(admits(recent, toNotification('Looted: Bone', 'loot').dedupe, 10)).toBe(true);
    expect(admits(recent, toNotification('Looted: Bone', 'loot', { key: 'loot' }).dedupe, 10)).toBe(false);
  });

  it('a key renders in the current language when shown; plain text renders as written', () => {
    const dusk = toNotification('notice.dusk', 'warn');
    expect(dusk).toMatchObject({ key: 'notice.dusk', type: 'warn' });
    expect(notificationText(dusk)).toMatch(/^Dusk/);
    useGameStore.setState({ locale: 'zh-CN' });
    expect(notificationText(dusk)).toBe('黄昏将至，做好准备。');
    expect(notificationText(toNotification('Looted: Bone'))).toBe('Looted: Bone');
  });

  it('a notice raised with `boss` is one of the dragon\'s one-off calls; any other carries no mark, and there is no attack class', () => {
    expect(toNotification('notice.bossAwakens', 'danger', { boss: true }).boss).toBe(true);
    expect(toNotification('notice.dusk', 'warn')).not.toHaveProperty('boss');
    expect(toNotification('notice.dusk', 'warn', { attack: true }), 'the attack class is back').not.toHaveProperty('attack');
    expect(toNotification('Looted: Bone', 'loot', { boss: false })).toEqual({ text: 'Looted: Bone', type: 'loot', dedupe: null });
  });
});

describe('a notice whose every raise is news, with names and lists in its vars', () => {
  it('a key raised with `each` is never dropped as a repeat; without it, it is', () => {
    const recent = new Map([['notice.looted', 0]]);
    expect(toNotification('notice.looted', 'loot', { each: true }).dedupe, 'a loot line was keyed for dropping').toBeNull();
    expect(admits(recent, toNotification('notice.looted', 'loot').dedupe, 10), 'SETUP: a bare key repeat is not dropped').toBe(false);
  });

  it('a list of named parts reads in English, then in Chinese with its separator', async () => {
    const n = toNotification('notice.questReward', 'reward', { vars: { parts: [
      { key: 'notice.xp', vars: { n: 50 } }, { key: 'notice.itemCount', vars: { n: 2, item: { key: 'loot.dawn.rare' } } },
    ] } });
    expect(notificationText(n)).toBe('Reward: +50 XP, +2 Health Potion');
    await loadZhStrings();
    useGameStore.getState().setLocale('zh-CN');
    expect(notificationText(n), 'the parts were not each rendered in Chinese and joined by its separator')
      .toBe(`\u5956\u52b1\uff1a+50 \u7ecf\u9a8c\u3001+2 ${tIn('zh-CN', 'loot.dawn.rare')}`);
  });
});
