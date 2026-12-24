// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { PANEL_FLAGS } from '../../src/ui/panelState.js';
import { openOnly } from '../../src/ui/panelGroups.ts';

const heard = [];
vi.mock('../../src/audio/SoundManager', () => ({ useGameSounds: () => ({ playUIOpen: () => heard.push('open'), playUIClose: () => heard.push('close') }) }));
const { default: UISounds } = await import('../../src/ui/UISounds.jsx');

const during = (fn) => { heard.length = 0; act(fn); return [...heard]; };
const show = (flag) => () => openOnly(flag);

afterEach(() => { cleanup(); useGameStore.setState(useGameStore.getInitialState()); });

describe('every panel opens and closes with a sound', () => {
  it('one open and one close each, whichever panel it is', () => {
    render(<UISounds />);
    for (const flag of PANEL_FLAGS) {
      expect(during(show(flag)), `${flag} opened`).toEqual(['open']);
      expect(during(() => openOnly(null)), `${flag} closed`).toEqual(['close']);
    }
  });

  it('a step from tab to tab, or from Settings to the worlds, is neither', () => {
    render(<UISounds />);
    act(show('showInventory'));
    expect(during(show('showPowers')), 'Gear to Talents').toEqual([]);
    expect(during(() => { useGameStore.setState({ showPowers: false }); useGameStore.setState({ showWorldManager: true }); }), 'one panel for another').toEqual([]);
  });
});
