import { Bone } from 'three';
import { expect, test } from 'vitest';
import { Lantern } from './lantern.ts';

test('hangs dark by day, burns by night however far off its hero is, and hangs down from a hip that leans', () => {
  const hips = new Bone(), l = new Lantern(hips), flame = l.object.children[1]!;
  expect(flame.visible).toBe(false);
  for (let i = 0; i < 60; i++) l.glow(1 / 60, 1);
  expect(flame.visible).toBe(true);
  hips.rotation.x = 0.8; // bent to a run
  hips.updateMatrixWorld(true);
  for (let i = 0; i < 600; i++) l.step(1 / 60);
  hips.updateMatrixWorld(true);
  const down = l.object.localToWorld(l.object.position.clone().set(0, -1, 0)).sub(l.object.getWorldPosition(l.object.position.clone())).normalize();
  expect(down.y).toBeLessThan(-0.97);
  l.dispose();
  expect(hips.children).toHaveLength(0);
});
