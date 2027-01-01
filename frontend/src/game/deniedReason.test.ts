import { afterEach, expect, it } from 'vitest';
import { useGameStore } from '../store/useGameStore.jsx';
import { DENIED, deniedReason, type DenyKind } from './deniedReason.ts';

afterEach(() => useGameStore.setState({ locale: 'en' }));

it('every refusal says why, in the player\'s language', () => {
  for (const kind of Object.keys(DENIED) as DenyKind[]) {
    const [en, zh] = (['en', 'zh-CN'] as const).map((locale) => { useGameStore.setState({ locale }); return deniedReason(kind); });
    expect(en, kind).not.toBe(DENIED[kind]);
    expect(zh, kind).toMatch(/[\u4e00-\u9fff]/);
    expect(zh, kind).not.toBe(en);
  }
});

it('what comes later says at which level', () => {
  expect(deniedReason('element-shut', 5)).toBe('This element comes at level 5');
  expect(deniedReason('bind-shut')).toBe('Binding monsters comes with your first morning');
});
