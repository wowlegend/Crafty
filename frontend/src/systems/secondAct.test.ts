// A great one's second half as it steps in the running game (systems/secondAct.ts).
import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { mobEntity } from '../game/mobTypes.ts';
import { DEATH_DISSOLVE_MS } from '../game/deathFx.ts';
import { tickWorldClock, worldNow } from '../game/worldClock.ts';
import { stepActs } from './secondAct.ts';

afterEach(() => { for (const e of [...mobsQuery.entities]) ecs.remove(e); vi.useRealTimers(); });

it('a shade goes with what it was torn from, and is seen to, in a game that was ever paused as well', () => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(60_000);
  useGameStore.setState({ hitstopFrozenTotal: 20_000 });
  tickWorldClock();
  expect(performance.now() - worldNow(), 'SETUP: the world has stood still for a while').toBeGreaterThan(10_000);
  const shade = ecs.add({ ...mobEntity('duskhound', 2, new THREE.Vector3(3, 50, 0)), shadeOf: 1 } as Mob) as Mob;
  stepActs();
  expect(shade.health).toBe(0);
  expect(shade.dyingUntil! - performance.now()).toBe(DEATH_DISSOLVE_MS);
});
