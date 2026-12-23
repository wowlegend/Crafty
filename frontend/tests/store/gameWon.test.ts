import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { buildSaveData } from '../../src/game/saveSchema.js';
import { bossTierStats } from '../../src/game/bossTier.js';

// What `gameWon` says, before the giant is in the game (the dragon's death) and after (the treasure), and that no save
// made under the one meaning loses anything, or is stuck, under the other.
const story = vi.hoisted(() => ({ giant: false }));
vi.mock('../../src/missions/story.ts', async (original) => {
  const real = await original<typeof import('../../src/missions/story.ts')>();
  return { ...real, giantEnds: () => story.giant, wonWorld: (saved: unknown, m: Parameters<typeof real.treasureTaken>[0]) => real.treasureTaken(m) || (!!saved && !story.giant) };
});

const S = () => useGameStore.getState();
/** A save as it is on disk, with `patch` over its game_state. */
const saved = (patch: Record<string, unknown>, progression = {}) => {
  const save = JSON.parse(JSON.stringify(buildSaveData(useGameStore.getInitialState(), { position: { x: 0, y: 18, z: 0 } })));
  Object.assign(save.game_state, patch);
  Object.assign(save.progression, { level: 9, coins: 42, nightCount: 12, ...progression });
  return save;
};
const SLAIN = { health: 0, active: false, defeated: true, tier: 1, killNight: 11 };
const dragon = () => ({ tier: S().bossTier, slain: S().bossDefeated, up: S().bossActive, killNight: S().bossKillNight });

beforeEach(() => { story.giant = false; });
afterEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); });

describe('a won world', () => {
  it('stays won, once, and says so in its save', () => {
    S().markGameWon();
    S().markGameWon();
    expect(S().gameWon).toBe(true);
    expect(buildSaveData(S()).game_state.gameWon).toBe(true);
  });

  it('before the giant: the dragon\'s win is the win', () => {
    S().loadWorldData(saved({ gameWon: true, bossState: SLAIN }));
    expect(S().gameWon).toBe(true);
    expect(dragon()).toEqual({ tier: 1, slain: true, up: false, killNight: 11 });
  });
});

describe('once the giant is in the game', () => {
  beforeEach(() => { story.giant = true; });

  it('a world won by its dragon keeps everything, and has its treasure and its ending still to come', () => {
    S().loadWorldData(saved({ gameWon: true, bossState: SLAIN, missions: { bell: { done: true } } }));
    expect(S().gameWon).toBe(false);
    expect(dragon(), 'the slain dragon came back to life').toEqual({ tier: 1, slain: true, up: false, killNight: 11 });
    expect({ level: S().level, coins: S().coins, bell: S().missions.bell }).toEqual({ level: 9, coins: 42, bell: { done: true } });
  });

  it('so does one from before the dragon had tiers, whose flag alone says it was slain', () => {
    const save = saved({ gameWon: true });
    delete save.game_state.bossState;
    S().loadWorldData(save);
    expect(dragon()).toEqual({ tier: 1, slain: true, up: false, killNight: 12 });
    // And again from the save this build writes, which no longer carries the flag.
    S().loadWorldData(JSON.parse(JSON.stringify(buildSaveData(S()))));
    expect(dragon()).toEqual({ tier: 1, slain: true, up: false, killNight: 12 });
    expect(S().gameWon).toBe(false);
  });

  it('the treasure taken before the dragon was ever met leaves the dragon to be fought', () => {
    S().loadWorldData(saved({ gameWon: true, bossState: { health: bossTierStats(0).health, active: false, defeated: false, tier: 0, killNight: 0 }, missions: { giant: { done: true } } }));
    expect(S().gameWon).toBe(true);
    expect(dragon()).toEqual({ tier: 0, slain: false, up: false, killNight: 0 });
    expect(S().bossHealth).toBe(bossTierStats(0).health);
  });

  it('the treasure taken and the save lost its flag: the world is won all the same', () => {
    S().loadWorldData(saved({ gameWon: false, missions: { giant: { done: true } } }));
    expect(S().gameWon).toBe(true);
  });

  it('a load never opens the ending', () => {
    useGameStore.setState({ endingPending: true });
    S().loadWorldData(saved({ gameWon: true, missions: { giant: { done: true } } }));
    expect(S().endingPending).toBe(false);
  });
});
