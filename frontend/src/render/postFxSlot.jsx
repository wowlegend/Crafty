import React, { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';

// Where GameScene mounts the frame's post chain. Each renderer has its own, in a chunk only its pages fetch, which installs
// the chain here before the Canvas mounts; a slot whose chunk was not fetched draws nothing.
let Chain = null;
/** render/postChain.jsx installs the WebGL chain as it loads. */
export function setPostFx(C) { Chain = C; }
export function PostFxSlot(props) {
  const C = Chain;
  return C ? <C {...props} /> : null;
}

// Where GameScene mounts the post chain of three's WebGPURenderer, which pmndrs `postprocessing` (WebGL only) cannot
// be. Empty unless render/webgpuRenderer.js installs render/nodePostFx.jsx's, so three's node build stays out of boot.
let Impl = null;

export function setNodePostFx(C) {
  Impl = C;
}

/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const nodePostFx = () => Impl;

export function NodePostFxSlot(props) {
  const C = Impl;
  return C ? <C {...props} /> : null;
}

/** Mounted with the Canvas under WebGPU: nothing but the chain draws to it. Where no frame callback has taken the frame, R3F
 *  draws the scene itself: dark, since only the chain maps its colours to a screen's, and every shader built at once for
 *  a picture nobody sees. The title's painting stands until the chain has drawn (ui/title/TitleScreen.jsx). */
export function ChainDrawsAlone() {
  useEffect(() => { useGameStore.setState({ pictureHeld: true }); }, []);
  useFrame(() => {}, 1);
  return null;
}
