import { expect, it } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { setActive, setIntent } from '../input/inputState.ts';
import { buildSaveData } from '../game/saveSchema.ts';
import { shipDoor } from './ship.ts';

const camera = new THREE.PerspectiveCamera();
const at = { x: 0, y: 0, z: 0 };
const body = { translation: () => at, setTranslation: (p: typeof at) => { Object.assign(at, p); } };
const frame = (dt = 0.05) => shipDoor.begin({ camera, dt, world: { propagateModifiedBodyPositionsToColliders() {} }, body, ready: true });
const st = () => useGameStore.getState();

it('a world saved in full sail is loaded with her where she was, and its sailor on her deck', () => {
  GameMethods.ship = shipDoor;
  useGameStore.setState({ isAlive: true, playerRigidBodyRef: { current: body } as never, gameCamera: camera });
  setActive(true);
  frame();
  const berth = { ...shipDoor.hull() };
  Object.assign(at, { x: berth.x + 4, y: berth.y + 1, z: berth.z });
  camera.position.set(at.x, at.y, at.z);
  frame();
  expect(shipDoor.use(), 'SETUP: nobody has the wheel').toBe(true);
  setIntent('moveF', true);
  for (let i = 0; i < 90; i++) frame();
  expect(shipDoor.headway(), 'SETUP: she never sailed').toBeGreaterThan(8);

  st().saveActiveWorld({ ...at });
  const { x, z } = shipDoor.hull(), saved = buildSaveData(st(), { position: { ...at } });
  expect(Math.hypot(saved.game_state.ship!.x - x, saved.game_state.ship!.z - z)).toBeLessThan(0.05);

  // Her code comes after the world has been built: by then the sailor has sunk to where nothing holds them.
  setIntent('moveF', false);
  shipDoor.moor(berth);
  useGameStore.setState({ ship: saved.game_state.ship, worldLoadedAt: Number(st().worldLoadedAt) + 1 });
  at.x = saved.player_data.position.x; at.y = 26; at.z = saved.player_data.position.z;
  frame(); frame();
  expect(shipDoor.aboard()).toBe(true);
  expect(at.y).toBeGreaterThan(shipDoor.hull().y + 1);
});

it.each([0.8, 1.6, 2.4, 3.1, -1.5])('and whichever way she lay, the sailor wakes where they stood: at %s', (yaw) => {
  shipDoor.moor({ ...shipDoor.hull(), yaw: 0 });
  frame();
  const ship = { x: shipDoor.hull().x, z: shipDoor.hull().z, yaw };
  useGameStore.setState({ ship, worldLoadedAt: Number(st().worldLoadedAt) + 1 });
  // At the wheel, 5.5 m aft of her middle, and sunk by the time her code has come.
  Object.assign(at, { x: ship.x + Math.sin(yaw) * 5.5, y: 26, z: ship.z + Math.cos(yaw) * 5.5 });
  frame();
  expect(shipDoor.aboard()).toBe(true);
  const place = shipDoor.deckPlace()!;
  expect(Math.hypot(place.x, place.z - 5.5)).toBeLessThan(0.3);
});
