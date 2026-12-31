// mendedGoldNode.ts: the gold in the cracks (mendedGold.ts says what it means and how a mesh wears it), as nodes over
// whatever a material already is. Only render/webgpuRenderer.ts's modules import it.
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, If, abs, clamp, dFdx, dFdy, exp, float, length, materialColor, materialEmissive, materialMetalness, materialRoughness, max, mix, modelScale, positionGeometry, sin, smoothstep, texture3D, time, uniform, varying, vec3, vec4 } from 'three/tsl';
import * as THREE from 'three';
import { CRACK_BLUNT, CRACK_REACH, CRACK_TILE, crackField, mendOf } from './mendedGold.ts';
import { sunDirRef } from './mood.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's Fn arguments have no useful type */
type N = any;

/** Half a seam's width, metres. */
const HALF = 0.012;
const sunUp: N = uniform(1).onFrameUpdate(() => sunDirRef.current.y);

/** Put the gold over a material's own colour, light, roughness and metal. `where` (0..1) keeps it to part of a shape;
 *  `size` is how many times a boulder's cracks a great monument's are, and
 *  `much` how much of its length each crack is open. */
export function wearGold(m: MeshStandardNodeMaterial, { at = varying(vec3(positionGeometry.mul(modelScale))) as N, up = varying(positionGeometry.y) as N, where = float(1) as N, size = 1, much = 1 } = {}) {
  const mend: N = uniform(new THREE.Vector3(-1, 0, 1)).onObjectUpdate(({ object }: N, self: N) => mendOf(object, self.value));
  // x gold, y the dark of a crack with none, z the light in the seam, w the light on the stone.
  const seams: N = Fn(() => {
    const out = vec4(0).toVar();
    const px = max(length(dFdx(at)), length(dFdy(at))).toVar();
    If(mend.x.greaterThan(-0.5), () => {
      const field: N = (texture3D(crackField(), at.div(CRACK_TILE * size)) as N).level(0).toVar();
      const d = max(field.r.mul(CRACK_REACH * size).sub(CRACK_BLUNT * size), 0).toVar(), rough = field.g;
      const h = clamp(up.sub(mend.y).div(mend.z.sub(mend.y)), 0, 1).mul(0.72).add(rough.mul(0.28));
      const run = mend.x.mul(1.12).sub(h).toVar();
      const here = smoothstep(0, 0.05, run).toVar();
      // Where the surface runs along a crack and not across it, a seam would swell to a pool: on a great shrine asleep those were black shapes as wide as a hand is long.
      const across = clamp(max(abs(dFdx(d)), abs(dFdy(d))).div(px), 0, 1);
      const half = float(HALF * size).mul(rough.mul(1.1).add(0.5)).mul(across.mul(0.9).add(0.1)).mul(much < 1 ? smoothstep(0.62 - much * 0.4, 0.78 - much * 0.4, rough) : 1).add(1e-5).toVar();
      const line = (w: N) => smoothstep(w.add(px.mul(0.75)), max(w.sub(px.mul(0.75)), 0), d).mul(clamp(w.mul(2).div(px), 0, 1));
      // The front of the rising gold burns.
      const front = smoothstep(0.16, 0.02, run).mul(smoothstep(1, 0.96, mend.x)).mul(1.6).add(1);
      const breath = sin(time.mul(1.25).add(at.x)).mul(0.13).add(1);
      const light = front.mul(breath);
      out.x.assign(line(half).mul(here));
      out.y.assign(line(half.mul(0.35)).mul(float(1).sub(here)));
      out.z.assign(clamp(float(1).sub(d.div(half)), 0, 1).mul(light));
      out.w.assign(exp(d.div(-0.035 * size)).mul(here).mul(clamp(half.div(HALF * size * 0.5), 0, 1)).mul(light));
    });
    return out.mul(where);
  })().toVar();
  const base: N = ((m.colorNode ?? materialColor) as N).rgb ?? m.colorNode;
  const day = smoothstep(-0.05, 0.3, sunUp);
  const gold = vec3(1, 0.66, 0.24);
  m.colorNode = mix(base, gold, seams.x).mul(float(1).sub(seams.y.mul(0.8))) as N;
  const own = mix(vec3(0.8, 0.4, 0.09), vec3(1.15, 0.8, 0.38), seams.z).mul(mix(float(0.8), float(1.1), day));
  m.emissiveNode = ((m.emissiveNode ?? materialEmissive) as N).add(own.mul(seams.x)).add(base.mul(vec3(1, 0.5, 0.14)).mul(seams.w).mul(float(1).sub(seams.x)).mul(mix(float(0.5), float(0.75), day))) as N;
  m.roughnessNode = mix((m.roughnessNode ?? materialRoughness) as N, float(0.42), seams.x) as N;
  m.metalnessNode = mix((m.metalnessNode ?? materialMetalness) as N, float(0.85), seams.x) as N;
  return m;
}
