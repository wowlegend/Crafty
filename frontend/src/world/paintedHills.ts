import { clamp, dot, float, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { cloths } from './farLandMaps.js';
import { hexLinear } from './farPalette.js';

// Painted hills. A mesa land was one brown from its foot to its rim. It is cut through an old sea floor now: brick, ochre, cream, rose and mauve
// lie on each other in beds a few metres thick, all tipped the same way, so every slope and gully shows them as slanting stripes and a hill reads
// from the horizon. The near ground (groundLook.ts) and the far land (farGround.ts) read the same beds at the same place.

// three's node types cannot follow a graph this size.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How many metres of beds go by before they come again, and how they are tipped: metres they climb for each metre east and south. */
const DEEP = 34, TIP = [0.17, -0.11] as const;
const c3 = (hex: string): N => vec3(...hexLinear(hex));

const across = (v: N): N => v.y.add(dot(v.xz, vec2(...TIP)));
/** The bed at world `p`, linear; `dx` and `dy` are p's change to the next points of the picture, so it may be asked inside an If. The beds are a line
 *  through the painter's cloth, which every ground already holds: a picture of their own is one more than a card must take. */
export function bedAt(p: N, dx: N, dy: N): N {
  const fold: N = texture(cloths.cloth, p.xz.div(330)).level(0), t = across(p).add(fold.r.sub(0.5).mul(34)).add(fold.a.sub(0.5).mul(9));
  const s: N = (texture(cloths.cloth, vec2(t.div(DEEP), 0.37)) as N).grad(vec2(across(dx).div(DEEP), 0), vec2(across(dy).div(DEEP), 0)).toVar();
  const bed = mix(c3('#C45A38'), c3('#E8A864'), smoothstep(0.45, 0.53, s.r)).toVar();
  bed.assign(mix(bed, c3('#B28A98'), smoothstep(0.36, 0.33, s.r)));
  bed.assign(mix(bed, c3('#9E5350'), smoothstep(0.38, 0.35, s.a)));
  bed.assign(mix(bed, c3('#F7E5BF'), smoothstep(0.6, 0.63, s.a)));
  return bed.mul(mix(float(0.9), float(1.08), smoothstep(0.35, 0.65, s.b))); // thin partings: a bed was laid down a season at a time
}

/** `c`, the land's plain colour, as painted as `red` (how much of a mesa it is) and its `slope` have it: on the level, dust has blown over the beds. */
export const painted = (c: N, bed: N, red: N, slope: N): N => mix(c, bed, clamp(red, 0, 1).mul(mix(float(0.42), float(0.92), smoothstep(0.015, 0.1, slope))));
/** How much of a mesa a far point is, by how arid its land is (farPalette.ts: a desert is 0.8). */
export const mesaBy = (arid: N): N => smoothstep(0.86, 0.98, arid);
