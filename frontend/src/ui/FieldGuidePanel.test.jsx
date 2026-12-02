// @vitest-environment jsdom
// The Field Guide's starter choice, driven as the player drives it over the live store: a world with no creature is
// shown the four first stages, a click on one stands it in the squad and closes the guide, and the offer is gone after.
// NOT CHECKED: the creature's body in the canvas, which MobModel draws and the lookbook shows.
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore.jsx';
import { installCreatures } from '../creatures/creatureChunk.js';
import { installSquadPersistence } from '../world/squadPersistence.js';
import { ecs, alliesQuery } from '../ecs/world';
import { EMPTY_GUIDE, noteInGuide } from '../game/fieldGuide.js';
import { FieldGuidePanel } from './FieldGuidePanel.jsx';

let off = null;
beforeAll(() => { installCreatures(useGameStore); });
afterEach(() => {
  cleanup();
  off?.();
  off = null;
  for (const a of [...alliesQuery.entities]) ecs.remove(a);
});

const fresh = (extra = {}) => {
  useGameStore.setState({ squad: [], fieldGuide: EMPTY_GUIDE, playerPosition: { x: 4, y: 20, z: 4 }, addNotification: vi.fn(), ...extra });
  off = installSquadPersistence(useGameStore);
};

describe('the starter choice in the Field Guide', () => {
  it('offers a world with no creature the four first stages, and the one chosen joins the squad', () => {
    fresh();
    const onClose = vi.fn();
    render(<FieldGuidePanel onClose={onClose} />);
    expect(screen.getByTestId('starter-choice')).toBeTruthy();
    expect(['scorchnewt', 'rimelet', 'coilet', 'runekit'].map((id) => !!screen.queryByTestId(`starter-choose-${id}`)),
      'a starter card is missing').toEqual([true, true, true, true]);

    act(() => { fireEvent.click(screen.getByTestId('starter-choose-coilet')); });
    expect(alliesQuery.entities.map((a) => a.type), 'the chosen creature did not join').toEqual(['coilet']);
    const s = useGameStore.getState();
    expect(s.squad, 'the roster did not take it').toEqual([{ type: 'coilet' }]);
    expect(s.fieldGuide.bound, 'the guide did not mark it bound').toEqual(['coilet']);
    expect(s.addNotification, 'the player was not told it joined').toHaveBeenCalledTimes(1);
    expect(onClose, 'the guide did not close back to play').toHaveBeenCalledTimes(1);

    cleanup();
    render(<FieldGuidePanel onClose={onClose} />);
    expect(screen.queryByTestId('starter-choice'), 'the offer came again after a creature joined').toBeNull();
  });

  it('is not offered to a world that has bound a creature', () => {
    fresh({ fieldGuide: noteInGuide(EMPTY_GUIDE, [], ['rimelet']) });
    render(<FieldGuidePanel onClose={() => {}} />);
    expect(screen.queryByTestId('starter-choice')).toBeNull();
  });
});
