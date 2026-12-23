// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { whenLoaded } from '../_support/whenLoaded.js';

/**
 * A LOST GPU REACHES THE WAY BACK. A phone that backgrounds the tab, or a driver reset, takes the picture away, and the
 * player gets it back only if GameScene's onCreated put the listeners on the canvas and the device R3F really made:
 * glDiagnostics hears the loss, game/contextRecovery.js frees the pointer and holds the panel up until three has drawn
 * again. The real GameScene is mounted with R3F's Canvas stubbed: it hands onCreated a fake renderer over a real <canvas>
 * and mounts none of the scene. A real loss on a real canvas is tests/e2e/context-loss.spec.js and renderer-webgpu.spec.js.
 */
const h = vi.hoisted(() => ({ gl: null, created: 0 }));
vi.mock('@react-three/fiber', async (importOriginal) => {
  const R = await import('react');
  return {
    ...(await importOriginal()),
    useFrame: () => {},
    useThree: (sel) => (sel ? sel({ gl: h.gl }) : { gl: h.gl }),
    Canvas: ({ onCreated }) => {
      R.useEffect(() => {
        h.created += 1;
        onCreated({ gl: h.gl, camera: { rotation: { order: '', set() {} }, lookAt() {} }, scene: {} });
      }, []);
      return null;
    },
  };
});
// Two of GameScene's imports cannot load in jsdom (Terrain spawns a Worker at import).
vi.mock('../../src/world/Terrain', () => ({ MinecraftWorld: () => null }));
vi.mock('../../src/player/Player.tsx', () => ({ Player: () => null }));

const { GameScene } = await import('../../src/GameScene.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const gl = await import('../../src/render/glDiagnostics.js');

beforeEach(() => {
  h.created = 0;
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 800;
  h.gl = {
    domElement: canvas,
    getPixelRatio: () => 2,
    getContext: () => ({ RENDERER: 0x1f01, getExtension: () => null, getParameter: () => 'GPU' }),
    info: { render: { frame: 0 } }, // three's draw counter: the restore waits on it (game/contextRecovery.js whenDrawnAgain)
  };
  gl._resetGlDiagnosticsForTest();
  useGameStore.setState({ isWebGLContextLost: false });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  gl._resetGlDiagnosticsForTest();
  useGameStore.setState({ isWebGLContextLost: false });
});

describe('GameScene wires the way back from a lost GPU', () => {
  it('attaches the context-loss listener to the canvas R3F created, and the recovery acts on it', () => {
    // A locked pointer, so the loss handler's release is observable (jsdom has no pointer lock of its own).
    const exitPointerLock = vi.fn();
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => h.gl.domElement });
    document.exitPointerLock = exitPointerLock;
    try {
      render(<GameScene isWorldBuilt showStats={false} />);
      expect(h.created, 'the Canvas stub never called onCreated — nothing below is measured').toBe(1);
      expect(gl.contextLossCount(), 'presence: no loss yet').toBe(0);
      const lost = new Event('webglcontextlost', { cancelable: true });
      h.gl.domElement.dispatchEvent(lost);
      expect(gl.contextLossCount(), 'a loss on the game canvas was not counted — no listener on it').toBe(1);
      expect(lost.defaultPrevented, 'the loss was not preventDefault()ed: the browser will not restore the context').toBe(true);
      expect(useGameStore.getState().isWebGLContextLost).toBe(true);
      expect(exitPointerLock, 'a loss left the pointer locked: a desktop player cannot click the way back')
        .toHaveBeenCalledTimes(1);
      // The restore goes through the recovery (game/contextRecovery.js, #24): the flag, and so the context-loss panel,
      // stays up until three has DRAWN since the restore, so the panel never drops over a blank canvas. The frames are
      // stepped by hand, so the wait is driven, not raced.
      const rafs = [];
      vi.stubGlobal('requestAnimationFrame', (fn) => { rafs.push(fn); return rafs.length; });
      const flush = () => rafs.splice(0).forEach((fn) => fn());
      h.gl.domElement.dispatchEvent(new Event('webglcontextrestored'));
      flush();
      expect(rafs.length, 'presence: the recovery is waiting on a frame, not finished or never started').toBe(1);
      expect(useGameStore.getState().isWebGLContextLost,
        'the restore cleared the loss before three drew a frame: the panel went away over a black canvas').toBe(true);
      h.gl.info.render.frame = 1; // three draws
      flush();
      expect(useGameStore.getState().isWebGLContextLost, 'a drawn frame after the restore did not clear the flag').toBe(false);
    } finally {
      delete document.pointerLockElement;
      delete document.exitPointerLock;
    }
  });

  it('under WebGPU, a lost device that cannot be opened again reaches the same recovery as a lost context', async () => {
    // three r187's WebGPU backend reports a lost device only by calling renderer.onDeviceLost; no canvas event fires.
    const three = vi.fn();
    h.gl.isWebGPURenderer = true;
    h.gl.onDeviceLost = three;
    const exitPointerLock = vi.fn();
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => h.gl.domElement });
    document.exitPointerLock = exitPointerLock;
    try {
      render(<GameScene isWorldBuilt showStats={false} />);
      expect(h.created, 'the Canvas stub never called onCreated — nothing below is measured').toBe(1);
      expect(h.gl.onDeviceLost, 'GameScene left three\'s device-loss handler unwrapped').not.toBe(three);
      h.gl.onDeviceLost({ api: 'WebGPU', message: 'gate', reason: 'unknown' });
      expect(three, 'three\'s own handler no longer runs: its lost flag stops the render loop drawing into a dead device')
        .toHaveBeenCalledTimes(1);
      expect(gl.contextLossCount(), 'a lost device was not counted for the readout').toBe(1);
      expect(useGameStore.getState().isWebGLContextLost, 'a lost device left the panel down: the game froze with no way back')
        .toBe(true);
      await whenLoaded(() => exitPointerLock.mock.calls.length);
      expect(exitPointerLock, 'a lost device left the pointer locked: a desktop player cannot click the way back').toHaveBeenCalledTimes(1);
      expect(useGameStore.getState().graphicsReturning, 'the panel waits for a device that will not come').toBe(false);
    } finally {
      delete document.pointerLockElement;
      delete document.exitPointerLock;
    }
  });
});
