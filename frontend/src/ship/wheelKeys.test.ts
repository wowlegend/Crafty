import { expect, it } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { frameIntents, setActive, setIntent, takePress } from '../input/inputState.ts';
import { shipDoor } from './ship.ts';

// The wheel's keys as the Player loop hands them over (player/Player.tsx): the ship reads first, then the walk.
const camera = new THREE.PerspectiveCamera();
const at = { x: 0, y: 0, z: 0 };
const body = { translation: () => at, setTranslation: (p: typeof at) => { Object.assign(at, p); } };
const frame = () => { shipDoor.begin({ camera, dt: 0.2, world: { propagateModifiedBodyPositionsToColliders() {} }, body, ready: true }); return { ...frameIntents() }; };
const tap = (key: 'jump' | 'kite' | 'hook' | 'dodge') => { setIntent(key, true); setIntent(key, false); };

it('with the wheel in hand a tap between two slow frames is hers alone, and none waits for the player to let go', () => {
  useGameStore.setState({ isAlive: true, playerRigidBodyRef: { current: body } as never, gameCamera: camera });
  setActive(true);
  frame();
  const { x, y, z } = shipDoor.hull();
  Object.assign(at, { x: x + 4, y: y + 1, z });
  camera.position.set(at.x, at.y, at.z); // whoever leads the world gives the wheel by where the player stands
  frame();
  expect(shipDoor.use() && shipDoor.steering(), 'SETUP: nobody has the wheel').toBe(true);
  frame();
  const rest = shipDoor.hull().vy;
  tap('kite'); tap('jump'); tap('hook');
  const walk = frame();
  expect(shipDoor.hull().vy, 'the leap was lost with the slow frame').toBeGreaterThan(rest + 2);
  expect(walk.jump, 'and the walk jumped too').toBe(false);
  shipDoor.use();
  expect([takePress('hook'), takePress('kite')], 'a key pressed at the wheel acts once it is let go').toEqual([false, false]);
});
