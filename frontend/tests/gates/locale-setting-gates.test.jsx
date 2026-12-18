// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { SettingsPanel } from '../../src/ui/GamePanels.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { initSettingsPersistence, SETTINGS_KEY } from '../../src/game/settingsPersist.js';

// THE LANGUAGE SETTING A PLAYER CAN REACH (registry AUDIT:replica-1101:4-ui-10). The only locale control was the DEV
// primitives showcase's, and the locale was not saved, so no player of the shipped game could read it in Chinese. The
// Settings panel's language button is clicked here through the real store: the panel's own words turn Chinese, a second
// click turns them back, and the choice is saved and restored by the real persistence glue.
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

describe('Settings: the language', () => {
  it('a click reads the panel in Chinese, a second click in English', async () => {
    panel();
    const toggle = screen.getByTestId('locale-toggle');
    expect(toggle.getAttribute('aria-label'), 'the language button has no accessible name').toMatch(/Language/);
    fireEvent.click(toggle);
    await waitFor(() => expect(useGameStore.getState().locale, 'the click did not switch to Chinese').toBe('zh-CN'));
    expect(screen.getByTestId('settings-panel').textContent, 'the panel does not read in Chinese after the switch').toContain('帧率');
    fireEvent.click(screen.getByTestId('locale-toggle'));
    expect(useGameStore.getState().locale, 'a second click did not switch back').toBe('en');
    expect(screen.getByTestId('settings-panel').textContent).toContain('Frame Rate');
  });

  it('the choice is saved and a later boot restores it', async () => {
    const storage = memoryStorage();
    stop = initSettingsPersistence(useGameStore, () => false, storage);
    panel();
    fireEvent.click(screen.getByTestId('locale-toggle'));
    await waitFor(() => expect(useGameStore.getState().locale).toBe('zh-CN'));
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)).locale, 'the switch to Chinese was not saved').toBe('zh-CN');
    stop();
    useGameStore.getState().setLocale('en');
    stop = initSettingsPersistence(useGameStore, () => false, storage);
    await waitFor(() => expect(useGameStore.getState().locale, 'a boot did not restore the saved language').toBe('zh-CN'));
  });
});
