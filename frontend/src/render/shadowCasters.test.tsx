// @vitest-environment jsdom
// The sun's map is drawn again as often as something seen in it moves, and no more: the real Atmosphere, the real walk through the world.
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { ReactNode } from 'react';
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js' as string));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { Atmosphere } = await import('./Atmosphere.tsx');
const { TIERS } = await import('./quality.ts');
const { CASCADE_SPLITS } = await import('./sunCascades.ts');
const { OneWalk, settle } = await import('./oneWalk.ts');
const { Crowd } = await import('./crowd.ts');
const { crowdMembers, joinCrowd } = await import('./crowdMembers.ts');
const { FlatBones } = await import('./flatBones.ts');
const { MobRealNodeMaterial } = await import('./mobNodeMaterials.ts');
const { eyeLight } = await import('../world/caves/eyeLight.ts');
const { useGameStore } = await import('../store/useGameStore.tsx');

const SECONDS = 5, AT = { x: 500, y: 40, z: 500 };
let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => { await mounted?.unmount(); mounted = null; crowdMembers.clear(); eyeLight.told = 1; vi.restoreAllMocks(); });

type Moves = (t: number, scene: THREE.Scene) => void;
/** How often a second the map is drawn with what `make` puts in the world, once it is there; the sun held still, the player too. For the cascades, each of them. */
async function redraws(make: (scene: THREE.Scene) => Moves, tier: 'med' | 'high' = 'med') {
  let clock = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  useGameStore.setState({ gameTime: 300, isDay: true, dangerLevel: 0, weatherMoodBoost: 0, playerPosition: AT });
  const { renderDistance, shadowMapSize } = TIERS[tier], e = (renderDistance + 0.5) * 16, splits = CASCADE_SPLITS[tier];
  const world: ReactNode = <Atmosphere shadowConfig={{ mapSize: [shadowMapSize, shadowMapSize], extent: e, camera: { left: -e, right: e, top: e, bottom: -e, near: 0.1, far: 400 } }} cascadeSplits={splits} />;
  const r = mounted = await mountR3F(world);
  const { scene, camera } = r.three() as { scene: THREE.Scene; camera: THREE.PerspectiveCamera };
  camera.position.set(AT.x, AT.y + 2, AT.z);
  camera.updateMatrixWorld();
  const sun = scene.getObjectByName('sunlight') as THREE.DirectionalLight, node = sun.shadow.shadowNode as unknown as { lights: THREE.DirectionalLight[]; _init(b: object): void } | undefined;
  node?._init({ camera, renderer: { coordinateSystem: THREE.WebGPUCoordinateSystem, reversedDepthBuffer: false } });
  const lights = node ? node.lights : [sun], drawn = lights.map(() => 0);
  const moves = make(scene), walk = new OneWalk(), crowd = new Crowd(scene), list = { begin() {}, finish() {}, push() {}, pushLight() {} };
  for (let i = -60; i < SECONDS * 60; i++) {
    clock += 1000 / 60;
    moves(i / 60, scene);
    await r.step(1);
    settle(scene);
    crowd.gather(camera, 800);
    walk.open(scene);
    walk.renderer = { sortObjects: true } as never;
    walk.begin(camera, {} as never);
    walk.project(scene, camera, 0, list as never, {} as never);
    walk.close();
    lights.forEach((l, k) => { if (i >= 0 && l.shadow!.needsUpdate) drawn[k]! += 1; l.shadow!.needsUpdate = false; });
  }
  crowd.dispose();
  return drawn.map((n) => n / SECONDS);
}

/** Something solid `far` metres off that casts. */
const box = (scene: THREE.Scene, far: number) => {
  const it = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial());
  it.castShadow = true;
  it.position.set(AT.x + far, AT.y, AT.z);
  scene.add(it);
  return it;
};
/** Somebody who stands there and breathes, a centimetre and a half up and down every four seconds; `crowd`: drawn with the others. */
function breathes(scene: THREE.Scene, far: number, crowd: boolean): Moves {
  const root = new THREE.Group(), top = new THREE.Group(), hip = new THREE.Bone(), chest = new THREE.Bone();
  chest.position.y = 1;
  hip.add(chest); top.add(hip); top.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([hip, chest]), flat = crowd ? new FlatBones(top, [skeleton], []) : null;
  const shape = new THREE.BoxGeometry(1, 2, 1), n = shape.attributes.position!.count;
  shape.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  shape.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
  const mesh = new THREE.SkinnedMesh(shape, new MobRealNodeMaterial());
  mesh.castShadow = true;
  root.position.set(AT.x + far, AT.y, AT.z);
  root.add(mesh); scene.add(root);
  if (flat) { FlatBones.wear(mesh, skeleton, new THREE.Matrix4()); joinCrowd({ mesh, root, sphere: new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2), like: {}, seen() {} }); }
  else { root.add(top); mesh.bind(skeleton, new THREE.Matrix4()); }
  return (t) => { chest.position.y = 1 + 0.015 * Math.sin(t * Math.PI / 2); flat?.place(null, 0); };
}

describe("the sun's map", () => {
  it('stays as it is while nothing moves near by, whoever breathes at the Hearth 700 m off', async () => {
    expect(await redraws(() => () => {}), 'an empty world').toEqual([0]);
    expect(await redraws((scene) => { box(scene, 5); return breathes(scene, 700, true); })).toEqual([0]);
  }, 30_000);

  it('goes along with whatever moves in its reach, thirty times a second, and not with what runs past it', async () => {
    const runs = (far: number) => (scene: THREE.Scene): Moves => { const it = box(scene, far); return (t) => { it.position.z = AT.z + t * 4; }; };
    expect((await redraws(runs(20)))[0]).toBeGreaterThan(28);
    expect((await redraws(runs(200)))[0]).toBe(0);
  }, 30_000);

  it.each([true, false])('follows a breath near by as finely as it can show it (one of the crowd: %s)', async (crowd) => {
    const [often] = await redraws((scene) => breathes(scene, 6, crowd));
    expect(often).toBeGreaterThan(0.3);
    expect(often).toBeLessThan(4);
    const [near, , far] = await redraws((scene) => breathes(scene, 6, crowd), 'high'); // its nearest map is four times as fine
    expect(near).toBeGreaterThan(2);
    expect(near).toBeLessThan(12);
    expect(far).toBeLessThan(near!);
  }, 30_000);

  it('follows the fist of what stands still and is made joint by joint, as the giant is', async () => {
    const often = await redraws((scene) => {
      const hip = new THREE.Bone(), fist = new THREE.Bone(), mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
      mesh.castShadow = true;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 75);
      mesh.add(hip, fist);
      mesh.position.set(AT.x, AT.y, AT.z);
      mesh.bind(new THREE.Skeleton([hip, fist], [new THREE.Matrix4(), new THREE.Matrix4()]), new THREE.Matrix4());
      scene.add(mesh);
      return (t) => { fist.position.x = 20 + t * 4; };
    });
    expect(often[0]).toBeGreaterThan(28);
  }, 30_000);

  it('is drawn once as something comes and once as it goes', async () => {
    const often = await redraws((scene) => { const it = box(scene, 5); return (t) => { it.visible = t > 1 && t < 3; }; });
    expect(often[0]! * SECONDS).toBe(2);
  }, 30_000);

  it('follows a list and a shape that are written anew', async () => {
    const often = await redraws((scene) => {
      const stones = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3);
      stones.castShadow = true;
      scene.add(stones);
      return () => { stones.instanceMatrix.needsUpdate = true; };
    });
    expect(often[0]).toBeGreaterThan(28);
  }, 30_000);

  it('goes with the wind in the trees, slower than what runs', async () => {
    const [often] = await redraws((scene) => {
      const shade = Object.assign(box(scene, 5), { pieces: { count: 1, list: new Uint32Array(5) } });
      shade.material.userData.leafy = true;
      return () => {};
    });
    expect(often).toBeGreaterThan(2);
    expect(often).toBeLessThan(12);
  }, 30_000);

  it('lets everything move where no sunlight is seen', async () => {
    eyeLight.told = 0;
    expect(await redraws((scene) => { const it = box(scene, 5); return (t) => { it.position.z = AT.z + t; }; })).toEqual([0]);
  }, 30_000);
});
