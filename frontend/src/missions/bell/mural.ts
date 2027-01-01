// mural.ts: the mosaic on the sanctum's wall: an island at sunrise, and the crab it is the back of, asleep under the sea. Little stones of glass and gold, each
// of one colour, set a hair out of true so that they glint by turns, and here and there one has fallen out.
import { Fn, If, abs, atan, clamp, dFdx, dFdy, float, floor, fract, length, max, min, mix, positionGeometry, select, sin, smoothstep, step, transformNormalToView, normalize, vec2, vec3, vec4 } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { mirroredSky } from '../../render/surface.ts';

// three's node types cannot follow a graph this size.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** A stone's width in metres, and where the sea's face lies on the wall. */
const STONE = 0.082, SEA = 2.4;
const hash = (p: N, k: number): N => fract(sin(p.x.mul(127.1).add(p.y.mul(311.7)).add(k * 17.3)).mul(43758.5453));
const oval = (p: N, x: number, y: number, w: number, h: number): N => length(vec2(p.x.sub(x).div(w), p.y.sub(y).div(h))).sub(1).mul(Math.min(w, h));
/** How far `p` is from a limb of `r` metres that goes from a to b. */
const limb = (p: N, [ax, ay]: readonly [number, number], [bx, by]: readonly [number, number], r: number): N => {
  const d = [bx - ax, by - ay] as const, t = clamp(p.x.sub(ax).mul(d[0]).add(p.y.sub(ay).mul(d[1])).div(d[0] * d[0] + d[1] * d[1]), 0, 1);
  return length(vec2(p.x.sub(ax).sub(t.mul(d[0])), p.y.sub(ay).sub(t.mul(d[1])))).sub(r);
};
const LEGS = [[[1.1, 1.35], [1.75, 1.05], [1.6, 0.62]], [[1.7, 1.4], [2.45, 1.15], [2.35, 0.62]], [[0.5, 1.3], [1.0, 0.95], [0.85, 0.6]]] as const;

/** The picture at `p`, in metres from the middle of its foot: a colour, and how much of it is gold. */
const picture = Fn(([p, own]: N[]): N => {
  const c = vec3(0).toVar(), gold = float(0).toVar(), ax: N = abs(p.x).toVar();
  const lay = (d: N, colour: N, metal: number | N = 0) => { const on = step(d, 0); c.assign(mix(c, colour, on)); gold.assign(mix(gold, float(metal), on)); };
  // The sky: a sun behind the island that sends out rays, gold into rose into the blue of the night that goes, with its last stars.
  const from: N = p.sub(vec2(0, 3.15)), far: N = length(from).toVar(), ray: N = smoothstep(0.1, 0.35, sin(atan(from.y, from.x).mul(26)));
  const sky: N = mix(mix(vec3(0.98, 0.62, 0.2), vec3(0.72, 0.24, 0.24), smoothstep(1.3, 2.6, far)), vec3(0.045, 0.13, 0.36), smoothstep(2.3, 3.9, far.add(own.sub(0.5).mul(0.5))));
  c.assign(mix(sky, sky.mul(1.35).add(vec3(0.05, 0.03, 0)), ray.mul(smoothstep(4.2, 2, far))));
  gold.assign(ray.mul(smoothstep(3.6, 1.9, far)).mul(0.8));
  lay(select(own.greaterThan(0.985).and(far.greaterThan(2.9)), float(-1), float(1)), vec3(1, 0.82, 0.45), 1);
  lay(far.sub(1.62), vec3(1, 0.78, 0.32), 1);
  // The island: a shoulder on each side, cliffs below and green above, a white tower on its top.
  const ragged: N = sin(p.x.mul(7.3)).mul(0.07).add(sin(p.x.mul(17.1)).mul(0.035)), isle: N = min(oval(p, 0, 2.2, 1.55, 1.95), min(oval(p, -1.5, 2.2, 1.15, 0.95), oval(p, 1.55, 2.2, 1.3, 0.75))).add(ragged).toVar();
  lay(isle, mix(vec3(0.4, 0.25, 0.14), vec3(0.72, 0.52, 0.3), own));
  lay(max(isle.add(0.05), float(2.95).sub(p.y).add(ragged.mul(3)).sub(ax.mul(0.18))), mix(vec3(0.05, 0.22, 0.09), vec3(0.2, 0.46, 0.13), own));
  lay(max(ax.sub(0.13), max(p.y.sub(4.72), float(3.9).sub(p.y))), vec3(0.95, 0.88, 0.72)); lay(max(ax.add(p.y.sub(4.72)).sub(0.21), float(4.72).sub(p.y)), vec3(0.75, 0.13, 0.08));
  // The sea, in bands that go down into the dark.
  If(p.y.lessThan(sin(p.x.mul(5.2)).mul(0.055).add(SEA)), () => {
    const deep: N = float(SEA).sub(p.y).toVar(), band: N = sin(p.y.mul(21).add(sin(p.x.mul(3.1)).mul(1.3)));
    c.assign(mix(mix(vec3(0.1, 0.5, 0.52), vec3(0.03, 0.2, 0.38), smoothstep(0.1, 1, deep)), vec3(0.015, 0.06, 0.17), smoothstep(0.8, 2, deep)).mul(band.mul(0.16).add(1)));
    gold.assign(0);
    lay(deep.sub(sin(p.x.mul(5.2)).mul(-0.055)).sub(0.09), vec3(0.95, 0.92, 0.8), 0.3);
    // And the one that carries it.
    const q: N = vec2(ax, p.y), shell: N = min(oval(q, 0, 1.72, 2.75, 0.56), oval(q, 0, 2.05, 1.9, 0.55)).toVar(), skin: N = mix(vec3(0.5, 0.14, 0.07), vec3(0.8, 0.3, 0.12), own);
    for (const [a, b, e] of LEGS) lay(min(limb(q, a, b, 0.11), limb(q, b, e, 0.075)), skin.mul(0.8));
    lay(limb(q, [2.3, 1.55], [3.2, 1.5], 0.13), skin);
    lay(max(oval(q, 3.5, 1.5, 0.52, 0.4), float(0.07).sub(abs(q.y.sub(1.62).sub(q.x.sub(3.3).mul(0.25)))).mul(step(3.45, q.x))), skin.mul(1.15));
    lay(shell, mix(skin, vec3(0.28, 0.09, 0.07), smoothstep(-0.05, -0.5, shell).mul(0.7)));
    lay(max(shell, abs(shell.add(0.16)).sub(0.045)), vec3(1, 0.7, 0.28), 1);
    // One eye is shut; the other is the light that hangs before this wall (scene.tsx).
    lay(oval(p, 1.5, 1.6, 0.52, 0.28), vec3(0.1, 0.03, 0.03)); lay(max(oval(p, -1.5, 1.66, 0.45, 0.2), abs(p.y.sub(1.6).sub(p.x.add(1.5).mul(p.x.add(1.5)).mul(0.35))).sub(0.05)), vec3(0.1, 0.03, 0.03));
  });
  return vec4(c, gold);
});

/** The size of the picture, and the height of its middle over its foot. */
export const MURAL = { wide: 8.6, tall: 5.4, middle: 3.1 } as const;
let made: MeshStandardNodeMaterial | null = null;
/** For a plane of that size. */
export function muralLook(): MeshStandardNodeMaterial {
  if (made) return made;
  const m = made = new MeshStandardNodeMaterial({ envMap: mirroredSky, envMapIntensity: 1.1 });
  m.name = 'mosaic';
  const at: N = positionGeometry.xy.add(vec2(0, MURAL.middle)), cell: N = at.div(STONE), id: N = floor(cell).toVar(), own: N = hash(id, 1).toVar(), other: N = hash(id, 2), off: N = fract(cell).sub(0.5).add(vec2(other.sub(0.5), own.sub(0.5)).mul(0.12)).toVar();
  const seen: N = (picture as N)(id.add(0.5).mul(STONE), own).toVar(), wide: N = max(length(dFdx(cell)), length(dFdy(cell)));
  // Far off the joints are too thin to see: what is left of them is a little less light.
  const joint: N = smoothstep(0.4, 0.47, max(abs(off.x), abs(off.y)).add(own.mul(0.03))), lost: N = step(0.994, hash(id, 3)), bed: N = max(mix(joint, float(0.2), smoothstep(0.35, 0.9, wide)), lost).toVar();
  const gold: N = seen.w.mul(bed.oneMinus()).toVar(), tone: N = seen.xyz.mul(seen.xyz.mul(0.55).add(0.4)).mul(own.mul(0.4).add(0.8)); // colour as deep as glass has it
  m.colorNode = mix(tone, vec3(0.11, 0.1, 0.085), bed);
  m.metalnessNode = gold.mul(0.85);
  m.roughnessNode = mix(mix(float(0.3), 0.22, gold), 0.95, bed);
  m.normalNode = transformNormalToView(normalize(vec3(hash(id, 4).sub(0.5).mul(0.3), hash(id, 5).sub(0.5).mul(0.3), 1)));
  // The room is dark, and glass and gold keep what light there is.
  m.emissiveNode = tone.mul(bed.oneMinus()).mul(mix(float(0.16), 0.3, gold));
  return m;
}
