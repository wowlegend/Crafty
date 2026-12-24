// whenMoved.ts: three tells the browser where the ear is, and every sound in the air, each time their places are worked out: the ear four times a frame, nine
// numbers each, and a sound that hangs still six in every frame. Each is an event the audio thread then goes through. Here they are told once they moved.
import { Matrix4, Object3D, type AudioListener, type PositionalAudio } from 'three';

export function whenMoved<A extends AudioListener | PositionalAudio>(heard: A): A {
  const tell = heard.updateMatrixWorld, told = new Matrix4().set(...Array<number>(16).fill(NaN) as Parameters<Matrix4['set']>), clock = (heard as { _timer?: { update(): void } })._timer;
  heard.updateMatrixWorld = function updateMatrixWorld(force) {
    Object3D.prototype.updateMatrixWorld.call(this, force);
    // Its next glide is as long as the frame it moves in, not as the rest before it.
    if (told.equals(this.matrixWorld)) { clock?.update(); return; }
    told.copy(this.matrixWorld);
    tell.call(this, force);
  };
  return heard;
}
