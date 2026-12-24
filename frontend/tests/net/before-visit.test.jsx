// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { buildSaveData } from '../../src/game/saveSchema.js';
import { bootWorld } from '../../src/game/worldBoot.js';
import * as saves from '../../src/game/worldSaves.js';
import { keepBeforeVisit, keptBeforeVisit } from '../../src/net/beforeVisit.ts';
import { joinedSave, homeSave, readWorldPart, worldPart } from '../../src/net/guestSave.js';
import { SHARED_STATE } from '../../src/net/shared.js';
import { WorldManager } from '../../src/ui/menu/WorldManager.jsx';

const reload = vi.hoisted(() => vi.fn());
vi.mock('../../src/game/pageReload.js', () => ({ reloadPage: reload }));

const S = () => useGameStore.getState();
const AT = { x: 1, y: 40, z: 1 };
const HOUSE = new Map([['1_40_1', 3], ['1_41_1', 3]]);
const CHEST = new Map([['2_40_2', { inventory: { diamond: 9 }, name: 'Wooden Chest' }]]);
const wire = (v) => JSON.parse(JSON.stringify(v));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  reload.mockReset();
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ addNotification: () => {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the host\'s world, kept as it was when friends came in', () => {
  /** A world in play with a house and a chest, saved, and a visit begun. */
  const visited = () => {
    useGameStore.setState({ gameStarted: true, worldBlocks: HOUSE, chests: CHEST, coins: 10 });
    S().saveActiveWorld(AT);
    keepBeforeVisit(S()._sessionWorldId, buildSaveData(S(), { position: AT }));
    return S()._sessionWorldId;
  };
  const wreck = () => { useGameStore.setState({ worldBlocks: new Map([['1_40_1', 0], ['1_41_1', 0]]), chests: new Map(), coins: 25 }); S().saveActiveWorld(AT); };

  it('the World Manager puts the house and the chest back, and the player keeps what they have earned since', () => {
    const id = visited();
    wreck();
    expect(new Map(saves.readWorld(id).world_data.blocks).get('1_40_1'), 'SETUP: the wreck was not saved').toBe(0);
    useGameStore.setState({ coins: 30 }); // not saved yet
    render(<WorldManager onClose={() => {}} />);
    fireEvent.click(screen.getByTestId(`world-put-back-${id}`));
    expect(reload, 'one press and no question').not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(`world-put-back-yes-${id}`));
    expect(reload).toHaveBeenCalledTimes(1);
    S().saveActiveWorld(AT); // the page saves as it goes
    useGameStore.setState(useGameStore.getInitialState(), true);
    bootWorld({ store: useGameStore, session: sessionStorage, saves });
    expect(S()).toMatchObject({ _sessionWorldId: id, coins: 30 });
    expect([S().worldBlocks, S().chests]).toEqual([HOUSE, CHEST]);
    expect(keptBeforeVisit(), 'it was offered again').toBeNull();
  });

  it('a friend who drops and comes back is the same visit: the copy is still from before it', () => {
    const id = visited();
    wreck();
    keepBeforeVisit(id, buildSaveData(S(), { position: AT }));
    expect(new Map(saves.worldCopy().world_data.blocks)).toEqual(HOUSE);
    keepBeforeVisit(id, buildSaveData(S(), { position: AT }), Date.now() + 24 * 3600_000);
    expect(new Map(saves.worldCopy().world_data.blocks), 'the next day\'s visit').not.toEqual(HOUSE);
  });

  it.each(['crafty_world_save_', 'crafty_world_saves'])('never costs a save: with no room for both the copy and %s, the copy goes', (key) => {
    const id = visited();
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) {
      if (k.startsWith(key) && this.getItem('crafty_world_before_visit')) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, k, v);
    });
    useGameStore.setState({ coins: 99 });
    expect(S().saveActiveWorld(AT)).toBe(true);
    expect(saves.readWorld(id).progression.coins).toBe(99);
    expect(keptBeforeVisit()).toBeNull();
  });
});

describe('what a friend opened is remembered at home', () => {
  const hostWorld = (rewarded) => readWorldPart(wire(worldPart(buildSaveData({ ...useGameStore.getInitialState(), reachedShrines: ['3_4', '5_5'], rewardedShrines: rewarded }, { position: AT }))), SHARED_STATE);
  const visit = (home, slot, rewarded) => { S().loadWorldData(joinedSave(home, hostWorld(rewarded), AT, slot)); return S().rewardedShrines; };
  const goHome = (home, slot) => wire(homeSave(home, buildSaveData(S(), { position: AT }), slot));

  it('a shrine\'s chest pays a friend once a world, whatever its host has opened, and their own world\'s record stays', () => {
    const home = wire(buildSaveData({ ...useGameStore.getInitialState(), rewardedShrines: ['9_9'] }, { position: AT }));
    expect(visit(home, 'local_host', ['3_4']), 'the shrine only the host opened').toEqual([]);
    S().rewardShrine('3_4');
    const after = goHome(home, 'local_host');
    expect(after.game_state.shrines.rewarded).toEqual(['9_9']);
    expect(visit(after, 'local_host', [])).toEqual(['3_4']);
    expect(visit(after, 'local_other', ['3_4']), 'another friend\'s world').toEqual([]);
    // Playing at home between the visits keeps it.
    S().loadWorldData(after);
    expect(visit(wire(buildSaveData(S(), { position: AT })), 'local_host', [])).toEqual(['3_4']);
  });
});
