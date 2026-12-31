// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore.tsx';
import { HEAVY_WALK_MULT } from '../../game/heavyAttack.ts';
import { moveSpeed } from '../../game/locomotion.ts';
import { mobEntity } from '../../game/mobTypes.ts';
import { climateNoise, seedClimate } from '../../world/climate.ts';
import { cavesKnown, homeCaves } from '../../world/caves/where.ts';
import { struck } from '../../world/caves/strike.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { SpawnOptions } from '../../store/gameState.ts';
import { GUARD, makeCaves, postOf, prizeOf, registerOreheart, wakes } from './caves.ts';
import { BEEN, WON, recordOf } from './record.ts';

let mobs: Mob[] = [], now = 0, id = 0, full = false;
const S = useGameStore.getState, paid = { coins: 0, xp: 0, items: {} as Record<string, number> };
const eye = new THREE.PerspectiveCamera();
const stand = (x: number, y: number, z: number) => { eye.position.set(x, y, z); useGameStore.setState({ playerPosition: { x, y, z }, gameCamera: eye }); };
const make = () => makeCaves({ getState: S, setState: useGameStore.setState, now: () => now, mobs: () => mobs, remove: (e) => { mobs = mobs.filter((m) => m !== e); } });
const caves = make();
useGameStore.subscribe((s, was) => { if (s.missions !== was.missions) caves.changed(); });
const pass = (ms: number) => { for (let t = 0; t < ms; t += 250) { now += 250; caves.tick(); } };

beforeAll(() => { seedClimate(12345); while (!cavesKnown(climateNoise(), 0, 0, 900)); });
beforeEach(() => {
  registerOreheart(); seedClimate(12345);
  mobs = []; now = 1000; id = 0; Object.assign(paid, { coins: 0, xp: 0, items: {} });
  useGameStore.setState({ ...useGameStore.getInitialState(), missions: {}, level: 3, addNotification: vi.fn(), playSpatialSound: vi.fn(),
    addCoins: (n: number) => { paid.coins += n; }, grantXP: (n: number) => { paid.xp += n; }, addToInventory: (k: string, n = 1) => { paid.items[k] = (paid.items[k] ?? 0) + n; },
    spawnMob: ((x: number, z: number, type: string, y: number, opts: SpawnOptions) => { if (full && opts.source === 'dungeon') return null; const e = mobEntity(type, ++id, new THREE.Vector3(x, y + 0.5, z)) as Mob; Object.assign(e, opts.tag); mobs.push(e); return e.id; }) as never }, true);
  caves.reset();
});
const guard = () => mobs.find((e) => e.missionOre)!;
const home = () => homeCaves(climateNoise())[0];

it('says what shines down there to whoever goes into a cave for the first time, and to nobody because a friend did', () => {
  const c = home(), way = c.nodes[c.roof + 1];
  stand(0, 51, 4);
  pass(3000);
  expect(caves.near().map((k) => k.id), 'SETUP: its mouth is in sight').toContain(c.id);
  useGameStore.setState({ missions: { caves: { [c.id]: BEEN } } }); // the leader's word
  expect(S().missionCard).toBeNull();
  stand(way.x, way.y + 1.6, way.z);
  pass(1000);
  expect(S().missionCard?.id).toBe('mission.cave.found');
  useGameStore.setState({ missionCard: null });
  pass(1000);
  expect(S().missionCard).toBeNull();
});

describe('the giant of a cave', () => {
  it('wakes at running feet, at a touch and at a blow, and not at somebody who comes softly', () => {
    const e = { health: 10, maxHealth: 10, position: new THREE.Vector3() }, by = (x: number, mps: number, alive = true) => [{ x, y: 1, z: 0, mps, alive }];
    // Keys have one pace: what a player can do about it is to hold a heavy blow, as they are told, or to raise the guard.
    const runs = moveSpeed({ moveMult: 1 });
    expect(wakes(e, by(GUARD.hearsM - 1, runs))).toBe(true);
    for (const soft of [runs * HEAVY_WALK_MULT, runs * 0.5]) expect(wakes(e, by(GUARD.feelsM + 0.1, soft * 1.08))).toBe(false);
    expect(wakes(e, by(GUARD.feelsM - 1, 0))).toBe(true);
    expect(wakes(e, by(1, runs, false)), 'the dead wake nobody').toBe(false);
    expect(wakes({ ...e, health: 9 }, [])).toBe(true);
  });

  it('sleeps in its hall, once, with its small ones in the gallery; follows no further than its leash, and lies down whole again', () => {
    const c = home(), post = postOf(c), way = c.nodes[c.roof + 1];
    stand(way.x, way.y + 1.6, way.z);
    full = true; pass(1000);
    expect(mobs, 'SETUP: the spawner was full').toHaveLength(1);
    full = false; pass(1000);
    expect(mobs.filter((e) => e.missionOre)).toHaveLength(1);
    expect(mobs.length).toBe(3);
    expect(S().missions.caves).toEqual({ [c.id]: BEEN });
    const e = guard();
    expect(e).toMatchObject({ missionSleeps: true, passive: true, great: `cave:${c.id}` });
    e.health -= 20;
    pass(500);
    expect(e).toMatchObject({ missionSleeps: false, passive: false, isAggro: true });
    stand(c.nodes[2].x, c.nodes[2].y + 1.6, c.nodes[2].z);
    e.position.x += 4;
    pass(GUARD.wakeMs + 500);
    expect(e).toMatchObject({ routed: true, marchX: post.x, marchZ: post.z });
    e.position.set(post.x, post.y + 0.5, post.z);
    pass(500);
    expect(e).toMatchObject({ missionSleeps: true, passive: true, health: e.maxHealth, routed: false });
    expect(e.marchX).toBeUndefined();
    stand(post.x + 400, 60, post.z);
    pass(500);
    expect(guard(), 'it is kept with nobody near').toBeUndefined();
  });

  it('wakes at a blow on the vein it sleeps by, from however far off', () => {
    const c = home(), v = c.veins.find((w) => w.heart)!, way = c.nodes[c.hall - 2];
    stand(way.x, way.y + 1.6, way.z);
    pass(1000);
    expect(guard().missionSleeps).toBe(true);
    struck.set([v.x, v.y, v.z].map(Math.floor).join('_'), performance.now());
    pass(500);
    struck.clear();
    expect(guard().missionSleeps).toBe(false);
  });

  it('pays its heart once, and a world that is loaded again pays nothing', () => {
    const c = home(), post = postOf(c), ore = c.veins.find((v) => v.heart)!.ore as 'iron', prize = prizeOf(c.tier, ore);
    stand(post.x + 6, post.y + 1.6, post.z);
    pass(1000);
    const e = guard();
    e.health = 0; e.dyingUntil = 1;
    caves.killed(e);
    expect(S().missions.caves![c.id]).toBe(WON);
    expect(paid).toEqual({ coins: prize.coins, xp: prize.xp, items: { [ore]: prize.ore } });
    mobs = [];
    pass(3000);
    expect(guard()).toBeUndefined();
    caves.reset();
    pass(1000); caves.changed();
    expect(paid.coins).toBe(prize.coins);
    expect(caves.mouth({ x: 0, z: 0 })).toBeNull();
  });

  it('reads a record from a save for what it is', () => { expect([1, 2, 3, '2', null, {}].map(recordOf)).toEqual([1, 2, 0, 0, 0, 0]); });
});
