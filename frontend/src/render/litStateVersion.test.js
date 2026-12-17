import { describe, it, expect } from 'vitest';
import { litStateVersion } from './litStateVersion.js';

// A scene stand-in with three's traverse shape, and a properties map with WebGLProperties' has/get shape.
const sceneOf = (objects) => ({ traverse: (fn) => objects.forEach(fn) });
const propsOf = (entries) => {
  const m = new Map(entries);
  return { has: (o) => m.has(o), get: (o) => m.get(o) };
};

describe('litStateVersion', () => {
  it('reads the newest version among lit materials, skipping unlit ones and ones the renderer never saw', () => {
    const lit = {}, older = {}, unlit = {}, unseen = {};
    const scene = sceneOf([{ material: lit }, { material: [older, unlit] }, { material: unseen }, {}]);
    const props = propsOf([
      [lit, { needsLights: true, lightsStateVersion: 7 }],
      [older, { needsLights: true, lightsStateVersion: 3 }],
      [unlit, { needsLights: false, lightsStateVersion: 99 }],
    ]);
    expect(litStateVersion(scene, props)).toBe(7);
  });

  it('is null with no renderer record to read', () => {
    expect(litStateVersion(sceneOf([{ material: {} }]), null)).toBe(null);
    expect(litStateVersion(sceneOf([{ material: {} }]), propsOf([]))).toBe(null);
  });
});
