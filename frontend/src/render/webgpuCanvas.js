import { useThree } from '@react-three/fiber';

/**
 * Whether the Canvas this component renders in is drawn by three's WebGPURenderer. render/webgpuRenderer.js installs
 * node twins for the game's canvas, but the title screen's diorama is a WebGL canvas that stays up through the world
 * build, and a WebGLRenderer cannot compile a node material: a swappable part draws its twin only where this is true.
 */
export function useWebGPUCanvas() {
  const gl = useThree((s) => s.gl);
  return gl?.isWebGPURenderer === true;
}
