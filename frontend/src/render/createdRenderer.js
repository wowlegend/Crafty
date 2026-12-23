import { LinearSRGBColorSpace, NoToneMapping } from 'three';

/**
 * GameScene's onCreated calls this with the renderer R3F has configured. A WebGPURenderer is left to hand its frame over
 * as it is, since the post chain (render/nodePostFx.jsx) tone maps and encodes the picture itself. Asked to do either,
 * three keeps a second buffer the size of the canvas for the whole session, about 42 MB on a tablet, and draws into it only
 * before the chain is up. A frame that early now goes out unmapped, behind the title's painting. It is set here and not in the factory: R3F
 * 9.8's first configure writes ACESFilmic and sRGB over a factory's renderer, and never again.
 */
export function configureCreatedRenderer(gl) {
  if (!gl.isWebGPURenderer) return;
  gl.toneMapping = NoToneMapping;
  gl.outputColorSpace = LinearSRGBColorSpace;
}
