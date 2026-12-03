import React from 'react';
import { Outlines as DreiOutlines } from '@react-three/drei';

// The ink outline (an inverted hull) every character, prop and the gauntlets wear. drei's <Outlines> draws it with a
// ShaderMaterial, which three's WebGPURenderer does not draw: render/webgpuRenderer.js installs the node twin
// (render/outlineNode.jsx) in its place before the scene mounts. Either takes drei's props.

let Impl = DreiOutlines;
export function setOutlinesComponent(C) { Impl = C; }
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const outlinesComponent = () => Impl;

/** The outline of the mesh it is placed in, by whichever component is installed. */
export function Outlines(props) {
  const C = Impl;
  return <C {...props} />;
}
