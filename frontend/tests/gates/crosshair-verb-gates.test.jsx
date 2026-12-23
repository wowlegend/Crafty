// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE CROSSHAIR SHOWS WHAT A LEFT CLICK WILL DO (registry QUEUE:Q26/a; input/reticle.js, input/aimContext.js,
 * ui/Crosshair.jsx).
 *
 * Three layers, each driven, none grepped:
 *   1. reticleState over the router's contexts: every state it draws is the verb routeMouseVerb(0) returns for the
 *      same ctx, and an attack at nothing (a whiff) draws as nothing.
 *   2. The real Player (R3F stubbed, real Rapier, as force-place-key-gates does): its throttled mirror publishes the
 *      state for a mob, a wall, a loaded chest and the air ahead, and the click from that same aim fires the verb the
 *      crosshair named.
 *   3. The Crosshair's nodes take each state the channel publishes, with no React render for it.
 *
 * BLIND SPOT: the real build ray, the real mobs and the drawn pixels are the e2e's and the look run's
 * (tests/e2e/crosshair-verb.spec.js; look.yml's eye frames show the rest state).
 */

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
vi.mock('../../src/world/PhantomBlockSystem', () => ({ PhantomBlockSystem: () => null, phantomWorldPos: { x: 0, y: 0, z: 0 } }));
vi.mock('../../src/world/HurlSystem', () => ({ HurlSystem: () => null }));
vi.mock('../../src/world/SnareTetherSystem.jsx', () => ({ SnareTetherSystem: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { Player } = await import('../../src/Components.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { setActive, resetInput } = await import('../../src/input/inputState');
const { routeMouseVerb } = await import('../../src/input/verbRouter.js');
const { reticleState, readReticle, setReticle } = await import('../../src/input/reticle.js');
const { isPointInCone } = await import('../../src/combat/cone.ts');
const { Crosshair, RETICLE_LOOK } = await import('../../src/ui/Crosshair.jsx');

const ctxOf = (o) => ({ held: false, meleeHit: false, aimedMobDist: Infinity, terrainDist: Infinity,
  chestTargeted: false, chestHasItems: false, forcePlace: false, ...o });
const VERB_OF = { strike: 'attack', mine: 'mine', open: 'interact' };
const RETICLE_STATES = ['none', 'strike', 'mine', 'open'];

describe('reticleState: the router\'s left-click verb, with a whiff drawn as nothing', () => {
  const CASES = [
    ['a mob in the swing, a wall behind it', ctxOf({ meleeHit: true, aimedMobDist: 2, terrainDist: 3 }), 'strike'],
    ['a mob aimed at past the swing, nearer than the wall', ctxOf({ aimedMobDist: 6, terrainDist: 7 }), 'strike'],
    ['a wall nearer than the mob aimed at', ctxOf({ aimedMobDist: 6, terrainDist: 3 }), 'mine'],
    ['a wall alone', ctxOf({ terrainDist: 3 }), 'mine'],
    ['a chest that holds things', ctxOf({ terrainDist: 3, chestTargeted: true, chestHasItems: true }), 'open'],
    ['an empty chest (a left click takes it)', ctxOf({ terrainDist: 3, chestTargeted: true }), 'mine'],
    ['nothing at all (the router\'s whiff)', ctxOf({}), 'none'],
    ['a held block and nothing aimed at (a hurl into the air)', ctxOf({ held: true, terrainDist: 3 }), 'none'],
    ['a held block and a mob aimed at (a hurl at it)', ctxOf({ held: true, aimedMobDist: 8, terrainDist: 3 }), 'strike'],
  ];
  for (const [name, ctx, want] of CASES) {
    it(`${name}: ${want}`, () => {
      const got = reticleState(ctx);
      expect(got).toBe(want);
      expect(RETICLE_STATES).toContain(got);
      if (got !== 'none') expect(routeMouseVerb(0, ctx), 'the crosshair names a verb the click does not fire').toBe(VERB_OF[got]);
    });
  }

  it('every state it can draw has a look, and the strike and the chest differ from the rest in shape, not colour alone', () => {
    for (const s of RETICLE_STATES) expect(RETICLE_LOOK[s], s).toBeTruthy();
    expect(RETICLE_LOOK.strike.turn).not.toBe(RETICLE_LOOK.none.turn);
    expect(RETICLE_LOOK.open.ring).toBe(true);
    expect(RETICLE_LOOK.none.ring).toBe(false);
  });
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
  useGameStore.setState({ isCaptureMode: false, isAlive: true, gameStarted: true, getMobGroundLevel: () => 50 });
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

describe('the Player\'s mirror publishes the state, and the click from that aim fires the verb it named', () => {
  const settle = () => { for (let i = 0; i < 20; i++) frame(); }; // past the mirror's 0.15 s throttle, twice

  it('a mob ahead with a wall behind it reads strike, and the click swings, not mines', () => {
    render(<Player isWorldBuilt />);
    settle();
    setActive(true);
    ray = { toi: 3, targetCoords: '0_51_-3' };
    settle();
    expect(readReticle(), 'SETUP: the wall alone does not read mine').toBe('mine');
    mobs.push({ id: 'm1', position: ahead(2), health: 50, maxHealth: 50 });
    settle();
    expect(readReticle(), 'a mob in the swing with a wall behind it did not read strike').toBe('strike');
    expect(useGameStore.getState().performVerb(0), 'the click from the aim the crosshair read as strike').toBe('attack');
    expect(handed, 'the click mined the wall the crosshair said it would not').toEqual([]);
  });

  it('a loaded chest reads open and the click opens it; the air ahead reads none', () => {
    render(<Player isWorldBuilt />);
    settle();
    setActive(true);
    ray = { toi: 3, targetCoords: '0_51_-3', chestTargeted: true, chestHasItems: true };
    settle();
    expect(readReticle(), 'a loaded chest did not read open').toBe('open');
    expect(useGameStore.getState().performVerb(0)).toBe('interact');
    expect(handed).toEqual(['open']);
    ray = null;
    settle();
    expect(readReticle(), 'the air ahead did not read none').toBe('none');
  });

  it('input that is not live reads none, whatever is aimed at', () => {
    render(<Player isWorldBuilt />);
    settle();
    setActive(true);
    mobs.push({ id: 'm1', position: ahead(2), health: 50, maxHealth: 50 });
    settle();
    expect(readReticle(), 'SETUP: the mob did not read strike with input live').toBe('strike');
    setActive(false);
    settle();
    expect(readReticle(), 'with input not live the crosshair still promised a strike').toBe('none');
  });
});

describe('the Crosshair paints what the channel publishes, without a render', () => {
  it('turns to an X in the danger colour on strike, rings on a chest, and returns to the plain cross', () => {
    let renders = 0;
    const Counted = () => { renders++; return <Crosshair />; };
    const { getByTestId } = render(<Counted />);
    const root = getByTestId('crosshair');
    const cross = root.querySelector('.sight-cross'), ring = root.querySelector('.sight-ring');
    const before = renders;
    expect(root.dataset.reticle).toBe('none');
    setReticle('strike');
    expect(root.dataset.reticle).toBe('strike');
    expect(cross.style.transform).toBe(`rotate(${RETICLE_LOOK.strike.turn}deg)`);
    expect(root.style.getPropertyValue('--sight')).toBe(RETICLE_LOOK.strike.bar);
    expect(ring.style.display).toBe('none');
    setReticle('open');
    expect(root.dataset.reticle).toBe('open');
    expect(ring.style.display).toBe('block');
    setReticle('none');
    expect(cross.style.transform).toBe('rotate(0deg)');
    expect(ring.style.display).toBe('none');
    expect(renders, 'a published state re-rendered the crosshair through React').toBe(before);
  });

  it('a crosshair mounted after a state was published paints it at once', () => {
    setReticle('strike');
    const { getByTestId } = render(<Crosshair />);
    expect(getByTestId('crosshair').dataset.reticle).toBe('strike');
  });
});
