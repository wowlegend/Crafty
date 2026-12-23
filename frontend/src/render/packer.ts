// packer.ts: the renderer whose graphics chip packs the models' pictures (render/packPictures.ts), told once the game has it.
// By itself, since the page's own first part tells it and three's loader and the packing come later.
import type { WebGLRenderer } from 'three';

let tell: (gl: WebGLRenderer) => void;
export const packer = new Promise<WebGLRenderer>((done) => { tell = done; });
export const packWith = (gl: WebGLRenderer) => tell(gl);
