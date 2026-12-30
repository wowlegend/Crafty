// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';

// The sound that stands in the world (render/SpatialAudioController.jsx) on three's own PositionalAudio, over an audio
// context that writes down what it is told, in order. Whether it reads well is Kevin's ear.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => ({ useRapier: () => ({}) }));
const heard = vi.hoisted(() => ({ value: null }));
vi.mock('../../src/audio/SoundManager', () => ({ useSounds: () => heard.value }));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { SpatialAudioController } = await import('../../src/render/SpatialAudioController.ts');
const { useGameStore } = await import('../../src/store/useGameStore');

let log;
function param(name) {
  let v = 0;
  return {
    get value() { return v; },
    set value(x) { v = x; log.push([name, x]); },
    setValueAtTime(x) { v = x; return this; },
    setTargetAtTime() { return this; },
    linearRampToValueAtTime(x, t) { log.push([`${name} ramp`, x, t]); return this; },
    cancelScheduledValues() { return this; },
  };
}
const PARAMS = ['gain', 'frequency', 'Q', 'detune', 'delayTime', 'playbackRate', 'positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'];
function node(kind) {
  const n = { kind, outputs: [], connect(to) { n.outputs.push(to); return to; }, disconnect() { n.outputs = []; } };
  for (const p of PARAMS) n[p] = param(p);
  return n;
}
function audioContext() {
  const sources = [];
  return {
    currentTime: 0, state: 'running', destination: node('destination'), listener: node('listener'), sources,
    createGain: () => node('gain'), createBiquadFilter: () => node('filter'), createDelay: () => node('delay'),
    createPanner: () => node('panner'),
    createBufferSource() {
      const s = node('source');
      s.start = () => log.push(['start']);
      s.stop = () => {};
      sources.push(s);
      return s;
    },
  };
}

let r;
const mount = async () => {
  log = [];
  const ctx = audioContext();
  heard.value = { audioContext: ctx, sounds: { 'hit:flesh': { duration: 0.2 } }, soundEnabled: true, volume: 0.5, getMasterBus: () => null };
  r = await mountR3F(<SpatialAudioController />);
  await r.step(1);
  log = [];
  return ctx;
};
afterEach(async () => { await r?.unmount(); r = null; });

describe('a sound in the world', () => {
  it('strikes from its own place, not from the middle of the world', async () => {
    await mount();
    useGameStore.getState().playSpatialSound('hit:flesh', [60, 12, -80]);
    const start = log.findIndex(([what]) => what === 'start');
    expect(start, 'SETUP: no source started').toBeGreaterThan(-1);
    const before = Object.fromEntries(log.slice(0, start));
    expect([before.positionX, before.positionY, before.positionZ]).toEqual([60, 12, -80]);
  });

  it('beside you it is heard, whatever a crowd far off makes of the same sound', async () => {
    const ctx = await mount();
    const play = useGameStore.getState().playSpatialSound;
    for (let i = 0; i < 12; i++) play('hit:flesh', [60 + i, 0, 0]);
    expect(ctx.sources.length, 'SETUP: the far crowd is not held to three').toBe(3);
    play('hit:flesh', [2, 0, 0]);
    expect(ctx.sources.length, 'the blow beside you gave way to three across the field').toBe(4);
  });

  it('is moved to its place from now on, whether the page\'s clock is set back or another tab was open for ten minutes', async () => {
    const ctx = await mount(), clock = vi.spyOn(performance, 'now'), draw = () => { const { camera, scene } = r.three(); for (const it of [camera, scene]) { it.position.x += 1; it.updateMatrixWorld(); } }; // what stands still is told nothing
    clock.mockReturnValue(50_000);
    draw();
    useGameStore.getState().playSpatialSound('hit:flesh', [1, 2, 3]);
    for (const now of [49_980, 649_980]) {
      log = [];
      clock.mockReturnValue(now);
      draw();
      const ends = log.filter(([what]) => what.endsWith('ramp')).map(([, , t]) => t - ctx.currentTime);
      expect(ends.length, 'SETUP: the ears and the sound are moved').toBeGreaterThan(6);
      expect([Math.min(...ends) >= 0, Math.max(...ends) < 0.2], `at ${now}`).toEqual([true, true]);
    }
    clock.mockRestore();
  });

  it('leaves nothing behind once it has ended', async () => {
    const ctx = await mount();
    const { scene } = r.three();
    const standing = scene.children.length;
    useGameStore.getState().playSpatialSound('hit:flesh', { x: 1, y: 2, z: 3 });
    await r.step(2);
    expect(scene.children.length, 'SETUP: the sound stands in the scene while it plays').toBe(standing + 1);
    ctx.sources[0].onended();
    await r.step(1);
    expect(scene.children.length).toBe(standing);
    expect(ctx.sources[0].outputs, 'its source is still wired to the mix').toEqual([]);
  });
});
