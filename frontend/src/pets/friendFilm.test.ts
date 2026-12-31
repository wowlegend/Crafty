import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { ecs } from '../ecs/world.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { TURNS_MS } from '../game/growing.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { friendCut, installFriendFilm } from './friendFilm.ts';

it('the film of one that joins begins before its face and ends where it and the hero are both in view', () => {
  const at = { x: 10, y: 50.5, z: 4 }, hero = { x: 10, y: 50.9, z: 6 }, way = { x: 0, z: 1 };
  for (const side of [1, -1]) {
    const { from, to, look, lookTo } = friendCut('joined', hero, at, way, 0.6, side);
    expect(from.z - at.z).toBeGreaterThan(0.7); // on the side it looks to
    expect(look).toMatchObject({ x: at.x, z: at.z });
    const ahead = { x: lookTo!.x - to!.x, z: lookTo!.z - to!.z }, l = Math.hypot(ahead.x, ahead.z);
    for (const p of [at, hero]) { const x = p.x - to!.x, z = p.z - to!.z; expect((x * ahead.x + z * ahead.z) / l / Math.hypot(x, z)).toBeGreaterThan(0.88); }
  }
});
it('one that has become another is filmed from before it, from further off the greater it is', () => {
  const at = { x: 0, y: 0, z: 0 }, far = (size: number) => { const { to } = friendCut('grown', { x: 3, y: 0, z: 3 }, at, { x: 0, z: -1 }, size); expect(to!.z).toBeLessThan(0); return Math.hypot(to!.x, to!.z); };
  expect(far(3)).toBeGreaterThan(far(1) * 2.5);
});

it('one that begins to change by the player is filmed from then on, both bodies of it, and not with a foe near', () => {
  const off = installFriendFilm(), before = useGameStore.getState();
  useGameStore.setState({ playerPosition: { x: 40, y: 50, z: 60 }, missionShot: null, isAlive: true });
  emit(EVENTS.friendTurns, { x: 41, y: 50, z: 62 }, 0, 'slagrunner', 1.6);
  const shot = useGameStore.getState().missionShot;
  expect(shot?.cuts.length, 'no film').toBe(2);
  expect(shot!.cuts[0]!.ms).toBe(TURNS_MS);
  useGameStore.setState({ missionShot: null });
  const foe = ecs.add({ ...mobEntity('zombie', 'z1', new Vector3(44, 50, 60)) });
  emit(EVENTS.friendTurns, { x: 41, y: 50, z: 62 }, 0, 'slagrunner', 1.6);
  expect(useGameStore.getState().missionShot).toBeNull();
  ecs.remove(foe); off(); useGameStore.setState(before, true);
});
