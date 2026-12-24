import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  Fn, If, Discard, abs, attribute, cameraProjectionMatrix, clamp, dot, exp, float, floor, fract, frontFacing, fwidth, int, length, max, min, mix,
  cameraWorldMatrix, modelViewMatrix, positionGeometry, pow, select, sin, smoothstep, uniform, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { MARK_LOOK, PREMULTIPLIED, markSlots } from './hazardMarkMaterial.ts';
import { sight } from './seeThroughNode.ts';
import type { HazardMaterial, MarkUniforms } from './hazardMarkMaterial.ts';

// The monsters' marks for three's WebGPURenderer: render/hazardMarkMaterial.ts's GLSL written again as nodes, term for
// term. Only the WebGPU path imports this module (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

const hash21 = Fn(([p]: [Node<'vec2'>]) => {
  const q = fract(p.xyx.mul(0.1031)).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
});
const noise21 = Fn(([p]: [Node<'vec2'>]) => {
  const i = floor(p);
  const f0 = fract(p);
  const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
  return mix(
    mix(hash21(i), hash21(i.add(vec2(1, 0))), f.x),
    mix(hash21(i.add(vec2(0, 1))), hash21(i.add(vec2(1, 1))), f.x), f.y);
});
/** The GLSL's `rough`: value noise, two octaves. */
export const rough = Fn(([p]: [Node<'vec2'>]) => noise21(p).mul(0.65).add(noise21(p.mul(2.3).add(7.1)).mul(0.35)));

/** The marks' node material, the twin of the classic ShaderMaterial, its uniforms under the same names. */
export function createHazardMarkNodeMaterial(): HazardMaterial<MarkUniforms> {
  const marks = markSlots(), mores = markSlots();
  const uMark = uniformArray<'vec4'>(marks, 'vec4');
  const uMore = uniformArray<'vec4'>(mores, 'vec4');
  const uTime = uniform(0);
  const aCell = attribute('aCell', 'vec4');
  const slot = int(aCell.w.add(0.5));
  const vCell = varying(aCell.xyz, 'vCell');
  const vMark = varying(uMark.element(slot), 'vMark');
  const vMore = varying(uMore.element(slot), 'vMore');

  const mv = modelViewMatrix.mul(vec4(positionGeometry.add(vec3(0, aCell.z.mul(uMore.element(slot).w), 0)), 1));
  const vStep = varying(cameraWorldMatrix.mul(vec4(mv.xyz.sub(sight.xyz), 0)).xz, 'vStep');
  const vNear = varying(length(mv.xyz).div(max(length(sight.xyz), 0.001)), 'vNear');
  const clip = cameraProjectionMatrix.mul(vec4(mv.xyz.mul(0.985), 1));

  const material = new MeshBasicNodeMaterial({ ...PREMULTIPLIED, forceSinglePass: true });
  material.vertexNode = select(uMark.element(slot).w.greaterThan(0), clip, vec4(0, 0, -99999, 1));
  material.colorNode = Fn(() => {
    const reach = vMark.y;
    const fill = vMark.z;
    const flash = vMore.y;
    const out1 = length(vCell.xy).toVar();
    // Every derivative is taken here, above the branches: WGSL takes none inside one.
    const px = fwidth(out1).toVar();
    const pa = fwidth(vCell.x).toVar();
    const pb = fwidth(vCell.y).toVar();
    const n = rough(vCell.xy.mul(1.6).add(vMore.z.mul(9)).add(vec2(uTime.mul(0.22), uTime.mul(-0.16)))).toVar();
    const color = vec3(0).toVar();
    const a = float(0).toVar();
    const cover = float(0.6).toVar();
    If(vCell.z.greaterThan(0.001), () => {
      const low = float(1).sub(vCell.z);
      a.assign(low.mul(low).mul(fill.mul(0.4).add(0.34)).mul(n.mul(0.6).add(0.7)).mul(mix(1, smoothstep(0.75, 1.1, vNear), sight.w)));
      color.assign(mix(vec3(0.95, 0.03, 0.008), vec3(1, 0.17, 0.025), low.mul(fill.mul(0.5).add(0.3))).mul(1.15));
      cover.assign(0.35);
    }).ElseIf(vMark.x.greaterThan(2.5), () => {
      const d = out1.div(reach);
      const charred = float(1).sub(smoothstep(0.72, 0.98, d.add(n.sub(0.5).mul(0.5)))).toVar();
      const vein = rough(vCell.xy.mul(2.6).add(vMore.z.mul(5))).toVar();
      const glow = pow(float(1).sub(abs(vein.mul(2).sub(1))), 7).mul(sin(uTime.mul(5).add(vein.mul(20)).add(vMore.z.mul(6))).mul(0.4).add(0.6));
      const w = max(0.07, px.mul(1.5));
      const rim = float(1).sub(smoothstep(w.mul(0.6), w.mul(1.4), abs(reach.sub(w).sub(out1)))).toVar();
      color.assign(vec3(1, 0.3, 0.05).mul(glow).mul(charred).mul(2.4).add(vec3(1, 0.06, 0.012).mul(rim).mul(1.1))
        .add(vec3(1, 0.22, 0.03).mul(charred).mul(float(1).sub(d)).mul(0.35)));
      a.assign(1);
      cover.assign(max(charred.mul(0.78), rim.mul(0.85)));
    }).Else(() => {
      const rim = float(0).toVar();
      const inside = float(0).toVar();
      const behind = float(0).toVar();
      const mark = float(0).toVar();
      If(vMark.x.greaterThan(1.5), () => {
        const w = max(0.09, max(pa, pb).mul(1.5));
        rim.assign(float(1).sub(smoothstep(w.mul(0.6), w.mul(1.4), min(reach.sub(abs(vCell.y)), min(vCell.x, vMore.x.sub(vCell.x))))));
        behind.assign(vMore.x.mul(fill).sub(vCell.x));
        inside.assign(smoothstep(pa.negate(), pa, behind));
        const c = fract(vCell.x.add(abs(vCell.y).mul(0.9)).div(1.7).sub(uTime.mul(0.9)));
        mark.assign(smoothstep(0.5, 0.62, c).mul(float(1).sub(smoothstep(0.86, 0.98, c))).mul(inside.mul(0.3).add(0.16)));
      }).Else(() => {
        const w = max(0.1, px.mul(1.6));
        rim.assign(float(1).sub(smoothstep(w.mul(0.6), w.mul(1.4), reach.sub(out1))));
        behind.assign(reach.mul(fill).sub(out1));
        inside.assign(smoothstep(px.negate(), px, behind));
      });
      cover.assign(rim.mul(0.4).add(0.55));
      const edge = inside.mul(exp(max(behind, 0).mul(-2.4))).toVar();
      a.assign(max(rim.mul(0.95), mark.add(0.07).add(inside.mul(n.mul(0.2).add(0.05))).add(edge.mul(0.42))));
      If(flash.greaterThan(0), () => {
        a.assign(smoothstep(0, 0.35, n.mul(0.8).add(flash.mul(1.1)).sub(0.72)).mul(flash.mul(0.65).add(0.35)));
      });
      const hot = clamp(edge.mul(0.9).add(rim.mul(0.3)).add(flash), 0, 1);
      color.assign(mix(vec3(0.95, 0.028, 0.008), vec3(1, 0.2, 0.03), hot).mul(edge.mul(0.6).add(flash.mul(1.4)).add(0.95)));
    });
    a.assign(min(a, 1).mul(vMark.w).mul(mix(1, smoothstep(0.32, 0.74, length(vStep)), sight.w)));
    // A lens low in the grass is under the sheet, and from there it stood across the picture as a wall. (A lane's corners run the other way about.)
    const front = float(frontFacing), lane = float(abs(vMark.x.sub(MARK_LOOK.lane)).lessThan(0.5));
    If(a.lessThan(0.004).or(vCell.z.lessThan(0.001).and(abs(front.sub(lane)).greaterThan(0.5))), () => { Discard(); });
    return vec4(color.mul(a), cover.mul(a));
  })();
  material.name = 'monster marks (node)';
  return Object.assign(material, { uniforms: { uTime, uMark: { value: marks }, uMore: { value: mores } } });
}

