import React from 'react';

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
