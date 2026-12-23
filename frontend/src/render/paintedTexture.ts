import * as THREE from 'three';

/**
 * A texture painted with a 2D canvas: words, glows, small marks. Paint on `ctx`, then `take()`. three's own CanvasTexture
 * copies the canvas on the graphics card, and the browser first waits there for everything asked of the card before: up to
 * a second while the world's shaders are being built, and something for every new nametag and damage number. This canvas
 * is painted by the processor and its pixels are handed over, which waits for nothing.
 */
export class PaintedTexture extends THREE.DataTexture {
  readonly canvas: HTMLCanvasElement;
  /** Null where there is no 2D canvas (a test's DOM): the texture stays clear. */
  readonly ctx: CanvasRenderingContext2D | null;

  constructor(width: number, height: number) {
    super(new Uint8Array(4), 1, 1);
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.magFilter = THREE.LinearFilter;
    this.minFilter = THREE.LinearMipmapLinearFilter;
    this.generateMipmaps = true;
    this.colorSpace = THREE.SRGBColorSpace;
    this.needsUpdate = true;
  }

  /** Shows what the canvas holds now. `asModel` is for a picture that a glTF's own coordinates read: their first row is the top. */
  take(asModel = false) {
    if (this.ctx === null) return;
    const { width, height } = this.canvas;
    const from = new Uint32Array(this.ctx.getImageData(0, 0, width, height).data.buffer);
    // A texture's first row is its lowest.
    const px = asModel ? from : new Uint32Array(from.length);
    if (!asModel) for (let y = 0; y < height; y++) px.set(from.subarray(y * width, (y + 1) * width), (height - 1 - y) * width);
    // A texture keeps the size it was first uploaded at; a new size needs a new upload.
    if (this.image.width !== width || this.image.height !== height) this.dispose();
    this.image = { data: new Uint8Array(px.buffer), width, height };
    this.needsUpdate = true;
  }
}
