// Bodies drawn as one crowd (render/crowd.ts) stand where each stood by itself, and come back whole when they leave it.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PiecedMesh } from '../../src/render/pieces.ts';

const { Crowd } = await import('../../src/render/crowd.ts');
const { crowdMembers, joinCrowd } = await import('../../src/render/crowdMembers.ts');
const { crowdNumbers, BODY } = await import('../../src/render/crowdNodeMaterial.ts');
const { MobRealNodeMaterial } = await import('../../src/render/mobNodeMaterials.ts');
const { FlatBones } = await import('../../src/render/flatBones.ts');
const { without } = await import('../../src/speedTest/card.ts');

const shape = new THREE.BufferGeometry();
shape.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 0.4, 1.8, 0], 3));
shape.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
shape.setAttribute('skinIndex', new THREE.Uint32BufferAttribute([0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0], 4));
shape.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0], 4));
shape.setIndex([0, 1, 2, 0, 1, 2, 0, 2, 1]);
shape.userData.ranges = { near: [0, 6], far: [6, 3] };
const like = {};

function body(scene: THREE.Scene, x: number, z: number, wears: THREE.Material = new MobRealNodeMaterial()) {
  const root = new THREE.Group(), top = new THREE.Group(), hip = new THREE.Bone(), chest = new THREE.Bone();
  root.position.set(x, 0, z); root.rotation.y = x;
  chest.position.y = 1; hip.add(chest); top.add(hip); top.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([hip, chest]), flat = new FlatBones(top, [skeleton], []);
  chest.rotation.x = 0.3 + x; flat.place(null, 0);
  const mesh = new THREE.SkinnedMesh(shape, wears);
  mesh.name = 'husk';
  FlatBones.wear(mesh, skeleton, new THREE.Matrix4());
  root.add(mesh); scene.add(root);
  const seen = vi.fn();
  return { root, mesh, seen, leave: joinCrowd({ mesh, root, sphere: new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2), like, seen }) };
}
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
const drawn = (scene: THREE.Scene) => scene.getObjectByName('crowd husk') as unknown as PiecedMesh;
/** Where the shader puts vertex `v` of the body in slot `i`, by the bones its first number says (or its second: a frame ago). */
function stands(i: number, v: number, by = 0) {
  const d = crowdNumbers.array, at = d[i * BODY * 4 + by]!, p = [shape.attributes.position!.getX(v), shape.attributes.position!.getY(v), shape.attributes.position!.getZ(v), 1];
  return [0, 1, 2].map((r) => [0, 1, 2, 3].reduce((sum, k) => sum + shape.attributes.skinWeight!.getComponent(v, k) * p.reduce((s, c, n) => s + c * d[(at + shape.attributes.skinIndex!.getComponent(v, k) * 3 + r) * 4 + n]!, 0), 0));
}
const alone = ({ root, mesh }: { root: THREE.Group; mesh: THREE.SkinnedMesh }, v: number) => {
  const at = new THREE.Vector3().fromBufferAttribute(shape.attributes.position as THREE.BufferAttribute, v), p = new THREE.Vector3(), m = new THREE.Matrix4();
  mesh.skeleton.update();
  for (let k = 0; k < 4; k++) p.addScaledVector(at.clone().applyMatrix4(m.fromArray(mesh.skeleton.boneMatrices!, shape.attributes.skinIndex!.getComponent(v, k) * 16)), shape.attributes.skinWeight!.getComponent(v, k));
  return p.applyMatrix4(root.matrixWorld).toArray();
};
afterEach(() => crowdMembers.clear());

describe('a crowd', () => {
  it('stands every body where it stood by itself, and knows where it was a frame ago', () => {
    const scene = new THREE.Scene(), crowd = new Crowd(scene), a = body(scene, 0.5, -4), b = body(scene, -1, -5);
    scene.updateMatrixWorld();
    crowd.gather(camera, 800);
    for (const [i, one] of [a, b].entries()) for (let v = 0; v < 3; v++) stands(i, v).forEach((c, k) => expect(c).toBeCloseTo(alone(one, v)[k]!, 4));
    const before = stands(0, 2);
    a.root.position.x += 0.3;
    scene.updateMatrixWorld();
    crowd.gather(camera, 800);
    expect(stands(0, 2)[0]).toBeCloseTo(before[0]! + 0.3, 4);
    expect(stands(0, 2, 1)[0]).toBeCloseTo(before[0]!, 4);
    expect(a.mesh.layers.mask).toBe(0);
    expect([...drawn(scene).pieces.list.slice(0, 5)]).toEqual([6, 2, 0, 0, 0]);
    expect(drawn(scene).pieces.count).toBe(1);
  });

  it('draws the far ones from their far copy, and nobody behind the eye', () => {
    const scene = new THREE.Scene(), crowd = new Crowd(scene), far = body(scene, 0, -90), behind = body(scene, 0, 30);
    body(scene, 0, -4);
    scene.updateMatrixWorld();
    crowd.gather(camera, 400);
    const { pieces } = drawn(scene);
    expect(pieces.count).toBe(2);
    expect([...pieces.list.slice(0, 5)]).toEqual([6, 1, 0, 0, 0]);
    expect([...pieces.list.slice(5, 9)]).toEqual([3, 1, 6, 0]);
    expect(far.seen).toHaveBeenCalled();
    expect(behind.seen).not.toHaveBeenCalled();
  });

  it('whitens, warns and wears its colour as the fight writes it on the body, which nobody draws by itself, and no other does', () => {
    const scene = new THREE.Scene(), crowd = new Crowd(scene), struck = new MobRealNodeMaterial(), { rim } = struck.userData;
    Object.assign(body(scene, 0, -4, struck).mesh.userData, { burnt: 0.5, ash: new THREE.Color().setRGB(1, 0.25, 0.125) }); body(scene, 1, -4);
    scene.updateMatrixWorld();
    rim.uFlash.value = 0.75; rim.uRimColor.value.setRGB(0.875, 0.125, 0.25); rim.uRimStrength.value = 2.5; rim.uRimPower.value = 1.25; rim.uRimOwn.value = 0.5;
    struck.color.setRGB(0.25, 0.5, 0.75); struck.emissive.setRGB(1, 0.5, 0.25); struck.emissiveIntensity = 2;
    crowd.gather(camera, 800);
    const sent = (slot: number) => [...crowdNumbers.array.slice(slot * BODY * 4 + 2, (slot + 1) * BODY * 4)];
    // one and the flash (with how thin it is drawn), dye, the edge's colour and strength, the wash, the edge's width, the glow, the edge's own light, what it burns away in and how far it has
    expect(sent(0)).toEqual([1.75, 0, 0.875, 0.125, 0.25, 2.5, 0.25, 0.5, 0.75, 1.25, 2, 1, 0.5, 0.5, 1, 0.25, 0.125, 0.5]);
    expect([sent(1)[0], sent(1).at(-1)]).toEqual([1, 0]);
  });

  it('is gone from the picture while the speed test asks what the creatures cost', () => {
    const scene = new THREE.Scene(), crowd = new Crowd(scene), a = body(scene, 0, -4), eye = new THREE.Layers();
    a.root.name = 'mob';
    scene.updateMatrixWorld();
    crowd.gather(camera, 800);
    const both = ['crowd husk', 'crowd shadow husk'].map((name) => scene.getObjectByName(name)!), seen = () => both.map((o) => o.layers.test(eye));
    expect(seen()).toEqual([true, true]);
    const put = without(scene, 'creatures');
    crowd.gather(camera, 800);
    expect(seen()).toEqual([false, false]);
    put();
    expect(seen()).toEqual([true, true]);
  });

  it('gives a body back to be drawn by itself when it leaves, changes its coat or the crowd ends', () => {
    const scene = new THREE.Scene(), crowd = new Crowd(scene), a = body(scene, 0, -4), b = body(scene, 1, -4), c = body(scene, 2, -4);
    scene.updateMatrixWorld();
    crowd.gather(camera, 800);
    expect([a, b, c].map((o) => o.mesh.layers.mask)).toEqual([0, 0, 0]);
    a.leave();
    b.mesh.material = new THREE.MeshBasicMaterial();
    crowd.gather(camera, 800);
    expect([a, b, c].map((o) => o.mesh.layers.mask)).toEqual([1, 1, 0]);
    crowd.dispose();
    expect(c.mesh.layers.mask).toBe(1);
    expect(drawn(scene)).toBeUndefined();
  });
});
