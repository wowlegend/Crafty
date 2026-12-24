// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { whenLoaded } from '../_support/whenLoaded.js';

/**
 * A LOST GPU REACHES THE WAY BACK. A phone that backgrounds the tab, or a driver reset, takes the picture away, and the
 * player gets it back only if GameScene's onCreated listens to the renderer R3F really made: glDiagnostics hears the loss, and game/contextRecovery.ts
 * opens it again or frees the pointer and offers the panel. The real GameScene is mounted with R3F's Canvas stubbed: it hands onCreated a fake renderer over a real <canvas>
 * and mounts none of the scene. A real loss on a real canvas is tests/e2e/graphics-lost.spec.js.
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
    info: { render: { calls: 0 } }, // three's draw counter: the way back waits on it (game/contextRecovery.ts whenDrawnAgain)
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
  it('a lost device that cannot be opened again brings up the way back', async () => {
    // three says a lost device, or its WebGL 2 stand-in's lost context, only by calling renderer.onDeviceLost.
    const three = vi.fn();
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
