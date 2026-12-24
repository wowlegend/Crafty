import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { makeSunCascades } from './sunCascadesNode.js';
import { CASCADE_SPLITS, CASCADE_COUNT, CASCADE_FOV_DEG, cascadeData, writeBreaks, cascadeWidth, cascadeTexelsPerMetre, disposeCascades } from './sunCascades.js';
import { TIERS } from './quality.js';

// The one map these cascades replace under WebGPU: shadowMapSize over the loaded square, (renderDistance + 0.5) x 32 m.
const CASCADED = Object.keys(TIERS).filter((tier) => CASCADE_SPLITS[tier]);
const singleMapTexelsPerMetre = (tier) => TIERS[tier].shadowMapSize / ((TIERS[tier].renderDistance + 0.5) * 32);

describe('the sun cascades', () => {
  it('draw the shadows nearest the eye at least three times as sharp as the one map, at every cascaded tier', () => {
    for (const tier of CASCADED) {
      const [near] = cascadeTexelsPerMetre(CASCADE_SPLITS[tier], TIERS[tier].shadowMapSize);
      expect(near, tier).toBeGreaterThanOrEqual(3 * singleMapTexelsPerMetre(tier));
    }
  });

  it('reach past the loaded chunks, and draw the farthest ground no coarser than half the one map', () => {
    for (const tier of CASCADED) {
      const splits = CASCADE_SPLITS[tier];
      expect(splits.at(-1), tier).toBeGreaterThanOrEqual(TIERS[tier].renderDistance * 16);
      const texels = cascadeTexelsPerMetre(splits, TIERS[tier].shadowMapSize);
      expect(texels.at(-1), tier).toBeGreaterThanOrEqual(0.5 * singleMapTexelsPerMetre(tier));
    }
  });

  it('give every cascaded tier the same number of cascades, so a change between them rebuilds no shader', () => {
    for (const tier of CASCADED) expect(CASCADE_SPLITS[tier], tier).toHaveLength(CASCADE_COUNT);
  });

  it('leave low and med on the one map, so those devices draw one shadow pass a frame', () => {
    expect(CASCADE_SPLITS.low).toBeNull();
    expect(CASCADE_SPLITS.med).toBeNull();
    expect(CASCADED).toEqual(['high']);
  });

  it('build CSMShadowNode with splits read through `live`, so a change of splits moves them in place', () => {
    const live = { splits: [11, 28, 56] };
    const data = cascadeData(live);
    expect(data.mode).toBe('custom');
    expect(data.customSplitsCallback(3, 0.1, 56, [])).toEqual([11 / 56, 28 / 56, 1]);
    live.splits = CASCADE_SPLITS.high;
    expect(data.customSplitsCallback(3, 0.1, 72, [])).toEqual([10 / 72, 28 / 72, 1]);
  });

  it('hand CSMShadowNode ascending shares of the reach that end at one', () => {
    for (const tier of CASCADED) {
      const breaks = writeBreaks(CASCADE_SPLITS[tier], CASCADE_SPLITS[tier].at(-1), []);
      expect(breaks.at(-1)).toBe(1);
      for (let i = 1; i < breaks.length; i++) expect(breaks[i]).toBeGreaterThan(breaks[i - 1]);
    }
  });

  it('size a slice the way CSMShadowNode does: the far plane diagonal for a slice from the eye', () => {
    const t = Math.tan((CASCADE_FOV_DEG * Math.PI) / 360);
    expect(cascadeWidth(0, 10)).toBeCloseTo(2 * Math.hypot(10 * t * 16 / 9, 10 * t), 6);
  });

  it('free every cascade\'s shadow map and shadow materials with the node, so stepping onto high and off grows nothing on the card', () => {
    const stand = Object.assign(new THREE.Object3D(), { target: new THREE.Object3D() });
    new THREE.Scene().add(stand, stand.target);
    const node = makeSunCascades(new THREE.DirectionalLight(), { splits: CASCADE_SPLITS.high }, stand);
    node._init({ camera: new THREE.PerspectiveCamera(75, 1.6, 0.1, 3000), renderer: { coordinateSystem: THREE.WebGLCoordinateSystem, reversedDepthBuffer: false } });
    const held = [...node.lights.map((l) => l.shadow), ...node._shadowNodes], freed = held.map((x) => vi.spyOn(x, 'dispose'));
    expect(held, 'SETUP: a map and a shadow node for each cascade').toHaveLength(6);
    disposeCascades(node);
    for (const spy of freed) expect(spy).toHaveBeenCalled();
  });
});

describe('the cascades and the view', () => {
  const GROUND = 40;
  // The share of the ground in view, nearer than 70 m, that lies outside the map its distance reads from: it has no shadow.
  function bareGround({ from, to }) {
    const stand = Object.assign(new THREE.Object3D(), { target: new THREE.Object3D() });
    new THREE.Scene().add(stand, stand.target);
    stand.position.set(-90, GROUND + 80, -60);
    stand.target.position.set(0, GROUND, 0);
    const sun = new THREE.DirectionalLight();
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { near: 0.1, far: 400 });
    const splits = CASCADE_SPLITS.high;
    const node = makeSunCascades(sun, { splits }, stand);
    const camera = new THREE.PerspectiveCamera(from.fov, from.aspect, 0.1, 3000);
    node._init({ camera, renderer: { coordinateSystem: THREE.WebGLCoordinateSystem, reversedDepthBuffer: false } });
    let seen = 0, bare = 0;
    for (const yaw of [0, 1.6, 3.2, 4.8]) {
      camera.position.set(0, GROUND + 2, 0);
      camera.rotation.set(-0.15, yaw, 0, 'YXZ');
      Object.assign(camera, to);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      node.updateBefore();
      for (const l of node.lights) l.shadow.updateMatrices(l);
      const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GROUND), at = new THREE.Vector3();
      for (let x = -0.99; x < 1; x += 0.03) for (let y = -0.99; y < 1; y += 0.05) {
        ray.setFromCamera(new THREE.Vector2(x, y), camera);
        if (!ray.ray.intersectPlane(plane, at)) continue;
        const away = -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
        if (away > 70) continue;
        at.applyMatrix4(node.lights[splits.findIndex((d) => away <= d)].shadow.matrix);
        seen++;
        if (at.x < 0 || at.x > 1 || at.y < 0 || at.y > 1) bare++;
      }
    }
    expect([camera.fov, camera.aspect], 'sizing the maps left its mark on the player\'s camera').toEqual([to.fov, to.aspect]);
    expect(seen, 'SETUP: no ground in view').toBeGreaterThan(2000);
    return bare / seen;
  }
  const wide = { fov: 75, aspect: 16 / 9 };

  it.each([
    ['a machine that boots at the title, filmed through a longer lens', { from: { fov: 46, aspect: 16 / 9 }, to: wide }],
    ['a window dragged from half the screen to all of it', { from: { fov: 75, aspect: 8 / 9 }, to: wide }],
    ['a tablet turned on its side', { from: { fov: 75, aspect: 3 / 4 }, to: { fov: 75, aspect: 4 / 3 } }],
  ])('leave no ground in view without its shadow after %s', (_, views) => {
    expect(bareGround(views)).toBe(0);
  });
});
