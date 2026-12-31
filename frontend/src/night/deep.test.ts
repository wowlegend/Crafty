import { afterEach, expect, it, vi } from 'vitest';
import type { GameState, Siege } from '../store/gameState.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { heldNow } from '../game/dark.ts';
import { act } from '../net/role.ts';
import { me } from '../net/players.ts';
import { morningWord, watchDeep } from './deep.ts';

vi.mock('../net/players.ts', async (whole) => ({ ...(await whole<typeof import('../net/players.ts')>()), me: () => ({ id: 1, self: true, ...HEARTH_BRAZIER, y: 51, alive: true }) }));
const S = () => useGameStore.getState(), set = (patch: Partial<GameState>) => useGameStore.setState(patch);
const crate = vi.fn();
GameMethods.dropCrate = crate;
const stop = watchDeep(useGameStore, { fellAt: () => ({ x: 4, z: 5 }) });
void stop;
afterEach(() => { crate.mockClear(); useGameStore.setState(useGameStore.getInitialState(), true); });

it('a step is picked by day, no deeper than one is open, and not once the night has begun', () => {
  expect(me().x).toBe(HEARTH_BRAZIER.x);
  set({ isDay: true, dark: { step: 0, open: 3, held: [] } });
  act('night.dark', { step: 2 });
  expect(S().dark).toEqual({ step: 2, open: 3, held: [] });
  act('night.dark', { step: 4 });
  act('night.dark', { step: 'x' });
  expect(S().dark.step).toBe(2);
  set({ isDay: false });
  act('night.dark', { step: 1 });
  expect(S().dark.step, 'the night is as it began').toBe(2);
});

const night = (step: number, open: number, held: number[] = []) => set({ isDay: false, nightCount: 9, siege: { night: 9 } as Siege, gameStarted: true, dark: { step, open, held } });
it('a step held for the first time brings a crate, a mark a weapon with it, and the morning says that a deeper one is open', () => {
  night(5, 5);
  set({ dark: heldNow(S().dark) });
  expect(crate).toHaveBeenCalledTimes(1);
  expect(S().crates.owed).toEqual(['legendary']);
  expect(morningWord(S())).toBe('dark.next');
  expect(morningWord({ ...S(), nightCount: 10 }), 'once').toBeNull();
  set({ dark: heldNow(S().dark) });
  expect(crate, 'held again it is paid as any night is').toHaveBeenCalledTimes(1);
});

it('one that was gone past pays its prize too, and the morning says nothing of a deeper one', () => {
  night(3, 8, [7]);
  set({ nightCount: 10, siege: { night: 10 } as Siege });
  set({ dark: heldNow(S().dark) });
  expect(crate).toHaveBeenCalledTimes(1);
  expect(morningWord(S())).toBeNull();
});

it('the first night held opens the choice and brings nothing else', () => {
  night(0, 0);
  set({ dark: heldNow(S().dark) });
  expect([crate.mock.calls.length, S().crates.owed, morningWord(S())]).toEqual([0, undefined, 'dark.first']);
});

it('a save that comes in is no night held', () => {
  set({ isDay: false, nightCount: 3, siege: { night: 3 } as Siege, gameStarted: true, worldSeed: 1, dark: { step: 5, open: 5, held: [4] } });
  set({ worldSeed: 2, nightCount: 12, dark: { step: 5, open: 6, held: [4, 5] } });
  expect(crate).not.toHaveBeenCalled();
});
