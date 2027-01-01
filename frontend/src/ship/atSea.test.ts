import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { setActive, setIntent } from '../input/inputState.ts';
import { buildSaveData } from '../game/saveSchema.ts';
import { shipDoor } from './ship.ts';
import { DECK, HELM, MAST } from './shipShape.ts';
import { NEST } from './deck.ts';
import { travelPose } from '../travel/travel.ts';
import { buildsInWater } from './builds.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { dockSolids, planks } from '../sea/dock.ts';
import { seaHere } from '../sea/seaHere.js';
import { waveStands } from '../world/standingWaveHere.ts';
import { seaToWorld } from '../sea/pirateSea.js';
import { company } from '../net/company.ts';
import { setFriends, type Player } from '../net/players.ts';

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

it('saved high in the air she is loaded there with her sailor on her, however far they have fallen by then, and alone she stays up', () => {
  GameMethods.ship = shipDoor;
  setActive(true); setIntent('moveF', false);
  const load = (ship: object, y: number, x = 300) => {
    useGameStore.setState({ isAlive: true, resumeSpawn: null, playerRigidBodyRef: { current: body } as never, gameCamera: camera, ship: ship as never, worldLoadedAt: Number(st().worldLoadedAt) + 1 });
    Object.assign(at, { x, y, z: -200 }); camera.position.set(x, y, -200);
    for (let i = 0; i < 3; i++) frame();
  };
  const sea = { x: 10, z: 20, yaw: 0 };
  load({ ...sea, up: [300, 180, -200, 0.5, 1] }, 110);
  expect([shipDoor.aboard(), shipDoor.hull().sky]).toEqual([true, 1]);
  expect(at.y).toBeGreaterThan(180); expect(at.y).toBeLessThan(188);
  // The save holds how high she is, though she goes nowhere.
  expect(shipDoor.use(), 'SETUP: nobody has the wheel').toBe(true);
  useGameStore.setState({ travelGear: { skysail: true } as never });
  setIntent('kite', true); for (let i = 0; i < 20; i++) frame(); setIntent('kite', false);
  st().saveActiveWorld({ ...at });
  expect(st().ship!.up![1]).toBeCloseTo(shipDoor.hull().y, 0); expect(st().ship!.up![1]).toBeGreaterThan(185);
  shipDoor.use(); shipDoor.leave();
  // Whoever stood under her stands there still.
  load({ ...sea, up: [300, 180, -200, 0.5, 0] }, 110);
  expect([shipDoor.aboard(), at.y]).toEqual([false, 110]);
  load({ ...sea, up: [300, 180, -200, 0.5, 0] }, 60, 900);
  for (let i = 0; i < 400; i++) frame();
  expect(shipDoor.hull().y, 'nobody is by, and what is under her may not be there yet').toBeGreaterThan(178);
});

it('run onto a shore under full sail, she says so, once, and never in open water', () => {
  GameMethods.ship = shipDoor;
  setActive(true);
  const told: unknown[] = [], real = st().addNotification;
  useGameStore.setState({ isAlive: true, playerRigidBodyRef: { current: body } as never, gameCamera: camera, addNotification: ((line: unknown) => { told.push(line); }) as never });
  const { cove, x, z } = seaHere(), berth = { x: cove.berth.x, z: cove.berth.z };
  const steer = (from: { x: number; z: number }, yaw: number, frames: number) => {
    shipDoor.moor({ ...from, yaw });
    frame();
    Object.assign(at, shipDoor.onShip({ x: HELM.x, y: DECK.quarter + 1, z: HELM.z + 1 }, new THREE.Vector3()));
    camera.position.set(at.x, at.y, at.z);
    frame(); frame();
    expect(shipDoor.use(), 'SETUP: nobody has the wheel').toBe(true);
    setIntent('moveF', true);
    for (let i = 0; i < frames; i++) frame();
    setIntent('moveF', false);
    shipDoor.use();
  };
  // Her bow goes where yaw 0 looks, down -z: at the open sea first, then at the land behind her berth.
  const land = Math.atan2(x - berth.x, z - berth.z);
  steer(berth, land + Math.PI, 200);
  expect(told).toEqual([]);
  steer(berth, land, 500);
  expect(told).toEqual(['ship.aground']);
  useGameStore.setState({ addNotification: real });
});

it('her planks are found under whoever films over them, on each deck, and none beside her', () => {
  GameMethods.ship = shipDoor;
  frame();
  const over = (x: number, y: number, z: number) => { const p = shipDoor.onShip({ x, y, z }, new THREE.Vector3()), h = shipDoor.planksUnder(p); return h === null ? null : Math.round((p.y - h) * 10) / 10; };
  expect([over(0, DECK.waist + 2, 0), over(0, DECK.quarter + 2, 6), over(30, 5, 0)]).toEqual([2, 2, null]);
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

it('a player saved on the cove\'s dock wakes on it, though they had sunk before its planks came; one saved in the water beside it swims', () => {
  const sea = seaHere(), load = (lx: number, y: number) => {
    const p = seaToWorld(sea, lx, 410);
    shipDoor.moor({ x: sea.x, z: sea.z, yaw: 0 });
    Object.assign(at, { x: p.x, y, z: p.z });
    useGameStore.setState({ worldLoadedAt: Number(st().worldLoadedAt) + 1 });
  };
  const deck = dockSolids[0].at[1] + dockSolids[0].half[1];
  planks.up = false;
  load(0.6, 27);
  frame(); frame();
  expect(at.y, 'nothing to stand on yet').toBe(27);
  planks.up = true;
  frame();
  expect(at.y).toBeGreaterThan(deck + 0.9);
  expect(at.y).toBeLessThan(deck + 1.4);
  at.y = 27; // and once: whoever dives in after that has dived in
  frame();
  expect(at.y).toBe(27);
  load(4, 27);
  frame();
  expect(at.y).toBe(27);
  expect(shipDoor.aboard()).toBe(false);
});

it('turned about where she lies, and nowhere else, she is kept as she lies now', () => {
  const { berth } = seaHere().cove;
  shipDoor.moor({ x: berth.x - 60, z: berth.z - 170, yaw: 0 });
  at.x += 400; // and nobody aboard
  useGameStore.setState({ worldLoadedAt: Number(st().worldLoadedAt) + 1 });
  frame();
  const hull = shipDoor.hull();
  Object.assign(at, { x: hull.x, y: hull.y + 4, z: hull.z + 5.5 });
  camera.position.set(at.x, at.y, at.z);
  frame(); frame();
  expect(shipDoor.aboard(), 'SETUP: on her deck').toBe(true);
  expect(shipDoor.use(), 'SETUP: at her wheel').toBe(true);
  const kept = () => Math.abs(st().ship!.yaw - hull.yaw);
  setIntent('moveL', true);
  for (let i = 0; i < 50; i++) frame();
  expect(hull.yaw, 'SETUP: she turned').toBeGreaterThan(0.6);
  st().saveActiveWorld({ ...at });
  expect(kept()).toBeLessThan(0.02);
  setIntent('moveL', false);
  for (let i = 0; i < 80; i++) frame();
  expect(kept(), 'and when she has come to rest').toBeLessThan(0.02);
});

it('whoever comes down in the crow\'s nest stands in it; hanging beside it on the hook\'s line they are not aboard', () => {
  GameMethods.ship = shipDoor;
  useGameStore.setState({ isAlive: true, resumeSpawn: null });
  shipDoor.moor({ x: seaHere().x, z: seaHere().z, yaw: 0.7 });
  const feet = new THREE.Vector3(), fall = (from: number, step: number) => {
    shipDoor.leave();
    for (let up = from; up > NEST.y - 1.2 && !shipDoor.aboard(); up -= step) {
      shipDoor.onShip({ x: 0.5, y: up, z: MAST.z + 0.2 }, feet);
      Object.assign(at, { x: feet.x, y: feet.y + 0.95, z: feet.z });
      camera.position.set(at.x, at.y, at.z);
      frame(0);
    }
    return shipDoor.aboard() && Math.round(shipDoor.deckPlace()!.y * 10) / 10;
  };
  expect([fall(NEST.y + 3, 0.1), fall(NEST.y + 3, 0.9)]).toEqual([NEST.y, NEST.y]);
  travelPose.mode = 'hang';
  expect(fall(NEST.y + 0.1, 0.02)).toBe(false);
  travelPose.mode = null;
  shipDoor.leave();
});

it('a wall that players built in the water stops her, a bridge over her sailors\' heads does not, and a bed they dug deeper lets her in', () => {
  GameMethods.ship = shipDoor;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => t);
  let t = 1e6;
  const sea = seaHere(), start = { x: sea.x, z: sea.z, yaw: 0 };
  /** How far she sails in eight seconds with these cells set down across her bow, `up` over the water. */
  const sails = (cells: Map<string, number>) => {
    useGameStore.setState({ isAlive: true, resumeSpawn: null, worldBlocks: cells });
    shipDoor.moor(start);
    Object.assign(at, { x: start.x + 4, y: shipDoor.hull().y + 1, z: start.z });
    camera.position.set(at.x, at.y, at.z);
    t += 2000;
    frame();
    expect(shipDoor.use(), 'SETUP: nobody has the wheel').toBe(true);
    setIntent('moveF', true);
    for (let i = 0; i < 160; i++) { t += 50; frame(); }
    setIntent('moveF', false);
    shipDoor.use();
    return start.z - shipDoor.hull().z;
  };
  const wall = (from: number, to: number) => new Map(Array.from({ length: 41 }, (_, i) => i - 20).flatMap((i) => Array.from({ length: to - from + 1 }, (_, k) => [`${Math.floor(start.x) + i}_${SEA_LEVEL + from + k}_${Math.floor(start.z) - 30}`, 3] as const)));
  const open = sails(new Map());
  expect(open, 'SETUP: she never sailed').toBeGreaterThan(80);
  expect(sails(wall(-1, 0))).toBeLessThan(22);
  expect(sails(wall(7, 7))).toBeCloseTo(open, 0);

  let blocks = new Map<string, number>();
  const ground = buildsInWater(() => blocks, () => (t += 1000)), shoal = { groundY: SEA_LEVEL - 0.6, surfaceY: SEA_LEVEL - 1, isWater: true };
  expect(ground(5.5, 5.5, shoal)).toBe(SEA_LEVEL - 0.6);
  blocks = new Map([[`5_${SEA_LEVEL - 1}_5`, 0], [`5_${SEA_LEVEL - 2}_5`, 0], [`5_${SEA_LEVEL - 4}_5`, 0]]);
  expect([ground(5.5, 5.5, shoal), ground(5.5, 5.5, { ...shoal, isWater: false }), ground(6.5, 5.5, shoal)]).toEqual([SEA_LEVEL - 2, SEA_LEVEL - 0.6, SEA_LEVEL - 0.6]);
  clock.mockRestore();
});

it('who falls on her deck under way lies there while she sails on, and is off her once they rise', () => {
  shipDoor.moor({ ...shipDoor.hull() });
  frame();
  const helm = shipDoor.onShip({ ...HELM, y: DECK.quarter }, new THREE.Vector3());
  Object.assign(at, { x: helm.x, y: helm.y + 0.9, z: helm.z });
  useGameStore.setState({ worldLoadedAt: Number(st().worldLoadedAt) + 1 });
  setIntent('moveF', false);
  frame(); frame();
  expect(shipDoor.aboard(), 'SETUP: nobody is aboard').toBe(true);
  expect(shipDoor.use(), 'SETUP: nobody has the wheel').toBe(true);
  setIntent('moveF', true);
  for (let i = 0; i < 90; i++) frame();
  expect(shipDoor.headway(), 'SETUP: she never sailed').toBeGreaterThan(8);
  useGameStore.setState({ isAlive: false });
  for (let i = 0; i < 40; i++) frame();
  expect([shipDoor.steering(), shipDoor.aboard()]).toEqual([false, true]);
  expect(Math.hypot(at.x - shipDoor.hull().x, at.z - shipDoor.hull().z)).toBeLessThan(9);
  setIntent('moveF', false);
  Object.assign(at, { x: 0, y: 90, z: 0 });
  useGameStore.setState({ isAlive: true });
  frame();
  expect(shipDoor.aboard()).toBe(false);
});

it('a friend who comes in while she is at sea comes aboard; one who is back where they swam stays there, and one who was aboard is on her again, wherever she lies', () => {
  GameMethods.ship = shipDoor;
  company.role = 'guest';
  const sea = seaHere(), lies = { x: sea.x, z: sea.z, yaw: 0.4 };
  /** They come in 60 m from her, `back` or for the first time, with somebody `sailing` her or nobody. */
  const comesIn = (back: typeof company.cameBack, sailing: boolean) => {
    shipDoor.leave();
    company.cameBack = back; company.toShip = false;
    setFriends([], 1);
    useGameStore.setState({ isAlive: true, resumeSpawn: null, ship: lies, worldLoadedAt: Number(st().worldLoadedAt) + 1 });
    Object.assign(at, { x: lies.x + 60, y: SEA_LEVEL, z: lies.z });
    frame();
    const deck = shipDoor.onShip({ x: 0, y: DECK.quarter + 0.9, z: 4 }, new THREE.Vector3());
    setFriends(sailing ? [{ id: 0, x: deck.x, y: deck.y + 1.6, z: deck.z, alive: true } as Player] : [], 1);
    for (let i = 0; i < 4; i++) frame();
    return shipDoor.aboard();
  };
  try {
    expect([comesIn(null, true), comesIn(null, false), comesIn('ashore', true), comesIn('aboard', false)]).toEqual([true, false, false, true]);
    // Let in while the host flies her over land they are on her too, though she is far on by then.
    const over = { x: 20, y: 150, z: 20 };
    for (const first of [true, false]) {
      shipDoor.leave(); company.cameBack = null; company.toShip = first; setFriends([], 1);
      useGameStore.setState({ ship: { ...lies, up: [over.x, over.y, over.z, 0, 1] }, worldLoadedAt: Number(st().worldLoadedAt) + 1 });
      Object.assign(at, { x: -40, y: 80, z: 30 });
      frame();
      const deck = shipDoor.onShip({ x: 0, y: DECK.quarter + 0.9, z: 4 }, new THREE.Vector3());
      setFriends([{ id: 0, x: deck.x, y: deck.y + 1.6, z: deck.z, alive: true } as Player], 1);
      for (let i = 0; i < 4; i++) frame();
      expect(shipDoor.aboard()).toBe(first);
    }
    useGameStore.setState({ ship: lies, worldLoadedAt: Number(st().worldLoadedAt) + 1 }); frame();
    // Off her again they are off her: at the village, say, which they rose in.
    shipDoor.leave();
    Object.assign(at, { x: lies.x + 60, y: SEA_LEVEL, z: lies.z });
    for (let i = 0; i < 4; i++) frame();
    expect(shipDoor.aboard()).toBe(false);
    // And one who woke on her deck because she never moved is owed no second time.
    company.cameBack = 'aboard';
    useGameStore.setState({ worldLoadedAt: Number(st().worldLoadedAt) + 1 });
    const deck = shipDoor.onShip({ x: 0, y: DECK.quarter + 0.9, z: 4 }, new THREE.Vector3());
    Object.assign(at, { x: deck.x, y: deck.y, z: deck.z });
    frame(); frame();
    expect(shipDoor.aboard(), 'SETUP: not on her deck').toBe(true);
    shipDoor.leave();
    Object.assign(at, { x: lies.x + 60, y: SEA_LEVEL, z: lies.z });
    for (let i = 0; i < 4; i++) frame();
    expect(shipDoor.aboard()).toBe(false);
  } finally { company.role = 'solo'; company.cameBack = null; setFriends([], 0); shipDoor.leave(); }
});

it('moored where the frozen wave has come to stand, she lies at her berth again: at once, or when whoever is aboard has stepped off', () => {
  GameMethods.ship = shipDoor;
  setActive(true);
  useGameStore.setState({ isAlive: true, playerRigidBodyRef: { current: body } as never, gameCamera: camera });
  const { berth } = seaHere().cove, bay = { x: -222, z: -92, yaw: 0 }, from = () => Math.hypot(shipDoor.hull().x - berth.x, shipDoor.hull().z - berth.z);
  for (const aboard of [false, true]) {
    waveStands(null);
    Object.assign(at, { x: 0, y: 60, z: 0 });
    frame(); frame();
    shipDoor.moor(bay);
    frame();
    if (aboard) { Object.assign(at, shipDoor.onShip({ x: HELM.x, y: DECK.quarter + 1, z: HELM.z + 1 }, new THREE.Vector3())); camera.position.set(at.x, at.y, at.z); frame(); frame(); }
    expect(shipDoor.aboard()).toBe(aboard);
    waveStands({ x: bay.x, z: bay.z, fx: 0.924, fz: 0.383 });
    frame(); frame();
    if (aboard) { expect(from(), 'not from under their feet').toBeGreaterThan(50); Object.assign(at, { x: 0, y: 60, z: 0 }); camera.position.set(0, 60, 0); frame(); frame(); frame(); }
    expect(from()).toBeLessThan(2);
  }
  waveStands(null);
});
