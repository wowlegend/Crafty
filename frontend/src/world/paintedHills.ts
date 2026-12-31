import { clamp, dot, float, length, mix, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { cloths } from './farLandMaps.js';
import { hexLinear } from './farPalette.js';

// Painted hills. A mesa land was one brown from its foot to its rim. It is cut through an old sea floor now: brick, ochre, cream, rose and mauve
// lie on each other in beds a few metres thick, all tipped the same way, so every slope and gully shows them as slanting stripes and a hill reads
// from the horizon. The near ground (groundLook.ts) and the far land (farGround.ts) read the same beds at the same place.

// three's node types cannot follow a graph this size.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How many metres of beds go by before they come again, great ones and thin ones; how large the scraps are that rain tears of them; and how they are tipped: metres they climb for each metre east and south. */
const DEEP = 34, THIN = 7.3, TORN = 11, TIP = [0.17, -0.11] as const;
const c3 = (hex: string): N => vec3(...hexLinear(hex));

const across = (v: N): N => v.y.add(dot(v.xz, vec2(...TIP)));
/** How the beds are folded, in metres. Sums and not a picture: a picture's steps, a hand high here, are strides wide where a bed runs out over a gentle slope, and it lay there in squares like a quilt. */
const folds = (x: N, z: N): N => sin(x.mul(0.017).add(sin(z.mul(0.011).add(1)).mul(1.6))).mul(6).add(sin(z.mul(0.023).add(sin(x.mul(0.019)).mul(1.4))).mul(4.5)).add(sin(x.add(z).mul(0.043).add(sin(x.sub(z).mul(0.031)).mul(1.2))).mul(1.5));
/** The bed at world `p`, linear; `dx` and `dy` are p's change to the next points of the picture, so it may be asked inside an If; `n` the way the ground faces. The beds are a line
 *  through the painter's cloth, which every ground already holds: a picture of their own is one more than a card must take. */
export function bedAt(p: N, n: N, dx: N, dy: N): N {
  const torn: N = (texture(cloths.cloth, p.xz.div(TORN)) as N).grad(dx.xz.div(TORN), dy.xz.div(TORN));
  // Rain runs down them, so no border is a clean line: it is torn by a step or so, on a gentle slope as on a steep one. How fast one goes through the beds there:
  const steep = length(n.xz.div(n.y.max(0.2)).sub(vec2(...TIP))).min(1.2).toVar();
  const t = across(p).add(folds(p.x, p.z)).add(torn.r.sub(0.5).mul(1.7).add(torn.a.sub(0.5).mul(0.7)).mul(steep)).toVar();
  const line = (deep: number, row: number): N => (texture(cloths.cloth, vec2(t.div(deep), row)) as N).grad(vec2(across(dx).div(deep), 0), vec2(across(dy).div(deep), 0));
  const s: N = line(DEEP, 0.37).toVar(), thin: N = line(THIN, 0.71).toVar();
  const bed = mix(c3('#C04A2A'), c3('#EBA24E'), smoothstep(0.45, 0.53, s.r)).toVar();
  bed.assign(mix(bed, c3('#C78F92'), smoothstep(0.36, 0.33, s.r)));
  bed.assign(mix(bed, c3('#93403C'), smoothstep(0.38, 0.35, s.a)));
  bed.assign(mix(bed, c3('#FBE6BC'), smoothstep(0.6, 0.63, s.a)));
  // Between the great beds thin ones: ash, pale, and here and there a black line where a wood lies buried. On level ground each would be a stain metres wide.
  const cut = smoothstep(0.12, 0.42, steep);
  bed.assign(mix(bed, c3('#FFEBC8'), smoothstep(0.53, 0.63, thin.a).mul(cut).mul(0.5)));
  bed.assign(mix(bed, c3('#5A2A2C'), smoothstep(0.43, 0.35, thin.r).mul(cut).mul(0.45)));
  return bed.mul(mix(float(0.86), float(1.1), smoothstep(0.35, 0.65, s.b))); // a bed was laid down a season at a time
}

/** `c`, the land's plain colour, as painted as `red` (how much of a mesa it is) and its `slope` have it: on the level, dust has blown over the beds. */
export const painted = (c: N, bed: N, red: N, slope: N): N => mix(c, bed, clamp(red, 0, 1).mul(mix(float(0.42), float(0.92), smoothstep(0.015, 0.1, slope))));
/** How much of a mesa a far point is, by how arid its land is (farPalette.ts: a desert is 0.8). */
export const mesaBy = (arid: N): N => smoothstep(0.86, 0.98, arid);
