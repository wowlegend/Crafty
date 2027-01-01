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
import { BRAID_SEC, stepFusion } from '../world/squadChoices.ts';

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

describe('a starlit one', () => {
  it('has its star and its name in the guide and on the Squad page, and can be seen as its kind is', async () => {
    fresh({ squad: [{ type: 'coilet', starlit: true }], fieldGuide: noteInGuide(EMPTY_GUIDE, [], ['coilet'], ['coilet']) });
    render(<FieldGuidePanel onClose={() => {}} />);
    expect(screen.getByTestId('squad-card-0').textContent).toBe('Starlit Coilet');
    act(() => { fireEvent.click(screen.getByTestId('field-guide-element-lightning')); });
    const name = () => screen.getByTestId('field-guide-detail').querySelector('.look-name').textContent;
    expect(name()).toBe('Starlit Coilet');
    act(() => { fireEvent.click(screen.getByTestId('field-guide-starlit')); });
    expect(name()).toBe('Coilet');
    act(() => { fireEvent.click(screen.getByTestId('field-guide-element-ice')); });
    expect(screen.queryByTestId('field-guide-starlit')).toBeNull();
  });
});

describe('the squad on its page', () => {
  const click = (id) => act(() => { fireEvent.click(screen.getByTestId(id)); });
  const types = () => alliesQuery.entities.map((a) => a.type);
  const met = (squad, binds = 2) => fresh({ squad: squad.map((type) => ({ type })), binds, fieldGuide: noteInGuide(EMPTY_GUIDE, [], ['coilet']) });

  it('one is let go only once it is asked for by name, and the place is free again', () => {
    met(['zombie', 'zombie']);
    render(<FieldGuidePanel onClose={() => {}} />);
    click('squad-card-1');
    click('squad-let-go');
    expect(screen.getByTestId('squad-let-go-ask').textContent).toContain('Husk');
    expect(types(), 'the first press already let it go').toEqual(['zombie', 'zombie']);
    click('squad-let-go-yes');
    expect(types()).toEqual(['zombie']);
    expect(useGameStore.getState().squad).toEqual([{ type: 'zombie' }]);
    expect(screen.queryByTestId('squad-let-go-ask'), 'it asks about the next one unasked').toBeNull();
  });

  it('two become one only by choice: a fusion says who is missing, asks once more, and then they braid', () => {
    met(['zombie', 'spider']);
    const onClose = vi.fn();
    render(<FieldGuidePanel onClose={onClose} />);
    click('squad-card-bonehide_bulwark');
    expect(screen.getByTestId('squad-look').textContent).toContain('Not with you yet: Ox');
    expect(screen.queryByTestId('squad-fuse')).toBeNull();
    click('squad-card-dreadweaver');
    click('squad-fuse');
    expect(stepFusion(useGameStore, 0), 'the first press already began it').toBe(false);
    click('squad-fuse-yes');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(stepFusion(useGameStore, 1)).toBe(true);
    expect(types(), 'they are one before the thread has run').toEqual(['zombie', 'spider']);
    const apart = () => { const [a, b] = alliesQuery.entities; return Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z); }, was = apart();
    expect(alliesQuery.entities.every((a) => a.change), 'they do not turn to light').toBe(true);
    stepFusion(useGameStore, 1 + BRAID_SEC * 0.95);
    expect(apart()).toBeLessThan(was);
    stepFusion(useGameStore, 1 + BRAID_SEC + 0.01);
    expect(types()).toEqual(['dreadweaver']);
    expect([...alliesQuery.entities][0]?.change?.born).toBe(true);
    expect(useGameStore.getState().squad).toEqual([{ type: 'dreadweaver' }]);
  });
});
