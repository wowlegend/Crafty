// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

// The look by mouse, mounted: it turns the camera while the pointer is locked, by the setting as it is now, and lets go when it goes.
const camera = { rotation: { x: 0, y: 0, order: 'XYZ' } };
vi.mock('@react-three/fiber', () => ({ useThree: (sel) => sel({ camera }) }));

const { padPlay } = await import('../input/gamepad.ts');
const { useGameStore } = await import('../store/useGameStore');
const { PointerLook } = await import('./PointerLook');

const lockDesc = Object.getOwnPropertyDescriptor(document, 'pointerLockElement');
const setLock = (el) => Object.defineProperty(document, 'pointerLockElement', { value: el, configurable: true });
const move = (mx, my = 0) => document.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: mx, movementY: my }));

/** Fresh camera + known store state per case, so no case inherits another's rotation (R12). */
function setup({ sensitivity = 1, locked = true } = {}) {
  camera.rotation.x = 0;
  camera.rotation.y = 0;
  camera.rotation.order = 'XYZ';
  useGameStore.setState({ lookSensitivity: sensitivity });
  setLock(locked ? document.body : null);
  return render(<PointerLook />);
}

afterEach(() => {
  cleanup();
  if (lockDesc) Object.defineProperty(document, 'pointerLockElement', lockDesc);
  else delete document.pointerLockElement;
  useGameStore.setState({ lookSensitivity: 1, invertMouse: false, invertPad: false });
});

describe('PointerLook', () => {
  const turned = () => { camera.rotation.y = 0; move(50); return Math.abs(camera.rotation.y); };

  it('turns the camera by the setting as it is now', () => {
    setup({ sensitivity: 1 });
    const once = turned();
    expect(once).toBeGreaterThan(0);
    expect(camera.rotation.order).toBe('YXZ');
    useGameStore.getState().setLookSensitivity(2);
    expect(turned()).toBeCloseTo(once * 2, 6);
  });

  it('looks down for up where the player asked, and a mouse and a stick are asked apart', () => {
    setup();
    const pitch = (turn) => { camera.rotation.x = 0; turn(); return Math.sign(camera.rotation.x); };
    const mouseUp = () => move(0, -50), stickUp = () => padPlay.look(0, -50);
    expect([pitch(mouseUp), pitch(stickUp)]).toEqual([1, 1]);
    useGameStore.getState().setInvertPad(true);
    expect([pitch(mouseUp), pitch(stickUp)]).toEqual([1, -1]);
    useGameStore.getState().setInvertPad(false);
    useGameStore.getState().setInvertMouse(true);
    expect([pitch(mouseUp), pitch(stickUp)]).toEqual([-1, 1]);
    camera.rotation.y = 0;
    move(50);
    expect(camera.rotation.y, 'right is still right').toBeLessThan(0);
  });

  it('turns nothing once it is gone, nor while the pointer is free', () => {
    const { unmount } = setup();
    expect(turned()).toBeGreaterThan(0);
    unmount();
    expect(turned()).toBe(0);
    setup({ locked: false });
    expect(turned()).toBe(0);
  });
});
