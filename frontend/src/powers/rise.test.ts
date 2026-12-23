import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Ally, Mob } from '../ecs/entity.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { releaseOverCap } from '../game/allegiance.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { rosterOf } from '../game/squadRoster.ts';
import { build, wear } from './build.ts';
import { clearMoments, killed } from './moments.ts';
import { clearStage, runDue } from './stage.ts';

beforeEach(() => { vi.useFakeTimers(); build.worn = {}; wear('many', 'kill', 1); });
afterEach(() => { clearMoments(); clearStage(); build.worn = {}; for (const e of [...alliesQuery.entities]) ecs.remove(e); vi.useRealTimers(); });
const pass = (ms: number) => { for (let t = 0; t < ms; t += 50) { vi.advanceTimersByTime(50); runDue(); } };
const husk = (id: number, more: Partial<Mob> = {}) => Object.assign(mobEntity('zombie', id, new THREE.Vector3(id, 0.5, 0)), { maxHealth: 140 }, more);

it('Rise: whom you fell gets up on your side for a while, two of them and no more, and is no pet of yours', () => {
  const pet: Ally = Object.assign(mobEntity('skeleton', 'pet', new THREE.Vector3()), { isAlly: true as const });
  delete pet.isMob;
  ecs.add(pet);
  for (const id of [1, 2, 3]) killed(husk(id));
  pass(1000);
  const risen = alliesQuery.entities.filter((a) => a !== pet);
  expect(risen.map((a) => [a.type, a.health, a.position.x]).sort((a, b) => Number(a[2]) - Number(b[2]))).toEqual([['zombie', 140, 1], ['zombie', 140, 2]]);
  expect(rosterOf(alliesQuery.entities), 'what the save keeps').toEqual([{ type: 'skeleton' }]);
  expect(releaseOverCap(ecs, alliesQuery.entities, 1), 'nor does one take a pet\'s place').toEqual([]);
  pass(12500);
  expect(alliesQuery.entities).toEqual([pet]);
});

it('a captain and a mission\'s guardian stay down', () => {
  killed(husk(4, { elite: 'captain' }));
  killed(husk(5, { mission: 'bell' }));
  pass(1000);
  expect(alliesQuery.entities).toEqual([]);
});
