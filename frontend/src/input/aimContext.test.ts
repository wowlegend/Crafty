import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { damageableInCone } from '../combat/targeting.ts';
import { ecs, mobsQuery } from '../ecs/world.ts';
import { net } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import type { BuildHit } from '../missions/types.ts';
import { aimContext } from './aimContext.ts';
import { reticleState } from './reticle.ts';
import { routeMouseVerb } from './verbRouter.ts';

/** A player at the origin looking down -z and a little at the ground, which the build ray meets `toi` metres off. */
const aim = (pitch = -0.2, toi = 5, fighting = false, crateNear: () => never = () => null as never) => {
  const camera = new THREE.PerspectiveCamera();
  camera.rotation.x = pitch;
  camera.updateMatrixWorld();
  const ground = { toi } as BuildHit;
  return aimContext({
    camera, body: { translation: () => ({ x: 0, y: 40, z: 0 }) }, store: useGameStore.getState(), now: 0, forcePlace: false, fighting: () => fighting,
    methods: { crateNear, castBuildRay: () => ground, checkMobsInMeleeCone: (p, d, r, a) => damageableInCone(mobsQuery.entities, p, d, r ?? 4.5, a ?? 1.6) },
  }).ctx;
};
const friendAt = (...at: Point[]) => { net.rivals = () => at; };

describe('a click at a monster down a slope or up a wall', () => {
  afterEach(() => { for (const e of [...mobsQuery.entities]) ecs.remove(e); });
  const stand = (y: number, z: number, more = {}) => ecs.add({ id: 1, isMob: true, type: 'zombie', health: 100, maxHealth: 100, position: new THREE.Vector3(0, y, z), ...more });
  const click = (pitch: number, toi: number) => { const ctx = aim(pitch, toi); return [routeMouseVerb(2, ctx), reticleState(ctx)]; };

  it('casts at it, and puts no block on the ground behind', () => {
    stand(37, -5); // 3.4 m under the swing, 6 m off
    expect(click(-0.6, 7.5)).toEqual(['cast', 'strike']);
    ecs.remove(mobsQuery.entities[0]);
    stand(44, -5);
    expect(click(0.62, 7.5)).toEqual(['cast', 'strike']);
  });

  it('is the ground\'s where the ground is nearer, where the player looks past it, and where nothing may hurt it', () => {
    stand(37, -5);
    expect(click(-0.6, 4)).toEqual(['cast', 'mine']);
    expect(click(0, 7.5)).toEqual(['cast', 'mine']);
    useGameStore.setState({ building: 1 });
    expect(click(-0.6, 4), 'with a block in hand').toEqual(['place', 'mine']);
    ecs.remove(mobsQuery.entities[0]);
    stand(37, -5, { isNPC: true });
    expect(click(-0.6, 7.5)).toEqual(['place', 'mine']);
    useGameStore.setState({ building: 0 });
  });
});

describe('a click at the ground in a fight', () => {
  it('is a blow, and the crosshair says so', () => {
    const said = (fighting: boolean) => { const ctx = aim(-0.2, 5, fighting); return [routeMouseVerb(0, ctx), reticleState(ctx)]; };
    expect(said(true)).toEqual(['attack', 'strike']);
    expect(said(false)).toEqual(['mine', 'mine']);
    useGameStore.setState({ beastFormActive: true });
    expect(said(false)).toEqual(['attack', 'strike']);
    useGameStore.setState({ beastFormActive: false });
  });
});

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
    expect([routeMouseVerb(0, aim()), routeMouseVerb(2, aim()), reticleState(aim())]).toEqual(['mine', 'cast', 'mine']);
  });
});

it('a click at a weapon crate that waits is a blow at it, and no dig at the ground it stands on', () => {
  const at = (z: number) => () => ({ position: new THREE.Vector3(0, 39.1, z) }) as never;
  expect(routeMouseVerb(0, aim(-0.5, 2.5))).toBe('mine');
  expect(routeMouseVerb(0, aim(-0.5, 2.5, false, at(-2)))).toBe('attack');
  expect(routeMouseVerb(0, aim(-0.5, 2.5, false, at(2))), 'one behind them').toBe('mine');
  expect(routeMouseVerb(0, aim(-1.5, 1.2, false, at(0.4))), 'one at their feet, looked down past').toBe('attack');
});
