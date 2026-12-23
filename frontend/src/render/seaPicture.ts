// seaPicture.ts — the small things on the sea's face, as one picture that tiles: the slopes of its ripples in red and green
// (render/oceanLook.js bends the light with them) and the lace of its foam in blue. Drawn once, by numbers.
import * as THREE from 'three';

const S = 128;
const hash = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

/** Slopes of a sum of small waves with a whole number of crests to the tile, so its edges meet. */
function ripples(out: Float32Array) {
  const waves = [];
  for (let i = 0; i < 26; i++) {
    const a = hash(i, 5) * Math.PI * 2, r = 2 + 17 * hash(i, 6) ** 1.4;
    const kx = Math.round(Math.cos(a) * r), ky = Math.round(Math.sin(a) * r);
    if (kx || ky) waves.push({ kx, ky, p: hash(i, 7) * Math.PI * 2, amp: 1 / Math.hypot(kx, ky) ** 0.55 });
  }
  let top = 0;
  const sx = new Float32Array(S), cx = new Float32Array(S);
  for (const w of waves) {
    const n = Math.hypot(w.kx, w.ky), step = (Math.PI * 2) / S;
    for (let x = 0; x < S; x++) { sx[x] = Math.sin(w.kx * x * step + w.p); cx[x] = Math.cos(w.kx * x * step + w.p); }
    for (let y = 0; y < S; y++) {
      const sy = Math.sin(w.ky * y * step), cy = Math.cos(w.ky * y * step);
      for (let x = 0; x < S; x++) {
        // Sharp crests and flat troughs: a wave's slope bunched toward its top.
        const c = (cx[x] * cy - sx[x] * sy) * (1 + 0.6 * (sx[x] * cy + cx[x] * sy)) * w.amp / n, i = (y * S + x) * 2;
        out[i] += c * w.kx; out[i + 1] += c * w.ky;
      }
    }
  }
  for (const v of out) top = Math.max(top, Math.abs(v));
  return top;
}

const CELLS = 9, CELL = S / CELLS;
const MIDDLES = Array.from({ length: CELLS * CELLS }, (_, k) => [0.1 + 0.8 * hash(k, 1), 0.1 + 0.8 * hash(k, 2)] as const);
/** Torn lace: bright where two of the scattered middles (one to a cell) are equally near, in lumps. */
function lace(x: number, y: number) {
  const ci = Math.floor(x / CELL), cj = Math.floor(y / CELL);
  let a = 1e9, b = 1e9;
  for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
    const k = ((j + CELLS) % CELLS) * CELLS + ((i + CELLS) % CELLS);
    const dx = x - (i + MIDDLES[k][0]) * CELL, dy = y - (j + MIDDLES[k][1]) * CELL, d = dx * dx + dy * dy;
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return Math.max(0, Math.min(1, 1.2 - (Math.sqrt(b) - Math.sqrt(a)) / 4.5));
}

let made: THREE.DataTexture | null = null;
/** The picture: made on the first ask, kept for the page's life. */
export function seaPicture() {
  if (made) return made;
  const slopes = new Float32Array(S * S * 2), top = ripples(slopes);
  const px = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, j = (y * S + x) * 2;
    px[i] = 127.5 + 127 * (slopes[j] / top);
    px[i + 1] = 127.5 + 127 * (slopes[j + 1] / top);
    px[i + 2] = 255 * lace(x, y) ** 1.6;
    px[i + 3] = 255;
  }
  made = new THREE.DataTexture(px, S, S);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = THREE.LinearFilter;
  made.minFilter = THREE.LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}
