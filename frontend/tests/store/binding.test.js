import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { buildSaveData, talentsOf } from '../../src/game/saveSchema.js';
import { BIND_LEVEL, giveVerbs } from '../../src/arms/verbGifts.ts';
import { EVENTS, emit } from '../../src/game/eventBus.js';

const S = () => useGameStore.getState();
const onDisk = () => JSON.parse(JSON.stringify(buildSaveData(S())));
const NONE = { talentPoints: 0, respec: false };

beforeEach(() => useGameStore.setState(useGameStore.getInitialState(), true));

describe('binding a monster', () => {
  it('comes with its level, and at the next one to whoever is past it without', () => {
    const stop = giveVerbs();
    try {
      emit(EVENTS.levelUp, BIND_LEVEL - 1);
      expect(S().binds).toBe(false);
      emit(EVENTS.levelUp, BIND_LEVEL + 3);
      expect(S().binds).toBe(true);
    } finally { stop(); }
  });

  it('is saved as the talent the version before reads, and comes back', () => {
    expect(onDisk().progression.unlockedTalents).toEqual({});
    useGameStore.setState({ binds: true });
    const disk = onDisk();
    expect(disk.progression).toMatchObject({ talentPoints: 0, unlockedTalents: { soulbind_snare: 1 } });
    useGameStore.setState(useGameStore.getInitialState(), true);
    S().loadWorldData(disk);
    expect(S().binds).toBe(true);
  });

  it('stays with the world it was learned in, and with whoever plays on where a save says nothing of them', () => {
    useGameStore.setState({ binds: true });
    const { progression: _, ...bare } = onDisk();
    S().loadWorldData(bare);
    expect(S().binds).toBe(true);
    S().startNewWorld('local_fresh');
    expect(S().binds).toBe(false);
  });
});

it('a save\'s talents are read as whole ranks, whatever was written there', () => {
  expect(talentsOf({ talentPoints: 2, unlockedTalents: { a: 2.9, b: '1', c: -1, d: 'x', e: null, f: Infinity } }, NONE)).toEqual({ talents: { a: 2, b: 1 }, points: 2 });
  expect(talentsOf({ unlockedTalents: 'none', talentPoints: 'x' }, NONE)).toEqual({ talents: {}, points: 0 });
  expect(talentsOf({ talentPoints: 1, unlockedTalents: { a: 2, b: 1 } }, { talentPoints: 5, respec: true }), 'the Cut gives every rank back').toEqual({ talents: {}, points: 9 });
});
