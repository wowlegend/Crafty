// placeSurfaces.ts: the photographs the built places wear (scripts/art/bake-place-surfaces.py), ten layers in two array
// textures. One plain texel a layer stands in until they have come, so a house is its painted colours first.
import * as THREE from 'three';
import { askAgain, untilItComes } from '../utils/askAgain.ts';
import { dataCopy, letGo } from './letGo.ts';
import { keptArray, packArray } from './packPictures.ts';
import { picturePixels } from './picturePixels.ts';
import color from './surfaces/places.color.avif?url';
import relief from './surfaces/places.relief.avif?url';
import reliefSmall from './surfaces/places.relief.small.avif?url';
import { SMALL } from './small.ts';

const LAYERS = 10;
const FILES = { color, relief: SMALL ? reliefSmall : relief };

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

const pixels = (name: 'color' | 'relief') => picturePixels(FILES[name]);
async function fetchStrip(name: 'color' | 'relief') {
  const kept = await keptArray(FILES[name], strip(new Uint8Array(0), 4, name === 'color'));
  if (kept) { placeSurfaces[name] = kept as THREE.DataArrayTexture; return; }
  const { data, width } = await pixels(name), t = strip(data, width, name === 'color'), packed = await packArray(t, FILES[name]);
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
