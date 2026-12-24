// grain.ts: the noise every flame, ring and puff is torn by (powers/fx, the monsters' fire), worked out once and kept in a picture. Worked out for each
// dot on the screen it was two dozen sines a dot, for as many layers of flame as lie over it: most of what a great fight's powers cost the card.
import * as THREE from 'three';

const SIDE = 256;
/** How many of the noise's own steps the picture holds before it repeats. */
export const SPAN = 32;

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth noise 0 to 1 that repeats every `n` steps. */
function smooth(x: number, y: number, n: number, salt: number) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const at = (a: number, b: number) => hash((a % n) + salt, (b % n) + salt * 1.7);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

let made: THREE.DataTexture | null = null;
/** Red: one layer of noise. Green: three of them, each finer and fainter. Both by a place over `SPAN`. */
export function grain(): THREE.DataTexture {
  if (made) return made;
  const data = new Uint8Array(SIDE * SIDE * 4);
  for (let j = 0, k = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++, k += 4) {
    const x = ((i + 0.5) / SIDE) * SPAN, y = ((j + 0.5) / SIDE) * SPAN, one = smooth(x, y, SPAN, 0);
    data[k] = one * 255;
    data[k + 1] = (one * 0.55 + smooth(x * 2, y * 2, SPAN * 2, 7) * 0.3 + smooth(x * 4, y * 4, SPAN * 4, 3) * 0.15) * 255;
    data[k + 3] = 255;
  }
  made = new THREE.DataTexture(data, SIDE, SIDE, THREE.RGBAFormat);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = made.minFilter = THREE.LinearFilter;
  made.generateMipmaps = false;
  made.needsUpdate = true;
  return made;
}
