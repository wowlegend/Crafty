// goldNode.ts: goldLook.ts written as nodes for three's WebGPURenderer. Only the WebGPU path imports this file, so three's
// node build stays out of the boot chunk.
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, abs, attribute, dot, fwidth, max, mix, mrt, pow, sin, smoothstep, step, uniform, varying, vec3, vec4 } from 'three/tsl';
import type { Material } from 'three';
import { BRIGHT, DEEP, FRONT, GLOW, LAID, LIP, NEAR, THIN, type GoldUniforms } from './goldLook.ts';

export function goldNode(u: GoldUniforms): Material {
  const m = new MeshBasicNodeMaterial();
  Object.assign(m, LAID); m.name = 'giant gold (node)';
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
