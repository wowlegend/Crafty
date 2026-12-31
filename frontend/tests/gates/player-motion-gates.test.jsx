// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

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
vi.mock('../../src/travel/powers.js', () => ({ hasPower: (name) => name === 'glider' }));

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { placeBody } = await import('../../src/game/kinematicMove.js');
const { EYE_HEIGHT_M } = await import('../../src/combat/swingOrigin.js');
const { setIntent, setActive, resetInput } = await import('../../src/input/inputState.js');
const { tickWorldClock } = await import('../../src/game/worldClock.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { travelPose } = await import('../../src/travel/travel.js');
const { _resetShake } = await import('../../src/game/cameraShakeChannel.js');

const { playerFight } = await import('../../src/fight/playerFight.ts');
const { THIMBLE, form, strides } = await import('../../src/powers/form.ts');

const STEP = 1 / 60;
const TOP = 30; // the floor's top face
const STAND = TOP + 0.9 + 0.05; // the centre of a capsule standing on it, held at the controller's offset
const ROOF = { x: 30, y: TOP + 2.5 }; // over x 25..35 a slab leaves two blocks of room

beforeAll(async () => { await RAPIER.init(); });

let t = 0, acc = 0;
/** One display frame `dt` seconds after the last: the physics' accumulator, the world clock, the Player. */
function frame(dt, clock = { elapsedTime: t + dt }) {
  acc += dt;
  while (acc >= STEP - 1e-9) { h.world.step(); acc -= STEP; }
  t += dt;
  tickWorldClock(t * 1000);
  h.frame({ camera: h.camera, clock }, dt);
}
const run = (sec, hz = 60) => { for (let i = 0; i < Math.round(sec * hz); i++) frame(1 / hz); };
const at = () => ({ ...h.body.translation() });
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const offEye = () => { const b = h.body.nextTranslation(); return h.camera.position.distanceTo(new THREE.Vector3(b.x, b.y + EYE_HEIGHT_M, b.z)); };

function box(x, y, z, hx, hy, hz) {
  const b = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), b);
}

const initial = useGameStore.getInitialState();
const CLEAR = { ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), endingPending: false, graphicsLost: false };
beforeEach(() => {
  useGameStore.setState(initial, true);
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  box(0, TOP - 1, 0, 200, 1, 200);
  box(ROOF.x, ROOF.y + 0.5, 0, 5, 0.5, 5);
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, STAND, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  t += 10; acc = 0; // the clock never goes back: a blow of the case before is long over
  vi.spyOn(performance, 'now').mockImplementation(() => t * 1000);
  GameMethods.castWorldRay = (o, d, len) => {
    const hit = h.world.castRay(new RAPIER.Ray(o, d), len, true, undefined, undefined, undefined, h.body);
    return hit ? { toi: hit.timeOfImpact } : null;
  };
  resetInput();
  _resetShake();
  useGameStore.setState({
    ...CLEAR, isAlive: true, gameStarted: true, atTitle: false, getMobGroundLevel: () => TOP, addNotification: () => {},
    terrainWorker: { postMessage: () => {} }, worldBlocks: new Map(), chests: new Map(),
  });
});
afterEach(() => {
  playerFight.kit = null;
  delete GameMethods.castWorldRay;
  delete GameMethods.checkMobsInMeleeCone;
  delete GameMethods.captureMob;
  cleanup();
  resetInput();
  vi.restoreAllMocks();
  useGameStore.setState(initial, true);
});

/** Mount the Player at rest on the floor, looking along -x, with the input live. */
function standPlayer(p = { x: 0, y: STAND, z: 0 }) {
  render(<Player isWorldBuilt />);
  setActive(true);
  run(0.5);
  placeBody(h.world, h.body, p);
  h.camera.rotation.set(0, Math.PI / 2, 0, 'YXZ');
  run(0.5);
  expect(at().y, 'SETUP: the Player does not stand on the floor').toBeCloseTo(STAND, 1);
}
/** Stop the world for `ms` from the next frame on, as a blow that lands does. */
const freeze = (ms) => useGameStore.setState({ hitstopStart: t * 1000, hitstopUntil: ms ? t * 1000 + ms : 0 });
const tap = (key) => { setIntent(key, true); frame(STEP); setIntent(key, false); };

it("a second of the game is a second, however long the game's own code takes in each frame", () => {
  standPlayer();
  const clock = new THREE.Clock();
  clock.start();
  clock.getDelta();
  const from = t;
  let game = 0;
  for (let i = 0; i < 120; i++) {
    const delta = clock.getDelta(); // R3F's update(), once at the frame's start
    game += delta;
    const work = 0.004; // the physics, the ground and the mobs, before the Player's turn
    t += work;
    tickWorldClock(t * 1000);
    h.frame({ camera: h.camera, clock }, delta);
    t += STEP - work;
  }
  game += clock.getDelta();
  expect(game).toBeCloseTo(t - from, 3);
});

describe.each([60, 120, 144])('at %i Hz', (hz) => {
  /** The view's step on each of 48 frames, metres. */
  function steps() {
    const out = [];
    for (let i = 0; i < 48; i++) {
      const was = h.camera.position.clone();
      frame(1 / hz);
      out.push(Math.hypot(h.camera.position.x - was.x, h.camera.position.z - was.z));
    }
    return out;
  }
  const evenly = (list, speed, what) => {
    expect(Math.min(...list) * hz, `${what}: a frame that hardly moves`).toBeGreaterThan(speed * 0.95);
    expect(Math.max(...list) * hz, `${what}: a frame that leaps`).toBeLessThan(speed * 1.05);
  };

  it('the view runs forward evenly, every frame the same step', () => {
    standPlayer();
    setIntent('moveF', true);
    run(0.6, hz);
    evenly(steps(), 14, 'running');
  });

  it('and glides evenly under the kite', () => {
    standPlayer();
    placeBody(h.world, h.body, { x: 0, y: TOP + 60, z: 0 });
    run(0.3, hz);
    setIntent('kite', true); frame(1 / hz); setIntent('kite', false);
    run(2, hz);
    expect(travelPose.mode, 'SETUP: the kite is not open').toBe('glide');
    const list = steps();
    const mean = list.reduce((a, b) => a + b, 0) / list.length;
    evenly(list, mean * hz, 'gliding');
  });

  it('a respawn is one cut: the view is at the eye on the frame it lands, and nothing carries over from the death', () => {
    standPlayer();
    setIntent('moveF', true);
    run(0.5, hz);
    act(() => { useGameStore.setState({ isAlive: false }); });
    h.body.applyImpulse({ x: 36, y: 14, z: 0 }, true); // the dragon's roar shoves after it has killed
    run(1, hz);
    act(() => { useGameStore.setState({ isAlive: true }); });
    let smear = 0;
    frame(1 / hz);
    const rose = at();
    for (let i = 0; i < hz; i++) { frame(1 / hz); smear = Math.max(smear, offEye()); }
    expect(flat(at(), rose), 'the body slid off from where it rose').toBeLessThan(0.1);
    expect(smear, 'the view stood off the eye').toBeLessThan(0.2);
  });
});

it('a step is heard as what is trodden on, and a great beast\'s falls lower and heavier', () => {
  const heard = [];
  useGameStore.setState({ playSpatialSound: (name, _at, rate) => heard.push([name, rate]), worldBlocks: new Map(Array.from({ length: 80 }, (_, i) => [`${-i - 1}_${TOP - 1}_0`, 6])) });
  standPlayer({ x: 0, y: STAND, z: 0.5 });
  const steps = () => { heard.length = 0; run(1.5); return [...new Set(heard.map(([name, rate]) => `${name} ${rate}`))]; };
  setIntent('moveF', true);
  run(0.2);
  expect(steps()).toEqual(['footstep:wood 1']);
  form.tall = THIMBLE;
  GameMethods.powers = new Proxy({ strides }, { get: (own, k) => own[k] ?? (() => null) });
  try { expect(steps(), 'as small as a thimble').toEqual(['footstep:wood 1']); } finally { form.tall = 1; delete GameMethods.powers; }
  useGameStore.setState({ worldBlocks: new Map() });
  expect(steps(), 'the floor lies twenty metres under the land').toEqual(['footstep:stone 1']);
  GameMethods.mission = new Proxy({ waterFace: () => TOP + 0.4 }, { get: (own, k) => own[k] ?? (() => null) });
  try { expect(steps(), 'wading').toEqual(['splash 1.6']); } finally { delete GameMethods.mission; }
  setIntent('moveF', false);
  run(0.3);
  const lands = (from) => { placeBody(h.world, h.body, { x: 0, y: STAND + from, z: 0 }); heard.length = 0; run(3); return heard.find(([name]) => name.startsWith('land:'))?.[1]; };
  expect(lands(2), 'off a wall').toBe(1);
  expect(lands(25), 'off a cliff').toBeLessThan(0.8);
  useGameStore.setState({ ember: 100, activeSpell: 'iceball' });
  setIntent('roar', true);
  run(1.2);
  setIntent('roar', false);
  setIntent('moveF', true);
  run(0.5);
  expect(steps(), 'as the bull').toEqual(['land:stone 0.68']);
});

it('a heavy blade on its way down when the player falls does not land after they rise', () => {
  const landed = [];
  const none = () => null;
  GameMethods.powers = new Proxy({ down: () => { landed.push(t); return true; }, floats: () => false }, { get: (own, k) => own[k] ?? none });
  try {
    standPlayer();
    useGameStore.setState({ equipment: { ...useGameStore.getState().equipment, weapon: 'Worldbreaker' } });
    const swing = () => act(() => { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyT', bubbles: true })); });
    swing();
    expect(landed.length, 'SETUP: its weight comes down later').toBe(0);
    run(0.4);
    expect(landed.length, 'SETUP: it never landed').toBe(1);
    run(1);
    swing();
    run(0.05);
    act(() => { useGameStore.setState({ isAlive: false }); });
    run(1);
    act(() => { useGameStore.setState({ isAlive: true }); setActive(true); }); // as the HUD does at once on a touch screen
    run(1);
    expect(landed.length).toBe(1);
  } finally { delete GameMethods.powers; }
});

it('killed by a great blow, the player rises on steady feet', () => {
  playerFight.kit = { style: 'sword', moves: {} };
  standPlayer();
  playerFight.theirs.receive(60, 'slam', { x: 0, y: TOP, z: 2 }, 'hazard:1', 100);
  expect(playerFight.me.reaction?.kind, 'SETUP: the blow did not fell').toBe('knockdown');
  act(() => { useGameStore.setState({ isAlive: false }); });
  run(1);
  act(() => { useGameStore.setState({ isAlive: true }); setActive(true); });
  frame(STEP);
  const rose = at();
  run(1);
  expect(flat(at(), rose)).toBeLessThan(0.1);
});

it('dying as a beast, the player rises looking out of their own eyes', () => {
  standPlayer();
  useGameStore.setState({ ember: 100, activeSpell: 'fireball' });
  setIntent('roar', true);
  run(1.2);
  setIntent('roar', false);
  run(0.6);
  expect(offEye(), 'SETUP: no form holds the view behind the body').toBeGreaterThan(2);
  act(() => { useGameStore.setState({ isAlive: false, beastCharging: false }); useGameStore.getState().exitBeastForm(); });
  run(1);
  act(() => { useGameStore.setState({ isAlive: true }); });
  let off = 0;
  for (let i = 0; i < 40; i++) { frame(STEP); if (i) off = Math.max(off, offEye()); }
  expect(off).toBeLessThan(0.2);
});

describe('what holds the world holds the body, and it goes on from there', () => {
  it('a swing stands still in the freeze it gives, and carries the player as far as without one', () => {
    const cut = { id: 'cut', clip: 'light1', live: [[120, 220]], next: 400, out: 400, end: 500, step: [[0, 0], [400, 1.2]], turn: 0, path: [[0, 0, 1, 0, 0, 0, 1]], edge: [0, 1], blow: { damage: 1, force: 2, poise: 1, kind: 'edge' } };
    const went = [0, 130].map((ms) => {
      cleanup();
      standPlayer();
      playerFight.kit = { style: 'sword', moves: { light1: cut } };
      frame(STEP);
      playerFight.hand.press('light');
      const from = at();
      run(0.15);
      freeze(ms);
      const was = playerFight.me.ms;
      run(0.1);
      if (ms) expect(playerFight.me.ms, 'the blade sailed on').toBe(was);
      run(0.8);
      return flat(at(), from);
    });
    expect(went[0], 'SETUP: it carries nobody').toBeGreaterThan(1);
    expect(went[1]).toBeCloseTo(went[0], 1);
  });
  it('a jump reaches the same height whatever blow lands at its start', () => {
    const tops = [0, 45, 90, 130].map((ms) => {
      cleanup();
      standPlayer();
      tap('jump');
      freeze(ms);
      let top = 0;
      for (let i = 0; i < 80; i++) { frame(STEP); top = Math.max(top, at().y - STAND); }
      freeze(0);
      return top;
    });
    expect(tops[0], 'SETUP: no jump').toBeGreaterThan(2);
    for (const top of tops) expect(Math.abs(top - tops[0]), `jump heights ${tops.map((n) => n.toFixed(2))}`).toBeLessThan(0.05);
  });

  it('a roll that starts in a freeze goes as far and protects as long as any other', () => {
    const rolls = [0, 90].map((ms) => {
      cleanup();
      standPlayer();
      run(1);
      const from = at();
      setIntent('dodge', true);
      t += STEP; freeze(ms); t -= STEP;
      let safe = 0;
      for (let i = 0; i < 45; i++) {
        frame(STEP);
        if (useGameStore.getState().isPlayerInvincible?.() && t * 1000 >= useGameStore.getState().hitstopUntil) safe++;
      }
      freeze(0);
      return { far: flat(at(), from), safe };
    });
    expect(rolls[0].far, 'SETUP: no roll').toBeGreaterThan(5);
    expect(Math.abs(rolls[1].far - rolls[0].far), JSON.stringify(rolls)).toBeLessThan(0.4);
    expect(Math.abs(rolls[1].safe - rolls[0].safe), JSON.stringify(rolls)).toBeLessThanOrEqual(1);
  });

  it('a pause in mid-air hangs the player there, and the fall goes on after it at the same speed', () => {
    standPlayer();
    placeBody(h.world, h.body, { x: 0, y: TOP + 60, z: 0 });
    run(0.5);
    const before = at().y;
    frame(STEP);
    const speed = before - at().y;
    setActive(false);
    frame(STEP); frame(STEP); // the move of the last live frame, still owed to the physics
    const held = at().y;
    run(1);
    expect(held - at().y, 'metres fallen behind the menu').toBeLessThan(0.01);
    setActive(true);
    frame(STEP);
    const back = at().y;
    frame(STEP);
    expect((back - at().y) / speed).toBeGreaterThan(0.95);
  });

  it('a pause at a run ends the run: no step is left to take when it closes', () => {
    standPlayer();
    setIntent('moveF', true);
    run(0.6);
    setIntent('moveF', false);
    setActive(false);
    run(0.5);
    const from = at();
    setActive(true);
    run(1);
    expect(flat(at(), from)).toBeLessThan(0.05);
  });
});

it('a jump under a low ceiling comes straight back down', () => {
  standPlayer({ x: ROOF.x, y: STAND, z: 0 });
  tap('jump');
  let up = 0, top = 0;
  for (let i = 0; i < 60; i++) { frame(STEP); if (at().y > STAND + 0.05) up++; top = Math.max(top, at().y); }
  expect(top - STAND, 'SETUP: it did not jump').toBeGreaterThan(0.3);
  expect(top + 0.9, 'SETUP: no ceiling').toBeLessThan(ROOF.y);
  expect(up, 'frames off the floor').toBeLessThan(20);
});

it('with motion turned off the view keeps still at the eye: no bob, no dip, no kick, no widening', () => {
  const worst = [1, 0].map((juice) => {
    cleanup();
    standPlayer();
    useGameStore.setState({ juiceIntensity: juice });
    setIntent('moveF', true);
    let off = 0, wide = 0;
    const look = () => { off = Math.max(off, offEye()); wide = Math.max(wide, h.camera.fov - 75); };
    for (let i = 0; i < 60; i++) { frame(STEP); look(); }
    tap('jump'); look();
    for (let i = 0; i < 70; i++) { frame(STEP); look(); }
    act(() => { useGameStore.getState().pressPrimary(0, 'touch', performance.now()); useGameStore.getState().releasePrimary('touch', performance.now()); });
    for (let i = 0; i < 20; i++) { frame(STEP); look(); }
    setIntent('moveF', false);
    return { off, wide };
  });
  expect(worst[0].off, 'SETUP: nothing moves the view with the motion on').toBeGreaterThan(0.05);
  expect(worst[0].wide, 'SETUP: the run does not widen the view').toBeGreaterThan(8);
  expect(worst[1].off).toBeLessThan(0.005);
  expect(worst[1].wide).toBeLessThan(0.05);
});

/** So far ahead of the player, and to their right, metres. */
const before = (ahead, right = 0, y = STAND) => { const b = h.body.translation(), d = h.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(); return new THREE.Vector3(b.x + d.x * ahead - d.z * right, y, b.z + d.z * ahead + d.x * right); };

it('the snare binds the creature it is on, though another weakened one steps nearer', async () => {
  const { ecs } = await import('../../src/ecs/world.ts');
  standPlayer();
  useGameStore.setState({ binds: 2, ember: 100 });
  const mob = (id, far) => ecs.add({ id, isMob: true, type: 'zombie', health: 2, maxHealth: 20, position: before(far), color: '#557755' });
  const first = mob('first', 4), other = mob('other', 8);
  const taken = [];
  GameMethods.captureMob = (id) => { taken.push(id); return null; };
  setIntent('snare', true);
  for (let i = 0; i < 200 && !taken.length; i++) {
    if (i === 10) other.position.copy(before(2));
    frame(STEP);
  }
  setIntent('snare', false);
  ecs.remove(first); ecs.remove(other);
  expect(taken).toEqual(['first']);
});

it('a creature that lies beaten beside the player is bound without an aim, and one that still stands is not', async () => {
  const { worldNow } = await import('../../src/game/worldClock.ts'), { ecs } = await import('../../src/ecs/world.ts');
  standPlayer();
  useGameStore.setState({ binds: 2, ember: 100 });
  const mob = (id, more) => ecs.add({ id, isMob: true, type: 'rimelet', health: 1, maxHealth: 45, position: before(0.3, -2.2, STAND - 0.8), color: '#88BBFF', ...more });
  const hold = (e) => {
    const taken = [];
    useGameStore.setState({ showFieldGuide: false }); // a press that takes nobody opens the squad's page
    GameMethods.captureMob = (id) => { taken.push(id); return null; };
    setIntent('snare', true);
    for (let i = 0; i < 120 && !taken.length; i++) frame(STEP);
    setIntent('snare', false);
    frame(STEP);
    ecs.remove(e);
    return taken;
  };
  expect(hold(mob('stands'))).toEqual([]);
  expect(hold(mob('lies', { beatenUntil: worldNow() + 6000 }))).toEqual(['lies']);
});
