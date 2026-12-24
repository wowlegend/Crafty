// @vitest-environment jsdom
import { it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { Profiler } from 'react';
import { render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

// The crosshair shows what a left click will do: the word the router gives for what is ahead (input/reticle.ts), published by the real
// player's loop, and painted without a render of React.
const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null }));
vi.mock('@react-three/fiber', () => ({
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
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { GameMethods } = await import('../../src/GameMethods.js');
const { setActive, resetInput } = await import('../../src/input/inputState');
const { routeMouseVerb } = await import('../../src/input/verbRouter.js');
const { reticleState, readReticle, setReticle } = await import('../../src/input/reticle.js');
const { isPointInCone } = await import('../../src/combat/cone.js');
const { Crosshair } = await import('../../src/ui/Crosshair.jsx');

const ctxOf = (o) => ({ meleeHit: false, aimedMobDist: Infinity, terrainDist: Infinity,
  chestTargeted: false, chestHasItems: false, forcePlace: false, ...o });
const VERB_OF = { strike: 'attack', mine: 'mine', open: 'interact' };

it.each([
  ['a mob in the swing, a wall behind it', { meleeHit: true, aimedMobDist: 2, terrainDist: 3 }, 'strike'],
  ['a mob past the swing, nearer than the wall', { aimedMobDist: 6, terrainDist: 7 }, 'strike'],
  ['a wall nearer than the mob', { aimedMobDist: 6, terrainDist: 3 }, 'mine'],
  ['a chest that holds things', { terrainDist: 3, chestTargeted: true, chestHasItems: true }, 'open'],
  ['an empty chest, which a click takes', { terrainDist: 3, chestTargeted: true }, 'mine'],
  ['nothing', {}, 'none'],
])('%s', (_, ahead, want) => {
  const got = reticleState(ctxOf(ahead));
  expect(got).toBe(want);
  if (got !== 'none') expect(routeMouseVerb(0, ctxOf(ahead))).toBe(VERB_OF[got]);
});

beforeAll(async () => {
  await RAPIER.init();
});

let t = 0;
function frame() {
  t += 1 / 60;
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => t, elapsedTime: t } }, 1 / 60);
  h.world.step();
}

const saved = useGameStore.getState();
const savedMethods = { castBuildRay: GameMethods.castBuildRay, terrainVerbs: GameMethods.terrainVerbs,
  checkMobsInMeleeCone: GameMethods.checkMobsInMeleeCone };
let mobs, ray, handed;
beforeEach(() => {
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  const floor = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 49.5, 0));
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50), floor);
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 51, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  t = 0;
  resetInput();
  setReticle('none');
  mobs = [];
  ray = null;
  handed = [];
  // The cone is the real geometry (combat/cone.js) over a list this test stages, so a mob counts where the swing's.
  GameMethods.checkMobsInMeleeCone = (pos, dir, range, arc) => mobs.filter((m) => isPointInCone(pos, dir, m.position, range, arc));
  GameMethods.castBuildRay = () => ray;
  GameMethods.terrainVerbs = { place: () => handed.push('place'), open: () => handed.push('open'), mine: () => handed.push('mine') };
  useGameStore.setState({ isAlive: true, gameStarted: true, getMobGroundLevel: () => 50 });
});
afterEach(() => {
  cleanup();
  resetInput();
  setReticle('none');
  Object.assign(GameMethods, savedMethods);
  useGameStore.setState({ isAlive: saved.isAlive, gameStarted: saved.gameStarted, getMobGroundLevel: saved.getMobGroundLevel });
});

/** A point `d` metres along the camera's flattened view from the body, at the body's height. */
function ahead(d) {
  const dir = new THREE.Vector3();
  h.camera.getWorldDirection(dir);
  dir.y = 0; dir.normalize();
  const c = h.body.translation();
  return { x: c.x + dir.x * d, y: c.y + 0.4, z: c.z + dir.z * d };
}

const settle = () => { for (let i = 0; i < 20; i++) frame(); }; // past the 0.15 s between two looks, twice
/** What the crosshair reads, and what the click does. */
const readsAndDoes = () => { settle(); return [readReticle(), useGameStore.getState().performVerb(0), handed.splice(0)]; };

it('the player\'s own loop says it, and the click from that aim does what it said', () => {
  render(<Player isWorldBuilt />);
  settle();
  setActive(true);
  ray = { toi: 3, targetCoords: '0_51_-3', chestTargeted: true, chestHasItems: true };
  expect(readsAndDoes()).toEqual(['open', 'interact', ['open']]);
  ray = { toi: 3, targetCoords: '0_51_-3' };
  settle();
  expect(readReticle()).toBe('mine');
  mobs.push({ id: 'm1', position: ahead(2), health: 50, maxHealth: 50 });
  expect(readsAndDoes(), 'a mob before the wall').toEqual(['strike', 'attack', []]);
  setActive(false);
  settle();
  expect(readReticle(), 'no input, no promise').toBe('none');
  setActive(true);
  mobs.pop();
  ray = null;
  settle();
  expect(readReticle()).toBe('none');
});

it('each word changes the crosshair at once, one said before it was there too, and React draws nothing for it', () => {
  let renders = 0;
  setReticle('strike');
  const { getByTestId } = render(<Profiler id="sight" onRender={() => { renders += 1; }}><Crosshair /></Profiler>);
  const sight = getByTestId('crosshair'), look = () => [sight.dataset.reticle, sight.outerHTML.replace(/data-reticle="\w+"/, '')];
  const seen = [look()];
  for (const word of ['open', 'none', 'mine', 'strike']) { setReticle(word); seen.push(look()); }
  expect(seen.map(([word]) => word)).toEqual(['strike', 'open', 'none', 'mine', 'strike']);
  expect(new Set(seen.slice(0, 3).map(([, drawn]) => drawn)).size, 'a strike, a chest and nothing look alike').toBe(3);
  expect([seen[4][1] === seen[0][1], renders]).toEqual([true, 1]);
});
