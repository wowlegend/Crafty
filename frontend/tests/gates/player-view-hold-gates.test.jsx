// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * WHO PLACED THE CAMERA (src/Components.jsx, the Player's loop; render/followView.js).
 *
 * The player's own beast hides in first person (render/BeastAvatar.jsx, tests/gates/beast-self-view-gates.test.jsx), and
 * first person is the follow placing the camera, not the camera standing near the eye: a crit's shake carries the
 * follow's camera more than FIRST_PERSON_M off the eye, and the roar's reveal starts and ends inside it. So the loop
 * marks, every frame, whether its follow branch placed the camera. This mounts the real Player with the real Rapier
 * (@dimforge/rapier3d-compat 0.19.2: a world, a floor, a kinematic capsule body and the loop's own character
 * controller); R3F is stubbed so this test drives the Player's frame callback, the body is handed to the RigidBody ref,
 * and the hands and child systems are stubbed out. It reads the mark after each frame:
 *   - in the follow, under a crit's shake that puts the camera outside FIRST_PERSON_M, the mark is set;
 *   - through the roar's reveal (the real input intents, the talent and a full ember bar) the mark is clear while the
 *     reveal places the camera, and set again on the frame the follow takes it back;
 *   - dead, where the loop's death branch places the camera, the mark is clear;
 *   - in capture mode (devtest/captureMode.js, the e2e fixtures' frozen camera), the mark is clear;
 *   - under a lookbook hero pose (the lookbook's reveal shots, render/lookbookSeam.js), the mark is clear.
 * BLIND SPOT: R3F's loop and the render are stubs, so that the mark is read as the frame DRAWS (after every frame
 * callback) is BeastAvatar's onBeforeRender and its gate; the reveal's frames are counted, not timed against a clock.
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
const { tickWorldClock } = await import('../../src/game/worldClock.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { followHoldsView } = await import('../../src/render/followView.js');
const { FIRST_PERSON_M } = await import('../../src/render/beastAvatarParts.js');
const { EYE_HEIGHT_M } = await import('../../src/combat/swingOrigin.js');
const { TRANSFORM_CAM_SEC, RETURN_SEC, BOOM_DIST_M, BOOM_WALL_GAP_M } = await import('../../src/game/transformCam.js');
const { playerPoint } = await import('../../src/game/playerPoint.js');
const { BEAST_FORMS } = await import('../../src/game/beasts.js');
const { setIntent, setActive, resetInput } = await import('../../src/input/inputState');
const { _resetShake } = await import('../../src/game/cameraShakeChannel.js');
const { ROAR_COST } = await import('../../src/game/ember.js');
const seamMod = await import('../../src/render/lookbookSeam.js');
const { enterCaptureMode, exitCaptureMode } = await import('../../src/devtest/captureMode.js');

beforeAll(async () => {
  await RAPIER.init();
});

let t = 0;
let wallMs = 0;
/** One frame of the Player's loop at 60 Hz, then one world step (the body's kinematic write lands). */
function frame() {
  t += 1 / 60;
  // The world clock ticks first, as systems/WorldClockTicker.jsx does: the Aspect verbs read it. Its wall time only
  // moves forward, across cases too, since the clock keeps its banked spans in its module.
  wallMs += 1000 / 60;
  tickWorldClock(wallMs);
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => t, elapsedTime: t } }, 1 / 60);
  h.world.step();
}
/** The drawn camera's distance from the body's steady eye. */
function offEye() {
  const b = h.body.translation();
  return h.camera.position.distanceTo(new THREE.Vector3(b.x, b.y + EYE_HEIGHT_M, b.z));
}

const saved = useGameStore.getState();
beforeEach(() => {
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  const floor = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 49.5, 0));
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50), floor);
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 51, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  t = 0;
  _resetShake();
  resetInput();
  // The ground probe (Terrain.jsx getMobGroundLevel) answers the floor's top at the spawn's columns, where the loop stands
  // the player (game/spawnPlacement.js spawnCornerGround).
  useGameStore.setState({ isCaptureMode: false, isAlive: true, getMobGroundLevel: () => 50 });
});
afterEach(() => {
  cleanup();
  seamMod._resetLookbookForTest();
  _resetShake();
  resetInput();
  useGameStore.setState({
    isAlive: saved.isAlive, getMobGroundLevel: saved.getMobGroundLevel, ember: saved.ember, unlockedTalents: saved.unlockedTalents,
    beastFormActive: false, activeBeastForm: null, beastCharging: false,
  });
});

/** Mount the Player and run it until it has stood the player on the floor and the follow holds the view. */
function standPlayer() {
  render(<Player isWorldBuilt />);
  expect(h.frame, 'the Player registered no frame callback').toBeTypeOf('function');
  for (let i = 0; i < 30; i++) frame();
  expect(followHoldsView(), 'SETUP: standing still, the follow does not hold the view').toBe(true);
  expect(offEye(), 'SETUP: standing still, the camera is not at the eye').toBeLessThan(0.1);
}

/** Hold the real roar intent with the talent and a full bar: the charge, then the form. */
function roar() {
  useGameStore.setState({ unlockedTalents: { ...(saved.unlockedTalents || {}), wildheart_roar: 1 }, ember: ROAR_COST });
  setActive(true);
  setIntent('roar', true);
}

describe('the Player\'s loop marks the frames its follow places the camera', () => {
  it('under a crit\'s shake the follow carries the camera outside FIRST_PERSON_M, and the frame is still marked as the follow', () => {
    standPlayer();
    const now = vi.spyOn(performance, 'now').mockReturnValue(2508.6); // the shake's noise seed is performance.now() * 0.05
    try {
      useGameStore.getState().triggerCameraShake(1.6, 1, 0); // CombatSystem.jsx: a crit, from +x
      frame();
      expect(offEye(), 'SETUP: this crit must carry the drawn camera outside first person').toBeGreaterThan(FIRST_PERSON_M);
      expect(followHoldsView(), 'a shaken follow frame is not marked as the follow').toBe(true);
    } finally {
      now.mockRestore();
    }
  });

  it('through the reveal and the whole form the mark is clear, and the follow sets it again once the view is back', () => {
    standPlayer();
    roar();
    const marks = [];
    let farthest = 0;
    // The reveal and then three seconds held: the form is worn throughout (FORM_DURATION_SEC is far longer).
    for (let i = 0; i < Math.ceil(TRANSFORM_CAM_SEC * 60) + 180; i++) {
      frame();
      marks.push(followHoldsView());
      farthest = Math.max(farthest, offEye());
    }
    expect(useGameStore.getState().beastFormActive, 'SETUP: the roar did not transform the player').toBe(true);
    expect(farthest, 'SETUP: the reveal never took the camera off the eye').toBeGreaterThan(4);
    expect(marks.indexOf(true), 'a frame of the reveal or the held form is marked as the follow').toBe(-1);
    // The form ends: RETURN_SEC back to the eye (18 frames at 60 Hz), then the follow's frames, all marked.
    useGameStore.getState().exitBeastForm();
    const after = [];
    for (let i = 0; i < Math.ceil(RETURN_SEC * 60) + 10; i++) {
      frame();
      after.push(followHoldsView());
    }
    const back = after.indexOf(true);
    // The frame the form ends turns the view to its return; the next RETURN_SEC of frames bring it back.
    expect(back, `the mark came back ${back} frames after the form ended`).toBe(Math.round(RETURN_SEC * 60));
    expect(after.slice(back).every(Boolean), 'after the return the follow\'s frames are not all marked').toBe(true);
    expect(offEye(), 'the view did not come back to the eye').toBeLessThan(0.1);
  });

  it('dead, the death branch places the camera, and the mark is clear', () => {
    standPlayer();
    useGameStore.setState({ isAlive: false });
    frame();
    expect(offEye(), 'SETUP: the death branch keeps the camera at the eye').toBeLessThan(0.1);
    expect(followHoldsView(), 'the death branch\'s frame is marked as the follow').toBe(false);
  });

  it('in capture mode, which pins the camera before the controller runs, the mark is clear', () => {
    standPlayer();
    // App.jsx's beast fixtures capture the roar's reveal camera, so a mark left set would hide the beast they frame.
    enterCaptureMode({ camera: { position: [-4.5, 53.2, 0], lookAt: [0, 51.6, 0] } });
    try {
      frame();
      expect(h.camera.position.toArray(), 'SETUP: capture did not pin the camera').toEqual([-4.5, 53.2, 0]);
      expect(followHoldsView(), 'a captured frame is marked as the follow, so a capture fixture would hide the beast').toBe(false);
    } finally {
      exitCaptureMode();
    }
  });

  it('under a lookbook hero pose, which pins the camera before the controller runs, the mark is clear', () => {
    standPlayer();
    const win = { location: { search: '?lookbook=1' } };
    seamMod.installLookbookSeam(win, {
      store: useGameStore, setActive: () => {}, getActive: () => true, cycleOf: () => 0, glInfo: () => null, contextLosses: () => 0,
    });
    win.__craftyLookbook.pose({ position: [-4.5, 53.2, 0], lookAt: [0, 51.6, 0] });
    frame();
    expect(h.camera.position.toArray(), 'SETUP: the pose did not pin the camera').toEqual([-4.5, 53.2, 0]);
    expect(followHoldsView(), 'a posed frame is marked as the follow, so the reveal\'s hero shot would hide the beast').toBe(false);
  });
});

/** The camera's horizontal distance from the body, and whether it stands behind the way the camera faces. */
function behindBody() {
  const b = h.body.translation();
  const d = new THREE.Vector3();
  h.camera.getWorldDirection(d);
  const dx = h.camera.position.x - b.x, dz = h.camera.position.z - b.z;
  return { m: Math.hypot(dx, dz), back: dx * d.x + dz * d.z < 0 };
}

describe('a beast form is held in third person (W3-A B1)', () => {
  it('after the reveal the view holds behind the body for the form, and the player\'s point stays on the body', () => {
    standPlayer();
    roar();
    for (let i = 0; i < Math.ceil(TRANSFORM_CAM_SEC * 60); i++) frame();
    expect(useGameStore.getState().beastFormActive, 'SETUP: the roar did not transform the player').toBe(true);
    for (let i = 0; i < 300; i++) {
      frame();
      const v = behindBody();
      expect(v.m >= 3 && v.back, `frame ${i} of the held form: the camera is ${v.m.toFixed(2)} m from the body, ${v.back ? 'behind' : 'not behind'} it`).toBe(true);
    }
    const b = h.body.translation();
    expect(playerPoint(h.camera.position), 'the player\'s point left the body while the view is held').toEqual({ x: b.x, y: b.y + EYE_HEIGHT_M, z: b.z });
  });

  it('the held view carries the camera\'s own yaw: a quarter turn of the mouse swings the boom a quarter round', () => {
    standPlayer();
    roar();
    for (let i = 0; i < Math.ceil(TRANSFORM_CAM_SEC * 60) + 30; i++) frame();
    const b = h.body.translation();
    const before = Math.atan2(h.camera.position.x - b.x, h.camera.position.z - b.z);
    h.camera.rotation.y += Math.PI / 2; // mouse look writes camera.rotation (input/pointerLook.js)
    for (let i = 0; i < 30; i++) frame();
    const after = Math.atan2(h.camera.position.x - b.x, h.camera.position.z - b.z);
    const turned = Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before)));
    expect(turned, `the boom turned ${(turned * 180 / Math.PI).toFixed(1)} degrees for a 90 degree turn`).toBeCloseTo(Math.PI / 2, 1);
    expect(behindBody().back, 'after the turn the camera is not behind the body').toBe(true);
  });

  it('a wall behind the player pulls the boom in short of it', () => {
    standPlayer();
    roar();
    for (let i = 0; i < Math.ceil(TRANSFORM_CAM_SEC * 60) + 30; i++) frame();
    const b = h.body.translation();
    const d = new THREE.Vector3();
    h.camera.getWorldDirection(d);
    d.y = 0;
    d.normalize();
    // A wall 2 m behind the body, square to the view, across the boom's whole height.
    const wall = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(b.x - d.x * 2.25, b.y + 2, b.z - d.z * 2.25)
      .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(d.x, d.z))));
    h.world.createCollider(RAPIER.ColliderDesc.cuboid(4, 4, 0.25), wall);
    h.world.step();
    for (let i = 0; i < 30; i++) frame();
    const v = behindBody();
    // The view is level, so the camera stands BOOM_WALL_GAP_M short of the wall's face: no nearer (the near plane would
    // cut the wall), and no further (the room would be spent twice).
    expect(Math.abs(v.m - (2 - BOOM_WALL_GAP_M)), `the boom is ${v.m.toFixed(2)} m out with a wall 2 m behind (${BOOM_DIST_M.toFixed(2)} m unhindered)`)
      .toBeLessThan(0.05);
  });

  it('through the roar\'s reveal a wall behind the player keeps the camera its clearance short of it, every frame', () => {
    standPlayer();
    const b = h.body.translation();
    const d = new THREE.Vector3();
    h.camera.getWorldDirection(d);
    d.y = 0;
    d.normalize();
    // A wall 1.5 m behind the body, square to the view, high enough to stop the reveal's 4.5 m back and 2.2 m up.
    const wall = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(b.x - d.x * 1.75, b.y + 2, b.z - d.z * 1.75)
      .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(d.x, d.z))));
    h.world.createCollider(RAPIER.ColliderDesc.cuboid(4, 4, 0.25), wall);
    h.world.step();
    roar();
    let nearest = Infinity, farthest = 0;
    for (let i = 0; i < Math.ceil(TRANSFORM_CAM_SEC * 60); i++) {
      frame();
      // How far in front of the wall's face the camera stands, along the view.
      const ahead = (h.camera.position.x - b.x) * d.x + (h.camera.position.z - b.z) * d.z + 1.5;
      nearest = Math.min(nearest, ahead);
      farthest = Math.max(farthest, offEye());
    }
    expect(farthest, 'SETUP: the reveal never took the camera off the eye').toBeGreaterThan(1);
    expect(nearest, `the reveal brought the camera ${nearest.toFixed(2)} m from the wall`).toBeGreaterThan(BOOM_WALL_GAP_M - 0.01);
  });

  it('looking down under a ceiling the comet just fits beneath, the boom lies level and still stands out behind the body', () => {
    standPlayer();
    roar();
    for (let i = 0; i < Math.ceil(TRANSFORM_CAM_SEC * 60) + 30; i++) frame();
    // The comet's capsule (game/beasts.js), the shortest top of any form: set on the body here, as formFit.js does.
    const c = h.body.collider(0);
    c.setHalfHeight(BEAST_FORMS.fire.halfHeight);
    c.setRadius(BEAST_FORMS.fire.radius);
    const b = h.body.translation();
    // A roof of placed blocks (cuboid colliders, world/placedCellColliders.js) the controller's offset over the capsule's
    // top, wide enough to cover the whole boom.
    const under = b.y + c.halfHeight() + c.radius() + 0.05;
    const roof = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(b.x, under + 0.5, b.z));
    h.world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20), roof);
    h.world.step();
    // The view looks down 25 degrees (mouse look writes camera.rotation): the boom behind tips up into the roof.
    h.camera.rotation.set(-25 * Math.PI / 180, h.camera.rotation.y, 0, 'YXZ');
    for (let i = 0; i < 30; i++) frame();
    const v = behindBody();
    expect(v.m >= 3 && v.back, `under the roof the camera is ${v.m.toFixed(2)} m from the body, ${v.back ? 'behind' : 'not behind'} it`).toBe(true);
    expect(under - h.camera.position.y, 'the camera stands nearer the roof than its clearance').toBeGreaterThan(BOOM_WALL_GAP_M - 0.01);
  });
});
