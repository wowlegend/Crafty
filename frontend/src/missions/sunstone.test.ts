import { describe, expect, it, vi } from 'vitest';
import type { Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { FLASH, makeSunstone } from './sunstone.ts';
import { Vector3 } from 'three';

const mobs: Mob[] = [];
const damageMob = vi.fn();
let t = 0;
const stone = makeSunstone({ getState: () => ({}) as GameState, methods: { damageMob }, mobs: () => mobs, now: () => (t += FLASH.everyMs) }, () => []);
/** Whether the flash, thrown along +z from the origin, strikes one `type` standing at (x, z). */
const struck = (type: string, x: number, z: number) => {
  mobs.splice(0, mobs.length, mobEntity(type, 1, new Vector3(x, 0, z)) as Mob);
  damageMob.mockClear();
  stone.flash({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  return damageMob.mock.calls.length > 0;
};

describe('the sunstone\'s flash', () => {
  it('meets a body where its side is, not only where its middle is: a brute at the edge of the light is in it, a husk there is not', () => {
    const edge = Math.acos(FLASH.cos) + 0.2;
    const at = (d: number): [number, number] => [Math.sin(edge) * d, Math.cos(edge) * d];
    expect(struck('moss_brute', 0, 6)).toBe(true);
    const between = Array.from({ length: 60 }, (_, i) => 1.5 + i * 0.1).filter((d) => struck('moss_brute', ...at(d)) && !struck('zombie', ...at(d)));
    expect(between.length).toBeGreaterThan(3);
    expect(struck('moss_brute', 0, FLASH.reach + 0.6), 'its near side is inside the reach').toBe(true);
    expect(struck('zombie', 0, FLASH.reach + 0.6)).toBe(false);
  });
});
