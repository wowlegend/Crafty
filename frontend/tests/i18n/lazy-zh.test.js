// The zh-CN table is a chunk of its own (i18n/strings.js loadZhStrings): an English player never downloads it, and a
// flip to zh-CN waits for it, so no frame shows English under a Chinese locale. The setup file loads the table before
// every file; each test here resets the module registry and reads a fresh, unloaded one.
import { describe, it, expect, vi, beforeEach } from 'vitest';

async function fresh() {
  vi.resetModules();
  const strings = await import('../../src/i18n/strings.js');
  const { useGameStore } = await import('../../src/store/useGameStore.jsx');
  const { t } = await import('../../src/i18n/i18n.ts');
  return { ...strings, useGameStore, t };
}

describe('the zh-CN table loads on the flip, not at boot', () => {
  beforeEach(() => { vi.resetModules(); });

  it('a fresh game holds no zh-CN line until the flip asks for them', async () => {
    const { STRINGS, zhStringsLoaded } = await fresh();
    expect(zhStringsLoaded()).toBe(false);
    expect(Object.keys(STRINGS['zh-CN'])).toEqual([]);
  });

  it('the flip waits for the table, then shows Chinese', async () => {
    const { useGameStore, t, loadZhStrings, zhStringsLoaded } = await fresh();
    useGameStore.getState().setLocale('zh-CN');
    expect(useGameStore.getState().locale, 'the locale flipped before its lines were here').toBe('en');
    await loadZhStrings();
    await Promise.resolve();
    expect(zhStringsLoaded()).toBe(true);
    expect(useGameStore.getState().locale).toBe('zh-CN');
    expect(t('ui.inventory')).toBe('背包');
  });

  it('a flip back to en before the table arrives wins', async () => {
    const { useGameStore, loadZhStrings } = await fresh();
    useGameStore.getState().setLocale('zh-CN');
    useGameStore.getState().setLocale('en');
    await loadZhStrings();
    await Promise.resolve();
    expect(useGameStore.getState().locale).toBe('en');
  });

  it('a failed fetch leaves English and the next pick of Chinese fetches again', async () => {
    vi.doMock('../../src/i18n/zhStrings.js', () => { throw new Error('offline'); });
    const { useGameStore, loadZhStrings } = await fresh();
    useGameStore.getState().setLocale('zh-CN');
    await expect(loadZhStrings()).rejects.toThrow();
    await Promise.resolve();
    expect(useGameStore.getState().locale).toBe('en');
    vi.doUnmock('../../src/i18n/zhStrings.js');
    useGameStore.getState().setLocale('zh-CN');
    await loadZhStrings();
    await Promise.resolve();
    expect(useGameStore.getState().locale).toBe('zh-CN');
  });

  it('a line a chunk merged before the table arrived keeps its text', async () => {
    const { STRINGS, loadZhStrings } = await fresh();
    STRINGS['zh-CN']['ui.inventory'] = 'kept';
    await loadZhStrings();
    expect(STRINGS['zh-CN']['ui.inventory']).toBe('kept');
    expect(STRINGS['zh-CN']['ui.equip']).toBe('装备');
  });
});
