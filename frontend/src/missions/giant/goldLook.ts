// goldLook.ts: how a line of mending gold looks: a thin bright seam in the crack, deeper at its edges, and a soft warm light
// on the stone beside it. Its geometry carries `gold`, four numbers a corner:
// across the line (0 to 1), the seam's half width as a share of the strip's, when gold gets there (0 to 1), and whose quarter.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, abs, attribute, dot, fwidth, max, mix, mrt, pow, sin, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl';

/** What the driver writes each frame: how far each quarter has run, how bright it is, and where in its breath. */
export const goldUniforms = () => ({ front: { value: new THREE.Vector4() }, level: { value: 1 }, breath: { value: 0 } });
export type GoldUniforms = ReturnType<typeof goldUniforms>;

/** What it gives off in the seam's deep edge, in its middle, and on the stone beside it. */
const DEEP = [1, 0.47, 0.07] as const, BRIGHT = [1, 0.74, 0.25] as const, NEAR = [1, 0.48, 0.09] as const;
/** The light beside the seam; how much brighter the running front is; how little a line fades that is thinner than a pixel. */
const GLOW = 0.34, FRONT = 0.9, THIN = 0.42;
/** The crack's own dark lips, just outside the seam: without them gold is lost on a sunlit red shell. */
const LIP = 0.5;

/** Laid over the stone, not into it: it covers where the seam is and only adds where its light falls. */
const LAID = {
  transparent: true, depthWrite: false, fog: false, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -2,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
} as const;

export function goldLook(u: GoldUniforms): THREE.Material {
  const m = new MeshBasicNodeMaterial();
  Object.assign(m, LAID); m.name = 'giant gold';
  const front = uniform(u.front.value), level = uniform(1).onObjectUpdate(() => u.level.value), breath = uniform(0).onObjectUpdate(() => u.breath.value);
  const gold = attribute<'vec4'>('gold', 'vec4'), g = varying(gold.xyz, 'vGold');
  const a = step(0.17, gold.w), b = step(0.5, gold.w), c = step(0.83, gold.w), run = varying(dot(front, vec4(a.oneMinus(), a.sub(b), b.sub(c), c)), 'vFront');
  m.outputNode = Fn(() => {
    const x = abs(g.x.mul(2).sub(1)).toVar(), px = max(fwidth(g.x).mul(2), 1e-4).toVar(), past = run.sub(g.z).toVar();
    // Far off a seam is thinner than a pixel: it is drawn one pixel wide, and fainter.
    const wide = max(g.y, px.mul(0.7)).toVar(), seam = smoothstep(wide.sub(px.mul(0.55)), wide.add(px.mul(0.55)), x).oneMinus().mul(pow(g.y.div(wide), THIN)).toVar();
    const lip = smoothstep(wide, wide.mul(2.4).add(px), x).oneMinus().mul(seam.oneMinus()).mul(LIP);
    const on = smoothstep(0, 0.03, past).toVar(), ahead = on.mul(smoothstep(0.02, 0.16, past).oneMinus());
    const glow = pow(max(0, x.oneMinus()), 2.6).mul(GLOW), light = level.mul(sin(breath.sub(g.z.mul(5))).mul(0.15).add(1)).mul(ahead.mul(FRONT).add(1));
    const tone = mix(vec3(...DEEP), vec3(...BRIGHT), smoothstep(0, 1, x.div(wide)).oneMinus());
    return vec4(tone.mul(seam).add(vec3(...NEAR).mul(glow).mul(seam.oneMinus())).mul(light), seam.add(lip)).mul(on);
  })();
  // It hangs on the rock, so the temporal filter goes by the rock's own motion, normal and colour, and it takes no part in the
  // mask that would show it without its history: a line thinner than a pixel would crawl.
  m.mrtNode = mrt({ diffuseColor: vec4(0), normal: vec4(0), velocity: vec4(0) });
  return m;
}
