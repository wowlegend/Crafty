import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Stow } from '../../render/stow.ts';

function body() {
  const root = new THREE.Object3D(), chest = new THREE.Object3D(), hand = (x) => { const h = new THREE.Object3D(), fist = new THREE.Object3D(); h.position.set(x, 0, 0); fist.quaternion.set(0, 0.6, 0, 0.8); h.add(fist); chest.add(h); return fist; };
  chest.position.set(0, 1.2, 0);
  root.add(chest);
  const R = hand(-0.6), L = hand(0.6);
  return { root, chest, R, stow: new Stow(root, chest, R, L), way: (o) => new THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())) };
}

describe('a weapon while the hands are taken', () => {
  it('goes onto the back, stays there however the body turns, and comes back to the fist just as it was', () => {
    const b = body(), was = b.R.quaternion.clone();
    for (let i = 0; i < 30; i++) b.stow.step(true, 'sword', 1 / 60);
    const at = b.R.getWorldPosition(new THREE.Vector3());
    expect(at.z).toBeLessThan(-0.1);
    expect(b.way(b.R).y).toBeLessThan(-0.7); // hilt up, blade down
    b.chest.rotation.y = Math.PI; b.chest.children[0].rotation.x = 1;
    b.stow.step(true, 'sword', 1 / 60);
    expect(b.R.getWorldPosition(at).z).toBeGreaterThan(0.1);
    for (let i = 0; i < 30; i++) b.stow.step(false, 'sword', 1 / 60);
    expect(b.R.position.length()).toBeLessThan(1e-9);
    expect(b.R.quaternion.angleTo(was)).toBeLessThan(1e-6);
  });

  it('carries a hammer with its head up', () => {
    const b = body();
    for (let i = 0; i < 30; i++) b.stow.step(true, 'hammer', 1 / 60);
    expect(b.way(b.R).y).toBeGreaterThan(0.7);
  });
});
