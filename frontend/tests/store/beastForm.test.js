// A player is never a beast for good: every way out of the form leads back, and no save knows of it.
import { beforeEach, expect, it } from 'vitest';
import { buildSaveData } from '../../src/game/saveSchema.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';

const S = () => useGameStore.getState();
const form = () => [S().beastFormActive, S().activeBeastForm];
beforeEach(() => {
  useGameStore.setState({ isAlive: true, playerHealth: 50, maxHealth: 100, isPlayerInvincible: null, _spawnTime: 0, damageLockouts: {}, beastCharging: false });
  S().exitBeastForm();
});

it('a transformation says whether it came about, since the roar is paid for only then', () => {
  expect([S().enterBeastForm('fire'), S().enterBeastForm('ice'), form()]).toEqual([true, false, [true, 'fire']]);
  S().exitBeastForm();
  expect([S().enterBeastForm('mythic'), form()]).toEqual([false, [false, null]]);
  useGameStore.setState({ isAlive: false });
  expect([S().enterBeastForm('fire'), form()]).toEqual([false, [false, null]]);
});

it('a death ends it at once, or the charge that was leading to it', () => {
  S().enterBeastForm('fire');
  S().damagePlayer(9999, 'test');
  expect([S().isAlive, form()]).toEqual([false, [false, null]]);
  useGameStore.setState({ isAlive: true, playerHealth: 50, damageLockouts: {} });
  S().setBeastCharging(true);
  S().damagePlayer(9999, 'test');
  expect([S().isAlive, S().beastCharging]).toEqual([false, false]);
});

it('a save made as a beast is the save of a human, and a world loaded into it ends it', () => {
  const { save_name: at, ...human } = buildSaveData(S()); // the name is the second it was made in
  expect(Object.keys(human).length).toBeGreaterThan(3);
  S().enterBeastForm('ice');
  expect(buildSaveData(S())).toMatchObject(human);
  S().loadWorldData(human);
  expect(form()).toEqual([false, null]);
});
