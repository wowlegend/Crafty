import { afterEach, expect, it } from 'vitest';
import { smallness } from '../game/mobSlide.ts';
import { ecs } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { openAir, shrink } from './aloft.ts';
import { worldNow } from '../game/worldClock.ts';
import { NOTE } from '../powers/notes.ts';

const husk = (id: number, x: number) => ecs.add({ id, type: 'zombie', isMob: true, health: 20, maxHealth: 20, position: { x, y: 50, z: 0 } } as unknown as Mob) as Mob;
afterEach(() => { for (const e of [...ecs.entities]) ecs.remove(e); });

it('a monster that a page made small hits softly where a server runs it, and as hard as ever once it has grown back', () => {
  const near = husk(1, 5), far = husk(2, 40), step = openAir();
  for (const id of [1, 2]) shrink([NOTE.small, id, 5], { x: 0, z: 0 });
  expect(near.smallUntil! - worldNow()).toBeLessThanOrEqual(500);
  expect([near, far].map((e) => smallness(e, 'hurts') < 0.5)).toEqual([true, false]);
  near.smallUntil = worldNow() - 1;
  step(0.05);
  expect(smallness(near, 'hurts')).toBe(1);
});
