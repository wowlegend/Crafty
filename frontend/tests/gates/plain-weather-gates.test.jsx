// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { default: WeatherLoop } = await import('../../src/render/WeatherLoop.jsx');
const { Sun } = await import('../../src/render/Sun.jsx');
const { makeMoteMaterial } = await import('../../src/render/moteMaterial.js');
const { holdWeather } = await import('../../src/render/weatherFront.js');
const { skyWeather } = await import('../../src/render/skyWeather.js');
const { skyFrameRef } = await import('../../src/render/mood.js');
const { SEA_LEVEL } = await import('../../src/world/oceanProfile.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');

// THE WEATHER A BROWSER WITHOUT WEBGPU DRAWS (render/WeatherLoop.jsx PlainFall, Sun.jsx, moteMaterial.js).
afterEach(() => { holdWeather(null); useGameStore.setState({ getMobGroundLevel: null }); });

describe('rain without WebGPU', () => {
  it('stops at a roof, also one built during the storm, and at the water, at 60 frames a second and at 10', async () => {
    const ROOF = 70;
    let roof = -Infinity; // over x < 0
    useGameStore.setState({ qualityTier: 'high', playerPosition: { x: 0, y: 60, z: 0 }, getMobGroundLevel: (x) => Math.max(SEA_LEVEL - 9, x < 0 ? roof : -Infinity) });
    holdWeather('rain');
    const r = await mountR3F(<WeatherLoop />);
    const { scene, camera } = r.three();
    camera.position.set(0, 60, 0);
    await r.step(240);
    const rain = scene.getObjectByProperty('isInstancedMesh', true), m = new THREE.Matrix4(), at = new THREE.Vector3();
    const lowest = () => {
      const feet = { roofed: Infinity, open: Infinity };
      for (let i = 0; i < rain.count; i++) {
        rain.getMatrixAt(i, m);
        if (m.elements[0] === 0) continue; // not drawn
        at.setFromMatrixPosition(m);
        const side = at.x < 0 ? 'roofed' : 'open';
        feet[side] = Math.min(feet[side], at.y - 0.5);
      }
      return feet;
    };
    expect(rain.visible && rain.count > 100, 'SETUP: no rain falls').toBe(true);
    expect(lowest().roofed, 'SETUP: the rain does not reach the floor with no roof up').toBeLessThan(50);
    roof = ROOF;
    await r.step(300);
    for (const dt of [1 / 60, 1 / 10]) {
      for (let i = 0; i < 30; i++) {
        await r.step(1, dt);
        const feet = lowest();
        expect(feet.roofed, `through the roof at ${1 / dt} frames a second`).toBeGreaterThanOrEqual(ROOF);
        expect(feet.open).toBeLessThan(50);
      }
    }
    camera.position.y = SEA_LEVEL + 3; // over the water
    await r.step(300);
    expect(lowest().open).toBeGreaterThanOrEqual(SEA_LEVEL);
    await r.unmount();
  });
});

it('fireflies stand in the world as the player walks past, and are unseen where one leaves the box for its other side', () => {
  const { vertexShader } = makeMoteMaterial();
  // One axis at a time, the shader's own sums run as arithmetic on plain numbers.
  const centre = vertexShader.match(/vec3 worldCenter = ([^;]+);/)[1], out = vertexShader.match(/vec3 side = ([^;]+);/)[1];
  const run = new Function('aSeed', 'drift', 'uOrigin', 'uBox', 'mod', 'abs', `const worldCenter = ${centre}; return { at: worldCenter, side: ${out} };`);
  const mod = (x, y) => x - y * Math.floor(x / y), BOX = 46;
  let stood = 0;
  for (let seed = -BOX; seed < BOX; seed += 1.7) {
    let was = run(seed, 0.4, -300, BOX, mod, Math.abs);
    for (let eye = -300; eye < -180; eye += 0.1) {
      const now = run(seed, 0.4, eye, BOX, mod, Math.abs);
      expect(Math.abs(now.at - eye)).toBeLessThanOrEqual(BOX + 1e-9);
      if (Math.abs(now.at - was.at) < 1e-6) stood++;
      else expect(Math.min(now.side, was.side), 'it blinked from one side to the other in plain sight').toBeGreaterThan(0.99);
      was = now;
    }
  }
  expect(stood).toBeGreaterThan(60000);
});

it('a closed sky takes the sun out of it', async () => {
  const r = await mountR3F(<Sun onReady={() => {}} />);
  const sun = r.three().scene.children[0];
  const saved = { deck: skyWeather.deck, storm: skyWeather.storm };
  skyFrameRef.current.sunColor.setRGB(1, 0.9, 0.7);
  Object.assign(skyWeather, { deck: 0, storm: 0 });
  await r.step();
  expect(sun.material.color.r).toBe(1);
  Object.assign(skyWeather, { deck: 1, storm: 0.4 });
  await r.step();
  expect(sun.material.color.r).toBeCloseTo(0.1, 6);
  Object.assign(skyWeather, saved);
  await r.unmount();
});
