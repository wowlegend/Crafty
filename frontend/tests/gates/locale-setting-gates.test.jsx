// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { SettingsPanel } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { initSettingsPersistence, SETTINGS_KEY } from '../../src/game/settingsPersist.js';
import { whenLoaded } from '../_support/whenLoaded.js';

// THE LANGUAGE SETTING A PLAYER CAN REACH (registry AUDIT:replica-1101:4-ui-10). The only locale control was the DEV
// primitives showcase's, and the locale was not saved, so no player of the shipped game could read it in Chinese. The
// Settings panel's language choice is clicked here through the real store: the panel's own words turn Chinese, English
// turns them back, and the choice is saved and restored by the real persistence glue.
//
// Mutation-Proof: see the commit trailer.

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

let stop = () => {};
beforeEach(() => {
  useGameStore.getState().setLocale('en');
});
afterEach(() => {
  stop();
  cleanup();
  useGameStore.getState().setLocale('en');
});

const panel = () => render(<SettingsPanel onClose={() => {}} showStats={false} setShowStats={() => {}} />);
const language = (name) => screen.getByRole('button', { name });
/** The Chinese table is a chunk of its own, and the choice waits for it. */
const chinese = () => whenLoaded(() => useGameStore.getState().locale === 'zh-CN');

describe('Settings: the language', () => {
  it('the choice of Chinese reads the panel in it, and English in English', async () => {
    panel();
    fireEvent.click(language('\u4e2d\u6587'));
    expect(await chinese(), 'the click did not switch to Chinese').toBe(true);
    expect(screen.getByTestId('settings-panel').textContent, 'the panel does not read in Chinese after the switch').toContain('语言');
    fireEvent.click(language('English'));
    expect(useGameStore.getState().locale, 'English did not switch back').toBe('en');
    expect(screen.getByTestId('settings-panel').textContent).toContain('Language');
  });

  it('the choice is saved and a later boot restores it', async () => {
    const storage = memoryStorage();
    stop = initSettingsPersistence(useGameStore, () => false, storage);
    panel();
    fireEvent.click(language('\u4e2d\u6587'));
    expect(await chinese()).toBe(true);
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)).locale, 'the switch to Chinese was not saved').toBe('zh-CN');
    stop();
    useGameStore.getState().setLocale('en');
    stop = initSettingsPersistence(useGameStore, () => false, storage);
    expect(await chinese(), 'a boot did not restore the saved language').toBe(true);
  });
});
