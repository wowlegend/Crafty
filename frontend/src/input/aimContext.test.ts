import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { net } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore';
import type { Point } from '../types/place.ts';
import type { BuildHit } from '../missions/types.ts';
import { aimContext } from './aimContext.ts';
import { reticleState } from './reticle.ts';
import { routeMouseVerb } from './verbRouter.ts';

/** A player at the origin looking down -z and a little at the ground, which the build ray meets 5 m off. */
const aim = () => {
  const camera = new THREE.PerspectiveCamera();
  camera.rotation.x = -0.2;
  camera.updateMatrixWorld();
  const ground = { toi: 5 } as BuildHit;
  return aimContext({ camera, body: { translation: () => ({ x: 0, y: 40, z: 0 }) }, store: useGameStore.getState(), methods: { castBuildRay: () => ground }, now: 0, forcePlace: false }).ctx;
};
const friendAt = (...at: Point[]) => { net.rivals = () => at; };

describe('a click at a friend in a friendly battle', () => {
  afterEach(() => { net.rivals = null; });

  it('strikes or casts at them, and does not dig or build on the ground behind', () => {
    for (const z of [-3, -4.6]) {
      friendAt({ x: 0, y: 40, z });
      const ctx = aim();
      expect([routeMouseVerb(0, ctx), routeMouseVerb(2, ctx), reticleState(ctx)]).toEqual(['attack', 'cast', 'strike']);
    }
  });

  it('is the ground\'s again beside them, past them and with no battle on', () => {
    friendAt({ x: 4, y: 40, z: 1 });
    expect(routeMouseVerb(0, aim())).toBe('mine');
    friendAt({ x: 0, y: 40, z: -9 });
    expect(routeMouseVerb(0, aim())).toBe('mine');
    net.rivals = null;
    expect([routeMouseVerb(0, aim()), routeMouseVerb(2, aim()), reticleState(aim())]).toEqual(['mine', 'place', 'mine']);
  });
});
