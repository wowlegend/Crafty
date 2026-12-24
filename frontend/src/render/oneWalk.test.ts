import { expect, test } from 'vitest';
import * as THREE from 'three';
import { StandardDrawingPipeline } from 'three/webgpu';
import { OneWalk, settle } from './oneWalk.ts';

/** A world of groups in groups, some hidden, some with an order, some meshes casting, one with two materials. */
function world() {
  const scene = new THREE.Scene(), two = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial({ transparent: true })];
  let i = 0;
  const grow = (into: THREE.Object3D, deep: number) => {
    for (let k = 0; k < 4; k++, i++) {
      const it = i % 3 === 0 ? new THREE.Group() : i % 11 === 0 ? new THREE.PointLight() : i % 5 === 0 ? new THREE.Bone()
        : new THREE.Mesh(new THREE.BoxGeometry(), i % 7 === 0 ? two : new THREE.MeshBasicMaterial({ visible: i % 13 !== 0, transparent: i % 2 === 0 }));
      it.position.set((i * 7) % 23 - 11, (i * 5) % 9 - 4, -((i * 3) % 40));
      it.visible = i % 16 !== 3;
      it.renderOrder = i % 4;
      it.castShadow = i % 2 === 0 && !('isLight' in it);
      if (i % 19 === 0 && !(it instanceof THREE.Group)) it.layers.set(1);
      into.add(it);
      if (deep) grow(it, deep - 1);
    }
  };
  grow(scene, 3);
  scene.updateMatrixWorld();
  return scene;
}
const eyeAt = (x: number, layer = 0) => {
  const c = new THREE.PerspectiveCamera(60, 1, 0.1, 60);
  c.position.x = x; c.layers.enable(layer);
  c.updateMatrixWorld();
  return c;
};
class List {
  found: string[] = [];
  shone: number[] = [];
  begin() { this.found = []; this.shone = []; }
  finished = 0;
  finish() { this.finished++; }
  pushLight(l: THREE.Object3D) { this.shone.push(l.id); }
  push(o: THREE.Object3D, _g: unknown, m: THREE.Material, order: number, z: number) { this.found.push([o.id, m.id, order, z.toFixed(5), o.castShadow ? 'casts' : ''].join(' ')); }
}
function draw(by: StandardDrawingPipeline, scene: THREE.Scene, camera: THREE.Camera, list = new List()) {
  by.renderer = { sortObjects: true } as never;
  by.begin(camera, {});
  by.beginRenderList(list);
  by.project(scene, camera, 0, list, {} as never);
  by.finishRenderList(list);
  return list;
}

test('one walk finds what a walk for each draw would, and for the sun what casts', () => {
  const scene = world(), eye = eyeAt(0), sun = eyeAt(6, 1), one = new OneWalk(), three = new StandardDrawingPipeline();
  one.open(scene);
  const seen = draw(one, scene, eye), lit = draw(one, scene, sun);
  const whole = draw(three, scene, eye), all = draw(three, scene, sun);
  expect(seen.found.length).toBeGreaterThan(20);
  expect(seen).toEqual(whole);
  expect(lit.shone).toEqual(all.shone);
  expect(lit.found).toEqual(all.found.filter((f) => f.endsWith('casts')));
  // The see-through half goes by the same list, and after the frame everything is looked for again.
  one.again();
  draw(one, scene, eye, seen);
  expect([seen.found, seen.shone, seen.finished]).toEqual([whole.found, whole.shone, 2]);
  one.close();
  scene.children[1]!.removeFromParent();
  expect(draw(one, scene, eye, seen).found).toEqual(draw(three, scene, eye).found);
});

test('everything seen stands where three has it, and what was hidden does once it is seen again', () => {
  const a = world(), b = world();
  const flat = (o: THREE.Object3D) => { const all: THREE.Object3D[] = []; o.traverse((x) => all.push(x)); return all; };
  const [mine, theirs] = [flat(a), flat(b)];
  for (let f = 0; f < 6; f++) {
    for (const all of [mine, theirs]) all.forEach((o, i) => {
      if (i % 6 === 5) o.matrixAutoUpdate = false; else o.position.x += (i % 5) * 0.1 * f;
      if ((i + f) % 7 === 0) o.visible = !o.visible;
    });
    settle(a);
    b.updateMatrixWorld();
    a.traverseVisible((o) => expect(o.matrixWorld.elements).toEqual(theirs[mine.indexOf(o)]!.matrixWorld.elements));
  }
});
