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

it('the weapon a step is held with is as strong as the step from then on, and its crate no plainer than was said', () => {
  vi.useFakeTimers();
  try {
    night(3, 3);
    set({ equipment: { ...S().equipment, weapon: 'Iron Sword' }, weaponTemper: { Reaver: 2 } });
    set({ dark: heldNow(S().dark) });
    expect(crate.mock.calls[0]![3]).toEqual({ least: 'rare', plus: 3 });
    vi.advanceTimersByTime(6000);
    expect(S().weaponTemper).toEqual({ 'Iron Sword': 3, Reaver: 2 });
  } finally { vi.useRealTimers(); }
});

it('the first night held opens the choice and brings nothing else', () => {
  night(0, 0);
  set({ dark: heldNow(S().dark) });
  expect([crate.mock.calls.length, S().crates.owed, morningWord(S())]).toEqual([0, undefined, 'dark.first']);
});

it('whoever has outgrown the nights they hold has deeper steps opened by their strength, and is told', () => {
  const told = vi.fn(), strong: Partial<GameState> = { level: 12, maxHealth: 485, equipment: { ...S().equipment, weapon: 'Giant Everfrost' } };
  set({ isDay: true, gameStarted: true, worldDrawn: true, nightCount: 2, siege: null, addNotification: told, dark: { step: 0, open: 1, held: [0] } });
  set({ level: 6, maxHealth: 345 });
  expect(S().dark.open, 'a sixth level is no stronger than a second night').toBe(1);
  set(strong);
  expect(S().dark.open).toBeGreaterThan(2);
  expect(S().dark.step, 'nobody is taken down there').toBe(0);
  expect(told).toHaveBeenCalledWith('dark.outgrown', 'reward', { vars: { n: S().dark.open } });
  const { open } = S().dark;
  set({ level: 1, maxHealth: 170, equipment: { ...S().equipment, weapon: null } });
  expect(S().dark.open, 'and it stays open').toBe(open);
  useGameStore.setState(useGameStore.getInitialState(), true);
  set({ isDay: true, gameStarted: true, worldDrawn: true, ...strong });
  expect(S().dark.open, 'not before the first night was held').toBe(0);
});

it('the last of what that waits for may be Start, or the siege, which goes after the day has come', () => {
  const ready = { level: 12, maxHealth: 485, equipment: { ...S().equipment, weapon: 'Giant Everfrost' as const }, isDay: true, worldDrawn: true, gameStarted: true, siege: null, dark: { step: 0, open: 1, held: [0] } };
  for (const last of [{ gameStarted: false }, { siege: { night: 9 } as Siege }]) {
    set({ ...ready, ...last });
    expect(S().dark.open).toBe(1);
    set({ gameStarted: true, siege: null });
    expect(S().dark.open, Object.keys(last)[0]).toBeGreaterThan(2);
  }
});

it('a save that comes in is no night held', () => {
  set({ isDay: false, nightCount: 3, siege: { night: 3 } as Siege, gameStarted: true, worldSeed: 1, dark: { step: 5, open: 5, held: [4] } });
  set({ worldSeed: 2, nightCount: 12, dark: { step: 5, open: 6, held: [4, 5] } });
  expect(crate).not.toHaveBeenCalled();
});
