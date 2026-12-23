import React, { type ComponentType } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Mesh } from 'three';

// Where GameScene mounts the frame's post chain. Each renderer has its own, in a chunk only its pages fetch, which installs
// the chain here before the Canvas mounts; a slot whose chunk was not fetched draws nothing.
interface ChainProps {
  sunMesh: Mesh | null;
  /** A tier has asked for the sun's shafts. */
  withGodRays: boolean;
}
let Chain: ComponentType<ChainProps> | null = null;
/** render/postChain.jsx installs the WebGL chain as it loads. */
export function setPostFx(C: typeof Chain) { Chain = C; }
export function PostFxSlot(props: ChainProps) {
  const C = Chain;
  return C ? <C {...props} /> : null;
}

// Where GameScene mounts the post chain of three's WebGPURenderer, which pmndrs `postprocessing` (WebGL only) cannot
// be. Empty unless render/webgpuRenderer.js installs render/nodePostFx.jsx's, so three's node build stays out of boot.
interface NodeChainProps extends ChainProps {
  budgetDpr: number;
  /** The tier has asked for the shade where things meet. */
  withAmbient: boolean;
}
let Impl: ComponentType<NodeChainProps> | null = null;

export function setNodePostFx(C: typeof Impl) {
  Impl = C;
}

/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const nodePostFx = () => Impl;

export function NodePostFxSlot(props: NodeChainProps) {
  const C = Impl;
  return C ? <C {...props} /> : null;
}

/** Mounted with the Canvas under WebGPU: nothing but the chain draws to it. Where no frame callback has taken the frame, R3F
 *  draws the scene itself: dark, since only the chain maps its colours to a screen's, and every shader built at once for
 *  a picture nobody sees. */
export function ChainDrawsAlone() {
  useFrame(() => {}, 1);
  return null;
}
