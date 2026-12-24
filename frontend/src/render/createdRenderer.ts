import { LinearSRGBColorSpace, NoToneMapping, type WebGLRenderer } from 'three';

/**
 * Leaves the renderer to hand its frame over as it is: the post chain (nodePostFx.tsx) tone maps and encodes the picture itself.
 * Asked to do either, three keeps a second buffer the size of the canvas, about 42 MB on a tablet, that nothing shows. Set here
 * and not in the factory, since R3F's first configure writes over a factory's renderer, and never again.
 */
export function configureCreatedRenderer(gl: WebGLRenderer) {
  gl.toneMapping = NoToneMapping;
  gl.outputColorSpace = LinearSRGBColorSpace;
}
