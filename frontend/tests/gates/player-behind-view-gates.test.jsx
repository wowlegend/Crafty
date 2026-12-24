// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { act, render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/** THE VIEW BEHIND THE HERO, and the roll, in the Player's own loop (src/player/Player.tsx, fight/fightView.ts), over real Rapier on a floor. */

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null }));
vi.mock('@react-three/fiber', async (real) => ({
  ...await real(),
  useFrame: (cb) => { h.frame = cb; },
  useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }),
}));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return {
    RigidBody: R.forwardRef(function RigidBody(_props, ref) {
      R.useImperativeHandle(ref, () => h.body);
      return null;
    }),
    CapsuleCollider: () => null,
    useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/fight/FightHero.tsx', () => ({ default: () => null }));
vi.mock('../../src/world/PhantomBlockSystem', () => ({ PhantomBlockSystem: () => null, phantomWorldPos: { x: 0, y: 0, z: 0 } }));
vi.mock('../../src/world/HurlSystem', () => ({ HurlSystem: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setIntent, setActive, resetInput } = await import('../../src/input/inputState');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { ecs } = await import('../../src/ecs/world.ts');
const { isHeavyHeld } = await import('../../src/game/heavyAttack.ts');
const { setView, viewNow } = await import('../../src/fight/viewPick.ts');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { playerFight } = await import('../../src/fight/playerFight.ts');
const { placeBody } = await import('../../src/game/kinematicMove.js');
const { WATCHTOWER } = await import('../../src/world/hubLayout.ts');
const { fightLook, skipFight } = await import('../../src/fight/fightView.ts');
const { EVENTS, on } = await import('../../src/game/eventBus.js');
const { isStaggered } = await import('../../src/game/perfectDodge.js');

beforeAll(async () => { await RAPIER.init(); });

let t = 0, wall = 0, mobs = [];
function frame() {
  t += 1 / 60; wall += 1000 / 60;
  tickWorldClock(wall);
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => t, elapsedTime: t } }, 1 / 60);
  h.world.step();
}
const run = (seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) frame(); };
const at = () => ({ ...h.body.translation() });
const husk = (x, z) => { const p = at(), e = ecs.add({ isMob: true, id: 800 + mobs.length, type: 'zombie', position: new THREE.Vector3(p.x + x, 50.55, p.z + z), rotation: 0, health: 100, maxHealth: 100 }); mobs.push(e); return e; };
/** The way the body goes, radians off straight ahead of the hero's eye. */
function goes(seconds) { const a = at(); run(seconds); const b = at(); return Math.atan2(-(b.x - a.x), -(b.z - a.z)); }

const saved = useGameStore.getInitialState();
beforeEach(() => {
  useGameStore.setState(saved, true);
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(90, 0.5, 90), h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 49.5, 0)));
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 51, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 500);
  t = 0; mobs = [];
  resetInput();
  useGameStore.setState({ ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), endingPending: false, graphicsLost: false, gameStarted: true, atTitle: false,
    isAlive: true, addNotification: () => {}, getMobGroundLevel: () => 50 });
  playerFight.kit = { style: 'sword', moves: {} };
  render(<Player isWorldBuilt />);
  setActive(true);
  run(0.6);
  h.camera.rotation.set(0, 0, 0, 'YXZ');
});
afterEach(() => {
  for (const e of mobs) ecs.remove(e);
  cleanup();
  resetInput();
  playerFight.afoot(false); playerFight.kit = null;
  skipFight(h.camera);
  useGameStore.setState(saved, true);
});

describe('beside a foe, where the picture stands round the hero', () => {
  it('a dodge goes the way the same key walks', () => {
    husk(0, -3.6);
    run(3);
    expect(Math.abs(fightLook.round), 'SETUP: the picture did not come round').toBeGreaterThan(0.2);
    setIntent('moveF', true);
    run(0.2); // up to its full pace
    const round = fightLook.round, walk = goes(0.1);
    setIntent('dodge', true);
    const roll = goes(0.1);
    expect([walk, roll].map((w) => Math.abs(w - round) < 0.06), `walked ${walk.toFixed(2)}, rolled ${roll.toFixed(2)}, the picture stands ${round.toFixed(2)} round`).toEqual([true, true]);
  });
});

describe('bodies', () => {
  /** The nearest the hero comes to any of `them` in `seconds` ahead, and how far they get, metres. */
  const walks = (them, seconds) => {
    const from = at();
    let near = Infinity;
    for (let i = 0; i < seconds * 60; i++) { h.camera.rotation.y = 0; frame(); for (const e of them) near = Math.min(near, Math.hypot(at().x - e.position.x, at().z - e.position.z)); }
    return { near, far: from.z - at().z };
  };
  it('the walk goes round a monster and not through it', () => {
    const it = husk(0.03, -2);
    setIntent('moveF', true);
    const { near, far } = walks([it], 2);
    expect(near).toBeGreaterThan(0.4);
    expect(far, 'it held them there').toBeGreaterThan(4);
  });
  it('a crowd that has the hero in a corner slows them and does not hold them there', () => {
    h.world.createCollider(RAPIER.ColliderDesc.cuboid(4, 3, 0.5).setTranslation(at().x, 51, at().z + 1));
    const all = [-80, -48, -16, 16, 48, 80].map((a) => husk(Math.sin(a * Math.PI / 180) * 0.75, -Math.cos(a * Math.PI / 180) * 0.75));
    run(1);
    setIntent('moveF', true);
    const { far } = walks(all, 1);
    expect(far).toBeGreaterThan(3);
  });
  it('a roll goes through them, and so does a walk through who means no harm', () => {
    run(0.5); // the last roll has rested
    const foe = husk(0, -1.4);
    setIntent('dodge', true);
    expect(walks([foe], 0.35).far, 'it held the roll').toBeGreaterThan(6);
    const ox = husk(0, -2.5);
    ox.passive = true;
    foe.health = 0;
    setIntent('moveF', true);
    expect(walks([ox], 1).near).toBeLessThan(0.2);
  });
});

it('beside a foe the right button is the guard, though it is aimed at the ground; with C it builds there, and with nobody about and a block in hand', () => {
  GameMethods.castBuildRay = () => ({ toi: 3, normal: { x: 0, y: 1, z: 0 }, targetCoords: '0_50_-3' });
  GameMethods.terrainVerbs = { place: () => {} };
  const press = () => { const did = useGameStore.getState().performVerb(2, 'mouse'), up = playerFight.guardHeld; playerFight.guard(false); return [did, up]; };
  expect(press()).toEqual(['cast', false]);
  useGameStore.setState({ building: performance.now() });
  expect(press()).toEqual(['place', false]);
  husk(0.7, -1.9);
  run(0.1);
  expect(press()).toEqual(['guard', true]);
  setIntent('forcePlace', true);
  expect(press()).toEqual(['place', false]);
  useGameStore.setState({ building: 0 });
  delete GameMethods.castBuildRay; delete GameMethods.terrainVerbs;
});

const becomesBeast = () => {
  useGameStore.setState({ ember: 100 });
  GameMethods.roar();
  run(2.5);
  expect(useGameStore.getState().beastFormActive, 'SETUP: no beast').toBe(true);
};
it.each([['ahead', 'moveF', 0, -1], ['to the side', 'moveR', 1, 0], ['toward the picture', 'moveB', 0, 1]])('a ledge is climbed by a jump at it %s', (_, key, x, z) => {
  const { y } = at();
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(12, 1.80, 12).setTranslation(at().x + x * 15, 51.80, at().z + z * 15));
  run(0.1);
  setIntent(key, true);
  setIntent('jump', true);
  run(0.12);
  setIntent('jump', false);
  run(1);
  expect(at().y - y).toBeCloseTo(3.6, 1);
});

describe('a hero who is killed', () => {
  const dies = () => act(() => { useGameStore.setState({ isAlive: false }); useGameStore.getState().exitBeastForm(); });
  it('in the air comes down, and rises by where the blow found them', () => {
    placeBody(h.world, h.body, { x: 3, y: 63, z: 0 });
    run(0.1);
    dies();
    run(2.5);
    expect(at().y).toBeCloseTo(50.95, 1);
    const door = GameMethods.mission, from = vi.fn(() => null);
    GameMethods.mission = { ...door, riseAt: from, waterFace: () => null, aimsPast: () => false };
    act(() => { useGameStore.setState({ isAlive: true }); });
    expect(from.mock.calls[0][0].y).toBeGreaterThan(60);
    GameMethods.mission = door;
  });
  it('in the beast\'s body is seen lying there, as in their own', () => {
    becomesBeast();
    dies();
    run(1);
    expect(fightLook.out).toBeGreaterThan(0.9);
  });
});

it('in the beast\'s body no block is laid, and the view is left as it was picked', () => {
  GameMethods.castBuildRay = () => ({ toi: 3, normal: { x: 0, y: 1, z: 0 }, targetCoords: '0_50_-3', chestTargeted: true });
  becomesBeast();
  const { performVerb } = useGameStore.getState(), picked = viewNow(), told = vi.fn();
  useGameStore.setState({ addNotification: told });
  expect([performVerb(2, 'mouse'), performVerb(2, 'use')]).toEqual(['cast', 'none']);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
  expect([viewNow(), told.mock.calls.length]).toEqual([picked, 1]);
  useGameStore.getState().exitBeastForm();
  run(0.5);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
  expect(viewNow()).not.toBe(picked);
  setView(picked);
  delete GameMethods.castBuildRay;
});

it('a great blow that is held for by a key is let go of with the app: its release comes to another', () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' }));
  expect(isHeavyHeld(), 'SETUP: T holds nothing').toBe(true);
  window.dispatchEvent(new Event('blur'));
  expect(isHeavyHeld()).toBe(false);
});

describe('a roll as a husk is about to strike', () => {
  let verbs, off;
  const press = () => { setIntent('dodge', true); frame(); };
  beforeEach(() => { verbs = []; off = on(EVENTS.verbUsed, (v) => verbs.push(v)); });
  afterEach(() => off());

  it('in the last moment of the blow throws it off its feet, and may be done again at once', () => {
    const foe = husk(0, -2);
    run(0.3);
    foe.windupUntil = worldNow() + 150;
    press();
    expect([isStaggered(foe, worldNow()), foe.windupUntil, verbs]).toEqual([true, 0, ['dodge', 'perfectDodge']]);
    run(0.5); // less than a roll's rest
    press();
    expect(verbs.filter((v) => v === 'dodge')).toHaveLength(2);
  });

  it('too early does neither', () => {
    const foe = husk(0, -2);
    run(0.3);
    foe.windupUntil = worldNow() + 340;
    press();
    run(0.5);
    press();
    expect([isStaggered(foe, worldNow()), verbs]).toEqual([false, ['dodge']]);
  });
});

it('the hero climbs a ladder, and does not hang from it as from the kite', () => {
  const { ladder: l } = WATCHTOWER;
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(6, 0.5, 6).setTranslation(l.x, l.y - 0.5, l.z));
  placeBody(h.world, h.body, { x: l.x + l.ox * 0.9, y: l.y + 0.95, z: l.z + l.oz * 0.9 });
  h.camera.rotation.set(0, Math.atan2(l.ox, l.oz), 0, 'YXZ');
  run(0.2);
  setIntent('moveF', true);
  run(0.8);
  expect(at().y - l.y, 'SETUP: the ladder was not climbed').toBeGreaterThan(2.5);
  expect(playerFight.doing).toBe('climb');
});
