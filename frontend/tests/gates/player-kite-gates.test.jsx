// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE KITE ON THE REAL PLAYER (src/player/Player.tsx, src/travel/): the Player's own frame loop over real Rapier and the real
 * mesher's trimeshes. The unit tests fly the numbers; this proves the loop hands them the body, the keys and the sweep.
 */

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, owns: ['glider'], cap: 0 }));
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

vi.mock('../../src/travel/powers.js', () => ({ hasPower: (name) => h.owns.includes(name) }));
vi.mock('../../src/travel/springs.ts', () => ({ sprung: () => h.cap })); // a mushroom under the feet, for a frame

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { BASE_CAPSULE } = await import('../../src/game/beasts.js');
const { placeBody } = await import('../../src/game/kinematicMove.js');
const { setIntent, setActive, resetInput, getInput } = await import('../../src/input/inputState.js');
const { generateMesh } = await import('../../src/world/mesher.js');
const { CHUNK_SIZE, CHUNK_VOLUME, voxelIndex } = await import('../../src/world/chunkLayout.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { hookCue, travelPose } = await import('../../src/travel/travel.ts');
const { mount, dismount } = await import('../../src/pets/ride.ts');
const { playerFight } = await import('../../src/fight/playerFight.ts');
const { markChunkLoaded, markChunkUnloaded } = await import('../../src/world/loadedChunks.js');

const DT = 1 / 60; // @react-three/rapier 2.2.0's fixed step
const TOP = 30; // the land's top face
const STAND = TOP + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius + 0.05; // the centre of a capsule standing on it, held at the offset
const FACE = { x: [-14, 2], z: -6, top: 36 }; // cells z <= -6 stand to y 36: a face six high at z = -5
const SHAFT = { x: 3, z: 3, floor: 24 }; // cells 24 to 29 of column (3, 3) are air: a one-column shaft six deep
const DEEP = { x: 8, z: 3, floor: 2 }; // a one-column shaft 28 deep
const PIT = { x: [10, 13], z: [8, 11], floor: 2 }; // a 4 x 4 pit 28 deep
function gen(x, y, z) {
  if (x === SHAFT.x && z === SHAFT.z && y >= SHAFT.floor && y < TOP) return 0;
  if (x === DEEP.x && z === DEEP.z && y >= DEEP.floor && y < TOP) return 0;
  if (x >= PIT.x[0] && x <= PIT.x[1] && z >= PIT.z[0] && z <= PIT.z[1] && y >= PIT.floor && y < TOP) return 0;
  const top = z <= FACE.z && x >= FACE.x[0] && x <= FACE.x[1] ? FACE.top : TOP;
  return y < top ? 3 : 0;
}
const KEYS = ['-1_-1', '-1_0', '0_-1', '0_0'];
const meshes = new Map();
for (const key of KEYS) {
  const [cx, cz] = key.split('_').map(Number);
  const b = new Uint8Array(CHUNK_VOLUME);
  for (let lx = 0; lx < CHUNK_SIZE; lx++) for (let lz = 0; lz < CHUNK_SIZE; lz++)
    for (let y = 0; y < 40; y++) b[voxelIndex(lx, y, lz)] = gen(cx * CHUNK_SIZE + lx, y, cz * CHUNK_SIZE + lz);
  meshes.set(key, generateMesh(cx, cz, b, undefined));
}

beforeAll(async () => {
  await RAPIER.init();
});

let t = 0, acc = 0, land = [];
/** Terrain.jsx getMobGroundLevel: a ray straight down from y = 255 at (x + 0.1, z + 0.1), the player's body excluded. */
function groundProbe(x, z) {
  const hit = h.world.castRay(new RAPIER.Ray({ x: x + 0.1, y: 255, z: z + 0.1 }, { x: 0, y: -1, z: 0 }), 300, true, undefined, undefined, undefined, h.body);
  return hit ? 255 - hit.timeOfImpact : null;
}
/** One display frame at `hz`: the stepper's 1/60 s accumulator, then the Player's frame. */
function frame(hz) {
  acc += 1 / hz;
  let stepped = 0;
  while (acc >= DT - 1e-9) { h.world.step(); acc -= DT; stepped++; }
  t += 1 / hz;
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => t, elapsedTime: t } }, 1 / hz);
  return stepped;
}
const y = () => h.body.translation().y;

const initial = useGameStore.getInitialState();
const CLEAR = { ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), endingPending: false, graphicsLost: false };
beforeEach(() => {
  useGameStore.setState(initial, true);
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  land = KEYS.map((key) => {
    const [cx, cz] = key.split('_').map(Number);
    const body = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
    const m = meshes.get(key);
    h.world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, m.indices), body);
    return body;
  });
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 40, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(BASE_CAPSULE.halfHeight, BASE_CAPSULE.radius), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  t = 0; acc = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => t * 1000);
  GameMethods.castWorldRay = (o, d, len) => {
    const hit = h.world.castRay(new RAPIER.Ray(o, d), len, true, undefined, undefined, undefined, h.body);
    return hit ? { toi: hit.timeOfImpact } : null;
  };
  resetInput();
  useGameStore.setState({
    ...CLEAR, isAlive: true, getMobGroundLevel: groundProbe, addNotification: () => {},
    terrainWorker: { postMessage: () => {} }, worldBlocks: new Map(), chests: new Map(),
  });
});
afterEach(() => {
  dismount();
  delete GameMethods.castWorldRay;
  cleanup();
  resetInput();
  vi.restoreAllMocks();
  useGameStore.setState(initial, true);
});

/** Mount the Player, stand it on the origin's ground, and give it the input. */
function standPlayer(hz) {
  render(<Player isWorldBuilt />);
  expect(h.frame, 'the Player registered no frame callback').toBeTypeOf('function');
  for (let i = 0; i < hz; i++) frame(hz);
  expect(y(), `SETUP: the Player did not stand on the origin's ground (y ${y().toFixed(3)})`).toBeCloseTo(STAND, 1);
  setActive(true);
}
/** Put the body at `p` (its collider with it) and let it settle `n` frames with nothing held. */
function putAt(hz, p, n = 30) {
  placeBody(h.world, h.body, p);
  for (let i = 0; i < n; i++) frame(hz);
}
/** The jump key goes down for a frame and up again. */
function tapJump(hz = 60) {
  setIntent('kite', true);
  setIntent('jump', true);
  frame(hz);
  setIntent('kite', false);
  setIntent('jump', false);
}
const run = (sec, hz = 60) => { for (let i = 0; i < Math.round(sec * hz); i++) frame(hz); };
const at = () => ({ ...h.body.translation() });

describe('the kite, flown by the real Player', () => {
  beforeEach(() => {
    h.owns = ['glider'];
    for (const key of KEYS) markChunkLoaded(key);
  });
  afterEach(() => { for (const key of KEYS) markChunkUnloaded(key); });

  it('a jump press in the air opens it: it sails on ahead, falling a fraction of what a fall would', () => {
    standPlayer(60);
    placeBody(h.world, h.body, { x: 6, y: 60, z: 14 });
    run(0.15); // past the coyote time, in which a press is still the ledge's jump
    tapJump();
    const from = at();
    run(1);
    expect(travelPose.mode).toBe('glide');
    expect(from.y - at().y).toBeLessThan(5);
    expect(from.z - at().z).toBeGreaterThan(9);
    tapJump(); // folded: a plain fall again
    expect(travelPose.mode).toBe(null);
    const drop = at();
    run(0.8);
    expect(drop.y - at().y).toBeGreaterThan(7);
  });
  it('without a kite the same press does nothing', () => {
    h.owns = [];
    standPlayer(60);
    placeBody(h.world, h.body, { x: 6, y: 60, z: 14 });
    run(0.15); // past the coyote time, in which a press is still the ledge's jump
    tapJump();
    run(0.5);
    expect(travelPose.mode).toBe(null);
  });
  for (const hz of [60, 144]) {
    it(`${hz} Hz: flown into a cliff it folds there, and never passes through`, () => {
      standPlayer(hz);
      placeBody(h.world, h.body, { x: -6, y: 35.8, z: 8 });
      run(0.15, hz);
      tapJump(hz);
      expect(travelPose.mode).toBe('glide');
      run(1.5, hz);
      expect(travelPose.mode).toBe(null);
      expect(at().z).toBeGreaterThan(FACE.z + 1);
      expect(at().y).toBeGreaterThan(TOP);
    });
    it(`${hz} Hz: flown at a ledge with W held it folds and climbs up, vaulting once`, () => {
      const swings = vi.fn();
      standPlayer(hz);
      useGameStore.setState({ playSpatialSound: (name) => { if (name === 'swing') swings(); } });
      placeBody(h.world, h.body, { x: -6, y: 37.5, z: -1 });
      run(0.15, hz);
      tapJump(hz);
      expect(travelPose.mode).toBe('glide');
      setIntent('moveF', true);
      run(1.2, hz);
      setIntent('moveF', false);
      expect(travelPose.mode).toBe(null);
      expect(at().y).toBeGreaterThan(FACE.top);
      expect(swings.mock.calls.length).toBeLessThanOrEqual(3);
    });
  }
  it('a Space held down, with its auto-repeat, opens the kite once and leaves it open', () => {
    standPlayer(60);
    placeBody(h.world, h.body, { x: 6, y: 60, z: 14 });
    run(0.15); // past the coyote time, in which a press is still the ledge's jump
    const key = (type, repeat) => window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', repeat }));
    key('keydown', false);
    for (let i = 0; i < 40; i++) { frame(60); if (i > 15 && i % 2) key('keydown', true); }
    expect(travelPose.mode).toBe('glide');
    key('keyup', false);
  });
  it('set down on the ground it folds, and the player stands and can jump', () => {
    standPlayer(60);
    placeBody(h.world, h.body, { x: 6, y: 35, z: 14 });
    run(0.15); // past the coyote time, in which a press is still the ledge's jump
    tapJump();
    h.camera.rotation.x = -1.2;
    run(1.2);
    h.camera.rotation.x = 0;
    expect(travelPose.mode).toBe(null);
    expect(y()).toBeCloseTo(STAND, 0);
    tapJump();
    run(0.3);
    expect(y(), 'the jump').toBeGreaterThan(STAND + 1);
  });
  it('a film holds a kite, a line and a mount where it finds them, and they go on once it is over', () => {
    const filmed = (sec) => {
      const from = at();
      useGameStore.setState({ missionShot: { at: 0, cuts: [{ from, look: from, ms: 60_000 }] } });
      run(sec);
      const moved = Math.hypot(at().x - from.x, at().y - from.y, at().z - from.z);
      useGameStore.setState({ missionShot: null });
      return moved;
    };
    h.owns = ['glider', 'hook'];
    standPlayer(60);
    placeBody(h.world, h.body, { x: 6, y: 60, z: 14 });
    run(0.15);
    tapJump();
    run(0.5);
    expect(filmed(6)).toBeLessThan(0.6); // the step already given
    const z = at().z;
    run(0.5);
    expect([travelPose.mode, z - at().z > 5]).toEqual(['glide', true]);
    tapJump();
    putAt(60, { x: -6, y: STAND, z: 15 });
    h.camera.lookAt(-6, 34, -5);
    h.camera.updateMatrixWorld();
    setIntent('hook', true);
    run(0.4);
    expect(travelPose.mode).toBe('haul');
    expect(filmed(6)).toBeLessThan(0.6);
    expect(travelPose.mode).toBe('haul');
    setIntent('hook', false);
    run(2.5);
    putAt(60, { x: 6, y: STAND, z: 14 }, 60);
    h.camera.rotation.set(0, 0, 0);
    mount('pup', 0);
    setIntent('moveF', true);
    run(0.4);
    expect(filmed(3)).toBeLessThan(0.6);
    const was = at().z;
    run(0.3);
    expect(was - at().z).toBeGreaterThan(1);
  });
  it('over land still on its way it is held up, and comes down once the land is there', () => {
    standPlayer(60);
    placeBody(h.world, h.body, { x: 6, y: 40, z: 28 });
    run(0.15); // past the coyote time, in which a press is still the ledge's jump
    tapJump();
    for (const key of KEYS) markChunkUnloaded(key);
    for (const g of land) g.setTranslation({ ...g.translation(), y: -500 }, true);
    h.camera.rotation.x = -1.2;
    let low = Infinity; // whoever has fallen out of the world is put back high over it
    for (let i = 0; i < 120; i++) { frame(60); low = Math.min(low, at().y); }
    expect(low, 'it sank where land is still to come').toBeGreaterThan(39);
    for (const g of land) g.setTranslation({ ...g.translation(), y: 0 }, true);
    for (const key of KEYS) markChunkLoaded(key);
    run(2);
    expect(at().y).toBeCloseTo(STAND, 0);
  });
});

describe('the hook, thrown by the real Player', () => {
  beforeEach(() => {
    h.owns = ['hook'];
    for (const key of KEYS) markChunkLoaded(key);
  });
  afterEach(() => { for (const key of KEYS) markChunkUnloaded(key); });
  const tapHook = (hz = 60) => { setIntent('hook', true); frame(hz); setIntent('hook', false); };
  /** Stand at `p` on the ground and look at `at`. */
  const aim = (p, to) => {
    placeBody(h.world, h.body, { x: p[0], y: STAND, z: p[1] });
    run(0.4);
    h.camera.lookAt(...to);
    h.camera.updateMatrixWorld();
  };

  it('a tap that began and ended between two frames still throws it', () => {
    standPlayer(60);
    aim([-6, 8], [-6, 35.4, -5]);
    setIntent('hook', true);
    setIntent('hook', false);
    run(0.2);
    expect(travelPose.line).toBeGreaterThan(0);
  });
  for (const hz of [60, 144]) {
    it(`${hz} Hz: thrown near the lip of a cliff, a tap brings the player up onto it`, () => {
      standPlayer(hz);
      aim([-6, 8], [-6, 35.4, -5]);
      tapHook(hz);
      run(2.5, hz);
      expect(at().y).toBeGreaterThan(FACE.top);
      expect(at().z).toBeLessThan(-5);
      expect(travelPose.mode).toBe(null);
    });
  }
  it('thrown at the middle of a face it leaves the player hanging there, and jump leaps', () => {
    standPlayer(60);
    aim([-6, 8], [-6, 32.6, -5]);
    tapHook();
    run(1.5);
    expect(travelPose.mode).toBe('hang');
    const y0 = at().y;
    run(1);
    expect(Math.abs(at().y - y0)).toBeLessThan(0.4);
    tapJump();
    expect(travelPose.mode).toBe('fling');
    run(0.3);
    expect(at().y).toBeGreaterThan(y0 + 1.5);
  });
  it('S lets go of the hook, and the player drops to the ground', () => {
    standPlayer(60);
    aim([-6, 8], [-6, 32.6, -5]);
    tapHook();
    run(1.5);
    expect(travelPose.mode, 'SETUP').toBe('hang');
    setIntent('moveB', true);
    run(0.6);
    setIntent('moveB', false);
    expect(travelPose.mode).toBe(null);
    expect(y()).toBeCloseTo(STAND, 0);
  });
  for (const hz of [5, 8]) {
    it(`${hz} Hz: a machine that slow still hauls a player off the ground`, () => {
      standPlayer(60);
      aim([-6, 8], [-6, 35.4, -5]);
      tapHook(hz);
      run(1.5, hz);
      expect(at().y).toBeGreaterThan(FACE.top);
    });
  }
  it('thrown at a wall straight ahead it brings the player to it and leaves them on their feet', () => {
    standPlayer(60);
    aim([-6, 6], [-6, at().y + 0.6, -5]);
    tapHook();
    run(1.5);
    expect(travelPose.mode).toBe(null);
    const x0 = at().x;
    setIntent('moveR', true);
    run(0.5);
    setIntent('moveR', false);
    expect(Math.abs(at().x - x0)).toBeGreaterThan(1);
  });
  it('thrown while backing away, it still hauls', () => {
    standPlayer(60);
    aim([-6, 8], [-6, 35.4, -5]);
    setIntent('moveB', true);
    tapHook();
    run(1.5);
    setIntent('moveB', false);
    expect(at().y).toBeGreaterThan(FACE.top);
  });
  it('held past the bite, letting the key go lets the line go, and the speed is kept', () => {
    standPlayer(60);
    aim([-6, 15], [-6, 34, -5]);
    setIntent('hook', true);
    run(0.5);
    expect(travelPose.mode).toBe('haul');
    setIntent('hook', false);
    frame(60);
    expect(travelPose.mode).toBe('fling');
    expect(travelPose.speed).toBeGreaterThan(12);
    run(2);
    expect(travelPose.mode).toBe(null);
    expect(y()).toBeGreaterThan(TOP);
  });
  it('out of a fling a jump press opens the kite', () => {
    h.owns = ['hook', 'glider'];
    standPlayer(60);
    placeBody(h.world, h.body, { x: -6, y: 60, z: 6 });
    run(0.15);
    h.camera.lookAt(-6, 30, -2);
    h.camera.updateMatrixWorld();
    tapHook();
    run(0.35);
    expect(travelPose.mode).toBe('haul');
    tapJump(); // off the line
    expect(travelPose.mode).toBe('fling');
    run(0.1);
    tapJump(); // and onto the wind
    expect(travelPose.mode).toBe('glide');
  });
  it('with the ship\'s wheel in hand no hook is offered, and a press then does not throw one at letting go', () => {
    standPlayer(60);
    aim([-6, 8], [-6, 35.4, -5]);
    run(0.3);
    expect(hookCue.on, 'SETUP: no mark on the cliff before the wheel is taken').toBe(true);
    let steering = true;
    const nothing = () => null;
    GameMethods.ship = { begin: nothing, film: nothing, waterFace: nothing, move: nothing, verb: nothing, seenFromOutside: nothing, steering: () => steering, aboard: () => steering, footing: () => (steering ? { grounded: true, steering, over: 0, roll: 0 } : null) };
    try {
      frame(60);
      expect(hookCue.on).toBe(false);
      tapHook();
      run(0.3);
      steering = false;
      run(0.5);
      expect([travelPose.mode, travelPose.line]).toEqual([null, 0]);
      expect(at().z).toBeCloseTo(8, 0);
    } finally { delete GameMethods.ship; }
  });
  it('thrown at the sky, or without a hook, it moves nobody', () => {
    standPlayer(60);
    aim([-6, 8], [-6, 90, 8.1]);
    tapHook();
    run(0.5);
    expect(travelPose.mode).toBe(null);
    h.owns = [];
    aim([-6, 8], [-6, 33, -5]);
    tapHook();
    run(0.5);
    expect(travelPose.mode).toBe(null);
    expect(y()).toBeCloseTo(STAND, 1);
  });
});

describe('the keys, on the real Player', () => {
  const key = (type, code, more) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, ...more }));
  const tap = (code) => { key('keydown', code); key('keyup', code); };
  let rolls;
  beforeEach(() => {
    h.owns = [];
    rolls = 0;
    useGameStore.setState({ playSpatialSound: (name, _at, pitch) => { if (name === 'swing' && pitch === 1.4) rolls++; } });
  });

  it('a tap that begins and ends between two frames still jumps and still rolls; one made in a panel does neither', () => {
    standPlayer(60);
    tap('Space');
    run(0.2);
    expect(y() - STAND, 'the jump was lost with the hitch').toBeGreaterThan(0.5);
    run(1);
    const from = at();
    tap('ShiftLeft');
    run(0.5);
    expect(Math.hypot(at().x - from.x, at().z - from.z), 'the roll was lost with the hitch').toBeGreaterThan(1.5);

    run(1);
    const still = at();
    useGameStore.setState({ showInventory: true });
    tap('Space'); tap('ShiftLeft');
    frame(60);
    useGameStore.setState({ showInventory: false });
    run(0.3);
    expect(Math.hypot(at().x - still.x, at().y - still.y, at().z - still.z), 'a key pressed in the bag acted after it closed').toBeLessThan(0.05);
  });

  it('a held Shift rolls once, though Windows repeats its keydown', () => {
    standPlayer(60);
    key('keydown', 'ShiftLeft');
    for (let i = 0; i < 240; i++) { frame(60); if (i % 2) key('keydown', 'ShiftLeft', { repeat: true }); }
    key('keyup', 'ShiftLeft');
    expect(rolls).toBe(1);
  });

  it('W let go while Cmd was down stops when Cmd comes up: macOS never says W was let go', () => {
    standPlayer(60);
    key('keydown', 'KeyW');
    key('keydown', 'MetaLeft', { metaKey: true });
    expect(getInput().moveF, 'SETUP: W did not walk').toBe(true);
    key('keyup', 'MetaLeft');
    expect(getInput().moveF).toBe(false);
  });
});

it('a mushroom throws them as a leap does: the fight stays in their hands, and a blow or its charge goes on', () => {
  playerFight.kit = { style: 'sword', moves: {} };
  try {
    standPlayer(60);
    expect(playerFight.ready, 'SETUP: no fight on their own feet').toBe(true);
    const from = y(), afoot = vi.spyOn(playerFight, 'afoot'), doing = [];
    h.cap = 9;
    for (let i = 0; i < 20; i++) { frame(60); h.cap = 0; doing.push(playerFight.doing); }
    expect(y() - from, 'SETUP: it threw nobody').toBeGreaterThan(1);
    expect([afoot.mock.calls.every(([on]) => on), doing.every((d) => d === '')]).toEqual([true, true]);
  } finally { playerFight.afoot(false); playerFight.kit = null; h.cap = 0; }
});
