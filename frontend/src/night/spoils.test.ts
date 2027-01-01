// What a crate is made like, by where it turns up (spoils.ts, render/CrateModel.tsx), that no two of them lie in one another, and what becomes of one whose page goes.
import { afterEach, expect, it, vi } from 'vitest';
import { cratesQuery, ecs } from '../ecs/world.ts';
import { skyWeather } from '../render/skyWeather.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { CRATE, EMPTY_CRATES } from '../game/crates.ts';
import { buildSaveData } from '../game/saveSchema.ts';
import { lyingAbout } from '../ecs/lying.ts';
import { rolls } from './crateBreak.ts';
import { dropCrate, layOut } from './spoils.ts';

const fell = (...args: Parameters<typeof dropCrate>) => {
  dropCrate(...args);
  const [crate] = [...cratesQuery];
  ecs.remove(crate);
  return crate.made;
};
afterEach(() => { skyWeather.lightning = 0; });

it('is of the place it came from', () => {
  expect(fell([0, SEA_LEVEL + 20, 0])).toBe('oak');
  expect(fell([0, SEA_LEVEL + 1, 0])).toBe('sea');
  skyWeather.lightning = 1;
  expect(fell([0, SEA_LEVEL + 20, 0])).toBe('storm');
  expect(fell([0, SEA_LEVEL + 20, 0], null, 0, 'lord')).toBe('lord');
});

/** `s` seconds of every crate about a player at (0, `z`) who looks along -z, on flat ground. */
function lie(s: number, z = 0) {
  for (let t = 0; t < s; t += 1 / 30) for (const c of cratesQuery.entities) c.step!(c, 1 / 30, { playerPos: { x: 0, y: 2.6, z }, groundYAt: () => 0, wallAt: () => false } as never);
}
/** How near the two nearest of them lie. */
const nearest = () => { const all = [...cratesQuery.entities]; return Math.min(...all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)))); };

it('those that are laid out of the bag stay as they were laid, a second ten beside the first; and two of one night come, and lie apart', () => {
  const at = { x: 0, y: 2.6, z: 0 }, s = useGameStore.getState();
  useGameStore.setState({ playerPosition: at, gameCamera: { position: at, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, updateWorldMatrix() {} }, getMobFloor: () => 1.7, inventory: { ...s.inventory, blocks: { [CRATE]: 15 } } } as never);
  expect(layOut()).toBe(10);
  lie(4); lie(6, 5);
  expect(nearest()).toBeGreaterThan(1.1);
  expect(layOut()).toBe(5);
  lie(6);
  expect(nearest()).toBeGreaterThan(1.1);
  for (const c of [...cratesQuery.entities]) ecs.remove(c);
  dropCrate([0, 0, -6]); dropCrate([0.2, 0, -6]);
  lie(12);
  expect(nearest()).toBeGreaterThan(1.1);
  expect(cratesQuery.entities.map((c) => Math.hypot(c.position.x, c.position.z) < 2.7)).toEqual([true, true]);
  for (const c of [...cratesQuery.entities]) ecs.remove(c);
});

it('a crate that is sure to hold something holds it still on the next page, whatever became of it by then, and gives it once', () => {
  const S = useGameStore.getState, all = () => [...cratesQuery.entities], clear = () => { for (const c of all()) ecs.remove(c); };
  /** The page goes, and comes back to what it saved. */
  const again = () => { const save = JSON.parse(JSON.stringify(buildSaveData(S(), { position: S().playerPosition, lying: lyingAbout() }))); clear(); S().loadWorldData(save); };
  const ways = [{ least: 'rare', plus: 12 }, { least: 'mythic' }, { plus: 3 }] as const;
  clear();
  useGameStore.setState((s) => ({ cratesOut: 0, crates: { ...EMPTY_CRATES, gift: false }, inventory: { ...s.inventory, blocks: {} } }));
  for (const how of ways) dropCrate([0, 90, 0], null, 0, 'lord', how);
  dropCrate([0, 90, 0], null, 0, 'oak');
  again();
  const sure = S().sureCrates;
  expect([S().inventory.blocks[CRATE], sure.length]).toEqual([4, 3]);
  expect(sure).toEqual(expect.arrayContaining([...ways]));
  expect(layOut()).toBe(4);
  expect([S().sureCrates, lyingAbout().sure.length]).toEqual([[], 3]);
  // One is struck, and the page goes in that very moment.
  const held: string[] = [], took = (won: { weapon: { name: string; rarity: string } }) => { held.push(`${won.weapon.rarity} +${S().weaponTemper[won.weapon.name] ?? 0}`); };
  const dice = vi.spyOn(Math, 'random').mockReturnValue(0), struck = all().find((c) => c.plus === 12)!;
  expect(rolls(struck)).toBe(true);
  took(struck.strike!.won);
  again();
  expect([S().inventory.blocks[CRATE], S().sureCrates.length]).toEqual([3, 2]);
  while (S().inventory.blocks[CRATE]) took(S().openCrate()!);
  dice.mockRestore();
  // The dice give a plain one each time, and always the same: what is +3 is one weapon.
  expect(held.sort()).toEqual(['common +3', 'common +3', 'mythic +0', 'rare +12']);
  expect(S().sureCrates).toEqual([]);
});
