import { useFrame } from '@react-three/fiber';
import { expose, pictureAsked } from './snapshot.ts';

/** Keeps the frame a picture was asked of, in the task that drew it: right after the post chain (nodePostFx.tsx), which is the 1. */
export function Shutter() {
  useFrame(({ gl }) => {
    if (pictureAsked()) expose(gl.domElement, (gl as unknown as { backend: { device: GPUDevice } }).backend.device);
  }, 2);
  return null;
}
