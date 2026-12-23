// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE SWORD AGAINST THE DRAGON, THROUGH THE REAL PLAYER (registry REVIEW:w3b:melee-wiring-untested). The pure parts are
 * proven elsewhere (game/bossCombat.test.js: bossHitByCone K4, registerBossHeavy K2/K3); this proves the swing's boss
 * branch in Components.jsx wires them: a swing reaches the dragon through ANY of its three hit points (head, chest,
 * hips) with its centre outside the cone, and only a HEAVY feeds the knockdown chain; a light swing on a staggered
 * dragon chains nothing.
 *
 * The real Player mounts with the real Rapier, as tests/gates/verbs-hold-through-pause-gates.test.jsx does (R3F stubbed so
 * the test drives the frame callback), and the swings go through the real window listeners: T's keydown swings (and
 * starts the charge), its keyup releases it (input/primaryInput.js). performance.now is the test's wall clock, so a
 * hold's length is the frames it spans. The chain runs with the world held (a hitstop, as the dragon-fight e2e holds
 * it), so the stagger the first heavy needs cannot run out across the holds: the chain counts the hits, not the clock.
 *
 * Mutation-Proof: see the commit trailer (CN: the boss branch tests the dragon's centre only; P0: it tests only the
 * first hit point; HV: the 'heavy &&' guard dropped from the chain).
 * BLIND SPOT: the frames are the loop's callback driven by hand at 60 Hz, not R3F's loop; the dragon is a record, not
 * the lazy BossEntity (the e2e dragon-fight.spec.js drives that one).
 */

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, wall: 0 }));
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
vi.mock('../../src/world/ElementZoneSystem.tsx', () => ({ ElementZoneSystem: () => null }));

const { Player } = await import('../../src/Components.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive, resetInput } = await import('../../src/input/inputState');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { _resetShake } = await import('../../src/game/cameraShakeChannel.ts');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { bossCombat, resetBossCombat, KNOCKDOWN_HEAVIES } = await import('../../src/game/bossCombat.ts');
const { HEAVY_HOLD_MS, HEAVY_CHARGE_MS, cancelHeavy } = await import('../../src/game/heavyAttack.ts');
const { SWING_APEX_OVER_BODY_M } = await import('../../src/combat/swingOrigin.js');

beforeAll(async () => {
  await RAPIER.init();
});

/** One frame at 60 Hz: the world clock ticks first (WorldClockTicker runs before every other useFrame), then the loop. */
function frame() {
  h.wall += 1 / 60;
  tickWorldClock(h.wall * 1000);
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => h.wall, elapsedTime: h.wall } }, 1 / 60);
  h.world.step();
}
const seconds = (s) => { for (let i = 0; i < Math.round(s * 60); i++) act(() => frame()); };
const S = () => useGameStore.getState();
const key = (type) => act(() => { window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyT', bubbles: true })); });
/** A T tap: down and up a frame apart, then past the string's cooldown. */
const tap = () => { key('keydown'); seconds(1 / 60); key('keyup'); seconds(0.6); };
/** A T hold past the charge: the press swings light, the lift throws the heavy. */
const heavy = () => { key('keydown'); seconds((HEAVY_HOLD_MS + HEAVY_CHARGE_MS + 150) / 1000); key('keyup'); seconds(0.6); };

const saved = useGameStore.getState();
const savedMethods = { checkMobsInMeleeCone: GameMethods.checkMobsInMeleeCone, damageMob: GameMethods.damageMob };
const closed = Object.fromEntries(PANEL_FLAGS.map((f) => [f, false]));
const CLEAR = {
  ...closed, victoryPending: false, isWebGLContextLost: false, isCaptureMode: false, isAlive: true,
  beastFormActive: false, activeBeastForm: null, beastCharging: false, voidhandHeld: false, heldPhantom: null, imbueArmed: false,
};
let hits;
let nowSpy;
beforeEach(() => {
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  const floor = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 49.5, 0));
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50), floor);
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 51, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500); // rotation 0: facing -z
  nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => h.wall * 1000);
  _resetShake();
  resetInput();
  cancelHeavy();
  resetBossCombat(bossCombat);
  hits = [];
  GameMethods.checkMobsInMeleeCone = () => [];
  GameMethods.damageMob = () => {};
  useGameStore.setState({
    ...CLEAR, gameStarted: true, getMobGroundLevel: () => 50,
    bossActive: true, getBossPosition: () => [bossCombat.position.x, bossCombat.position.y, bossCombat.position.z],
    damageBoss: (amount) => { hits.push(amount); },
  });
  render(<Player isWorldBuilt />);
  expect(h.frame, 'the Player registered no frame callback').toBeTypeOf('function');
  setActive(true);
  seconds(1);
});
afterEach(() => {
  cleanup();
  key('keyup');
  cancelHeavy();
  resetBossCombat(bossCombat);
  _resetShake();
  resetInput();
  Object.assign(GameMethods, savedMethods);
  nowSpy.mockRestore();
  useGameStore.setState({
    ...CLEAR, gameStarted: saved.gameStarted, isAlive: saved.isAlive, getMobGroundLevel: saved.getMobGroundLevel,
    bossActive: saved.bossActive, getBossPosition: saved.getBossPosition, damageBoss: saved.damageBoss,
    hitstopStart: saved.hitstopStart, hitstopUntil: saved.hitstopUntil,
  });
});

/**
 * The dragon awake, its centre 5 m off to the right of the swing and 3 m ahead (outside the 90-degree arc and past the
 * 4.5 m reach), with the hit point `ahead` straight in front at 3 m and the other two off the arc to the right.
 */
function stageDragon(ahead) {
  const y = h.body.translation().y + SWING_APEX_OVER_BODY_M;
  bossCombat.active = true;
  bossCombat.health = 1000;
  Object.assign(bossCombat.position, { x: 5, y, z: -3 });
  const off = [{ x: 3.6, y, z: -3 }, { x: 4.3, y, z: -3 }];
  bossCombat.hitPoints.forEach((p, i) => Object.assign(p, i === ahead ? { x: 0, y, z: -3 } : off.shift()));
}

describe('INVARIANT: the sword reaches the dragon through its head, chest and hips, not only its centre', () => {
  for (const [ahead, part] of [[0, 'head'], [1, 'chest'], [2, 'hips']]) {
    it(`a swing at the dragon's ${part}, its centre outside the arc, hits it`, () => {
      stageDragon(ahead);
      tap();
      expect(hits.length, `a swing at the ${part} dealt the dragon nothing (centre ${JSON.stringify(bossCombat.position)})`).toBe(1);
      expect(hits[0]).toBeGreaterThan(0);
    });
  }

  it('CONTROL: a swing with every hit point off the arc misses it', () => {
    stageDragon(-1);
    tap();
    expect(hits, 'a swing at nothing hit the dragon: the stage does not separate a hit point from a miss').toEqual([]);
  });
});

describe('INVARIANT: only a heavy feeds the dragon\'s knockdown chain', () => {
  /** Staggered, with the world held so the stagger cannot lapse between the swings. */
  const staggerAndHold = () => {
    stageDragon(0);
    const t = performance.now();
    useGameStore.setState({ hitstopStart: t, hitstopUntil: t + 600000 });
    seconds(1 / 60);
    bossCombat.staggerUntil = worldNow() + 60000;
  };

  it(`light swings on a staggered dragon chain nothing; ${KNOCKDOWN_HEAVIES} heavies knock it down`, () => {
    staggerAndHold();
    for (let i = 0; i < KNOCKDOWN_HEAVIES; i++) tap();
    expect(hits.length, 'SETUP: the light swings did not reach the dragon').toBe(KNOCKDOWN_HEAVIES);
    expect(bossCombat.heavyChain, `${KNOCKDOWN_HEAVIES} LIGHT swings fed the heavy chain`).toBe(0);
    expect(bossCombat.knockdownUntil, `${KNOCKDOWN_HEAVIES} LIGHT swings knocked the dragon down`).toBe(0);

    for (let i = 0; i < KNOCKDOWN_HEAVIES - 1; i++) heavy();
    expect(bossCombat.heavyChain, `${KNOCKDOWN_HEAVIES - 1} held releases did not chain (hits ${JSON.stringify(hits)})`).toBe(KNOCKDOWN_HEAVIES - 1);
    expect(bossCombat.knockdownUntil).toBe(0);
    heavy();
    expect(bossCombat.knockdownUntil, `the ${KNOCKDOWN_HEAVIES}th heavy did not knock the dragon down (hits ${JSON.stringify(hits)})`)
      .toBeGreaterThan(worldNow());
  });
});
