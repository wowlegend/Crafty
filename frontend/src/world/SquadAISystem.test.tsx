// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Vector3 } from 'three';

type Frame = (state: { clock: { getElapsedTime: () => number } }, delta: number) => void;
const h = vi.hoisted((): { frame: Frame | null } => ({ frame: null }));
vi.mock('@react-three/fiber', () => ({ useFrame: (cb: Frame) => { h.frame = cb; } }));

import { ecs, alliesQuery, mobsQuery } from '../ecs/world.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { SquadAISystem } from './SquadAISystem.tsx';

afterEach(() => {
  cleanup();
  for (const e of [...alliesQuery.entities, ...mobsQuery.entities]) ecs.remove(e);
});

/** An ally at (x, z) facing -Z, after one of the squad's ticks with the player at the origin. */
function tick(x: number, z: number, foe?: [number, number]) {
  useGameStore.setState({ playerPosition: { x: 0, y: 10, z: 0 }, isAlive: true });
  const { isMob: _, ...body } = mobEntity('zombie', 'ally_1', new Vector3(x, 10, z), Math.PI);
  const ally = ecs.add({ ...body, isAlly: true });
  if (foe) ecs.add(mobEntity('zombie', 7, new Vector3(foe[0], 10, foe[1])));
  render(<SquadAISystem />);
  h.frame!({ clock: { getElapsedTime: () => 100 } }, 0.1);
  return ally;
}

it('a squad creature turns the way it walks, and to what it strikes', () => {
  expect(tick(-12, 0).rotation, 'following the player to its east').toBeCloseTo(Math.PI / 2);
  cleanup();
  for (const e of [...alliesQuery.entities]) ecs.remove(e);
  const striker = tick(2, 0, [0.5, 0]);
  expect(striker.lastAllyAttack).toBe(100);
  expect(worldNow() - (striker.lastAttackTime ?? 0), 'its body was never told it struck').toBeLessThan(100);
  expect(striker.rotation, 'striking a foe to its west').toBeCloseTo(-Math.PI / 2);
});
