import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { makeSunCascades } from './sunCascadesNode.js';
import { CASCADE_SPLITS, CASCADE_COUNT, cascadeData, disposeCascades } from './sunCascades.js';
import { TIERS } from './quality.js';

describe('the sun cascades', () => {
  it('reach past the loaded chunks, as many at every cascaded tier, so that a change between them builds no shader', () => {
    for (const [tier, splits] of Object.entries(CASCADE_SPLITS)) {
      if (!splits) continue;
      expect(splits, tier).toHaveLength(CASCADE_COUNT);
      expect(splits.at(-1), tier).toBeGreaterThanOrEqual(TIERS[tier].renderDistance * 16);
    }
  });

  it('build CSMShadowNode with splits read through `live`, so a change of splits moves them in place', () => {
    const live = { splits: [11, 28, 56] };
    const data = cascadeData(live);
    expect(data.mode).toBe('custom');
    expect(data.customSplitsCallback(3, 0.1, 56, [])).toEqual([11 / 56, 28 / 56, 1]);
    live.splits = CASCADE_SPLITS.high;
    expect(data.customSplitsCallback(3, 0.1, 72, [])).toEqual([10 / 72, 28 / 72, 1]);
  });

  it('free every cascade light\'s shadow map with the node, so stepping onto high and off grows no GPU textures', () => {
    const disposed = [];
    const light = (n) => ({ shadow: { dispose: () => disposed.push(n) } });
    const node = { lights: [light('near'), light('mid'), light('far')], dispose: () => disposed.push('node') };
    disposeCascades(node);
    expect(disposed).toEqual(['near', 'mid', 'far', 'node']);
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
