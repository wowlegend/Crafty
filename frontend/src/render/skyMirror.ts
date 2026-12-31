// skyMirror.ts: the hour's sky as a picture of 64 by 64, for all that shines with it (render/skyLightNode.ts). Every lit point asked skyDomeNodeMaterial.ts's
// `skyGradientNode` for the sky in one direction, a hundred steps of arithmetic: 4 of the 53 ms of a laptop's night. It changes with the hour alone, so it is
// worked out here, on the page, when it has: a third of a millisecond, a few times a second at most.
import { ClampToEdgeWrapping, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, Vector3, Vector4 } from 'three';
import { abs, texture, vec2 } from 'three/tsl';
import type { Vec3 } from '../types/nodes.ts';
import { skyUniforms as u } from './skyDomeNodeMaterial.ts';

const SIDE = 64;
/** The upper half of an octahedron laid flat: the zenith is in the middle and the horizon runs round the edge. */
const ways = Float32Array.from({ length: SIDE * SIDE * 3 }, (_, i) => {
  const at = Math.floor(i / 3), a = ((at % SIDE) / (SIDE - 1)) * 2 - 1, b = (Math.floor(at / SIDE) / (SIDE - 1)) * 2 - 1, x = (a + b) / 2, z = (a - b) / 2, y = 1 - Math.abs(x) - Math.abs(z);
  return [x, y, z][i % 3]! / Math.hypot(x, y, z);
});
const picture = new DataTexture(new Uint16Array(SIDE * SIDE * 4), SIDE, SIDE, RGBAFormat, HalfFloatType);
Object.assign(picture, { name: 'sky mirror', minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, generateMipmaps: false });

const smooth = (from: number, to: number, x: number) => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
const TINTS = ['horizonColor', 'near0', 'near1', 'near2', 'far1', 'far2', 'midColor', 'topColor', 'gapColor'] as const;
const lay = (out: number[]) => {
  let i = 0;
  for (const name of TINTS) { const { r, g, b } = u[name].value as unknown as Color; out[i++] = r; out[i++] = g; out[i++] = b; }
  const sun = u.sunDir.value as Vector3, gap = u.gap.value as Vector4;
  const long = Math.hypot(sun.x, sun.y, sun.z) || 1, level = Math.hypot(sun.x + 1e-5, sun.z) || 1;
  out[i++] = sun.x / level; out[i++] = sun.z / level; out[i++] = sun.y / long; out[i++] = gap.x; out[i++] = gap.y; out[i++] = gap.z;
  return out;
};
let drawn: number[] = [], now: number[] = [];
const col = [0, 0, 0];
const toward = (at: number, k: number) => { for (let c = 0; c < 3; c++) col[c]! += (drawn[at + c]! - col[c]!) * k; };

/** Works it out anew where the hour has moved on by what an eye could tell. The same steps as `skyGradientNode`, whose twin it is. */
export function skyMirrorKeepsUp() {
  lay(now);
  if (drawn.length && now.every((v, i) => Math.abs(v - drawn[i]!) < 0.004)) return;
  [drawn, now] = [now, drawn];
  const out = picture.image.data as Uint16Array, S = TINTS.length * 3, high = 1 - smooth(0.3, 0.75, drawn[S + 2]!) * 0.7, gap = drawn[S + 5]!;
  for (let i = 0; i < SIDE * SIDE; i++) {
    const x = ways[i * 3]!, h = ways[i * 3 + 1]!, z = ways[i * 3 + 2]!, level = Math.hypot(x + 1e-5, z) || 1, dx = (x + 1e-5) / level, dz = z / level;
    const near = smooth(0.35, 1, (dx * drawn[S]! + dz * drawn[S + 1]!) * 0.5 + 0.5) * high, through = gap ? smooth(0.45, 0.97, (dx * drawn[S + 3]! + dz * drawn[S + 4]!) * 0.5 + 0.5) * gap : 0;
    col[0] = drawn[0]!; col[1] = drawn[1]!; col[2] = drawn[2]!;
    toward(3, near * 0.85);
    toward(24, through * 0.8);
    const band = (far: number, close: number, k: number) => { for (let c = 0; c < 3; c++) { const v = drawn[far + c]! + (drawn[close + c]! - drawn[far + c]!) * near; col[c]! += (v - col[c]!) * k; } };
    band(12, 6, smooth(0, 0.12, h));
    band(15, 9, smooth(0.07, 0.3, h));
    toward(18, smooth(0.2, 0.52, h));
    toward(21, smooth(0.34, 0.95, h));
    if (through) {
      const k = through * (1 - smooth(0.16, 0.42, h)), up = smooth(0.03, 0.2, h);
      col[0]! += (drawn[24]! * (1.18 + (0.62 - 1.18) * up) - col[0]!) * k;
      col[1]! += (drawn[25]! * (1.08 + (0.86 - 1.08) * up) - col[1]!) * k;
      col[2]! += (drawn[26]! * 0.94 - col[2]!) * k;
    }
    for (let c = 0; c < 3; c++) out[i * 4 + c] = DataUtils.toHalfFloat(col[c]!);
    out[i * 4 + 3] = 15360; // 1
  }
  picture.needsUpdate = true;
}

/** The sky's colour toward `way`, of any length and not under the horizon. */
export const skyMirrorNode = (way: Vec3) => {
  const a = abs(way), flat = way.xz.div(a.x.add(a.y).add(a.z));
  return texture(picture, vec2(flat.x.add(flat.y), flat.x.sub(flat.y)).mul((SIDE - 1) / SIDE / 2).add(0.5)).level(0).rgb;
};
