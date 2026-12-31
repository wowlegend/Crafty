// herdRelief.ts: what stands out of a beast's skin and what lies in it (herdFlesh.ts), as one sees it on a horse that shines in the sun: the blade of the shoulder and the hollow behind it,
// the hip, the haunch and the line down it, the forearm, the cheek and the socket of the eye.
import type { Breed } from '../world/herds.ts';
import type { Relief } from './herdFlesh.ts';

type At = readonly [y: number, z: number];
/** Where things are on this breed: heights of its barrel and of its legs, a place on its head (how far down the nose, how far in from the brow), and one on its neck (how far up it, how far toward the crest). */
interface Places { Y: (y: number) => number; L: (y: number) => number; head: (f: number, d: number) => At; neck: (u: number, above: number) => At }

export function reliefOf(breed: Breed, { Y, L, head, neck }: Places): Relief[] {
  const much = breed === 'horse' ? 1 : breed === 'caribou' ? 0.5 : 0.8;
  const spot = ([y, z]: At, out: number, wide: number): Relief => [y, z, out * much, wide], line = ([y, z]: At, [y1, z1]: At, out: number, wide: number): Relief => [y, z, out * much, wide, y1, z1];
  return [
    line([Y(1.1), 0.24], [Y(0.9), 0.43], 0.013, 0.055), line([Y(1.08), 0.13], [Y(0.84), 0.2], -0.013, 0.034), spot([Y(0.87), 0.27], 0.016, 0.07), line([Y(0.82), 0.47], [Y(0.96), 0.52], 0.01, 0.045),
    line([L(0.8), 0.33], [L(0.68), 0.34], 0.007, 0.045), spot([L(0.475), 0.35], 0.004, 0.022),
    spot([Y(1.02), -0.27], -0.014, 0.055), spot([Y(1.085), -0.34], 0.013, 0.032), spot([Y(1.04), -0.47], 0.016, 0.085), line([Y(1.07), -0.6], [L(0.74), -0.52], -0.009, 0.02), line([L(0.98), -0.36], [L(0.8), -0.33], 0.012, 0.05),
    spot([L(0.8), -0.29], 0.01, 0.035), line([L(0.7), -0.44], [L(0.6), -0.5], 0.006, 0.035), line([L(0.62), -0.55], [L(0.53), -0.585], -0.006, 0.014),
    ...[-0.16, -0.09, -0.02, 0.05].map((z) => line([Y(1.0), z - 0.02], [Y(0.83), z + 0.01], -0.0032, 0.014)),
    line(neck(0.1, -0.09), neck(0.8, -0.045), -0.01, 0.02), line(neck(0.15, 0.03), neck(0.7, 0.03), 0.006, 0.05),
    spot(head(0.085, 0.045), 0.009, 0.05), line(head(0.15, 0.06), head(0.25, 0.115), 0.004, 0.011), spot(head(0.095, 0.008), 0.007, 0.022), line(head(0.2, 0.1), head(0.3, 0.165), -0.005, 0.014),
    spot(head(0.35, 0.175), 0.006, 0.02), spot(head(0.362, 0.178), -0.011, 0.009), line(head(0.355, 0.215), head(0.385, 0.215), -0.004, 0.006),
  ];
}
