// fxArt.ts — the pictures the giant's fight is drawn with, painted once (giantSheet.ts): one sheet of them, white in what light
// they take and clear where they end, so a corner's colour tints them. Sand clouds, plumes, grains, water, the glow of
// crystal, and the marks that warn of a blow.
import * as THREE from 'three';
import { workOf } from '../halls/quarry.ts';
import { ACROSS, CELL_PX, DOWN, HIGH, WIDE, type Cell } from './giantSheet.ts';

export { CELL, type Cell } from './giantSheet.ts';
const CORNERS: ReadonlyArray<readonly [number, number]> = Array.from({ length: ACROSS * DOWN }, (_, c) => [((c % ACROSS) * CELL_PX + 1.5) / WIDE, (Math.floor(c / ACROSS) * CELL_PX + 1.5) / HIGH]);
/** A cell's corner on the sheet, and its size, a texel and a half in from its edges. */
export const cellAt = (c: Cell): readonly [number, number] => CORNERS[c]!;
export const CELL_U = (CELL_PX - 3) / WIDE, CELL_V = (CELL_PX - 3) / HIGH;

/** `g`, whose own picture is the unit square, with that square laid on cell `c`. */
export function onCell(g: THREE.BufferGeometry, c: Cell): THREE.BufferGeometry {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute, [u, v] = cellAt(c);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * CELL_U, v + uv.getY(i) * CELL_V);
  return g;
}

let sheet: THREE.DataTexture | null = null;
/** The sheet itself, one for the page: it shows nothing until a worker has painted it, a fifth of a second's work. */
export function fightSheet(): THREE.DataTexture {
  if (sheet) return sheet;
  sheet = new THREE.DataTexture(new Uint8Array(WIDE * HIGH * 4), WIDE, HIGH, THREE.RGBAFormat, THREE.UnsignedByteType);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true; sheet.anisotropy = 4; sheet.needsUpdate = true;
  const shown = sheet;
  void workOf('giantSheet').then((px) => { shown.image.data = px; shown.needsUpdate = true; });
  return sheet;
}
