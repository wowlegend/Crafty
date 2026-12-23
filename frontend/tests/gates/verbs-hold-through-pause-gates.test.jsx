// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * A PAUSE HOLDS THE ASPECT VERBS' TIMERS (ACTIVE_PLAN:owed:w3-d-row/a). The beast form's length, the roar's cooldown
 * and the grab's hold run on the world clock (game/worldClock.js worldNow), which a pause does not advance, so a
 * player who pauses mid-form comes back to the form they left, and a pause spends no cooldown. The snare and fuse
 * channels break on a pause instead (game/soulbind.js), so they are not cases here.
 *
 * This mounts the real Player with the real Rapier, as tests/gates/player-input-live-gates.test.jsx does (R3F stubbed so
 * the test drives the frame callback), and ticks the world clock each frame the way systems/WorldClockTicker.jsx does,
 * on the same wall time the frame's clock reads. A pause is the player's: play has started, then the input gate drops.
 * Each case first shows its timer firing in play (PRESENCE), so a timer that never armed cannot pass.
 *
 * BLIND SPOT: the frames are the loop's callback driven by hand at 60 Hz, not R3F's loop.
 */

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, denied: [], touch: false }));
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
// The toast pipe throttles to one a second; the case counts each refusal the press would raise.
vi.mock('../../src/ui/denyToast', () => ({ notifyDenied: (kind) => { h.denied.push(kind); } }));
vi.mock('../../src/input/touchDevice.ts', async (orig) => ({ ...(await orig()), isTouchDevice: () => h.touch, isTouchUIMode: () => h.touch }));

const { Player } = await import('../../src/Components.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setIntent, setActive, resetInput } = await import('../../src/input/inputState');
const { tickWorldClock } = await import('../../src/game/worldClock.js');
const { _resetShake } = await import('../../src/game/cameraShakeChannel.js');
const { EMBER_MAX } = await import('../../src/game/ember.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { FORM_DURATION_SEC, ANTICIPATION_SEC, COOLDOWN_SEC } = await import('../../src/game/beastTransform.js');
const { MAX_HOLD_SEC } = await import('../../src/game/voidhand.js');

beforeAll(async () => {
  await RAPIER.init();
});

// The wall clock both the frame's clock and the world clock read; it only ever moves forward, across cases too, since
// the world clock's banked pauses live in its module.
let wall = 0;
/** One frame at 60 Hz: the world clock ticks first (WorldClockTicker runs before every other useFrame), then the loop. */
function frame() {
  wall += 1 / 60;
  tickWorldClock(wall * 1000);
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => wall, elapsedTime: wall } }, 1 / 60);
  h.world.step();
}
const seconds = (s) => { for (let i = 0; i < Math.round(s * 60); i++) frame(); };
const pauseFor = (s) => { setActive(false); seconds(s); setActive(true); };
const S = () => useGameStore.getState();

const saved = useGameStore.getState();
const closed = Object.fromEntries(PANEL_FLAGS.map((f) => [f, false]));
const CLEAR = {
  ...closed, victoryPending: false, isWebGLContextLost: false, isCaptureMode: false, isAlive: true,
  beastFormActive: false, activeBeastForm: null, beastCharging: false, voidhandHeld: false, heldPhantom: null, imbueArmed: false,
};
const TALENTS = { wildheart_roar: 1, voidhand_grasp: 1 };
beforeEach(() => {
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  const floor = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 49.5, 0));
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50), floor);
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 51, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  _resetShake();
  resetInput();
  useGameStore.setState({ ...CLEAR, gameStarted: true, getMobGroundLevel: () => 50 });
  render(<Player isWorldBuilt />);
  expect(h.frame, 'the Player registered no frame callback').toBeTypeOf('function');
  setActive(true);
  seconds(1);
  act(() => { useGameStore.setState({ unlockedTalents: { ...(saved.unlockedTalents || {}), ...TALENTS }, ember: EMBER_MAX }); });
});
afterEach(() => {
  cleanup();
  _resetShake();
  resetInput();
  useGameStore.setState({
    ...CLEAR, gameStarted: saved.gameStarted, isAlive: saved.isAlive, getMobGroundLevel: saved.getMobGroundLevel,
    ember: saved.ember, unlockedTalents: saved.unlockedTalents,
  });
});

// Each Aspect verb spends the ember bar, so every press starts on a full one: a short bar would refuse the press, and the
// case would read the price, not the clock.
const fillBar = () => act(() => { useGameStore.setState({ ember: EMBER_MAX }); });
/** Hold the roar through its charge: the form is entered. */
function enterForm() {
  fillBar();
  setIntent('roar', true);
  seconds(ANTICIPATION_SEC + 0.2);
  setIntent('roar', false);
  frame();
  expect(S().beastFormActive, 'SETUP: the roar did not enter the beast form').toBe(true);
}
/** One roar tap: in the form it ends the form; out of it, it starts the charge when the cooldown has run. */
function tapRoar() {
  fillBar();
  setIntent('roar', true);
  frame();
  frame();
  const charging = S().beastCharging;
  setIntent('roar', false);
  frame();
  return charging;
}
/** A tap of the grab, held through its charge: a block is held. */
function grabBlock() {
  fillBar();
  setIntent('grab', true);
  seconds(0.5);
  setIntent('grab', false);
  frame();
  expect(S().voidhandHeld, 'SETUP: the grab did not hold a block').toBe(true);
}

describe('INVARIANT: a pause holds the beast form, the roar cooldown and the grab hold', () => {
  it('the beast form keeps its seconds through a pause longer than the form', () => {
    enterForm();
    seconds(FORM_DURATION_SEC + 0.5);
    expect(S().beastFormActive, 'PRESENCE: the form did not end on its timer in play').toBe(false);
    seconds(COOLDOWN_SEC + 0.5);
    enterForm();
    seconds(2);
    pauseFor(FORM_DURATION_SEC + 6);
    expect(S().beastFormActive, 'the pause spent the form: it was over when play resumed').toBe(true);
    seconds(FORM_DURATION_SEC - 2 - 1);
    expect(S().beastFormActive, 'the form ended early after the pause').toBe(true);
    seconds(1.5);
    expect(S().beastFormActive, 'the form outlived its length after the pause').toBe(false);
  });

  it('a pause spends none of the roar cooldown', () => {
    enterForm();
    tapRoar();
    expect(S().beastFormActive, 'SETUP: a roar tap did not end the form').toBe(false);
    expect(tapRoar(), 'SETUP: a roar charged inside its cooldown in play').toBe(false);
    seconds(COOLDOWN_SEC + 0.2);
    expect(tapRoar(), 'PRESENCE: the roar did not charge once its cooldown ran in play').toBe(true);
    enterForm();
    tapRoar();
    expect(S().beastFormActive, 'SETUP: the second roar tap did not end the form').toBe(false);
    pauseFor(COOLDOWN_SEC * 4);
    expect(tapRoar(), 'the pause ran the roar cooldown down: a roar charged straight after it').toBe(false);
  });

  it('a held block keeps its hold time through a pause longer than the hold', () => {
    grabBlock();
    seconds(MAX_HOLD_SEC + 0.5);
    expect(S().voidhandHeld, 'PRESENCE: the held block did not drop on its timer in play').toBe(false);
    seconds(1);
    grabBlock();
    seconds(1);
    pauseFor(MAX_HOLD_SEC + 4);
    expect(S().voidhandHeld, 'the pause spent the hold: the block was gone when play resumed').toBe(true);
    seconds(MAX_HOLD_SEC - 1 - 1);
    expect(S().voidhandHeld, 'the block dropped early after the pause').toBe(true);
    seconds(1.5);
    expect(S().voidhandHeld, 'the block outlived its hold after the pause').toBe(false);
  });
});

// A HITSTOP IS NOT A PAUSE. It holds the world the player acts on, not the player's hands: a roar held through a perfect
// dodge's freeze, the dragon's tell or a long scripted freeze still commits, and a grab held through one still lifts.
// Read on the world clock, the charge waited out the whole freeze and the form never came (ember, heavy-melee and
// talents e2e on #138, 2026-12-18).
describe('INVARIANT: a hitstop holds the world, not the Aspect verbs the hands are pressing', () => {
  const freeze = (s) => act(() => { useGameStore.setState({ hitstopStart: wall * 1000, hitstopUntil: wall * 1000 + s * 1000 }); });
  afterEach(() => { useGameStore.setState({ hitstopStart: 0, hitstopUntil: 0 }); });

  it('a roar held through a long hitstop enters the form', () => {
    freeze(30);
    frame();
    expect(S().hitstopUntil > wall * 1000, 'SETUP: the world is not frozen').toBe(true);
    enterForm();
  });

  it('a grab held through a long hitstop lifts a block', () => {
    freeze(30);
    frame();
    grabBlock();
  });
});
