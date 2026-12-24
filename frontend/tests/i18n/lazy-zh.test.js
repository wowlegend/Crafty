// The zh-CN table is a chunk of its own (i18n/strings.js loadZhStrings): an English player never downloads it, and a
// flip to zh-CN waits for it, so no frame shows English under a Chinese locale. The setup file loads the table before
// every file; each test here resets the module registry and reads a fresh, unloaded one.
import { describe, it, expect, vi, beforeEach } from 'vitest';

async function fresh() {
  vi.resetModules();
  const strings = await import('../../src/i18n/strings.js');
  const { useGameStore } = await import('../../src/store/useGameStore.jsx');
  const { t } = await import('../../src/i18n/i18n.js');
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

  it('a failed fetch leaves English, keeps the choice of Chinese through another setting, and the next pick fetches again', async () => {
    vi.doMock('../../src/i18n/zhStrings.js', () => { throw new Error('offline'); });
    const { useGameStore, loadZhStrings } = await fresh();
    const { initSettingsPersistence, SETTINGS_KEY } = await import('../../src/game/settingsPersist.ts');
    const kept = new Map([[SETTINGS_KEY, JSON.stringify({ locale: 'zh-CN' })]]);
    initSettingsPersistence(useGameStore, { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); } });
    await expect(loadZhStrings()).rejects.toThrow();
    await Promise.resolve();
    expect(useGameStore.getState().locale).toBe('en');
    useGameStore.getState().setSfxVolume(0.5);
    expect(JSON.parse(kept.get(SETTINGS_KEY)), 'the volume was saved with the language in force, not the one chosen').toMatchObject({ sfxVolume: 0.5, locale: 'zh-CN' });
    vi.doUnmock('../../src/i18n/zhStrings.js');
    useGameStore.getState().setLocale('zh-CN');
    await loadZhStrings();
    await Promise.resolve();
    expect(useGameStore.getState().locale).toBe('zh-CN');
  });

  it.each([
    ['a browser set to Chinese opens in Chinese on a first visit', 'zh-HK', null, 'zh-CN'],
    ['whoever chose English keeps it there', 'zh-CN', { locale: 'en' }, 'en'],
    ['nobody else asks for a Chinese line', 'fr-FR', null, 'en'],
  ])('%s', async (_, language, kept, opens) => {
    vi.stubGlobal('navigator', { language });
    const { useGameStore, loadZhStrings, zhStringsLoaded } = await fresh();
    const { initSettingsPersistence } = await import('../../src/game/settingsPersist.ts');
    const setItem = vi.fn();
    initSettingsPersistence(useGameStore, { getItem: () => kept && JSON.stringify(kept), setItem });
    expect(useGameStore.getState().localeChoice).toBe(opens);
    if (opens === 'zh-CN') { await loadZhStrings(); await Promise.resolve(); } else expect(zhStringsLoaded()).toBe(false);
    expect(useGameStore.getState().locale).toBe(opens);
    expect(setItem, 'the device\'s language was saved as the player\'s own choice').not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('a line a chunk merged before the table arrived keeps its text', async () => {
    const { STRINGS, loadZhStrings } = await fresh();
    STRINGS['zh-CN']['ui.inventory'] = 'kept';
    await loadZhStrings();
    expect(STRINGS['zh-CN']['ui.inventory']).toBe('kept');
    expect(STRINGS['zh-CN']['ui.resume']).toBe('继续游戏');
  });
});
