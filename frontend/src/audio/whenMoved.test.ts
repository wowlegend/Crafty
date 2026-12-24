import { expect, it, vi } from 'vitest';
import { Object3D, type PositionalAudio } from 'three';
import { whenMoved } from './whenMoved.ts';

it('the browser hears of a place when it is another, once', () => {
  const told = vi.fn(), sound = new Object3D();
  sound.updateMatrixWorld = function updateMatrixWorld(force) { Object3D.prototype.updateMatrixWorld.call(this, force); told(this.matrixWorld.elements[12]); };
  const head = new Object3D().add(whenMoved(sound as PositionalAudio));
  head.updateMatrixWorld(); head.updateMatrixWorld(true);
  head.position.x = 3; head.updateMatrixWorld(); head.updateMatrixWorld();
  expect(told.mock.calls).toEqual([[0], [3]]);
});
