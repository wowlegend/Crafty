// bodyNode.ts: the grain laid over the giant's pictures (body.ts, grained), written as nodes for three's WebGPURenderer, which
// runs no onBeforeCompile. Only the WebGPU path imports this file, so three's node build stays out of the boot chunk.
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { float, materialColor, max, mix, smoothstep, step, texture, uv, vec2, vec4 } from 'three/tsl';
import type { MeshStandardMaterial, Texture } from 'three';
import type { Grain } from './body.ts';

export function grainedNode(from: MeshStandardMaterial, grain: Texture, { times, strength, beach }: Grain): MeshStandardMaterial {
  const m = new MeshStandardNodeMaterial();
  Object.assign(m, Object.fromEntries(Object.entries(from).filter(([k]) => k !== 'uuid' && k !== 'type')));
  const at = uv(), k = texture(grain, at.mul(vec2(...times))).rgb, c = materialColor.rgb;
  const v = beach > 0
    ? mix(mix(k.r, k.b, smoothstep(beach - 0.01, beach + 0.01, at.y).oneMinus()), k.g, smoothstep(0.01, 0.07, c.g.sub(c.r)))
    : mix(float(0.5), k.b, step(c.b, c.r.add(0.02)));
  m.colorNode = vec4(c.mul(max(0, v.sub(0.5).mul(strength).add(1))), 1);
  return m as unknown as MeshStandardMaterial;
}
