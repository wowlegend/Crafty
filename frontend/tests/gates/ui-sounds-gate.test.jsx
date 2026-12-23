// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { PANEL_FLAGS } from '../../src/ui/panelState.ts';
import { VOICES } from '../../src/audio/synthVoices.ts';
import { panelWrites, applyPanelWrites, closeAllPanels } from '../../src/ui/panelGroups.js';

const heard = [];
vi.mock('../../src/SoundManager', () => ({ useGameSounds: () => ({ playUIOpen: () => heard.push('open'), playUIClose: () => heard.push('close') }) }));
const { default: UISounds } = await import('../../src/ui/UISounds.jsx');

const store = () => useGameStore.getState();
const during = (fn) => { heard.length = 0; act(fn); return [...heard]; };
const show = (flag) => () => applyPanelWrites(panelWrites(flag), store());

afterEach(() => { cleanup(); useGameStore.setState(useGameStore.getInitialState()); });

describe('every panel opens and closes with a sound', () => {
  it('the two voices exist', () => {
    expect([typeof VOICES.uiOpen, typeof VOICES.uiClose]).toEqual(['function', 'function']);
  });

  it('one open and one close each, whichever panel it is', () => {
    render(<UISounds />);
    for (const flag of PANEL_FLAGS) {
      expect(during(show(flag)), `${flag} opened`).toEqual(['open']);
      expect(during(() => closeAllPanels(store())), `${flag} closed`).toEqual(['close']);
    }
  });

  it('a step from tab to tab, or from Settings to the worlds, is neither', () => {
    render(<UISounds />);
    act(show('showInventory'));
    expect(during(show('showSpellUpgrades')), 'Gear to Talents').toEqual([]);
    expect(during(() => { store().setShowSpellUpgrades(false); store().setShowWorldManager(true); }), 'one panel for another').toEqual([]);
  });
});
