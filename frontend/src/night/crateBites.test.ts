// The chest that bites: what wakes it, what a bite costs and how it is got out of, and what it kept (crateBites.ts).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LootDrop } from '../ecs/entity.ts';
import { cratesQuery, ecs } from '../ecs/world.ts';
import { EMPTY_CRATES } from '../game/crates.ts';
import { CRATE_RARITIES, CRATE_WEAPONS } from '../game/weapons.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { friendCrate, strikeCrates } from './crateBreak.ts';
import { GAPES_S, isBiter } from './crateBites.ts';
import { dropCrate } from './spoils.ts';

const S = useGameStore.getState, STEP = 1 / 60, was = useGameStore.getState();
const bites = vi.fn();
let crate: LootDrop;
const step = (s: number, at = S().playerPosition) => { for (let t = 0; t < s; t += STEP) crate.step!(crate, STEP, { playerPos: at, groundYAt: () => 0 } as never); };
/** A blow at it from the player, wherever it is by now. */
const blow = () => { const p = S().playerPosition, c = crate.position; strikeCrates(p.x, p.z, Math.atan2(c.x - p.x, c.z - p.z), 4); };

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.1); // the odds' plainest
  useGameStore.setState({ playerPosition: { ...was.playerPosition, x: 0, y: 0.9, z: 0 }, playerHealth: 100, maxHealth: 100, damagePlayer: bites, crates: { ...EMPTY_CRATES, opened: 9 } } as never);
  dropCrate([0, 0, 2], null, 0, 'bite');
  crate = [...cratesQuery][0] as LootDrop;
  step(1.4);
  crate.position.set(0, 0, 2.4); // wherever it was thrown
  bites.mockClear();
});
afterEach(() => { for (const c of [...cratesQuery]) ecs.remove(c); vi.restoreAllMocks(); });

it('is a chest like another until a blow wakes it', () => {
  step(20);
  expect(bites).not.toHaveBeenCalled();
  expect(crate.bites).toBeUndefined();
});

it('bites whoever stands there, for a tenth at the most, and comes after whoever backs off', () => {
  blow();
  step(1.9);
  expect(bites).toHaveBeenCalledTimes(1);
  expect(bites.mock.calls[0]![0]).toBeLessThan(10);
  const far = { ...S().playerPosition, z: -5 };
  step(1.2, far);
  expect(crate.position.z).toBeLessThan(0.5);
});

it('misses who steps aside while its mouth stands open, and a blow in the teeth shuts it', () => {
  blow();
  step(1.12);
  step(GAPES_S + 0.4, { ...S().playerPosition, x: 3.2, z: crate.position.z });
  expect(bites).not.toHaveBeenCalled();
  step(1.3);
  blow();
  const { next } = crate.bites!;
  expect(next).toBeGreaterThan(crate.age);
});

it('kept a rare weapon at the least, and gives it up at the fourth blow', () => {
  for (let i = 0; i < 3; i++) { blow(); step(0.2); }
  expect(crate.strike!.burstAt).toBeUndefined();
  blow();
  expect(crate.strike!.burstAt).toBeDefined();
  expect(CRATE_RARITIES.indexOf(crate.strike!.won.weapon.rarity)).toBeGreaterThanOrEqual(CRATE_RARITIES.indexOf('rare'));
});

it('is for nobody who has broken only a few', () => {
  expect(isBiter(0)).toBe(true);
  useGameStore.setState({ crates: EMPTY_CRATES });
  expect(isBiter(0)).toBe(false);
});

it('bites nobody who is about to fall', () => {
  useGameStore.setState({ playerHealth: 14 });
  blow();
  step(6);
  expect(bites).not.toHaveBeenCalled();
});

it('a friend\'s is one and the same wherever it has hopped to, and opens at the last blow', () => {
  const ADA = 7 as NonNullable<LootDrop['of']>, theirs = () => cratesQuery.entities.filter((c) => c.of === ADA);
  for (let n = 1; n <= 6; n++) friendCrate(ADA, { x: n * 1.5, y: 0, z: 5 }, 0, n, CRATE_WEAPONS.find((w) => w.rarity === 'mythic')!, 'bite');
  expect(theirs()).toHaveLength(1);
  expect(theirs()[0]!.position.x).toBe(9);
  expect(theirs()[0]!.strike!.burstAt).toBeDefined();
});
