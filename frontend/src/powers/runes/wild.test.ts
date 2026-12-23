import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Mob } from '../../ecs/entity.ts';
import { ecs } from '../../ecs/world.ts';
import { GameMethods } from '../../GameMethods.ts';
import { mobEntity } from '../../game/mobTypes.ts';
import { build, wear } from '../build.ts';
import { clearMoments, down, meets, stepMoments, type Blow } from '../moments.ts';
import { clearStage, runDue } from '../stage.ts';
import { plant, seeds } from './wild.ts';

const mobs: Mob[] = [], hurt: unknown[] = [];
const husk = (x: number) => { const e = mobEntity('zombie', 700 + mobs.length, new THREE.Vector3(x, 0.5, 0)); ecs.add(e); mobs.push(e); return e; };
beforeEach(() => {
  vi.useFakeTimers();
  hurt.length = 0;
  GameMethods.damageMob = ((id: number) => { hurt.push(id); return true; }) as unknown as typeof GameMethods.damageMob;
  wear('wild', 'spell', 1);
});
afterEach(() => { clearMoments(); clearStage(); build.worn = {}; for (const e of mobs.splice(0)) ecs.remove(e); delete GameMethods.damageMob; vi.useRealTimers(); });

it('a seed falls with the body it stuck to', () => {
  const a = husk(0), b = husk(3), c = husk(6);
  for (const e of [a, b, c]) plant(e, 'fire', 1);
  a.dyingUntil = 1e9;
  ecs.remove(b);
  stepMoments(0.016);
  expect([...seeds.keys()]).toEqual([c]);
});

it('a heavy that fells the body sets its seeds off, on whoever stands by', () => {
  const a = husk(0), b = husk(1.5);
  plant(a, 'fire', 1);
  down({ heavy: true, finisher: false, step: 0, from: { x: 0, y: 1, z: 3 }, dir: { x: 0, y: 0, z: -1 } } as unknown as Blow);
  meets(a, { x: 0, z: -1 });
  a.dyingUntil = 1e9;
  stepMoments(0.016);
  vi.advanceTimersByTime(200);
  runDue();
  expect(hurt).toContain(b.id);
});
