// What the first night reads off the store: the Hearth, when night fell, the last hit, the lanterns, the dawn rush, the siege; and
// which of them a save keeps.
import { it, expect, beforeEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { buildSaveData } from '../../src/game/saveSchema.js';
import { tickWorldClock, worldNow } from '../../src/game/worldClock.ts';
import { setActive } from '../../src/input/inputState.ts';
import { HALF_CYCLE_UNITS } from '../../src/game/dayNight.ts';
import { BLOCK_ID } from '../../src/world/blockIds.js';

const INITIAL = useGameStore.getInitialState();
const LANTERN = BLOCK_ID.lantern;
const s = () => useGameStore.getState();
/** A save of a new world, with fields of its game_state and its blocks replaced. */
const saveWith = (game = {}, blocks) => {
  const save = buildSaveData(INITIAL, { position: { x: 0, y: 18, z: 0 } });
  Object.assign(save.game_state, game);
  if (blocks) save.world_data.blocks = blocks;
  return save;
};

beforeEach(() => { useGameStore.setState(INITIAL, true); setActive(false); });

it('the Hearth burns in a save that does not say, and is cold in one that says so', () => {
  const silent = saveWith();
  delete silent.game_state.hearthLit;
  const loads = [silent, saveWith({ hearthLit: false }), saveWith({ hearthLit: true })].map((save) => { s().loadWorldData(save); return s().hearthLit; });
  expect(loads).toEqual([true, false, true]);
  useGameStore.setState({ hearthLit: false });
  expect(buildSaveData(s()).game_state.hearthLit).toBe(false);
});

it('night falls when the clock runs into it, never by a load or a jump', () => {
  s().loadWorldData(saveWith({ gameTime: HALF_CYCLE_UNITS + 100, isDay: false }));
  s().setTimeOfDay(0.75);
  s().setTimeOfDay(0.1);
  useGameStore.setState({ gameTime: HALF_CYCLE_UNITS - 1, isDay: true, nightCount: 2 });
  s().setGameTime(HALF_CYCLE_UNITS - 0.5);
  expect(s().lastNightfall).toBeNull();
  s().setGameTime(HALF_CYCLE_UNITS + 0.5);
  const fell = { night: 3, gameTime: HALF_CYCLE_UNITS + 0.5 };
  expect([s().isDay, s().lastNightfall]).toEqual([false, fell]);
  s().setGameTime(2 * HALF_CYCLE_UNITS + 1);
  expect([s().isDay, s().lastNightfall]).toEqual([true, fell]);
  s().loadWorldData(saveWith());
  expect(s().lastNightfall).toBeNull();
});

it('the last hit is timed by the world\'s clock, which a pause stops', () => {
  useGameStore.setState({ isAlive: true, _spawnTime: 0, damageLockouts: {}, isPlayerInvincible: () => false, triggerHitstop: () => {}, hitstopUntil: 0, hitstopStart: 0, hitstopFrozenTotal: 0, gameStarted: true });
  setActive(true);
  tickWorldClock(900_000);
  s().damagePlayer(10, 'test');
  expect(s().lastHurtAt).toBe(worldNow());
  setActive(false);
  tickWorldClock(900_001);
  tickWorldClock(960_000);
  expect(worldNow() - s().lastHurtAt).toBeLessThan(5);
  setActive(true);
  tickWorldClock(960_001);
  tickWorldClock(965_000);
  expect(worldNow() - s().lastHurtAt).toBeGreaterThan(4_000);
});

it('the lanterns are known as they are placed, mined and loaded, and the list stays the same one while none of them changes', () => {
  const at = () => s().lanterns.map((c) => `${c.x}_${c.y}_${c.z}`);
  const placed = [['0_5_0', 1], ['3_10_-4', LANTERN]];
  s().setWorldBlocks(new Map(placed));
  const one = s().lanterns;
  s().setWorldBlocks(new Map([...placed, ['1_5_0', 3]]));
  expect(s().lanterns).toBe(one);
  s().setWorldBlocks(new Map([...placed, ['-8_7_2', LANTERN]]));
  expect(at()).toEqual(['3_10_-4', '-8_7_2']);
  s().setWorldBlocks(new Map([...placed, ['-8_7_2', LANTERN], ['3_10_-4', 0]]));
  expect(at()).toEqual(['-8_7_2']);
  s().loadWorldData(saveWith({}, [['7_9_7', LANTERN], ['2_2_2', 1]]));
  expect(at()).toEqual(['7_9_7']);
  s().loadWorldData(saveWith({}, []));
  expect(at()).toEqual([]);
});

it('the dawn rush is for the night alone, runs once, and ends with it', () => {
  useGameStore.setState({ gameTime: 100, isDay: true });
  s().startDawnRush();
  expect(s().dawnRush).toBeNull();
  useGameStore.setState({ gameTime: HALF_CYCLE_UNITS + 300, isDay: false, nightCount: 1 });
  s().startDawnRush();
  const rush = s().dawnRush;
  expect(rush).toEqual({ night: 1, startedAt: HALF_CYCLE_UNITS + 300 });
  s().startDawnRush();
  expect(s().dawnRush).toBe(rush);
  s().setGameTime(2 * HALF_CYCLE_UNITS + 1);
  expect(s().dawnRush).toBeNull();
});

it('a save keeps how far the siege had come, for a load into that night, and nothing else of it', () => {
  useGameStore.setState({ siege: { night: 1, bearings: [1.2], wave: 2, felled: [0, 101], captainId: 'MARK' }, dawnRush: { night: 1, startedAt: 'MARK' },
    hearthFlame: 0.25, fightSize: 3, lastNightfall: { night: 1, gameTime: 'MARK' }, lastHurtAt: 'MARK', lanterns: [{ x: 'MARK', y: 2, z: 3 }] });
  const save = buildSaveData(s());
  expect(JSON.stringify(save)).not.toMatch(/MARK|hearthFlame/);
  s().loadWorldData(save);
  expect(s(), 'by day').toMatchObject({ siege: null, dawnRush: null, hearthFlame: 1, fightSize: 0 });
  save.game_state.gameTime = HALF_CYCLE_UNITS + 40;
  save.progression.nightCount = 1;
  s().loadWorldData(save);
  expect(s().siege).toMatchObject({ night: 1, wave: 2, felled: [0, 101], captainId: null, members: [] });
  delete save.game_state.siege; // as every save before it was
  s().loadWorldData(save);
  expect(s().siege).toBeNull();
});
