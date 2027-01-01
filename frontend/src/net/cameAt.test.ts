import { expect, it } from 'vitest';
import * as THREE from 'three';
import { mobEntity } from '../game/mobTypes.ts';
import { worldNow } from '../game/worldClock.ts';
import { packMob } from './mobSync.ts';

it('a friend is told that one only now came, and no more of it once it stands there', () => {
  const mob = mobEntity('zombie', 1, new THREE.Vector3());
  mob.cameAt = worldNow();
  expect(packMob(mob).f.cameAt).toBeTypeOf('number');
  mob.cameAt = worldNow() - 60_000;
  expect(packMob(mob).f).not.toHaveProperty('cameAt');
});
