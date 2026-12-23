// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { arcPose, titleFilms, titleViewBegin, titleViewEnd, titleViewOn, ARC, DESCENT_S } from './titleView.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { applyMouseLook } from '../input/pointerLook.js';
import { LOOK_BASE_SENSITIVITY } from '../input/touchMath.js';
import { setActive } from '../input/inputState.js';

const at = { x: 100, y: 60, z: -40 };
const flat = () => 50;

describe('the title films the world', () => {
  it('only while the player is at the title and nothing else holds the camera', () => {
    const on = { atTitle: true, active: false, capture: false, posed: false };
    expect(titleFilms(on)).toBe(true);
    for (const off of [{ atTitle: false }, { active: true }, { capture: true }, { posed: true }]) expect(titleFilms({ ...on, ...off }), JSON.stringify(off)).toBe(false);
  });

  it('from behind the player, over any hill, with the player right of the middle on a wide screen and in it on a tall one', () => {
    const place = (aspect, ground) => {
      const camera = new THREE.PerspectiveCamera(ARC.fov, aspect, 0.1, 500);
      const pose = arcPose(0, at, 0.7, ground, aspect);
      camera.position.copy(pose.position); camera.lookAt(pose.target); camera.updateMatrixWorld();
      return { x: new THREE.Vector3(at.x, at.y - 1.6, at.z).project(camera).x, y: pose.position.y };
    };
    expect(place(16 / 9, flat).x).toBeGreaterThan(0.12);
    expect(place(16 / 9, flat).x).toBeLessThan(0.7);
    expect(Math.abs(place(0.5, flat).x)).toBeLessThan(0.1);
    expect(place(16 / 9, () => 90).y).toBeGreaterThan(90);
  });
});

describe('the title borrows the player\'s camera and gives it back', () => {
  const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 500);
  const body = { x: 0, y: 55, z: 0 };
  const step = (dt = 1 / 30) => {
    titleViewBegin(camera);
    const own = camera.position.clone();
    titleViewEnd(camera, body, dt);
    return own;
  };
  beforeEach(() => {
    setActive(false);
    useGameStore.setState({ atTitle: false, gameStarted: false });
    titleViewBegin(camera); titleViewEnd(camera, body, 1); titleViewBegin(camera);
    camera.position.set(1, 57, 2); camera.fov = 75;
  });

  it('the loop finds its own camera every frame while the draw sees the arc', () => {
    useGameStore.setState({ atTitle: true });
    for (let i = 0; i < 5; i++) {
      expect(step().toArray()).toEqual([1, 57, 2]);
      expect(camera.position.distanceTo(new THREE.Vector3(1, 57, 2)), 'the title filmed from the player\'s eyes').toBeGreaterThan(8);
      expect(titleViewOn()).toBe(true);
    }
  });

  it('stands still for a player who asked for less motion, and cuts to their eyes when they press Play', () => {
    useGameStore.setState({ atTitle: true });
    const travel = () => { step(); const from = camera.position.clone(); for (let i = 0; i < 200; i++) step(); return camera.position.distanceTo(from); };
    expect(travel(), 'SETUP: the shot does not sway').toBeGreaterThan(0.5);
    useGameStore.setState({ reducedMotion: true });
    expect(travel()).toBe(0);
    useGameStore.setState({ atTitle: false, gameStarted: true });
    setActive(true);
    step();
    expect(titleViewOn()).toBe(false);
    setActive(false);
    useGameStore.setState({ reducedMotion: false });
  });

  it('the look keeps what the mouse turned on the way down, and does not drift when it turned nothing', () => {
    const yaw = () => new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
    camera.quaternion.identity();
    camera.rotation.order = 'YXZ';
    useGameStore.setState({ atTitle: true });
    step();
    useGameStore.setState({ atTitle: false, gameStarted: true });
    setActive(true);
    for (let i = 0; i < 20; i++) { step(); applyMouseLook(camera, -10, 0); }
    expect(titleViewOn(), 'SETUP: the way down was over before the last look').toBe(true);
    for (let t = 0; t < DESCENT_S; t += 1 / 30) step();
    expect(titleViewOn()).toBe(false);
    titleViewBegin(camera);
    expect(yaw()).toBeCloseTo(20 * 10 * LOOK_BASE_SENSITIVITY, 5);
    setActive(false);
  });

  it('a game that begins comes down to the eyes within the descent; a harness that opens the gate gets them at once', () => {
    useGameStore.setState({ atTitle: true });
    step();
    useGameStore.setState({ atTitle: false, gameStarted: true });
    setActive(true);
    step();
    expect(titleViewOn(), 'the camera cut to the player').toBe(true);
    for (let t = 0; t < DESCENT_S + 0.2; t += 1 / 30) step();
    expect(titleViewOn()).toBe(false);
    titleViewBegin(camera);
    expect(camera.position.toArray()).toEqual([1, 57, 2]);
    expect(camera.fov).toBe(75);

    setActive(false);
    useGameStore.setState({ atTitle: true, gameStarted: false });
    step();
    useGameStore.setState({ atTitle: false });
    setActive(true);
    step();
    expect(titleViewOn()).toBe(false);
    setActive(false);
  });
});
