// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

/** THE MOTES ARE FIREFLIES: there by the hour, never by day or under the boss. <LightMotes> is mounted through R3F's own reconciler (tests/gates/_r3f.jsx). */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { LightMotes } = await import('../../src/render/LightMotes.jsx');
const { sampleMood, skyFrameRef } = await import('../../src/render/mood.js');
const {
  FIREFLY_COLOR, FIREFLY_OPACITY, motePresence,
} = await import('../../src/render/motePresence.js');

const NOON = 0.25, GOLDEN = 0.48, MIDNIGHT = 0.75;

let r = null;
afterEach(async () => {
  if (r) await r.unmount();
  r = null;
  sampleMood(0, undefined, skyFrameRef.current);
});

describe('the presence: fireflies by night, none by day or under the boss', () => {
  it('0 at noon and at golden hour, 1 at midnight, 0 at midnight under the boss', () => {
    expect(motePresence(sampleMood(0, NOON))).toBe(0);
    expect(motePresence(sampleMood(0, GOLDEN))).toBe(0);
    expect(motePresence(sampleMood(0, MIDNIGHT))).toBe(1);
    expect(motePresence(sampleMood(2, MIDNIGHT))).toBe(0);
  });

  it('a missing or junk frame is no motes, never NaN', () => {
    for (const f of [null, undefined, {}, { motes: NaN }, { motes: 'x' }]) expect(motePresence(f), JSON.stringify(f)).toBe(0);
    expect(motePresence({ motes: 3 })).toBe(1);
    expect(motePresence({ motes: -1 })).toBe(0);
  });
});

describe('<LightMotes> reads the presence every frame', () => {
  it('hidden at noon, shown at midnight with the firefly colour and the presence as opacity', async () => {
    sampleMood(0, MIDNIGHT, skyFrameRef.current);
    r = await mountR3F(<LightMotes count={8} />);
    await r.step(1);
    let mesh = null;
    r.three().scene.traverse((o) => { if (o.isInstancedMesh) mesh = o; });
    expect(mesh, 'SETUP: LightMotes mounted no instanced mesh').not.toBeNull();
    expect(mesh.visible, 'no fireflies at midnight').toBe(true);
    expect(mesh.material.uniforms.uOpacity.value).toBeCloseTo(FIREFLY_OPACITY, 6);
    expect(mesh.material.uniforms.uColor.value.getHexString()).toBe(new THREE.Color(FIREFLY_COLOR).getHexString());

    const { uColor, uScale, uTime } = mesh.material.uniforms, fly = uScale.value, from = uTime.value;
    await r.step(3, 0.5);
    expect(uTime.value - from, 'they drift by a clock of their own, and hop on in a paused picture').toBeCloseTo(1.5);
    sampleMood(0, MIDNIGHT, skyFrameRef.current, 1);
    await r.step(1);
    expect(mesh.visible, 'nothing in the air under a blood moon').toBe(true);
    expect(uColor.value.r, 'embers, not fireflies, on that night').toBeGreaterThan(5 * uColor.value.g);
    expect(uScale.value, 'and smaller').toBeLessThan(fly);

    sampleMood(0, NOON, skyFrameRef.current);
    await r.step(1);
    expect(mesh.visible, 'motes drawn by day').toBe(false);
    expect(mesh.material.uniforms.uOpacity.value).toBe(0);

    sampleMood(2, MIDNIGHT, skyFrameRef.current);
    await r.step(1);
    expect(mesh.visible, 'motes drawn under the boss').toBe(false);
  });
});
