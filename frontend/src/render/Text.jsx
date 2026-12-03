import React, { forwardRef } from 'react';
import { Text as DreiText } from '@react-three/drei';
import { useWebGPUCanvas } from './webgpuCanvas.js';

// The game's <Text>: drei's by default; render/webgpuRenderer.js installs render/canvasText.jsx's, because drei's
// (troika-three-text) draws its glyphs with an onBeforeCompile patch, which three's WebGPURenderer does not run.
// A WebGL canvas keeps drei's.
let Impl = DreiText;

export function setTextComponent(C) {
  Impl = C;
}

/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const textComponent = () => Impl;

export const Text = forwardRef(function Text(props, ref) {
  const C = useWebGPUCanvas() ? Impl : DreiText;
  return <C ref={ref} {...props} />;
});
