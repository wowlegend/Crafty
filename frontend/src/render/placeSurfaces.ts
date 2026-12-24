// placeSurfaces.ts: the photographs the built places wear (scripts/art/bake-place-surfaces.py), ten layers in two array
// textures. One plain texel a layer stands in until they have come, so a house is its painted colours first.
import * as THREE from 'three';
import { askAgain, untilItComes } from '../utils/askAgain.ts';
import { dataCopy, letGo } from './letGo.ts';
import { packArray } from './packPictures.ts';
import color from './surfaces/places.color.avif?url';
import relief from './surfaces/places.relief.avif?url';

const LAYERS = 10;
const FILES = { color, relief };

function strip(data: Uint8ClampedArray | Uint8Array, side: number, colour: boolean) {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, side, side, LAYERS);
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = side > 1;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
const plain = (rgb: number[], colour: boolean) => strip(new Uint8Array(LAYERS * 4).map((_, i) => rgb[i % 4]), 1, colour);

/** The two as they are now: read `.value` through a texture node, which `onPlaceSurfaces` tells to change. */
export const placeSurfaces = { color: plain([188, 188, 188, 255], true), relief: plain([128, 128, 190, 255], false) };

const waiting = new Set<() => void>();
let asked = false;

async function pixels(name: 'color' | 'relief') {
  const res = await fetch(FILES[name]);
  if (!res.ok) throw new Error(`${res.status}`);
  const bitmap = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const { width, height } = bitmap;
  // `npm run draw` hands its pixels over with the picture.
  let { data } = bitmap as ImageBitmap & { data?: Uint8ClampedArray };
  if (!data) {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const to = canvas.getContext('2d', { willReadFrequently: true })!;
    to.drawImage(bitmap, 0, 0);
    data = to.getImageData(0, 0, width, height).data;
  }
  bitmap.close();
  return { data, width };
}
async function fetchStrip(name: 'color' | 'relief') {
  const { data, width } = await pixels(name), t = strip(data, width, name === 'color'), packed = await packArray(t);
  placeSurfaces[name] = packed !== t ? packed as THREE.DataArrayTexture : letGo(t, dataCopy([t.image], async () => [(await askAgain(() => pixels(name))).data]));
}

const come = (name: 'color' | 'relief') => askAgain(() => fetchStrip(name)).catch((error) => { console.warn('[places] their surfaces did not load', error); return untilItComes(() => fetchStrip(name)); });
/** Calls `then` once the photographs have come, asking for them the first time and until they do. */
export function onPlaceSurfaces(then: () => void) {
  waiting.add(then);
  if (asked) return;
  asked = true;
  void Promise.all([come('color'), come('relief')]).then(() => { for (const f of waiting) f(); });
}
