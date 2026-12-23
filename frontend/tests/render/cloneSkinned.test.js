import { it, expect } from 'vitest';
import * as THREE from 'three';
import { cloneSkinned } from '../../src/render/cloneSkinned.js';

it('a copy moves on its own bones, one skeleton for the meshes that share them', () => {
  const scene = new THREE.Group(), hips = new THREE.Bone(), head = new THREE.Bone();
  hips.add(head);
  scene.add(hips);
  const mesh = (name, bones) => {
    const g = new THREE.BoxGeometry(), n = g.getAttribute('position').count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
    const m = new THREE.SkinnedMesh(g);
    m.name = name;
    scene.add(m);
    m.bind(new THREE.Skeleton(bones));
  };
  mesh('body', [hips, head]);
  mesh('face', [hips, head]);
  mesh('hat', [head]);
  const a = cloneSkinned(scene), b = cloneSkinned(scene);
  const skeleton = (root, name) => root.getObjectByName(name).skeleton;
  expect(skeleton(a, 'face')).toBe(skeleton(a, 'body'));
  expect(skeleton(a, 'hat')).not.toBe(skeleton(a, 'body'));
  expect(skeleton(b, 'body')).not.toBe(skeleton(a, 'body'));
  expect(skeleton(b, 'body').bones[0]).not.toBe(skeleton(a, 'body').bones[0]);
});
